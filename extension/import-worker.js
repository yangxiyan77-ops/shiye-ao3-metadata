// 大文件在专用 Worker 内分两遍读。第一遍只存批次边界，第二遍在
// IndexedDB 成功回调内同步读下一批，避免等待文件时事务提前提交。
import {decodedSnapshots} from './model.js';
import {BATCH,writeBatches} from './store.js';

const CHUNK=512*1024;
const QUOTE=34, BACKSLASH=92, COMMA=44, ARRAY=91, END_ARRAY=93, OBJECT=123, END_OBJECT=125;
const invalid=()=>{throw SyntaxError()};
const decoder=new TextDecoder('utf-8',{ignoreBOM:true});

// 只识别顶层数组及其元素间的逗号。UTF-8 的续字节不会与 ASCII 标点混淆。
// 保留外层对象交给 JSON.parse，可接受 snapshots 在 schema_version 前面。
export function indexBackup(read,size,chunk=CHUNK){
  const ranges=[];
  const text=(start,end)=>decoder.decode(read(start,end));
  let depth=0,quoted=false,escaped=false,keyStart=-1,keyEnd=-1;
  let open=-1,close=-1,level=0,start=0,count=0,rows=0;
  function split(end){
    ranges.push([start,end]);
    start=end+1;
    rows=0;
  }
  for(let offset=0;offset<size;offset+=chunk){
    const bytes=read(offset,Math.min(offset+chunk,size));
    for(let i=0;i<bytes.length;i++){
      const c=bytes[i],pos=offset+i;
      if(quoted){
        if(escaped)escaped=false;
        else if(c===BACKSLASH)escaped=true;
        else if(c===QUOTE){
          quoted=false;
          if(depth===1)keyEnd=pos+1;
        }
        continue;
      }
      if(c===QUOTE){
        quoted=true;
        if(depth===1)keyStart=pos;
      }else if(c===ARRAY || c===OBJECT){
        if(c===ARRAY && (depth===0 || (depth===1 && level!==1 && keyStart>=0 &&
            JSON.parse(text(keyStart,keyEnd))==='snapshots'))){
          if(open!==-1)invalid();
          open=pos;
          level=depth+1;
          start=pos+1;
        }
        depth++;
      }else if(c===END_ARRAY || c===END_OBJECT){
        if(depth===level && open>=0 && close<0){
          if(c!==END_ARRAY)invalid();
          close=pos;
          split(pos);
        }
        if(--depth<0)invalid();
      }else if(c===COMMA && depth===level && open>=0 && close<0){
        count++;
        if(++rows===BATCH || pos-start>=CHUNK)split(pos);
      }
    }
  }
  if(open<0 || close<0 || depth || quoted)invalid();
  const header=JSON.parse(text(0,open).replace(/^\uFEFF/,'')+'[]'+text(close+1,size));
  const plain=Array.isArray(header);
  // 外层对象和每批数据仍使用统一的 Exchange 校验。
  if(!decodedSnapshots(header).next().done)invalid();
  function* batches(){
    for(const [begin,end] of ranges){
      const items=JSON.parse('['+text(begin,end)+']');
      if(!items.length){
        if(count)invalid(); // 拒绝恰好出现在切分处的尾逗号
        return;
      }
      yield decodedSnapshots(plain?items:{...header,snapshots:items},true);
    }
  }
  return {batches:batches(),sizeHint:count+1};
}

if(typeof FileReaderSync!=='undefined'){
  self.onmessage=async({data:file})=>{
    try{
      const reader=new FileReaderSync();
      // 缓存相邻的读取范围，减少重复创建 Blob 切片和同步 I/O。
      let offset=-1,block;
      const read=(a,b)=>{
        if(!block || a<offset || b>offset+block.length){
          offset=a;
          block=new Uint8Array(reader.readAsArrayBuffer(file.slice(a,Math.max(b,a+2*CHUNK))));
        }
        return block.subarray(a-offset,b-offset);
      };
      const {batches,sizeHint}=indexBackup(read,file.size);
      self.postMessage({value:await writeBatches(batches,sizeHint)});
    }catch(error){
      // 不把引擎错误中的原文件片段带入界面。
      const message=error instanceof SyntaxError?'文件不是有效的 JSON':
        error.message==='请检查 AO3 Exchange 版本及数据格式'?error.message:'本地存储未能完成写入';
      self.postMessage({error:message});
    }
  };
}
