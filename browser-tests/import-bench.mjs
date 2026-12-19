// Run from the project root: node browser-tests/import-bench.mjs <browser> <size> [extension-dir] [api|manager]
// Only synthetic input and a disposable browser profile. Sampled JS heap is not process RSS.
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {freemem} from 'node:os';
import {setTimeout as wait} from 'node:timers/promises';
import {start} from './browser.mjs';

const [exe, size, dir='extension', scenario='api'] = process.argv.slice(2);
const manager=scenario==='manager';
assert.ok(scenario==='api'||(manager && Number(size)<=10000));
const n = Number(size);
assert.ok(exe && Number.isSafeInteger(n) && n>0 && n<=50000);
if (n>=50000 && freemem()<1.6*1024**3) throw Error('Not enough free memory for 50k');
const fixture=JSON.parse(readFileSync(new URL('../shared/example.json',import.meta.url))).snapshots[0];
const b=await start(exe,undefined,dir);
try {
  const {id}=await b.load();
  const ev=await b.page('chrome-extension://'+id+'/manage.html');
  const call=method=>b.call(method,{},ev.sessionId);
  const version=(await b.call('Browser.getVersion')).product;
  await b.call('Target.setAutoAttach',{autoAttach:true,waitForDebuggerOnStart:false,flatten:true},ev.sessionId);
  await ev(`(async()=>{
    globalThis.api=await import('./api.js');
    const base=${JSON.stringify(fixture)}, parts=['{"schema_version":"1.1","snapshots":['];
    for(let i=1;i<=${n};i++){
      const item={...base,record:{...base.record,work_id:String(i),
        source_url:'https://archiveofourown.org/works/'+i,title:'Star '+i,
        authors:['Author '+(i%37),'Shared Author'],fandoms:['Space'+i%10],hits:i%257}};
      if(${manager})item.record.summary='星河🌙'.repeat(240)+i;
      parts.push(i===1?'':',',JSON.stringify(item));
    }
    globalThis.file=new Blob([...parts,']}']);
  })()`);
  // Sample from outside the renderer. Count time spent importing until the transaction commits.
  const bytes=await ev('file.size');
  async function measure(mode,expression){
    await call('HeapProfiler.collectGarbage');
    const before=(await call('Runtime.getHeapUsage')).usedSize;
    let peak=before, samples=0, workerSamples=0, workerPeak=0, worker;
    const expectsWorker=mode!=='library' && existsSync(dir+'/import-worker.js') && await ev('file.size>=2097152');
    async function sampleWorker(){
      if(!expectsWorker)return 0;
      if(worker && !b.workers.has(worker))return 0;
      if(!worker){
        worker=b.workers.keys().next().value;
        if(!worker)return 0;
      }
      try{
        const {usedSize}=await b.call('Runtime.getHeapUsage',{},worker);
        workerSamples++;
        workerPeak=Math.max(workerPeak,usedSize);
        return usedSize;
      }catch(error){
        if(b.workers.has(worker) && !await ev('globalThis.outcome'))throw error;
        return 0;
      }
    }
    await ev(`globalThis.outcome=null;setTimeout(async()=>{
      try {
        const t=performance.now(), value=await (${expression});
        globalThis.outcome={ms:Math.round(performance.now()-t),value};
      }catch(e){globalThis.outcome={error:String(e)}}
    },0);void 0`);
    const limit=Date.now()+180000;
    while(Date.now()<limit){
      const heap=await call('Runtime.getHeapUsage');
      peak=Math.max(peak,heap.usedSize+await sampleWorker());samples++;
      const res=await ev('globalThis.outcome');
      if(res){
        if(res.error)throw Error(res.error);
        if(expectsWorker)assert.ok(workerSamples,'missing worker heap samples');
        await call('HeapProfiler.collectGarbage');
        const retainedMiB=+((await call('Runtime.getHeapUsage')).usedSize/2**20).toFixed(1);
        console.log(JSON.stringify({retainedMiB,version,n,bytes,mode,ms:res.ms,peakMiB:+(peak/2**20).toFixed(1),
          workerSamples,workerPeakMiB:+(workerPeak/2**20).toFixed(1),
          startMiB:+(before/2**20).toFixed(1),samples,value:res.value}));
        return res.value;
      }
      await wait(25);
    }
    throw Error('Benchmark timeout');
  }
  if(manager){
    // 合成文件走实际管理页 change 事件，包括全库列表刷新与首屏渲染。
    const result=await measure('manager',`(async()=>{
      const input=document.querySelector('#import-file'), dt=new DataTransfer();
      dt.items.add(new File([file],'bench.json'));
      input.files=dt.files;
      let last=performance.now(),maxGap=0;
      input.dispatchEvent(new Event('change'));
      do {
        await new Promise(resolve=>setTimeout(resolve,20));
        const now=performance.now();
        maxGap=Math.max(maxGap,now-last);
        last=now;
      }while(document.querySelector('#import-button').disabled);
      return {total:Number(document.querySelector('#total-count').textContent.replace(/[^0-9]/g,'')),
        rows:document.querySelectorAll('#works-body tr').length,maxGapMs:Math.round(maxGap)};
    })()`);
    assert.equal(result.total,n);
    assert.equal(result.rows,Math.min(n,100));
    await ev('document.querySelector(".row-detail-button").click()');
    for(let i=0;i<50 && !await ev('document.querySelector("#detail-body").textContent.includes("星河🌙")');i++)await wait(40);
    assert.ok(await ev('document.querySelector("#detail-body").textContent.includes("星河🌙")'));
  }else{
    assert.deepEqual(await measure('import','api.importFile(file)'),{added:n,duplicates:0,total:n});
    assert.equal(await measure('library','api.library().then(x=>x.length)'),n);
    assert.deepEqual(await measure('repeat','api.importFile(file)'),{added:0,duplicates:n,total:n});
  }
}finally{await b.close()}
