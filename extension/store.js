import {merge,validate,upgrade} from './model.js';

function open() {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('ao3-metadata',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('works',{keyPath:'id'});
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>resolve(req.result);
  });
}

// 读、合并和写入在同一个事务中完成，避免弹窗与管理页同时操作造成丢失。
async function transaction(mode,action){
  const db=await open();
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('works',mode);
      let result;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(tx.error||Error('本地存储未能完成写入'));
      action(tx.objectStore('works'),v=>{result=v});
    });
  } finally {db.close()}
}
// 按需升级读取副本。首次再次采集该作品时才在原写事务内保存新版快照。
function currentEntry(entry){
  if (Object.hasOwn(entry.row,'collections')) return entry;
  return {...entry, row:{...entry.row,collections:null}, snapshots:entry.snapshots.map(upgrade)};
}
export function entries(){
  return transaction('readonly',(db,done)=>{db.getAll().onsuccess=e=>done(e.target.result.map(currentEntry))});
}
export const removeWork=id=>transaction('readwrite',db=>db.delete(id));
export const clearWorks=()=>transaction('readwrite',db=>db.clear());
export function save(items){
  const groups=new Map();
  for(const item of items.map(validate)){
    const id=item.record.work_id;
    if(!groups.has(id))groups.set(id,[]);
    groups.get(id).push(item);
  }
  return transaction('readwrite',(db,done)=>{
    let added=0;
    const total=db.count();
    for(const [id,incoming] of groups){
      db.get(id).onsuccess=e=>{
        const previous=e.target.result;
        if(!previous)added++;
        const snapshots=previous ? currentEntry(previous).snapshots : [];
        const keys=new Set(snapshots.map(x=>JSON.stringify(x)));
        for(const item of incoming){
          const key=JSON.stringify(item);
          if(!keys.has(key)){snapshots.push(item);keys.add(key)}
        }
        db.put({id,snapshots,...merge(snapshots)});
        done({added,duplicates:items.length-added,total:total.result+added});
      };
    }
    total.onsuccess=()=>done({added:0,duplicates:0,total:total.result});
  });
}
