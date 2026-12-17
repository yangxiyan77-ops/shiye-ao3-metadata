// Run only with test profiles. No active AO3 tabs or network navigation.
import {start,pythonPath} from './browser.mjs';
import {checkLanguages} from './languages.mjs';
import {readFileSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {join} from 'node:path';
const [exe, samples, out, bundle]=process.argv.slice(2);
const read=p=>readFileSync(p,'utf8');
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
}finally{await b.close()}
