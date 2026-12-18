import {decode,csv,validate,exchangeVersion} from './model.js';
import {entries,save} from './store.js';
import {clearWorks as clearStore} from './store.js';
export {removeWork} from './store.js';
export const listWorks=async()=>(await entries()).map(x=>x.row);
export function workUrl(record){
  if(!/^[1-9]\d*$/.test(record.work_id))return null;
  const url='https://archiveofourown.org/works/'+record.work_id;
  return record.source_url===url ? url : null;
}
export const library=async()=>(await entries()).map(({row,snapshots})=>({
  row, hasDetail:snapshots.some(s=>s.kind==='detail'),
  checkedCollections:snapshots.some(s=>s.kind==='detail' && !s.legacy_schema)
}));
// 失败卡片未必有可靠编号，不能把失败归到某一部作品。
const failureKey='shiye.lastParseFailures';
export async function clearWorks(){
  await clearStore();
  try { localStorage.removeItem(failureKey); } catch { /* 偏好存储不可用 */ }
}
export function lastFailures(){
  try { return localStorage.getItem(failureKey); } catch { return null; }
}
export function observeFailures(callback){
  window.addEventListener('storage',e=>{if(e.key===failureKey) callback()});
}
export async function importFile(file){
  let payload;
  try{
    payload=JSON.parse((await file.text()).replace(/^\uFEFF/,''));
  }catch(error){
    if(error&&error.name==='SyntaxError')throw Error('文件不是有效的 JSON');
    throw error;
  }
  return save(decode(payload));
}
export async function backup(ids){
  const chosen=ids && new Set(ids);
  return (await entries()).filter(e=>!chosen || chosen.has(e.id));
}
export async function exportWorks(format,ids){
  const all=await backup(ids);
  const json=format==='json';
  const data=json?JSON.stringify({schema_version:exchangeVersion,snapshots:all.flatMap(x=>x.snapshots)},null,2)
    :csv(all.map(x=>x.row));
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([data],{type:json?'application/json':'text/csv;charset=utf-8'}));
  a.download='ao3-'+Date.now()+(json?'.json':'.csv');
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
export function allowed(url){
  try{
    const u=new URL(url);
    return u.origin==='https://archiveofourown.org' &&
      /^\/(?:works(?:\/(?:search|[1-9]\d*(?:\/chapters\/[1-9]\d*)?))?|tags\/[^/]+\/works)\/?$/.test(u.pathname);
  }catch{return false}
}
// Firefox exposes Promise APIs under browser, Chromium under chrome.
const webext = globalThis.browser ?? globalThis.chrome;
export const openLibrary = () => webext.tabs.create({url:webext.runtime.getURL('manage.html')});

async function current(preview){
  const [tab]=await webext.tabs.query({active:true,currentWindow:true});
  const unsupported={kind:'unsupported',count:0,rows:[],failed:0};
  if(!allowed(tab?.url))return unsupported;
  const target={tabId:tab.id};
  await webext.scripting.executeScript({target,files:['dom.js']});
  const [frame]=await webext.scripting.executeScript({target,args:[preview,tab.url],
    func:(onlyCount,expected)=>{
      if(location.href!==expected || location.origin!=='https://archiveofourown.org')return null;
      return globalThis.ao3Parse(document,location.href,onlyCount);
    }});
  return frame?.result||unsupported;
}
export const inspectPage=()=>current(true);
export async function collectPage(){
  const p=await current(false);
  if(!['detail','fandom','search'].includes(p.kind)) throw Error('此页面不支持提取');
  const snapshots=[];
  let failed=p.failed||0;
  for(const record of p.rows){
    try{snapshots.push(validate({record,kind:p.kind,captured_at:record.extracted_at}))}
    catch{failed++}
  }
  try { localStorage.setItem(failureKey,String(failed)); } catch { /* 仍在弹窗汇报 */ }
  if(!snapshots.length)throw Error('未找到可用作品，请检查页面');
  return {...await save(snapshots),failed};
}
