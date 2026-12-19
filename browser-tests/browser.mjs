// Node 22+, private test profile and a process-local pipe. No user browser session.
import {spawn} from 'node:child_process';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtempSync} from 'node:fs';
import {once} from 'node:events';
import {StringDecoder} from 'node:string_decoder';

export const pythonPath=resolve(process.platform==='win32'?'.venv/Scripts/python.exe':'.venv/bin/python');

export async function start(exe, profile = mkdtempSync(join(tmpdir(),'ao3-check-')), extensionPath = 'extension') {
  const child = spawn(exe, ['--headless=new','--user-data-dir='+profile,
    '--remote-debugging-pipe','--enable-unsafe-extension-debugging',
    '--disable-background-networking','--disable-sync','--no-first-run',
    '--no-default-browser-check','about:blank'], {windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
  const waiting = new Map(), workers = new Map();
  let index=0, buffer='';
  const decoder=new StringDecoder('utf8');
  child.stdio[4].on('data',chunk=>{
    const parts=(buffer+decoder.write(chunk)).split('\0');
    buffer=parts.pop();
    for(const part of parts){
      const msg=JSON.parse(part);
      if(msg.method==='Target.attachedToTarget' && msg.params.targetInfo.type==='worker'){
        workers.set(msg.params.sessionId,msg.params.targetInfo.url);
      }
      if(msg.method==='Target.detachedFromTarget')workers.delete(msg.params.sessionId);
      waiting.get(msg.id)?.(msg);
    }
  });
  function call(method,params={},sessionId){
    return new Promise((ok,fail)=>{
      const id=++index;
      const timer=setTimeout(()=>{waiting.delete(id);fail(Error('Timeout '+method))},15000);
      waiting.set(id,m=>{
        clearTimeout(timer);waiting.delete(id);
        if(m.error)fail(Error(method+' '+m.error.message));else ok(m.result);
      });
      child.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
    });
  }
  async function page(url){
    const {targetId}=await call('Target.createTarget',{url});
    const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
    async function evaluate(expression){
      const {result,exceptionDetails}=await call('Runtime.evaluate',
        {expression,awaitPromise:true,returnByValue:true},sessionId);
      if(exceptionDetails)throw Error(exceptionDetails.exception?.description?.split('\n')[0]||'script failed');
      return result.value;
    }
    for(let i=0;i<60;i++){
      if(await evaluate('location.href.startsWith("chrome-extension://") && document.readyState==="complete"')){
        evaluate.sessionId=sessionId;
        evaluate.targetId=targetId;
        return evaluate;
      }
      await new Promise(r=>setTimeout(r,100));
    }
    throw Error('Extension page not ready');
  }
  async function close(){
    const done=once(child,'exit');
    await call('Browser.close').catch(()=>child.kill());
    await done;
  }
  return {call,profile,page,close,workers,load:()=>call('Extensions.loadUnpacked',{path:resolve(extensionPath)})};
}
