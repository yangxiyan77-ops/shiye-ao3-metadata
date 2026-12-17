import './dom.js';
import {runDomTests} from './dom-tests.js';
import * as api from './api.js';
import {fields} from './model.js';
const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
async function view(path){
  const frame=document.createElement('iframe');
  frame.src=path+'.html';
  const ready=new Promise(resolve=>{frame.onload=resolve});
  document.body.append(frame);
  await ready;
  return frame;
}
const pause=()=>new Promise(r=>setTimeout(r,200));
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
  await browser.tabs.create({url:'about:blank#PASS'});
}catch(e){await browser.tabs.create({url:'about:blank#'+encodeURIComponent(e.message)})}
