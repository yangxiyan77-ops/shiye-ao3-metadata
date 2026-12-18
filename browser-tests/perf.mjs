// Synthetic isolated performance and storage checks. No live AO3 traffic or user profiles.
import {start} from './browser.mjs';
import {readFileSync} from 'node:fs';
import {freemem} from 'node:os';
import assert from 'node:assert/strict';

const [exe, mode, extensionDir = 'extension'] = process.argv.slice(2);
if (!exe || !mode) throw Error('usage: node perf.mjs <browser> <storage|5000|10000|50000> [extensionDir]');
const base = JSON.parse(readFileSync(new URL('../shared/example.json', import.meta.url), 'utf8')).snapshots[0];
const browser = await start(exe, undefined, extensionDir);
const waitFor = async (page, expression, label, limit = 80) => {
  for (let i = 0; i < limit; i++) {
    if (await page(expression)) return;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw Error('Timed out: ' + label);
};

try {
  const {id} = await browser.load();
  const page = await browser.page('chrome-extension://' + id + '/manage.html');
  await page('import("./api.js").then(api=>{globalThis.api=api});import("./store.js").then(store=>{globalThis.store=store});void 0');
  await page('globalThis.perfBase=' + JSON.stringify(base) + ';void 0');
  await page('URL.createObjectURL=b=>{globalThis.perfBlob=b;return "blob:perf"};HTMLAnchorElement.prototype.click=()=>{};void 0');

  if (mode === 'storage') {
    const expected = {exact: 100, time: 10000, hits: 10000, detail: 200};
    for (const kind of ['exact', 'time', 'hits', 'detail']) {
      await page('api.clearWorks()');
      const stages = [[0, 10], [10, 50], [50, 100]];
      const milestones = {};
      let total = 0;
      for (const [start, end] of stages) {
        const ms = await page(`(async()=>{
          const t=performance.now();
          for(let k=${start};k<${end};k++){
            const batch=[];
            for(let i=1;i<=100;i++){
              const record={...perfBase.record,work_id:String(i),
                source_url:'https://archiveofourown.org/works/'+i,title:'Star '+i,
                fandoms:['Space'+(i%10)],hits:${kind === 'hits' ? 'k' : 'i%257'}};
              const item={...perfBase,record};
              if(${JSON.stringify(kind)}==='time'||${JSON.stringify(kind)}==='hits'){
                const time=new Date(Date.UTC(2026,0,1,0,k)).toISOString();
                item.captured_at=time;record.extracted_at=time;
              }
              if(${JSON.stringify(kind)}==='detail'&&k){
                item.kind='detail';record.collections=['A, B'];record.published_date='2024-01-01';
              }
              batch.push(item);
            }
            await store.save(batch);
          }
          return Math.round(performance.now()-t);
        })()`);
        total += ms;
        milestones[end] = total;
      }
      const result = await page(`(async()=>{
        const backup=await api.backup();
        const snapshots=backup.flatMap(entry=>entry.snapshots);
        if(backup.length!==100||snapshots.length!==${expected[kind]}){
          throw Error('count '+backup.length+'/'+snapshots.length);
        }
        const expectedPerWork=${kind === 'exact' ? 1 : kind === 'detail' ? 2 : 100};
        for(const entry of backup){
          if(entry.snapshots.length!==expectedPerWork)throw Error('work snapshots '+entry.id);
          const first=entry.snapshots[0];
          if(first.record.title!=='Star '+entry.id)throw Error('title '+entry.id);
          if(${JSON.stringify(kind)}==='hits'){
            for(let i=0;i<entry.snapshots.length;i++){
              if(entry.snapshots[i].record.hits!==i)throw Error('hits '+entry.id+' '+i);
            }
          }
          if(${JSON.stringify(kind)}==='detail'&&entry.snapshots.length===2){
            const detail=entry.snapshots[1];
            if(detail.kind!=='detail'||detail.record.published_date!=='2024-01-01'||
              JSON.stringify(detail.record.collections)!=='["A, B"]')throw Error('detail '+entry.id);
          }
        }
        const db=await new Promise((ok,fail)=>{
          const req=indexedDB.open('ao3-metadata',1);
          req.onsuccess=()=>ok(req.result);req.onerror=()=>fail(req.error);
        });
        let raw;
        try{
          raw=await new Promise((ok,fail)=>{
            const tx=db.transaction('works','readonly');
            tx.objectStore('works').getAll().onsuccess=e=>ok(e.target.result);
            tx.onerror=()=>fail(tx.error);
          });
        }finally{db.close()}
        if(!raw.every(entry=>entry.format===2&&Array.isArray(entry.observations)&&!Object.hasOwn(entry,'snapshots'))){
          throw Error('storage format');
        }
        const rawBytes=new Blob([JSON.stringify(raw)]).size;
        const estimated=(await navigator.storage.estimate()).usageDetails?.indexedDB||0;
        const exported={schema_version:'1.1',snapshots};
        const exchangeBytes=new Blob([JSON.stringify(exported,null,2)]).size;
        const exportMsBefore=performance.now();
        await api.exportWorks('json',undefined);
        const exportMs=Math.round(performance.now()-exportMsBefore);
        const exportedText=await perfBlob.text();
        const exportedSnapshots=JSON.parse(exportedText).snapshots;
        if(JSON.stringify(exportedSnapshots)!==JSON.stringify(snapshots))throw Error('export diff');
        const backupJson=JSON.stringify(snapshots);
        const exchangeJson=JSON.stringify(exported);
        await api.clearWorks();
        await api.importFile(new Blob([exchangeJson]));
        const restored=(await api.backup()).flatMap(entry=>entry.snapshots);
        if(JSON.stringify(restored)!==backupJson)throw Error('roundtrip diff');
        return {works:backup.length,snapshots:snapshots.length,rawBytes,estimatedIdbBytes:estimated,
          exchangeBytes,exportMs,roundtrip:true};
      })()`);
      console.log(JSON.stringify({mode:'storage',kind,rounds:100,saveMs:total,milestones,...result}));
    }
  } else {
    const n = Number(mode);
    if (!Number.isSafeInteger(n) || n <= 0) throw Error('invalid size');
    if (n >= 50000 && freemem() < 1.6 * 1024 ** 3) {
      console.log(JSON.stringify({mode:'ui',n,skipped:'low_memory'}));
      process.exitCode = 0;
    } else {
      const result = await page(`(async()=>{
        await api.clearWorks();
        const build=()=>{
          const list=[];
          for(let i=1;i<=${n};i++){
            list.push({...perfBase,record:{...perfBase.record,work_id:String(i),
              source_url:'https://archiveofourown.org/works/'+i,title:'Star '+i,
              authors:['Author '+(i%37),'Shared Author'],fandoms:['Space'+(i%10)],hits:i%257}});
          }
          return {schema_version:'1.1',snapshots:list};
        };
        const result={mode:'ui',n:${n}};
        let payload=build();
        let blob=new Blob([JSON.stringify(payload)]);
        let start=performance.now();
        const imported=await api.importFile(blob);
        result.importMs=Math.round(performance.now()-start);
        result.importedTotal=imported.total;
        payload=null;blob=null;
        await new Promise(r=>setTimeout(r,50));
        result.idbUsageBytes=(await navigator.storage.estimate()).usageDetails?.indexedDB||0;
        start=performance.now();
        document.querySelector('#refresh').click();
        while((document.querySelector('#pagination').hidden!==false||
          document.querySelectorAll('#works-body tr').length!==Math.min(100,${n}))&&
          performance.now()-start<14000){
          await new Promise(r=>setTimeout(r,2));
        }
        document.body.offsetWidth;
        result.loadMs=Math.round(performance.now()-start);
        result.domRows=document.querySelectorAll('#works-body tr').length;
        result.pageButtons=document.querySelectorAll('#page-numbers .page-button').length;
        result.totalPages=Math.ceil(${n}/100);
        const apply=(selector,value,type)=>{
          const input=document.querySelector(selector);
          const t=performance.now();
          input.value=value;
          input.dispatchEvent(new Event(type));
          document.body.offsetWidth;
          return [Math.round(performance.now()-t),
            document.querySelectorAll('#works-body tr').length,
            Number(document.querySelector('#filtered-count').textContent.replace(/[^0-9]/g,''))];
        };
        const nextStart=performance.now();
        document.querySelector('#page-next').click();
        await new Promise(r=>setTimeout(r,2));
        document.body.offsetWidth;
        result.pageNextMs=Math.round(performance.now()-nextStart);
        result.page2Rows=document.querySelectorAll('#works-body tr').length;
        result.exactSearch=apply('#search-input','Star ${n}','input');
        result.broadSearch=apply('#search-input','Star 1','input');
        result.searchClear=apply('#search-input','','input');
        result.fandomFilter=apply('#fandom-filter','Space1','change');
        apply('#fandom-filter','','change');
        const exportStart=performance.now();
        await api.exportWorks('json',undefined);
        result.jsonMs=Math.round(performance.now()-exportStart);
        const jsonText=await perfBlob.text();
        result.jsonBytes=new Blob([jsonText]).size;
        result.jsonCount=JSON.parse(jsonText).snapshots.length;
        const csvStart=performance.now();
        await api.exportWorks('csv',undefined);
        result.csvMs=Math.round(performance.now()-csvStart);
        const csvText=await perfBlob.text();
        result.csvBytes=new Blob([csvText]).size;
        result.csvCount=csvText.trim().split(/\\r?\\n/).length-1;
        result.heap=performance.memory?.usedJSHeapSize||null;
        result.total=document.querySelector('#total-count').textContent;
        return result;
      })()`);
      assert.equal(result.domRows, Math.min(100, n));
      assert.equal(result.jsonCount, n);
      assert.equal(result.csvCount, n);
      console.log(JSON.stringify(result));
      await page('api.clearWorks()');
    }
  }
} finally {
  await browser.close();
}
