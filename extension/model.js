// 与 Python 的 schema.Metadata 顺序相同。导入只接收白名单，不保存未知字段。
export const fields = ('work_id source_url title authors fandoms rating archive_warnings categories relationships characters additional_tags language published_date updated_date completed_date words chapters_current chapters_total completed series summary kudos hits bookmarks comments extracted_at collections').split(' ');
const lists = new Set('authors fandoms archive_warnings categories relationships characters additional_tags series collections'.split(' '));
const metrics = new Set(['hits','kudos','comments','bookmarks']);
const progress = new Set(['words','updated_date','chapters_current','chapters_total','completed']);
const rank = {detail:3,download:3,epub:2,fandom:1,search:1,import:0};
const text = v => v.normalize('NFC').replace(/\s+/gu,' ').trim();
function check(condition) {
  if (!condition) throw Error('请检查 AO3 Exchange 版本及数据格式');
}
function instant(v) {
  check(typeof v==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(Z|\+00:00)$/.test(v));
  const parsed=new Date(v);
  check(Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0,19)===v.slice(0,19));
  return v;
}
export function validate(item) {
  return normalize(item,false);
}
function normalize(item,consume) {
  const legacy = item?.legacy_schema === '1.0' && item.kind === 'detail' && item.record?.collections === null;
  check(item && Object.keys(item).length===(legacy?4:3) && typeof item.kind==='string' && Object.hasOwn(rank,item.kind));
  const r=item.record;
  check(r && Object.keys(r).length===fields.length && fields.every(k=>Object.hasOwn(r,k)));
  check(typeof r.work_id==='string' && /^[1-9]\d*$/.test(r.work_id) &&
    r.source_url==='https://archiveofourown.org/works/'+r.work_id);
  instant(r.extracted_at);
  // 仅允许导入器复用其私有解析结果，公开 validate/decode 不修改调用方数据。
  const record=consume?r:{};
  for(const key of fields) {
    let v=r[key];
    if(v!==null) {
      if(lists.has(key)) {
        check(Array.isArray(v) && v.length);
        v=v.map(x=>{check(typeof x==='string');return text(x)});
        check(v.every(Boolean));
        if(v.length===2 && v[0]===v[1])v.pop();
        else if(v.length>2)v=[...new Set(v)];
      } else if(metrics.has(key)||['words','chapters_current','chapters_total'].includes(key)) {
        check(Number.isSafeInteger(v) && v>=0);
      } else if(key==='completed') check(typeof v==='boolean');
      else {
        check(typeof v==='string');
        v=text(v);
        check(v);
        if(key.endsWith('_date')) instant(v+'T00:00:00Z');
      }
    }
    record[key]=v;
  }
  const captured_at=item.captured_at===r.extracted_at?r.extracted_at:instant(item.captured_at);
  const snapshot = {kind:item.kind,captured_at,record};
  if (legacy) snapshot.legacy_schema = '1.0';
  return snapshot;
}
export const exchangeVersion = '1.1';

// 兼容 1.0 快照及旧数据库。只补缺失的 collections，不替换已有值。
export function upgrade(item) {
  const r = item?.record;
  if (r && !Object.hasOwn(r, 'collections')) {
    const snapshot = {...item, record:{...r, collections:null}};
    if (item.kind === 'detail') snapshot.legacy_schema = '1.0';
    return snapshot;
  }
  return item;
}

// 普通 decode 不改变调用方的数据。文件导入独占 JSON.parse 的结果，可以逐项释放引用。
export function* decodedSnapshots(payload, consume=false) {
  const plain=Array.isArray(payload);
  const items=plain ? payload : payload?.snapshots;
  check(plain || (['1.0',exchangeVersion].includes(payload?.schema_version) && Array.isArray(items)));
  const legacy=plain || payload.schema_version==='1.0';
  for(let i=0;i<items.length;i++){
    const value=items[i];
    const item=plain ? {kind:'import',captured_at:value?.extracted_at,record:value} : value;
    const valid=normalize(legacy ? upgrade(item) : item,consume);
    if(consume) items[i]=null;
    yield valid;
  }
}
export function decode(payload) {
  return Array.from(decodedSnapshots(payload));
}
// 每个快照只计算一次优先级，字段间共享，维持原有来源和时间比较顺序。
function scores(s) {
  const r=s.record, time=Date.parse(s.captured_at), trust=rank[s.kind];
  const standard=[trust, -['title','authors','published_date'].filter(k=>!r[k]).length,
    fields.filter(k=>r[k]!=null).length, time];
  return {standard,progress:[[r.updated_date||'',r.completed_date||''].sort()[1],...standard],
    metric:[time,Number(s.kind==='detail'),trust],extracted:[Date.parse(r.extracted_at)]};
}
function higher(a,b) {
  const i=a.findIndex((x,j)=>x!==b[j]);
  return i>=0 && a[i]>b[i];
}
export function merge(snapshots) {
  const row={}, selected={}, conflicts=[];
  if(snapshots.length===1){
    const r=snapshots[0].record;
    for(const key of fields){
      row[key]=r[key]??null;
      if(row[key]!==null)selected[key]=0;
    }
    return {row,selected,conflicts};
  }
  const priorities=snapshots.map(scores);
  for(const key of fields) {
    let group='standard';
    if(key==='extracted_at')group='extracted';
    else if(metrics.has(key))group='metric';
    else if(progress.has(key))group='progress';
    let best=null;
    row[key]=null;
    snapshots.forEach((s,i)=>{
      const value=s.record[key];
      if(value==null)return;
      const priority=priorities[i][group];
      if(best && key!=='extracted_at' && row[key]!==value && !conflicts.includes(key)
          && JSON.stringify(row[key])!==JSON.stringify(value)) conflicts.push(key);
      if(!best || higher(priority,best)){
        best=priority;
        row[key]=value;
        selected[key]=i;
      }
    });
  }
  return {row,selected,conflicts};
}
export function csv(rows) {
  function cell(value) {
    let v=value===null?'':Array.isArray(value)?JSON.stringify(value):
      typeof value==='boolean'?(value?'True':'False'):String(value);
    if(/^[=+@\-\t\r]/.test(v)) v="'"+v;
    return /[",\r\n]/.test(v)?'"'+v.replaceAll('"','""')+'"':v;
  }
  return '\uFEFF'+[fields.join(','),...rows.map(row=>fields.map(k=>cell(row[k])).join(','))].join('\r\n')+'\r\n';
}
