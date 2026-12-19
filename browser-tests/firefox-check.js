import './dom.js';
import {runDomTests} from './dom-tests.js';
import * as api from './api.js';
import {fields} from './model.js';
import {translate} from './i18n.js';
const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
async function view(path){
  const frame=document.createElement('iframe');
  frame.src=path+'.html';
  const ready=new Promise(resolve=>{frame.onload=resolve});
  document.body.append(frame);
  await ready;
  return frame;
}
async function sized(path,width){
  const frame=document.createElement('iframe');
  frame.style='position:fixed;left:0;top:0;width:'+width+'px;height:800px;border:0';
  frame.src=path+'.html';
  const ready=new Promise(resolve=>{frame.onload=resolve});
  document.body.append(frame);
  await ready;
  return frame;
}
const pause=()=>new Promise(r=>setTimeout(r,200));
async function until(check,label){
  for(let i=0;i<80;i++){
    if(check())return;
    await pause();
  }
  throw Error('timeout '+label);
}
try {
  assert(runDomTests().passed>=14,'DOM');
  const popup=await view('popup');
  const sel=popup.contentDocument.querySelector('#ui-language');
  assert(sel.options.length===6,'popup');
  const item=globalThis.fixture;
  const put=()=>api.importFile(new Blob([JSON.stringify(item)]));
  assert((await put()).added===1 && (await put()).duplicates===1,'import');
  let manager=await view('manage');
  const get=id=>manager.contentDocument.getElementById(id);
  for(const option of sel.options){
    sel.value=option.value;
    sel.dispatchEvent(new Event('change'));
    await pause();
    assert(get('ui-language').value===sel.value,'language');
  }
  manager.remove();
  manager=await view('manage');
  await pause();
  assert(get('total-count').textContent==='1' && get('ui-language').value==='ru','reopen');
  let blob;
  URL.createObjectURL=b=>{blob=b;return 'blob:test'};
  HTMLAnchorElement.prototype.click=()=>{};
  await api.exportWorks('csv');
  assert((await blob.text()).startsWith(fields.join(',')),'CSV');
  await api.exportWorks('json');
  assert(JSON.parse(await blob.text()).snapshots.length===1,'JSON');
  manager.contentDocument.querySelector('.row-check').click();
  get('delete-selected').click();
  get('delete-confirm').click();
  await pause();
  assert((await api.listWorks()).length===0,'delete');
  await put();
  get('refresh').click();
  await pause();
  get('clear-all').click();
  get('clear-next').click();
  assert((await api.listWorks()).length===1,'clear early');
  get('clear-confirm').click();
  await pause();
  assert((await api.listWorks()).length===0,'clear');

  // D2: UTC timestamp spellings and field order stay one snapshot; real changes append.
  const base=structuredClone(globalThis.fixture.snapshots[0]);
  const withMs=structuredClone(base);
  withMs.captured_at='2025-03-02T00:00:00.123Z';
  withMs.record.extracted_at=withMs.captured_at;
  const normalized=structuredClone(withMs);
  normalized.captured_at='2025-03-02T00:00:00.123+00:00';
  normalized.record.extracted_at=normalized.captured_at;
  normalized.record=Object.fromEntries(Object.entries(normalized.record).reverse());
  const payload=s=>({schema_version:'1.1',snapshots:[s]});
  await api.importFile(new Blob([JSON.stringify(payload(withMs))]));
  assert((await api.backup())[0].snapshots.length===1,'D2 initial');
  const dup=await api.importFile(new Blob([JSON.stringify(payload(normalized))]));
  assert(dup.added===0&&dup.duplicates===1,'D2 duplicate');
  const unchanged=await api.backup();
  assert(unchanged[0].snapshots.length===1&&unchanged[0].snapshots[0].captured_at==='2025-03-02T00:00:00.123Z','D2 original');
  const changed=structuredClone(normalized);
  changed.record.title='真实变化';
  await api.importFile(new Blob([JSON.stringify(payload(changed))]));
  assert((await api.backup())[0].snapshots.length===2,'D2 change');
  assert((await api.backup())[0].snapshots[0].captured_at==='2025-03-02T00:00:00.123Z','D2 preserved');
  await api.clearWorks();

  // D4: corrupt JSON error is localized and re-rendered when language switches.
  get('refresh').click();
  await pause();
  const doc=manager.contentDocument;
  const input=doc.querySelector('#import-file');
  const bad=new File(['{"raw-input-token":'],'bad.json',{type:'application/json'});
  Object.defineProperty(input,'files',{value:[bad],configurable:true});
  input.dispatchEvent(new Event('change',{bubbles:true}));
  const status=()=>doc.querySelector('#manager-status').textContent;
  const expected=code=>translate('导入失败',code)+' · '+translate('文件不是有效的 JSON',code);
  const codes=[...doc.querySelectorAll('#ui-language option')].map(o=>o.value);
  await until(()=>status()===expected(doc.documentElement.lang),'D4 initial');
  for(const code of codes){
    const sel=doc.querySelector('#ui-language');
    sel.value=code;
    sel.dispatchEvent(new Event('change'));
    await until(()=>status()===expected(code),'D4 '+code);
    assert(status()===expected(code),'D4 text '+code);
    assert(!/Expected|Unexpected|position|JSON at|raw-input-token/.test(status()),'D4 raw '+code);
    if(code!=='zh-CN')assert(!/\p{Script=Han}/u.test(status()),'D4 han '+code);
  }

  // D5: narrow popup and zoom keep six languages inside 380px without hidden overflow.
  const popup2=await sized('popup',380);
  const measure=frame=>{
    const d=frame.contentDocument,width=frame.contentWindow.innerWidth;
    const wide=[...d.querySelectorAll('body *')].filter(el=>{
      const r=el.getBoundingClientRect();
      return r.width>0&&r.height>0&&(r.left<-0.5||r.right>width+0.5);
    }).map(el=>el.id||String(el.className||el.tagName));
    const clipped=[...d.querySelectorAll('button')].filter(b=>b.offsetWidth&&b.scrollWidth>b.clientWidth+1).map(b=>b.id);
    return {docOverflow:d.documentElement.scrollWidth-d.documentElement.clientWidth,
      bodyOverflow:d.body.scrollWidth-d.body.clientWidth,wide,clipped};
  };
  const switchFrame=async(frame,code)=>{
    const s=frame.contentDocument.querySelector('#ui-language');
    s.value=code;
    s.dispatchEvent(new Event('change'));
    await until(()=>frame.contentDocument.documentElement.lang===code,'D5 '+code);
  };
  for(const code of codes){
    await switchFrame(popup2,code);
    for(const z of [1,1.25,1.5]){
      popup2.contentDocument.body.style.zoom=z;
      popup2.contentWindow.scrollTo(0,0);
      await pause();
      const m=measure(popup2);
      assert(m.docOverflow===0&&m.bodyOverflow===0&&m.wide.length===0&&m.clipped.length===0,
        'D5 '+code+' '+z+' '+JSON.stringify(m));
    }
    const d=popup2.contentDocument;
    const badHits=[];
    for(const b of d.querySelectorAll('button')){
      if(!b.offsetWidth)continue;
      b.scrollIntoView({block:'center',inline:'center'});
      const r=b.getBoundingClientRect();
      const hit=d.elementFromPoint(Math.min(d.documentElement.clientWidth-1,Math.max(0,r.left+r.width/2)),
        Math.min(d.documentElement.clientHeight-1,Math.max(0,r.top+r.height/2)));
      if(!(hit===b||b.contains(hit)))badHits.push(b.id||b.textContent.trim());
    }
    assert(badHits.length===0,'D5 click '+code+' '+JSON.stringify(badHits));
  }
  popup2.contentDocument.body.style.zoom=1;
  popup2.style.width='253px';
  await pause();
  for(const code of codes){
    await switchFrame(popup2,code);
    const m=measure(popup2);
    assert(m.docOverflow===0&&m.bodyOverflow===0&&m.wide.length===0&&m.clipped.length===0,
      'D5 narrow '+code+' '+JSON.stringify(m));
  }
  popup2.style.width='600px';
  await switchFrame(popup2,'zh-CN');
  await pause();
  const d=popup2.contentDocument;
  const desktop={body:d.body.getBoundingClientRect().width,
    shell:d.querySelector('.popup-shell').getBoundingClientRect().width,
    overflow:d.documentElement.scrollWidth===d.documentElement.clientWidth};
  assert(desktop.body===375&&desktop.shell===375&&desktop.overflow,'D5 desktop '+JSON.stringify(desktop));
  popup2.remove();

  // LAYOUT140: manager controls must stay inside their own row, even with wider labels.
  const toolbarFrame=await sized('manage',380);
  const toolbarDoc=toolbarFrame.contentDocument;
  for(const code of codes){
    await switchFrame(toolbarFrame,code);
    for(const z of [1,1.25,1.5]){
      toolbarDoc.body.style.zoom=z;
      const remove=toolbarDoc.getElementById('delete-selected');
      remove.style.letterSpacing=code==='fr' && z===1.5 ? '0.12em' : '';
      const group=toolbarDoc.querySelector('.toolbar-actions').getBoundingClientRect();
      for(const button of [remove,toolbarDoc.getElementById('refresh')]){
        const box=button.getBoundingClientRect();
        assert(box.width>0 && box.left>=group.left-1 && box.right<=group.right+1 &&
          button.scrollWidth<=button.clientWidth+1 && button.scrollHeight<=button.clientHeight+1,
          'toolbar '+code+' '+z+' '+button.id);
      }
    }
  }
  toolbarFrame.remove();

  // PERF130: pagination limits DOM and compact format 2 storage remains lossless.
  await api.clearWorks();
  const baseSnapshot=globalThis.fixture.snapshots[0];
  const many=Array.from({length:105},(_,i)=>{
    const s=structuredClone(baseSnapshot);
    s.record.work_id=String(1000+i);
    s.record.source_url='https://archiveofourown.org/works/'+(1000+i);
    s.record.title='Perf '+i;
    return s;
  });
  await api.importFile(new Blob([JSON.stringify({schema_version:'1.1',snapshots:many})]));
  const perfManager=await view('manage');
  await until(()=>perfManager.contentDocument.querySelectorAll('#works-body tr').length===100,'PERF rows');
  assert(perfManager.contentDocument.querySelectorAll('#works-body tr').length===100,'PERF page rows');
  perfManager.contentDocument.querySelector('#page-next').click();
  await until(()=>perfManager.contentDocument.querySelectorAll('#works-body tr').length===5,'PERF last page');
  assert(perfManager.contentDocument.querySelector('#page-numbers .page-button[aria-current="page"]').dataset.page==='2','PERF page2');
  await api.clearWorks();
  const times=Array.from({length:3},(_,i)=>{
    const time='2025-05-0'+(i+1)+'T00:00:00.123Z';
    const s=structuredClone(baseSnapshot);
    s.record.work_id='2000';
    s.record.source_url='https://archiveofourown.org/works/2000';
    s.captured_at=time;
    s.record.extracted_at=time;
    return s;
  });
  await api.importFile(new Blob([JSON.stringify({schema_version:'1.1',snapshots:times})]));
  const storedSnapshots=(await api.backup())[0].snapshots;
  assert(storedSnapshots.length===3&&storedSnapshots.map(s=>s.captured_at).join()===times.map(s=>s.captured_at).join(),'PERF lossless');
  const rawEntry=await new Promise((resolve,fail)=>{
    const req=indexedDB.open('ao3-metadata',1);
    req.onsuccess=()=>{
      const db=req.result;
      const tx=db.transaction('works','readonly');
      tx.objectStore('works').get('2000').onsuccess=e=>{db.close();resolve(e.target.result)};
      tx.onerror=()=>fail(tx.error);
    };
    req.onerror=()=>fail(req.error);
  });
  assert(rawEntry.format===2&&rawEntry.observations.length===3&&!Object.hasOwn(rawEntry,'snapshots'),'PERF format2');
  await api.clearWorks();
  const batch=Array.from({length:1024},(_,i)=>({...baseSnapshot,record:{
    ...baseSnapshot.record,work_id:String(i+1),source_url:'https://archiveofourown.org/works/'+(i+1)
  }}));
  const loadBatch=snapshots=>api.importFile(new Blob([JSON.stringify({schema_version:'1.1',snapshots})]));
  let rejected=false;
  try{await loadBatch([...batch,{}])}catch{rejected=true}
  assert(rejected && await api.countWorks()===0,'IMPORT140 late rollback');
  const imported=await loadBatch([...batch,batch[0]]);
  assert(imported.added===1024 && imported.duplicates===1 && (await api.library()).length===1024,'IMPORT140 import');
  await api.clearWorks();
  const {largeImport}=await import('./large-import.js');
  await largeImport(api,baseSnapshot,perfManager.contentDocument);
  perfManager.remove();
  await browser.tabs.create({url:'about:blank#PASS'});
}catch(e){await browser.tabs.create({url:'about:blank#'+encodeURIComponent(e.message)})}
