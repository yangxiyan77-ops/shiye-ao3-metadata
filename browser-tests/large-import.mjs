// Run in a disposable extension profile with an empty library.
export async function largeImport(api,sample){
  const summary='星🌙, ] } [ " \\ '.repeat(120);
  const snapshots=Array.from({length:1050},(_,i)=>({...sample,record:{
    ...sample.record,summary,work_id:String(i+1),source_url:'https://archiveofourown.org/works/'+(i+1)
  }}));
  const blob=items=>new File(['\uFEFF',JSON.stringify({snapshots:items,schema_version:'1.1'})],'test.json');
  const file=blob([...snapshots,snapshots[0]]);
  if(file.size<2**21)throw Error('fixture too small');
  const results=await Promise.all([api.importFile(file),api.importFile(file)]);
  if(results[0].added+results[1].added!==1050 || results.some(r=>r.added+r.duplicates!==1051 || r.total!==1050))
    throw Error('concurrent large import');
  const [first]=await api.backup(['1']);
  if(first.snapshots.length!==1 || first.snapshots[0].record.summary!==summary.trim())
    throw Error('backup mismatch');
  await api.clearWorks();
  let rejected=false;
  try{await api.importFile(blob([...snapshots,{}]))}catch(e){
    rejected=e.message==='请检查 AO3 Exchange 版本及数据格式';
  }
  if(!rejected || await api.countWorks()!==0)throw Error('large import rollback');
  return true;
}
