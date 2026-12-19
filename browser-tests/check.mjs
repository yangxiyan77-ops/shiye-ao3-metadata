// Run only with test profiles. No active AO3 tabs or network navigation.
import {start,pythonPath} from './browser.mjs';
import {largeImport} from './large-import.mjs';
import {checkLanguages} from './languages.mjs';
import {readFileSync,writeFileSync,mkdtempSync,rmSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {translate} from '../extension/i18n.js';
import {exchange as synthetic} from './synthetic.mjs';
const [exe, samples, out, bundle]=process.argv.slice(2);
const read=p=>readFileSync(p,'utf8');
const waitFor=async(page,condition,label)=>{
  for(let n=0;n<60;n++){
    if(await page(condition))return;
    await new Promise(r=>setTimeout(r,50));
  }
  throw Error('Timed out: '+label);
};
const LANGUAGES=['zh-CN','en','fr','de','es','ru'];
const python=spawnSync(pythonPath,['-B','browser-tests/fixtures.py',...(samples?[samples]:[])],{maxBuffer:5000000});
if(python.status!==0)throw Error('fixture preparation failed');
const fixtures=JSON.parse(python.stdout);
const sample=JSON.parse(read('shared/example.json'));
let b=await start(exe);
const page=async name=>{
  const {id}=await b.load();
  return b.page('chrome-extension://'+id+'/'+name+'.html');
};
const setup=async ev=>ev('import("./api.js").then(api=>{globalThis.api=api})');
try{
  console.log((await b.call('Browser.getVersion')).product);
  let ev=await page('manage');
  await setup(ev);
  const popup=await b.page('chrome-extension://'+await ev('chrome.runtime.id')+'/popup.html');
  assert.ok(await popup('document.querySelectorAll("button").length>=5'));
  console.log('loaded',await ev('document.title'));
  const put=async payload=>ev('api.importFile(new Blob(['+JSON.stringify(JSON.stringify(payload))+']))');
  assert.equal((await put(sample)).added,1);
  assert.equal((await put(sample)).duplicates,1);
  await checkLanguages(ev,popup);
  await b.close();
  b=await start(exe,b.profile);
  ev=await page('manage');
  await setup(ev);
  assert.equal(await ev('document.documentElement.lang'),'de');
  assert.equal(await ev('document.querySelector("#ui-language").value'),'de');
  assert.equal(await ev('api.listWorks().then(a=>a.length)'),1);
  console.log('restart persistence ok');
  await ev('new Promise(r=>setTimeout(r,300))');
  const ui=await ev(`(async()=>{
    const get=id=>document.querySelector('[data-testid="'+id+'"]');
    get('clear-all').click();
    get('clear-next').click();
    get('clear-cancel').click();
    if((await api.listWorks()).length!==1)return false;
    get('clear-all').click();
    get('clear-next').click();
    get('clear-confirm').click();
    await new Promise(r=>setTimeout(r,350));
    return (await api.listWorks()).length===0;
  })()`);
  assert.ok(ui);
  console.log('clear cancellation and confirmation ok');
  await put(sample);
  await ev('api.removeWork("101")');
  assert.equal(await ev('api.listWorks().then(a=>a.length)'),0);
  await ev(read('extension/dom.js')+'\n;void 0');
  const tests=read('browser-tests/dom.mjs').replace('export ','');
  await ev('(async()=>{'+tests+'\nawait runDomTests()})()');
  console.log('DOM tests ok');
  let snapshots=[];
  for(const [index,f] of fixtures.entries()){
    const url=f.kind==='download'?'file:///offline.html':'https://archiveofourown.org/tags/Test/works';
    const preview=await ev('ao3Parse(new DOMParser().parseFromString('+JSON.stringify(f.html)+',"text/html"),'+JSON.stringify(url)+',true)');
    assert.deepEqual(preview,{kind:f.kind,count:f.rows.length,rows:[],failed:0});
    const result=await ev('ao3Parse(new DOMParser().parseFromString('+JSON.stringify(f.html)+',"text/html"),'+JSON.stringify(url)+')');
    assert.equal(result.kind,f.kind);
    assert.equal(result.failed,0);
    console.log('preview',preview.kind,preview.count,'guest header',f.html.includes('id="login"'));
    const diffs={};
    for(const [n,ref] of f.rows.entries())for(const k in ref){
      if(k!=='extracted_at' && JSON.stringify(result.rows[n]?.[k])!==JSON.stringify(ref[k]))(diffs[k]??=[]).push(n+1);
    }
    console.log(index,result.kind,result.count,result.failed,JSON.stringify(diffs));
    if(index>0 && f.kind==='fandom')snapshots.push(...result.rows.map(record=>({kind:f.kind,captured_at:record.extracted_at,record})));
    if(Object.keys(diffs).length||result.count!==f.rows.length)process.exitCode=1;
  }
  if(snapshots.length){
    const stats=await put({schema_version:'1.1',snapshots});
    console.log('browser merge',stats);
    assert.equal(stats.total,39);
    const saved=await ev('api.backup().then(a=>a.flatMap(x=>x.snapshots))');
    if(out)writeFileSync(join(out,'browser.json'),JSON.stringify({schema_version:'1.1',snapshots:saved}));
    if(bundle){
      await ev('api.clearWorks()');
      const restored=await put(JSON.parse(read(join(bundle,'exchange.json'))));
      assert.equal(restored.total,39);
      const rows=await ev('api.listWorks()');
      let bad=0;
      for(const ref of JSON.parse(read(join(bundle,'library.json')))){
        const row=rows.find(x=>x.work_id===ref.work_id);
        for(const k of Object.keys(ref))if(k!=='extracted_at' && JSON.stringify(ref[k])!==JSON.stringify(row?.[k]))bad++;
      }
      console.log('Python restore discrepancies',bad);
      assert.equal(bad,0);
    }
  }
  await ev('api.clearWorks()');
  assert.equal(await ev('api.listWorks().then(a=>a.length)'),0);

  // D2: Python round-trip keeps equivalent snapshots deduplicated and preserves stored evidence.
  const popup2=await b.page('chrome-extension://'+await ev('chrome.runtime.id')+'/popup.html');
  const tmp=mkdtempSync(join(tmpdir(),'ao3-fix130-'));
  try{
    await ev('api.clearWorks()');
    const four=structuredClone(synthetic);
    four.snapshots[0].captured_at='2025-03-02T08:00:00.123Z';
    four.snapshots[0].record.extracted_at='2025-03-02T08:00:00.123Z';
    let result=await put(four);
    assert.deepEqual([result.added,result.duplicates,result.total],[4,0,4]);
    const original=await ev('api.backup()');
    const inputPath=join(tmp,'four.json');
    writeFileSync(inputPath,JSON.stringify(four));
    const py=spawnSync(pythonPath,['-B','-m','ao3meta',inputPath,'--bundle',join(tmp,'bundle')],{encoding:'utf8'});
    assert.equal(py.status,0,py.stderr||py.stdout);
    const exchangeDir=py.stdout.trim().split(/\r?\n/).pop();
    const back=JSON.parse(readFileSync(join(exchangeDir,'exchange.json'),'utf8'));
    assert.ok(back.snapshots.every(s=>s.captured_at.endsWith('+00:00')));
    assert.equal(back.snapshots[0].captured_at,'2025-03-02T08:00:00.123+00:00');
    result=await put(back);
    assert.deepEqual([result.added,result.duplicates,result.total],[0,4,4]);
    assert.deepEqual(await ev('api.backup()'),original);
    const normalized=structuredClone(four);
    for(const s of normalized.snapshots){
      s.captured_at=s.captured_at.replace(/Z$/,'+00:00');
      s.record.extracted_at=s.record.extracted_at.replace(/Z$/,'+00:00');
      s.record=Object.fromEntries(Object.entries(s.record).reverse());
    }
    result=await put(normalized);
    assert.deepEqual([result.added,result.duplicates,result.total],[0,4,4]);
    assert.deepEqual(await ev('api.backup()'),original);
    const changed=structuredClone(four);
    changed.snapshots[0].record.title='改名后的合成作品';
    result=await put(changed);
    assert.deepEqual([result.added,result.duplicates,result.total],[0,4,4]);
    assert.equal(await ev('api.backup().then(a=>a.flatMap(e=>e.snapshots).length)'),5);
    const afterChanged=await ev('api.backup()');
    assert.equal(afterChanged.find(e=>e.id==='202').snapshots.length,2);
    assert.deepEqual(afterChanged.find(e=>e.id==='202').snapshots[0],
      original.find(e=>e.id==='202').snapshots[0]);
    const shifted=structuredClone(four);
    shifted.snapshots[1].captured_at='2025-03-03T00:00:00.001Z';
    shifted.snapshots[1].record.extracted_at='2025-03-03T00:00:00.001Z';
    result=await put(shifted);
    assert.deepEqual([result.added,result.duplicates,result.total],[0,4,4]);
    assert.equal(await ev('api.backup().then(a=>a.flatMap(e=>e.snapshots).length)'),6);
    // Legacy stored entry lacks collections and the legacy marker; an equivalent return import stays one.
    await ev('api.clearWorks()');
    const legacyRecord=structuredClone(four.snapshots[0].record);
    delete legacyRecord.collections;
    const legacy={schema_version:'1.0',snapshots:[{kind:'detail',captured_at:'2025-03-02T08:00:00.123Z',record:legacyRecord}]};
    const legacyPath=join(tmp,'legacy.json');
    writeFileSync(legacyPath,JSON.stringify(legacy));
    const pyLegacy=spawnSync(pythonPath,['-B','-m','ao3meta',legacyPath,'--bundle',join(tmp,'legacy-bundle')],{encoding:'utf8'});
    assert.equal(pyLegacy.status,0,pyLegacy.stderr||pyLegacy.stdout);
    const legacyExchange=JSON.parse(readFileSync(join(pyLegacy.stdout.trim().split(/\r?\n/).pop(),'exchange.json'),'utf8'));
    await put(legacy);
    const legacyStored=structuredClone((await ev('api.backup()'))[0]);
    delete legacyStored.row.collections;
    for(const s of legacyStored.snapshots){delete s.record.collections;delete s.legacy_schema}
    await ev(`(async()=>{const entry=${JSON.stringify(legacyStored)};const db=await new Promise((ok,fail)=>{const r=indexedDB.open('ao3-metadata',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error)});try{await new Promise((ok,fail)=>{const tx=db.transaction('works','readwrite');tx.objectStore('works').put(entry);tx.oncomplete=ok;tx.onerror=()=>fail(tx.error)})}finally{db.close()}return true})()`);
    const legacyBefore=await ev('api.backup()');
    result=await put(legacyExchange);
    assert.deepEqual([result.added,result.duplicates,result.total],[0,1,1]);
    const legacyAfter=await ev('api.backup()');
    assert.equal(legacyAfter[0].snapshots.length,1);
    assert.equal(legacyAfter[0].snapshots[0].captured_at,legacyBefore[0].snapshots[0].captured_at);
    assert.equal(legacyAfter[0].snapshots[0].record.extracted_at,legacyBefore[0].snapshots[0].record.extracted_at);
    assert.equal(legacyAfter[0].snapshots[0].legacy_schema,'1.0');
    assert.equal(legacyAfter[0].snapshots[0].record.collections,null);

    // D4: corrupted JSON error is localized across six languages and live language switches.
    const badPath=join(tmp,'bad.json');
    writeFileSync(badPath,'{"raw-input-token":');
    await ev('api.clearWorks()');
    const request=(method,params={})=>b.call(method,params,ev.sessionId);
    const {root}=await request('DOM.getDocument',{});
    const {nodeId}=await request('DOM.querySelector',{nodeId:root.nodeId,selector:'#import-file'});
    const expectedError=code=>translate('导入失败',code)+' · '+translate('文件不是有效的 JSON',code);
    await ev(`(()=>{const s=document.querySelector('#ui-language');s.value='zh-CN';s.dispatchEvent(new Event('change'))})()`);
    await waitFor(ev,'document.documentElement.lang==="zh-CN"','switch zh-CN');
    await request('DOM.setFileInputFiles',{nodeId,files:[badPath]});
    await waitFor(ev,'document.querySelector("#manager-status").textContent==='+JSON.stringify(expectedError('zh-CN')),'D4 zh-CN');
    for(const code of LANGUAGES){
      await ev(`(()=>{const s=document.querySelector('#ui-language');s.value=${JSON.stringify(code)};s.dispatchEvent(new Event('change'))})()`);
      await waitFor(ev,'document.documentElement.lang==='+JSON.stringify(code),'D4 language '+code);
      await waitFor(ev,'document.querySelector("#manager-status").textContent==='+JSON.stringify(expectedError(code)),'D4 '+code);
      const text=await ev('document.querySelector("#manager-status").textContent');
      assert.equal(text,expectedError(code));
      assert.ok(!text.includes('raw-input-token'));
      assert.doesNotMatch(text,/Expected|Unexpected|position|JSON at|line \d/i);
      if(code!=='zh-CN')assert.doesNotMatch(text,/\p{Script=Han}/u);
    }

    // D5: narrow popup/manager and zoom keep six languages inside 380px without hidden overflow.
    const measure=page=>page(`(()=>{
      const doc=document.documentElement,width=innerWidth;
      const wide=[...document.querySelectorAll('body *')].filter(el=>{
        const r=el.getBoundingClientRect();
        return r.width>0&&r.height>0&&(r.left<-0.5||r.right>width+0.5);
      }).map(el=>el.id||String(el.className||el.tagName));
      const clipped=[...document.querySelectorAll('button')].filter(b=>b.offsetWidth&&b.scrollWidth>b.clientWidth+1).map(b=>b.id);
      return {docOverflow:doc.scrollWidth-doc.clientWidth,bodyOverflow:document.body.scrollWidth-document.body.clientWidth,
        wide,clipped,bodyWidth:document.body.getBoundingClientRect().width};
    })()`);
    // A label can protrude into the toolbar padding even when the page has no scrollbar.
    const toolbarOverflow=()=>ev(`(()=>{
      const group=document.querySelector('.toolbar-actions');
      const bounds=group.getBoundingClientRect();
      return ['delete-selected','refresh'].filter(id=>{
        const button=document.getElementById(id), label=button.querySelector('span');
        const box=button.getBoundingClientRect();
        const text=document.createRange();
        text.selectNodeContents(label);
        const rect=text.getBoundingClientRect();
        return !rect.width || !rect.height || box.left<bounds.left-1 || box.right>bounds.right+1 ||
          rect.left<box.left-1 || rect.right>box.right+1 || rect.bottom>box.bottom+1 ||
          label.scrollWidth>label.clientWidth+1 || label.scrollHeight>label.clientHeight+1;
      });
    })()`);
    const switchPage=async(page,code)=>{
      await page(`(()=>{const s=document.querySelector('#ui-language');s.value=${JSON.stringify(code)};s.dispatchEvent(new Event('change'))})()`);
      await waitFor(page,'document.documentElement.lang==='+JSON.stringify(code),'D5 language '+code);
    };
    for(const [name,page] of [['popup',popup2],['manage',ev]]){
      await b.call('Emulation.setDeviceMetricsOverride',{width:380,height:800,deviceScaleFactor:1,mobile:false},page.sessionId);
      for(const code of LANGUAGES){
        await switchPage(page,code);
        for(const z of [1,1.25,1.5]){
          await page(`document.body.style.zoom=${z};window.scrollTo(0,0);void 0`);
          const m=await measure(page);
          assert.deepEqual([m.docOverflow,m.bodyOverflow,m.wide,m.clipped],[0,0,[],[]],
            `${name} ${code} ${z}: ${JSON.stringify(m)}`);
          if(name==='manage'){
            assert.deepEqual(await toolbarOverflow(),[],`toolbar ${code} ${z}`);
            if(code==='fr' && z===1.5){
              // Exercise wider glyphs without depending on a particular system font.
              await ev('document.querySelector("#delete-selected").style.letterSpacing="0.12em"');
              try {
                assert.deepEqual(await toolbarOverflow(),[],'wide French toolbar label at 150%');
              } finally {
                await ev('document.querySelector("#delete-selected").style.removeProperty("letter-spacing")');
              }
            }
          }
        }
        const hits=await page(`(()=>{const bad=[];for(const b of document.querySelectorAll('button')){if(!b.offsetWidth)continue;b.scrollIntoView({block:'center',inline:'center'});const r=b.getBoundingClientRect();const x=Math.min(innerWidth-1,Math.max(0,r.left+r.width/2));const y=Math.min(innerHeight-1,Math.max(0,r.top+r.height/2));const hit=document.elementFromPoint(x,y);if(!(hit===b||b.contains(hit)))bad.push(b.id||b.textContent.trim())}return bad})()`);
        assert.deepEqual(hits,[],`${name} ${code} clickability: ${JSON.stringify(hits)}`);
      }
      await page('document.body.style.zoom=1;window.scrollTo(0,0);void 0');
      await b.call('Emulation.clearDeviceMetricsOverride',{},page.sessionId);
    }
    await switchPage(popup2,'zh-CN');
    await b.call('Emulation.setDeviceMetricsOverride',{width:600,height:800,deviceScaleFactor:1,mobile:false},popup2.sessionId);
    const desktop=await popup2('({body:document.body.getBoundingClientRect().width,shell:document.querySelector(".popup-shell").getBoundingClientRect().width,overflow:document.documentElement.scrollWidth===document.documentElement.clientWidth})');
    assert.deepEqual(desktop,{body:375,shell:375,overflow:true});
    await b.call('Emulation.clearDeviceMetricsOverride',{},popup2.sessionId);
    await switchPage(ev,'zh-CN');
    console.log('D2 round-trip dedup, D4 localized errors, D5 narrow layout ok');

    // PERF130: pagination limits DOM, preserves cross-page selection, and exports the filtered set.
    await ev('api.clearWorks()');
    const paged=Array.from({length:250},(_,index)=>{
      const i=index+1;
      const record=structuredClone(synthetic.snapshots[1].record);
      record.work_id=String(i);
      record.source_url='https://archiveofourown.org/works/'+i;
      record.title=`合成分页作品 ${String(i).padStart(3,'0')} ${i%2?'Alpha':'Beta'}`;
      record.authors=[i%3?`作者${i%10}`:'匿名作者','Shared Author'];
      record.fandoms=i%2?['Space','宇宙']:['Space','幻想'];
      record.hits=i;
      record.extracted_at='2025-03-03T00:00:00Z';
      return {kind:'fandom',captured_at:'2025-03-03T00:00:00Z',record};
    });
    await put({schema_version:'1.1',snapshots:paged});
    await ev('document.querySelector("#refresh").click()');
    await waitFor(ev,'document.querySelector("#total-count").textContent==="250" && document.querySelectorAll("#works-body tr").length===100','PERF page1');
    const pageState=()=>ev(`(()=>{const q=s=>document.querySelector(s);return {rows:document.querySelectorAll('#works-body tr').length,summary:q('#page-summary').textContent,prev:q('#page-prev').disabled,next:q('#page-next').disabled,current:q('.page-button[aria-current="page"]')?.dataset.page||null,numbers:[...document.querySelectorAll('#page-numbers .page-button')].map(b=>b.dataset.page)}})()`);
    let ps=await pageState();
    assert.deepEqual(ps,{rows:100,summary:translate('第 {0} 页，共 {1} 页','zh-CN','1','3'),prev:true,next:false,current:'1',numbers:['1','2','3']});
    await ev('document.querySelector("#page-next").click()');
    ps=await pageState();
    assert.deepEqual([ps.rows,ps.summary,ps.prev,ps.next,ps.current],[100,translate('第 {0} 页，共 {1} 页','zh-CN','2','3'),false,false,'2']);
    await ev('document.querySelector("#page-numbers [data-page=\\"3\\"]").click()');
    ps=await pageState();
    assert.deepEqual([ps.rows,ps.summary,ps.prev,ps.next,ps.current],[50,translate('第 {0} 页，共 {1} 页','zh-CN','3','3'),false,true,'3']);
    await ev('document.querySelector("#page-prev").click()');
    assert.equal((await pageState()).current,'2');
    await ev('document.querySelector("#page-numbers [data-page=\\"1\\"]").click()');
    await ev('document.querySelector("#select-all").click()');
    assert.equal(await ev('document.querySelector("#selected-count").textContent'),'250');
    assert.equal(await ev('document.querySelector("#selection-hint").textContent'),
      translate('已选择 {0} 条记录（可跨页）；删除将同时移除所有已选记录，并会二次确认数量。','zh-CN','250'));
    await ev('document.querySelector("#page-next").click()');
    assert.equal(await ev('document.querySelector("#works-body .row-check").checked'),true);
    await ev('document.querySelector("#page-prev").click()');
    await ev('document.querySelector("#select-all").click()');
    assert.equal(await ev('document.querySelector("#selected-count").textContent'),'0');
    const selectedId1=await ev('(()=>{const box=document.querySelector("#works-body .row-check");box.click();return box.dataset.workId})()');
    await ev('document.querySelector("#page-next").click()');
    const selectedId2=await ev('(()=>{const box=document.querySelector("#works-body .row-check");box.click();return box.dataset.workId})()');
    await ev('document.querySelector("#page-next").click()');
    await ev('(()=>{for(const box of document.querySelectorAll("#works-body .row-check"))box.click();return true})()');
    assert.equal(await ev('document.querySelector("#selected-count").textContent'),'52');
    assert.equal(await ev('document.querySelector("#selection-hint").textContent'),
      translate('已选择 {0} 条记录（可跨页）；删除将同时移除所有已选记录，并会二次确认数量。','zh-CN','52'));
    await ev('document.querySelector("#delete-selected").click()');
    assert.equal(await ev('document.querySelector("#delete-count").textContent'),'52');
    assert.ok(await ev('!document.querySelector("#delete-modal").hidden'));
    assert.equal(await ev('document.querySelector("#delete-scope").textContent'),
      translate('所选记录可能位于不同分页，确认后将一并删除。','zh-CN'));
    await ev('document.querySelector("#delete-confirm").click()');
    await waitFor(ev,'document.querySelector("#total-count").textContent==="198" && document.querySelectorAll("#works-body tr").length===98 && document.querySelector("#delete-modal").hidden','PERF delete clamp');
    ps=await pageState();
    assert.deepEqual([ps.rows,ps.summary,ps.prev,ps.next,ps.current],[98,translate('第 {0} 页，共 {1} 页','zh-CN','2','2'),false,true,'2']);
    assert.equal(await ev('document.querySelector("#selected-count").textContent'),'0');
    assert.equal(await ev('document.querySelector("#selection-hint").textContent'),
      translate('表头全选作用于当前筛选集全部记录（跨页）；导出同样包含整个筛选集。','zh-CN'));
    const remaining=await ev('api.backup()');
    assert.equal(remaining.length,198);
    const remainingIds=new Set(remaining.map(entry=>entry.id));
    assert.ok(!remainingIds.has(selectedId1)&&!remainingIds.has(selectedId2));

    const setSearch=async value=>ev(`(()=>{const s=document.querySelector('#search-input');s.value=${JSON.stringify(value)};s.dispatchEvent(new Event('input'));return true})()`);
    const setFandom=async value=>ev(`(()=>{const s=document.querySelector('#fandom-filter');s.value=${JSON.stringify(value)};s.dispatchEvent(new Event('change'));return true})()`);
    await setSearch('');
    await ev('document.querySelector("#page-next").click()');
    assert.equal((await pageState()).current,'2');
    await setSearch('Alpha');
    ps=await pageState();
    const alphaCount=Number((await ev('document.querySelector("#filtered-count").textContent')).replace(/[^0-9]/g,''));
    assert.ok(alphaCount>0&&alphaCount<=125);
    assert.equal(ps.current,'1');
    assert.equal(ps.rows,Math.min(100,alphaCount));
    assert.equal(ps.summary,translate('第 {0} 页，共 {1} 页','zh-CN','1',String(Math.ceil(alphaCount/100))));
    await setSearch('');
    assert.equal((await pageState()).current,'1');
    await ev('document.querySelector("#page-next").click()');
    assert.equal((await pageState()).current,'2');
    await setFandom('幻想');
    ps=await pageState();
    const fandomCount=Number((await ev('document.querySelector("#filtered-count").textContent')).replace(/[^0-9]/g,''));
    assert.ok(fandomCount>0);
    assert.equal(ps.current,'1');
    assert.equal(ps.rows,Math.min(100,fandomCount));
    await setFandom('');
    assert.equal((await pageState()).current,'1');
    await setSearch('Alpha');
    const allRows=await ev('api.listWorks()');
    const alphaIds=allRows
      .filter(record=>[record.title.trim(),(record.authors||[]).join(' ')].join(' ').toLowerCase().includes('alpha'))
      .map(record=>record.work_id);
    assert.equal(Number((await ev('document.querySelector("#filtered-count").textContent')).replace(/[^0-9]/g,'')),alphaIds.length);
    await ev('globalThis.__last=null;URL.createObjectURL=b=>{globalThis.__last=b;return "blob:test"};HTMLAnchorElement.prototype.click=()=>{};void 0');
    await ev('document.querySelector("#export-json").click();void 0');
    await waitFor(ev,'!!globalThis.__last && !document.querySelector("#export-json").classList.contains("is-busy")','PERF export json');
    const filteredJson=JSON.parse(await ev('globalThis.__last.text()'));
    assert.equal(filteredJson.snapshots.length,alphaIds.length);
    assert.equal(new Set(filteredJson.snapshots.map(s=>s.record.work_id)).size,alphaIds.length);
    await ev('globalThis.__last=null;document.querySelector("#export-csv").click();void 0');
    await waitFor(ev,'!!globalThis.__last && !document.querySelector("#export-csv").classList.contains("is-busy")','PERF export csv');
    const filteredCsv=await ev('globalThis.__last.text()');
    assert.equal(filteredCsv.trim().split(/\r?\n/).length,alphaIds.length+1);
    await setSearch('');
    await setFandom('');
    await ev('document.querySelector("#page-next").click()');
    assert.equal((await pageState()).current,'2');
    for(const code of LANGUAGES){
      await ev(`(()=>{const s=document.querySelector('#ui-language');s.value=${JSON.stringify(code)};s.dispatchEvent(new Event('change'))})()`);
      await waitFor(ev,'document.documentElement.lang==='+JSON.stringify(code),'PERF lang '+code);
      assert.equal(await ev('document.querySelector("#page-prev span").textContent'),translate('上一页',code));
      assert.equal(await ev('document.querySelector("#page-next span").textContent'),translate('下一页',code));
      assert.equal(await ev('document.querySelector("#pagination").getAttribute("aria-label")'),translate('分页',code));
      assert.equal(await ev('document.querySelector("#select-all").getAttribute("aria-label")'),translate('选择筛选结果全部记录',code));
      assert.equal(await ev('document.querySelector("#selection-hint").textContent'),translate('表头全选作用于当前筛选集全部记录（跨页）；导出同样包含整个筛选集。',code));
      assert.equal(await ev('document.querySelector("#page-summary").textContent'),translate('第 {0} 页，共 {1} 页',code,'2','2'));
      assert.equal(await ev('document.querySelector("#page-numbers .page-button[aria-current=page]").dataset.page'),'2');
    }
    await ev('(()=>{const s=document.querySelector("#ui-language");s.value="zh-CN";s.dispatchEvent(new Event("change"))})()');
    await waitFor(ev,'document.documentElement.lang==="zh-CN"','PERF zh-CN');

    // Search cache invalidation across locale changes and data refreshes.
    await ev('api.clearWorks()');
    const staleBase=structuredClone(synthetic.snapshots[1]);
    const untitled=structuredClone(staleBase);
    untitled.record.work_id='900';
    untitled.record.source_url='https://archiveofourown.org/works/900';
    untitled.record.title=null;
    const titled=structuredClone(staleBase);
    titled.record.work_id='901';
    titled.record.source_url='https://archiveofourown.org/works/901';
    titled.record.title='Visible Title';
    await put({schema_version:'1.1',snapshots:[untitled,titled]});
    await ev('document.querySelector("#refresh").click()');
    await waitFor(ev,'document.querySelector("#total-count").textContent==="2" && document.querySelectorAll("#works-body tr").length===2','PERF stale load');
    await setSearch('未命名作品');
    assert.equal(await ev('document.querySelector("#filtered-count").textContent'),'1');
    await ev('(()=>{const s=document.querySelector("#ui-language");s.value="en";s.dispatchEvent(new Event("change"))})()');
    await waitFor(ev,'document.documentElement.lang==="en"','PERF stale en');
    assert.equal(await ev('document.querySelector("#filtered-count").textContent'),'0');
    assert.equal(await ev('document.querySelector("#search-input").value'),'未命名作品');
    await setSearch('Untitled work');
    assert.equal(await ev('document.querySelector("#filtered-count").textContent'),'1');
    await ev('(()=>{const s=document.querySelector("#ui-language");s.value="zh-CN";s.dispatchEvent(new Event("change"))})()');
    await waitFor(ev,'document.documentElement.lang==="zh-CN"','PERF stale zh');
    assert.equal(await ev('document.querySelector("#filtered-count").textContent'),'0');
    await setSearch('Visible');
    assert.equal(await ev('document.querySelector("#filtered-count").textContent'),'1');
    await ev('api.removeWork("901")');
    await ev('document.querySelector("#refresh").click()');
    await waitFor(ev,'document.querySelector("#total-count").textContent==="1"','PERF stale refresh');
    assert.equal(await ev('document.querySelector("#filtered-count").textContent'),'0');

    // Compact lossless storage: shared observation times, interaction and detail deltas, no duplicate writes.
    await ev('api.clearWorks()');
    const storageBase=structuredClone(synthetic.snapshots[1]);
    storageBase.record.work_id='700';
    storageBase.record.source_url='https://archiveofourown.org/works/700';
    const timeSnapshots=Array.from({length:5},(_,index)=>{
      const time=`2025-04-0${index+1}T00:00:00.123Z`;
      return {kind:storageBase.kind,captured_at:time,record:{...structuredClone(storageBase.record),extracted_at:time}};
    });
    let storageResult=await put({schema_version:'1.1',snapshots:timeSnapshots});
    assert.deepEqual([storageResult.added,storageResult.duplicates,storageResult.total],[1,4,1]);
    let stored=await ev('api.backup()');
    assert.deepEqual(stored[0].snapshots,timeSnapshots);
    const readRaw=()=>ev(`(async()=>{const db=await new Promise((ok,fail)=>{const r=indexedDB.open('ao3-metadata',1);r.onsuccess=()=>ok(r.result);r.onerror=()=>fail(r.error)});try{return await new Promise((ok,fail)=>{const tx=db.transaction('works','readonly');tx.objectStore('works').get('700').onsuccess=e=>ok(e.target.result);tx.onerror=()=>fail(tx.error)})}finally{db.close()}})()`);
    let raw=await readRaw();
    assert.equal(raw.format,2);
    assert.equal(raw.snapshots,undefined);
    assert.equal(raw.observations.length,5);
    assert.equal(raw.observations.filter(observation=>observation.d).length,1);
    assert.ok(JSON.stringify(raw).length<JSON.stringify(timeSnapshots).length);
    const duplicateWrites=await ev(`(async()=>{const original=IDBObjectStore.prototype.put;let count=0;IDBObjectStore.prototype.put=function(...args){count++;return original.apply(this,args)};try{await api.importFile(new Blob([${JSON.stringify(JSON.stringify({schema_version:'1.1',snapshots:timeSnapshots}))}]))}finally{IDBObjectStore.prototype.put=original}return count})()`);
    assert.equal(duplicateWrites,0);
    const hitsSnapshot=structuredClone(timeSnapshots[4]);
    hitsSnapshot.captured_at='2025-04-06T00:00:00.123Z';
    hitsSnapshot.record.extracted_at=hitsSnapshot.captured_at;
    hitsSnapshot.record.hits=42;
    await put({schema_version:'1.1',snapshots:[hitsSnapshot]});
    stored=await ev('api.backup()');
    assert.equal(stored[0].snapshots.length,6);
    assert.deepEqual(stored[0].snapshots.slice(0,5),timeSnapshots);
    assert.equal(stored[0].snapshots[5].record.hits,42);
    raw=await readRaw();
    assert.deepEqual(Object.keys(raw.observations[5].d),['hits']);
    const detailSnapshot=structuredClone(timeSnapshots[4]);
    detailSnapshot.kind='detail';
    detailSnapshot.captured_at='2025-04-07T00:00:00.123Z';
    detailSnapshot.record={...structuredClone(storageBase.record),
      extracted_at:detailSnapshot.captured_at,hits:42,published_date:'2024-01-01',updated_date:'2025-04-07',
      completed:true,chapters_current:1,chapters_total:1,collections:['Named'],summary:'Detail summary'};
    detailSnapshot.record.work_id='700';
    detailSnapshot.record.source_url='https://archiveofourown.org/works/700';
    await put({schema_version:'1.1',snapshots:[detailSnapshot]});
    stored=await ev('api.backup()');
    assert.equal(stored[0].snapshots.length,7);
    assert.equal(stored[0].snapshots[6].kind,'detail');
    assert.equal(stored[0].snapshots[6].legacy_schema,undefined);
    const info=await ev('api.library()');
    assert.deepEqual([info[0].hasDetail,info[0].checkedCollections],[true,true]);
    assert.equal(info[0].row.hits,42);
    assert.equal(info[0].row.published_date,'2024-01-01');
    assert.deepEqual(info[0].row.collections,['Named']);
    const allSnapshots=stored.flatMap(entry=>entry.snapshots);
    await ev('globalThis.__last=null;URL.createObjectURL=b=>{globalThis.__last=b;return "blob:test"};HTMLAnchorElement.prototype.click=()=>{};void 0');
    await ev('api.exportWorks("json",undefined)');
    const storageExport=JSON.parse(await ev('globalThis.__last.text()'));
    assert.deepEqual(storageExport.snapshots,allSnapshots);
    await ev('api.clearWorks()');
    await put(storageExport);
    const restoredStorage=await ev('api.backup()');
    assert.deepEqual(restoredStorage.flatMap(entry=>entry.snapshots),allSnapshots);
    await ev('api.clearWorks()');
    // Exercise late validation, the event queue boundary and a second writer in a real IDB.
    const bulk=await ev(`(async()=>{
      const sample=${JSON.stringify(sample.snapshots[0])};
      const make=i=>({...sample,record:{...sample.record,work_id:String(i),
        source_url:'https://archiveofourown.org/works/'+i}});
      const items=Array.from({length:1024},(_,i)=>make(i+1));
      const put=snapshots=>api.importFile(new Blob([JSON.stringify({schema_version:'1.1',snapshots})]));
      const change=make(1);
      change.kind='detail';
      change.record.collections=['A, B'];
      const first=await put([...items,items[0],change]);
      const repeated=await put([...items,change]);
      const picked=await api.backup(['1','1024']);
      const before=JSON.stringify(await api.backup());
      const bad=make(3000);
      bad.record.words=-1;
      const late=Array.from({length:1024},(_,i)=>make(i+1025));
      let message='';
      try{await put([...late,bad])}catch(e){message=e.message}
      const unchanged=JSON.stringify(await api.backup())===before;
      const original=IDBObjectStore.prototype.put;
      let calls=0,failed=false;
      IDBObjectStore.prototype.put=function(...args){
        if(++calls===600)throw Error('synthetic write failure');
        return original.apply(this,args);
      };
      try{await put(late)}catch{failed=true}finally{IDBObjectStore.prototype.put=original}
      const rollback=JSON.stringify(await api.backup())===before;
      const info=(await api.library()).find(x=>x.row.work_id==='1');
      const count=await api.countWorks();
      const ids=(await api.listWorks()).map(x=>x.work_id);
      const overlap=await Promise.all([put(late),put(late)]);
      const final=await api.countWorks();
      await api.clearWorks();
      return {first,repeated,message,unchanged,failed,rollback,count,final,
        added:overlap[0].added+overlap[1].added,distinct:new Set(ids).size,
        picked:picked.map(x=>x.snapshots.length),flags:[info.hasDetail,info.checkedCollections]};
    })()`);
    assert.deepEqual(bulk.first,{added:1024,duplicates:2,total:1024});
    assert.deepEqual(bulk.repeated,{added:0,duplicates:1025,total:1024});
    assert.match(bulk.message,/AO3 Exchange/);
    assert.ok(bulk.unchanged && bulk.failed && bulk.rollback);
    assert.deepEqual([bulk.count,bulk.distinct,bulk.added,bulk.final],[1024,1024,1024,2048]);
    assert.deepEqual(bulk.picked,[2,1]);
    assert.deepEqual(bulk.flags,[true,true]);
    await setSearch('');
    assert.equal(await ev(`(${largeImport})(api,${JSON.stringify(sample.snapshots[0])},document)`),true);
    console.log('Large file concurrent import, Unicode and late rollback ok');
    console.log('IMPORT140 cross-batch duplicate, rollback, concurrency, summary and count ok');
    console.log('PERF130 pagination, search cache, compact lossless storage ok');
  }finally{rmSync(tmp,{recursive:true,force:true})}
}finally{await b.close()}
