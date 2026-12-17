import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fields,validate,merge,decode,csv} from '../extension/model.js';
import {allowed,workUrl} from '../extension/api.js';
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
