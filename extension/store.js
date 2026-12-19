import {fields,merge,validate,upgrade,decodedSnapshots} from './model.js';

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
  return JSON.stringify(BODY_FIELDS.map(name=>fieldValue(record,name)));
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

// 所有批次共享同一事务。异步回调中抛出的格式错误也保留原有本地化消息。
async function transaction(mode,action){
  const db=await open();
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('works',mode);
      let result, failure;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(failure||tx.error||Error('本地存储未能完成写入'));
      const guard=fn=>event=>{
        if(failure)return;
        try{fn(event)}
        catch(error){failure=error;tx.abort()}
      };
      guard(()=>action(tx.objectStore('works'),v=>{result=v},guard))();
    });
  } finally {db.close()}
}

export const BATCH=512;
// 按主键顺序分段读取。列表和 CSV 无须恢复历史快照，筛选导出仅展开命中作品。
function scan(project,ids){
  const selected=ids && new Set(ids);
  return transaction('readonly',(db,done,guard)=>{
    const result=[];
    function read(range){
      db.getAll(range,BATCH).onsuccess=guard(event=>{
        const rows=event.target.result;
        for(const entry of rows){
          if(!selected || selected.has(entry.id))result.push(project(entry));
        }
        if(rows.length===BATCH)read(IDBKeyRange.lowerBound(rows.at(-1).id,true));
        else done(result);
      });
    }
    read();
  });
}
function currentRow({row}){
  return Object.hasOwn(row,'collections')?row:{...row,collections:null};
}
function summary(entry){
  const compact=isCompact(entry);
  const history=compact?entry.observations:entry.snapshots;
  let hasDetail=false,checkedCollections=false;
  for(const s of history){
    if((compact?s.k:s.kind)!=='detail')continue;
    hasDetail=true;
    const legacy=compact ? s.l : s.legacy_schema || !Object.hasOwn(s.record,'collections');
    if(!legacy){
      checkedCollections=true;
      break;
    }
  }
  return {row:currentRow(entry),hasDetail,checkedCollections};
}
export const entries=ids=>scan(currentEntry,ids);
// 管理页只长期持有列表和筛选字段。详情、导出仍读完整记录。
function listSummary(entry){
  const info=summary(entry);
  const {work_id,source_url,title,authors,fandoms,rating,language,words,chapters_current,
    chapters_total,completed,published_date,updated_date,completed_date,collections}=info.row;
  info.row={work_id,source_url,title,authors,fandoms,rating,language,words,chapters_current,
    chapters_total,completed,published_date,updated_date,completed_date,collections};
  return info;
}
export const library=({compact=false}={})=>scan(compact?listSummary:summary);
export const readWork=id=>transaction('readonly',(db,done,guard)=>{
  db.get(id).onsuccess=guard(event=>{
    const entry=event.target.result;
    done(entry?currentRow(entry):null);
  });
});
export const listWorks=ids=>scan(currentRow,ids);
export const countWorks=()=>transaction('readonly',(db,done)=>{db.count().onsuccess=e=>done(e.target.result)});
export const removeWork=id=>transaction('readwrite',db=>db.delete(id));
export const clearWorks=()=>transaction('readwrite',db=>db.clear());

// 高频路径：新作品只有一个快照时，不需要重放历史、做冲突比较或构建去重索引。
function newEntry(id,item){
  const record=item.record;
  const observation={k:item.kind,t:item.captured_at,x:record.extracted_at,h:textHash(bodyText(record)),d:{}};
  if(Object.hasOwn(item,'legacy_schema'))observation.l=item.legacy_schema;
  const selected={};
  for(const key of fields){
    if(record[key]===null)continue;
    selected[key]=0;
    if(key!=='extracted_at')observation.d[key]=record[key];
  }
  return {id,format:2,observations:[observation],row:record,selected,conflicts:[]};
}

function combinedEntry(id,previous,incoming){
  if(!previous && incoming.length===1)return newEntry(id,incoming[0]);
  const compact=isCompact(previous);
  // 单快照条目重导时直接比较完整字段，省掉历史重放与临时索引。
  // 不依赖哈希命中，旧记录缺 collections 时仍走迁移逻辑。
  if(compact && previous.observations.length===1 && incoming.length===1 &&
     Object.hasOwn(previous.row,'collections')){
    const old=previous.observations[0], item=incoming[0];
    if(old.k===item.kind && old.l===item.legacy_schema &&
       (old.t===item.captured_at || instant(old.t)===instant(item.captured_at)) &&
       (old.x===item.record.extracted_at || instant(old.x)===instant(item.record.extracted_at)) &&
       bodyMatches(previous.row,item.record))return null;
  }
  const observations=!previous ? [] : compact ? previous.observations :
    encodeSnapshots(previous.snapshots.map(upgrade));
  const originalSize=observations.length;
  const body=replayBody(observations);
  const keys=new Map();
  function index(key,i){
    if(!keys.has(key))keys.set(key,[]);
    keys.get(key).push(i);
  }
  for(const [i,o] of observations.entries()){
    index(equivalenceKey(o.k,o.l,o.t,o.x,o.h),i);
  }
  for(const item of incoming){
    const record=item.record;
    const hash=textHash(bodyText(record));
    const key=equivalenceKey(item.kind,item.legacy_schema,item.captured_at,record.extracted_at,hash);
    const duplicate=keys.get(key)?.some(i=>bodyMatches(
      i===observations.length-1?body:bodyAt(observations,i),record));
    if(duplicate)continue;
    index(key,observations.length);
    observations.push(observationOf(item,body,hash));
  }
  if(compact && observations.length===originalSize && Object.hasOwn(previous.row,'collections'))return null;
  return {id,format:2,observations,...merge(expandObservations(observations))};
}

function writeSnapshots(iterator,size){
  function* batches(){
    for(;;){
      const items=[];
      while(items.length<BATCH){
        const next=iterator.next();
        if(next.done)break;
        items.push(next.value);
      }
      if(!items.length)return;
      yield items;
    }
  }
  return writeBatches(batches(),size);
}

// 每次只消费一个批次。大文件的批次还受字节预算限制。
export function writeBatches(batches,size){
  return transaction('readwrite',(db,done,guard)=>{
    let added=0, processed=0, initial=0, known;
    function batch(){
      const groups=new Map();
      const next=batches.next();
      if(next.done){
        done({added,duplicates:processed-added,total:initial+added});
        return;
      }
      for(const item of next.value){
        const id=item.record.work_id;
        if(!groups.has(id))groups.set(id,[]);
        groups.get(id).push(item);
        processed++;
      }
      if(!groups.size)throw Error('请检查 AO3 Exchange 版本及数据格式');
      // 只有纯新增批次才能在半途准备下一批，此时整批 put 已经排队。
      // 混合批次必须等到最后一个请求，避免下一批读到尚未合并的旧快照。
      let last, midway, remaining=Math.ceil(groups.size/2);
      // 一个事务内的 get 回调按提交顺序执行。整批复用一个处理器并及时释放记录。
      const pending=[];
      let cursor=0;
      const consume=guard(event=>{
        const previous=event.target.result;
        const id=pending[cursor++];
        if(!previous)added++;
        const entry=combinedEntry(id,previous,groups.get(id));
        groups.delete(id);
        if(entry)db.put(entry);
      });
      for(const [id,items] of groups){
        if(known && !known.has(id)){
          known.add(id);
          added++;
          last=db.put(combinedEntry(id,null,items));
          if(--remaining===0)midway=last;
        }else{
          pending.push(id);
          last=db.get(id);
          last.onsuccess=consume;
        }
      }
      const ready=pending.length?last:midway;
      ready.addEventListener('success',guard(batch));
    }
    db.count().onsuccess=guard(event=>{
      initial=event.target.result;
      if(!initial)known=new Set();
      // 大批量追加时仅预取主键。小文件不为查重扫描整个库。
      if(initial && size>=BATCH && initial!==size && initial<=size*2){
        db.getAllKeys().onsuccess=guard(e=>{known=new Set(e.target.result);batch()});
      }else batch();
    });
  });
}
// save 对调用方的输入保留独立副本；文件路径只校验一次，消费私有解析结果。
export function save(items){
  return writeSnapshots(items.map(validate).values(),items.length);
}
export function importParsed(payload){
  return writeSnapshots(decodedSnapshots(payload,true),
    Array.isArray(payload)?payload.length:payload?.snapshots?.length);
}
