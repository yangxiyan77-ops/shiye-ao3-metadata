import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fields,validate,merge,decode,csv} from '../extension/model.js';
import {allowed,workUrl,importFile} from '../extension/api.js';
import {snapshotKey} from '../extension/store.js';
import {translate} from '../extension/i18n.js';
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const [s]=decode(read('shared/example.json'));
test('legacy snapshots and arrays upgrade without losing timestamps or accepting extra fields',()=>{
  const record={...s.record};
  delete record.collections;
  const old={...s,record};
  assert.deepEqual(decode({schema_version:'1.0',snapshots:[old]}),[s]);
  assert.deepEqual(decode([record])[0].record,s.record);
  assert.ok(!Object.hasOwn(record,'collections'));
  assert.throws(()=>decode({schema_version:'1.1',snapshots:[old]}));
  assert.throws(()=>decode([{...record,body:'ignore'}]));
  for(const collections of [[],[true],[' '],'title']) assert.throws(()=>decode([{...record,collections}]));
  assert.equal(workUrl(record),s.record.source_url);
  assert.equal(workUrl({...record,source_url:'javascript:alert(1)'}),null);
  const [legacy]=decode({schema_version:'1.0',snapshots:[{...old,kind:'detail'}]});
  assert.equal(legacy.legacy_schema,'1.0');
  assert.deepEqual(validate(legacy),legacy);
  assert.throws(()=>validate({...legacy,legacy_schema:'bogus'}));
});
test('a later list preserves detail fields and independently updates metrics',()=>{
  const detail=validate({...s,kind:'detail',record:{...s.record,collections:['A, B','星','星'],
    series:['Other'],published_date:'2025-01-01',completed_date:'2025-03-05',completed:true,hits:12}});
  const latest={...s,captured_at:'2025-04-01T00:00:00Z',record:{...s.record,hits:3}};
  const {row,selected,conflicts}=merge([s,detail,latest]);
  assert.deepEqual(row.collections,['A, B','星']);
  assert.deepEqual(row.series,['Other']);
  assert.equal(row.hits,3);
  assert.equal(selected.hits,2);
  assert.ok(conflicts.includes('hits'));
  for(const field of ['published_date','completed_date','collections'])assert.equal(selected[field],1);
  assert.match(csv([row]),/\[""A, B"",""星""\]/);
});
test('exchanges',()=>{
  assert.throws(()=>decode({schema_version:'2',snapshots:[]}));
  for(const change of [{words:false},{body:'bad'},{work_id:101},{authors:'A'},{completed:0}]){
    assert.throws(()=>validate({...s,record:{...s.record,...change}}));
  }
  const newer={...s,captured_at:'2026-01-02T00:00:00Z',record:{...s.record,hits:10,authors:null}};
  const m=merge([newer,s]);
  assert.equal(m.row.hits,10);
  assert.deepEqual(m.row.authors,['A','乙']);
  assert.deepEqual(m.conflicts,['hits']);
  assert.match(csv([s.record]),/双星/);
});
test('csv export follows the Python 27-column contract',()=>{
  const out=csv([s.record]);
  assert.ok(out.startsWith('\uFEFF'));
  assert.ok(out.endsWith('\r\n'));
  const [header,row]=out.slice(1).split('\r\n');
  assert.equal(header,fields.join(','));
  assert.equal(header.split(',').length,27);
  assert.match(row,/双星/);
  const rows=csv([{...s.record,title:'=1+1'},{...s.record,title:'a, "b"'}]).slice(1).split('\r\n');
  assert.ok(rows[1].includes(",'=1+1,"));
  assert.ok(rows[2].includes(',"a, ""b""",'));
});
test('only active tab, scripting and supported routes',()=>{
  const m=read('extension/manifest.json');
  assert.equal(m.manifest_version,3);
  assert.deepEqual(m.permissions.sort(),['activeTab','scripting']);
  for(const k of ['host_permissions','content_scripts','background'])assert.ok(!m[k]);
  assert.ok(allowed('https://archiveofourown.org/tags/Example/works?page=2'));
  for(const url of ['https://example.org/works/1','https://archiveofourown.org/users/x','file:///local','https://archiveofourown.org/works/1/edit'])assert.ok(!allowed(url));
});
test('snapshot equivalence normalizes UTC timestamps and field order only',()=>{
  const base=validate({...s,kind:'detail',captured_at:'2025-03-04T05:06:07.123Z',
    record:{...s.record,extracted_at:'2025-03-04T05:06:07.123Z'}});
  const equivalent={record:Object.fromEntries(Object.entries({
    ...base.record,extracted_at:'2025-03-04T05:06:07.123+00:00'}).reverse()),
    captured_at:'2025-03-04T05:06:07.123+00:00',kind:base.kind};
  assert.equal(snapshotKey(base),snapshotKey(equivalent));
  const original=structuredClone(base);
  assert.notEqual(snapshotKey(base),snapshotKey({...equivalent,captured_at:'2025-03-04T05:06:07.124+00:00'}));
  assert.notEqual(snapshotKey(base),snapshotKey({...equivalent,kind:'fandom'}));
  assert.notEqual(snapshotKey(base),snapshotKey({...equivalent,record:{...equivalent.record,extracted_at:'2025-03-04T05:06:07.124+00:00'}}));
  assert.notEqual(snapshotKey(base),snapshotKey({...equivalent,record:{...equivalent.record,hits:1}}));
  assert.notEqual(snapshotKey(base),snapshotKey({...equivalent,record:{...equivalent.record,title:null}}));
  assert.notEqual(snapshotKey(base),snapshotKey({...equivalent,legacy_schema:'1.0'}));
  assert.deepEqual(base,original);
  const nulls={...base,record:{...base.record,title:null,summary:null,authors:null}};
  assert.equal(snapshotKey(nulls),snapshotKey(JSON.parse(JSON.stringify(nulls))));
  assert.notEqual(snapshotKey(nulls),snapshotKey({...nulls,record:{...nulls.record,title:'x'}}));
  assert.notEqual(snapshotKey(nulls),snapshotKey({...nulls,record:{...nulls.record,authors:['x']}}));
});
test('corrupt JSON maps to a localizable message without engine or input text',async()=>{
  const secret='{"raw-input-token":';
  await assert.rejects(importFile(new Blob([secret])),error=>{
    assert.equal(error.message,'文件不是有效的 JSON');
    assert.doesNotMatch(error.message,/raw-input-token|Expected|position|JSON at|line \d/i);
    return true;
  });
  assert.equal(translate('文件不是有效的 JSON','en'),'The file is not valid JSON.');
  for(const code of ['en','fr','de','es','ru']){
    const text=translate('文件不是有效的 JSON',code);
    assert.ok(text.trim());
    assert.notEqual(text,'文件不是有效的 JSON');
    assert.doesNotMatch(text,/\p{Script=Han}/u);
  }
});

test('decode leaves the supplied Exchange object untouched and merge tracks all present fields',()=>{
  const payload=read('shared/example.json');
  const copy=structuredClone(payload);
  const [one]=decode(payload);
  assert.deepEqual(payload,copy);
  const result=merge([one]);
  assert.deepEqual(result.row,one.record);
  assert.deepEqual(Object.keys(result.selected),fields.filter(k=>one.record[k]!==null));
  assert.deepEqual(result.conflicts,[]);
});

import {indexBackup} from '../extension/import-worker.js';

function scanBackup(json,chunk=17){
  const bytes=new TextEncoder().encode(json);
  const reads=[];
  const {batches}=indexBackup((a,b)=>{
    reads.push(b-a);
    return bytes.subarray(a,b);
  },bytes.length,chunk);
  return {rows:Array.from(batches,items=>Array.from(items)),reads};
}

test('file normalization keeps public inputs intact and rejects invalid dates',()=>{
  const raw={...s,record:{...s.record,authors:['A',' A '],additional_tags:['B','B','A']}};
  const copy=structuredClone(raw);
  const expected=validate(raw);
  assert.deepEqual(raw,copy);
  assert.deepEqual(expected.record.authors,['A']);
  assert.deepEqual(expected.record.additional_tags,['B','A']);
  const payload={schema_version:'1.1',snapshots:[raw]};
  assert.deepEqual(scanBackup(JSON.stringify(payload)).rows.flat(),[expected]);
  const bad='2025-02-29T12:00:00Z';
  assert.throws(()=>validate({...raw,captured_at:bad,record:{...raw.record,extracted_at:bad}}));
});

test('large backup scanner preserves UTF-8, escapes, BOM, reversed keys and nested values',()=>{
  const item={...s,record:{...s.record,summary:'🌙 "a\\b", [ ] }',collections:['青,茶','A "B"']}};
  const payload={other:[1,2],snapshots:[item,s],schema_version:'1.1',extras:{a:[]}};
  const json='\uFEFF \n'+JSON.stringify(payload,null,2).replace('"snapshots"','"snap\\u0073hots"');
  for(const step of [1,2,7,97,512]){
    assert.deepEqual(scanBackup(json,step).rows.flat(),decode(payload));
  }
});

test('large backup scanner supports plain arrays, legacy records, and validated empty backups',()=>{
  const record={...s.record};
  delete record.collections;
  for(const payload of [[],[record,s.record],{schema_version:'1.0',snapshots:[{...s,record}]},
    {schema_version:'1.1',snapshots:[]}]){
    assert.deepEqual(scanBackup(JSON.stringify(payload)).rows.flat(),decode(payload));
  }
  assert.throws(()=>scanBackup('{"schema_version":"9","snapshots":[]}'));
});

test('large backup boundaries cap rows and bytes without reading the whole file',()=>{
  const payload={schema_version:'1.1',snapshots:Array(1025).fill(s)};
  const {rows}=scanBackup(JSON.stringify(payload),65536);
  assert.deepEqual(rows.map(batch=>batch.length),[512,512,1]);
  const big={...s.record,summary:'字'.repeat(35000)};
  const json=JSON.stringify(Array(25).fill(big));
  const split=scanBackup(json,512*1024);
  assert.equal(split.rows.flat().length,25);
  assert.ok(split.rows.every(batch=>batch.length<=5));
  assert.ok(Math.max(...split.reads)<640*1024);
});

test('malformed JSON, late bad records, ambiguous arrays and batch-edge trailing commas fail',()=>{
  const body=JSON.stringify(Array(512).fill(s)).slice(1,-1);
  const wrap=list=>'{"schema_version":"1.1","snapshots":['+list+']}';
  for(const raw of [wrap(body+','),wrap(body+',,{}'),wrap(body+',{}'),wrap(body)+'x',
    wrap(body).slice(0,-2),'{"schema_version":"1.1","snapshots":[],"snapshots":[]}',
    '[,]', '[{}{}]', '{"snapshots":["unterminated]}']){
    assert.throws(()=>scanBackup(raw,32768));
  }
});
