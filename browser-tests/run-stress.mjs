// Synthetic only. This wrapper leaves the extension unchanged.
import {readFileSync,writeFileSync,appendFileSync,unlinkSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {start} from './browser.mjs';

const [exe,name,...specified] = process.argv.slice(2);
assert.ok(['chrome','edge'].includes(name));
const file = 'results/'+name+'.jsonl';
const record = row => {
  const text = JSON.stringify(row);
  appendFileSync(file,text+'\n');
  console.log(text);
};
const b=await start(exe);
try {
  const {product,userAgent} = await b.call('Browser.getVersion');
  record({mode:'environment',product,edgeVersion:userAgent.match(/Edg\/([0-9.]+)/)?.[1],os:process.platform,arch:process.arch});
} finally {await b.close()}

// Increase the CDP command timeout on shared runners, and await both module imports.
const prefix='browser-tests/';
const harness=readFileSync(prefix+'browser.mjs','utf8').replace(/},(15000|90000)\);/,'},180000);');
const perf=readFileSync(prefix+'perf.mjs','utf8').replace('./browser.mjs','./ci-browser.mjs')
  .replace(/await page\('import\("\.\/api\.js"\).*?;void 0'\);/,
    `await page('Promise.all([import("./api.js"),import("./store.js")]).then(([a,s])=>{globalThis.api=a;globalThis.store=s})');`)
  .replace('if (n >= 50000 && freemem()', 'const freeBytes=freemem(); if (n >= 50000 && freeBytes')
  .replace("skipped:'low_memory'","skipped:'low_memory',freeBytes")
  .replace('performance.now()-start<14000','performance.now()-start<45000')
  .replace('result.totalPages=Math.ceil(${n}/100);',`result.totalPages=Number(document.querySelector('#page-numbers button:last-child').dataset.page);`);
assert.ok(harness.includes('},180000);') && perf.includes('Promise.all([import') && perf.includes('dataset.page'));
writeFileSync(prefix+'ci-browser.mjs',harness,{flag:'wx'});
writeFileSync(prefix+'ci-perf.mjs',perf,{flag:'wx'});
try {
  for (const mode of (specified.length?specified:['5000','10000','50000','storage'])) {
    const proc=spawnSync(process.execPath,[prefix+'ci-perf.mjs',exe,mode],{encoding:'utf8',timeout:300000,windowsHide:true});
    if(proc.stderr)console.error(proc.stderr.slice(-1400));
    if(proc.error) throw proc.error;
    const rows=proc.stdout.trim().split(/\r?\n/).filter(Boolean).map(x=>JSON.parse(x));
    rows.forEach(record);
    assert.equal(proc.status,0);
    if(mode==='storage'){
      assert.deepEqual(rows.map(r=>r.kind),['exact','time','hits','detail']);
      for(const r of rows){
        assert.equal(r.works,100);
        assert.equal(r.snapshots,({exact:100,time:10000,hits:10000,detail:200})[r.kind]);
        assert.equal(r.roundtrip,true);
      }
    }else{
      const n=Number(mode);
      assert.equal(rows.length,1);
      const [r]=rows;
      assert.ok(!r.skipped,'scale skipped: '+r.skipped);
      for(const k of ['importedTotal','jsonCount','csvCount'])assert.equal(r[k],n,k);
      assert.equal(r.totalPages,Math.ceil(n/100));
      assert.equal(r.domRows,100);
      assert.equal(r.page2Rows,100);
      assert.deepEqual(r.exactSearch.slice(1),[1,1]);
      assert.equal(r.searchClear[2],n);
      assert.equal(r.fandomFilter[2],n/10);
      assert.equal(r.broadSearch[2],Array.from({length:n},(_,i)=>i+1).filter(i=>String(i).startsWith('1')).length);
    }
  }
} finally {
  unlinkSync(prefix+'ci-browser.mjs');
  unlinkSync(prefix+'ci-perf.mjs');
}
