import {fields,merge,validate,upgrade} from './model.js';

const BODY_FIELDS = fields.filter(name => name !== 'extracted_at');

function instant(value){
  const ms=Date.parse(value);
  return Number.isFinite(ms)?ms:value;
}
function canonical(value,key=''){
  if(Array.isArray(value))return value.map(item=>canonical(item));
  if(value&&typeof value==='object'){
    const result={};
    for(const name of Object.keys(value).sort())result[name]=canonical(value[name],name);
    return result;
  }
  return (key==='captured_at'||key==='extracted_at')&&typeof value==='string'?instant(value):value;
}
// 等价键只忽略字段顺序与 UTC 时间写法（精确到毫秒），不修改已存快照或证据。
export function snapshotKey(snapshot){
  return JSON.stringify(canonical(snapshot));
}

function sameValue(a,b){
  if(a===b)return true;
  if(Array.isArray(a)&&Array.isArray(b)){
    return a.length===b.length&&a.every((value,index)=>value===b[index]);
  }
  return false;
}
function fieldValue(record,name){
  const value=record[name];
  return value===undefined?null:value;
}
function bodyText(record){
  let text='[';
  for(let i=0;i<BODY_FIELDS.length;i++){
    if(i)text+=',';
    text+=JSON.stringify(fieldValue(record,BODY_FIELDS[i]));
  }
  return text+']';
}
function textHash(text){
  let h1=0x811c9dc5,h2=0x9e3779b1;
  for(let i=0;i<text.length;i++){
    const code=text.charCodeAt(i);
    h1=Math.imul(h1^code,0x01000193);
    h2=Math.imul(h2^code,0x85ebca6b);
  }
  return (h1>>>0).toString(16).padStart(8,'0')+(h2>>>0).toString(16).padStart(8,'0');
}
function blankBody(){
  const body={};
  for(const name of BODY_FIELDS)body[name]=null;
  return body;
}
function applyDelta(body,delta){
  if(!delta)return;
  for(const name of Object.keys(delta))body[name]=delta[name];
}
function deltaFrom(body,record){
  const delta={};
  for(const name of BODY_FIELDS){
    const value=fieldValue(record,name);
    if(!sameValue(body[name],value))delta[name]=value;
  }
  return delta;
}
function updateBody(body,record){
  for(const name of BODY_FIELDS)body[name]=fieldValue(record,name);
}
function observationOf(item,body,hash){
  const observation={k:item.kind,t:item.captured_at,x:item.record.extracted_at,h:hash};
  if(Object.hasOwn(item,'legacy_schema'))observation.l=item.legacy_schema;
  const delta=deltaFrom(body,item.record);
  if(Object.keys(delta).length)observation.d=delta;
  updateBody(body,item.record);
  return observation;
}
function replayBody(observations){
  const body=blankBody();
  for(const observation of observations)applyDelta(body,observation.d);
  return body;
}
function bodyAt(observations,index){
  const body=blankBody();
  for(let i=0;i<=index;i++)applyDelta(body,observations[i].d);
  return body;
}
function bodyMatches(body,record){
  for(const name of BODY_FIELDS){
    if(!sameValue(body[name],fieldValue(record,name)))return false;
  }
  return true;
}
function encodeSnapshots(snapshots){
  const observations=[];
  const body=blankBody();
  for(const snapshot of snapshots){
    const hash=textHash(bodyText(snapshot.record));
    observations.push(observationOf(snapshot,body,hash));
  }
  return observations;
}
function expandObservations(observations){
  const snapshots=[];
  const body=blankBody();
  for(const observation of observations){
    applyDelta(body,observation.d);
    const record={};
    for(const name of fields){
      if(name==='extracted_at')record[name]=observation.x;
      else{
        const value=body[name];
        record[name]=Array.isArray(value)?value.slice():value;
      }
    }
    const snapshot={kind:observation.k,captured_at:observation.t,record};
    if(Object.hasOwn(observation,'l'))snapshot.legacy_schema=observation.l;
    snapshots.push(snapshot);
  }
  return snapshots;
}
function equivalenceKey(kind,legacy,captured,extracted,hash){
  return [kind,legacy===undefined?'':legacy,instant(captured),instant(extracted),hash].join('\u0001');
}
function isCompact(entry){
  return Boolean(entry)&&entry.format===2&&Array.isArray(entry.observations);
}
function expandEntry(entry){
  return {id:entry.id,snapshots:expandObservations(entry.observations),
    row:entry.row,selected:entry.selected,conflicts:entry.conflicts};
}
function currentEntry(entry){
  if(isCompact(entry))return expandEntry(entry);
  const snapshots=entry.snapshots.map(upgrade);
  if(Object.hasOwn(entry.row,'collections')&&snapshots.every((snapshot,index)=>snapshot===entry.snapshots[index])){
    return entry;
  }
  return {...entry,
    row:Object.hasOwn(entry.row,'collections')?entry.row:{...entry.row,collections:null},
    snapshots};
}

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
        let observations=[];
        let migrate=false;
        if(previous){
          if(isCompact(previous)){
            observations=previous.observations.slice();
            migrate=!Object.hasOwn(previous.row,'collections');
          }else{
            observations=encodeSnapshots(previous.snapshots.map(upgrade));
            migrate=true;
          }
        }
        const body=replayBody(observations);
        const keys=new Map();
        for(let i=0;i<observations.length;i++){
          const observation=observations[i];
          const key=equivalenceKey(observation.k,observation.l,observation.t,observation.x,observation.h);
          if(!keys.has(key))keys.set(key,[]);
          keys.get(key).push(i);
        }
        let changed=0;
        for(const item of incoming){
          const record=item.record;
          const hash=textHash(bodyText(record));
          const key=equivalenceKey(item.kind,item.legacy_schema,item.captured_at,record.extracted_at,hash);
          const candidates=keys.get(key);
          let duplicate=false;
          if(candidates){
            for(const index of candidates){
              if(bodyMatches(bodyAt(observations,index),record)){duplicate=true;break;}
            }
          }
          if(duplicate)continue;
          observations.push(observationOf(item,body,hash));
          const index=observations.length-1;
          if(candidates)candidates.push(index);
          else keys.set(key,[index]);
          changed++;
        }
        if(previous&&changed===0&&!migrate){
          done({added,duplicates:items.length-added,total:total.result+added});
          return;
        }
        const snapshots=expandObservations(observations);
        db.put({id,format:2,observations,...merge(snapshots)});
        done({added,duplicates:items.length-added,total:total.result+added});
      };
    }
    total.onsuccess=()=>done({added:0,duplicates:0,total:total.result});
  });
}
