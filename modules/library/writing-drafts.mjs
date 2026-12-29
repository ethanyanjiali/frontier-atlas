import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {HttpError,readJson,sendJson} from '../../lib/http.mjs';
import {PresentationStore} from './state.mjs';

function validate(value){
 if(value===null)return;
 if(typeof value?.text!=='string'||Buffer.byteLength(value.text)>1024*1024||
    typeof value.title!=='string'||value.title.length>300||typeof value.own!=='boolean'||
    typeof value.base!=='string'||value.base.length>150||
    Object.keys(value).some(k=>!['title','text','base','own'].includes(k)))
  throw new HttpError('Draft not saved. Check the title and 1 MB text limit.');
}

// One queue per graph. Read the latest revision from disk inside the queue so
// an idle graph need not keep every open article's contents in memory.
export function writingDraftRoutes({graphRoot,graphId}){
 let queue=Promise.resolve();
 return async(req,res,path)=>{
  const prefix='/api/writing-drafts/';
  if(!path.startsWith(prefix))return false;
  const key=path.slice(prefix.length);
  if(!/^(journal|artifact|new|supplement):[a-zA-Z0-9_:-]{1,300}$/.test(key))throw new HttpError('Invalid draft key.');
  if(!['GET','PUT'].includes(req.method))throw new HttpError('Unsupported draft operation.',405);
  const file=join(graphRoot,'Workspace','Writing',createHash('sha256').update(key).digest('hex')+'.json');
  const input=req.method==='PUT'?await readJson(req,7*1024*1024):null;
  const task=queue.then(async()=>{
   const store=await new PresentationStore(file,{validate}).init();
   if(req.method==='GET')return {graphId,...await store.read()};
   if(input?.graphId!==graphId)throw new HttpError('Graph changed. Reopen the editor.',409);
   const {revision}=await store.update(input.revision,input.value);
   return {revision};
  });
  queue=task.catch(()=>{});
  sendJson(res,200,await task);return true;
 };
}
