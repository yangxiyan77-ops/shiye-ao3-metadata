// Run in a disposable extension profile with an empty library.
export async function largeImport(api,sample,doc){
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
  // 改动前一批末尾的记录，在纯新增与混合批次交界验证合并次序。
  const changed={...snapshots[511],kind:'detail',record:{...snapshots[511].record,hits:712}};
  const later={...changed,record:{...changed.record,hits:713},captured_at:'2099-01-01T00:00:00Z'};
  await api.clearWorks();
  const mixed=await api.importFile(blob([...snapshots.slice(0,512),changed,...snapshots.slice(512),later]));
  const [stored]=await api.backup(['512']);
  if(mixed.added!==1050 || mixed.duplicates!==2 || stored.snapshots.length!==3 ||
      stored.row.hits!==713)throw Error('new and mixed batch ordering');
  const slim=await api.library({compact:true});
  if(slim.length!==1050 || slim.some(e=>'summary' in e.row))throw Error('list projection');
  if((await api.readWork('1')).summary!==summary.trim())throw Error('read single detail');
  const wait=async fn=>{
    for(let i=0;i<150;i++){
      if(fn())return;
      await new Promise(resolve=>setTimeout(resolve,20));
    }
    throw Error('manager detail timeout');
  };
  doc.querySelector('#refresh').click();
  await wait(()=>!doc.querySelector('#refresh').disabled && doc.querySelector('.row-detail-button'));
  for(const button of ['.row-detail-button','.title-button']){
    doc.querySelector(button).click();
    await wait(()=>!doc.querySelector('#detail-modal').hidden);
    if(doc.querySelector('#detail-body').textContent.indexOf(summary.trim())<0)
      throw Error('lazy detail not restored');
    doc.querySelector('#detail-close').click();
    if(doc.querySelector('#detail-body').textContent)throw Error('detail still retained');
  }
  await api.clearWorks();
  if(await api.readWork('1')!==null)throw Error('deleted detail still visible');
  let rejected=false;
  try{await api.importFile(blob([...snapshots,{}]))}catch(e){
    rejected=e.message==='请检查 AO3 Exchange 版本及数据格式';
  }
  if(!rejected || await api.countWorks()!==0)throw Error('large import rollback');
  return true;
}
