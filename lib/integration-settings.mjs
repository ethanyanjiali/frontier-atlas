import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {HttpError,sendJson} from './http.mjs';
export function integrationSettings(directory){
 async function read(){
  let saved={};
  try{saved=JSON.parse(await readFile(join(directory,'settings.json'),'utf8'));}
  catch(e){if(e.code!=='ENOENT')throw e;}
  return saved;
 }
 const autoFetchXThreads=async()=>(await read()).autoFetchXThreads===true;
 async function flags(){
  const saved=await read();
  return {codeviz:saved.codevizEnabled!==false,calibre:saved.calibreEnabled!==false};
 }
 const codevizEnabled=async()=>(await flags()).codeviz;
 const calibreEnabled=async()=>(await flags()).calibre;
 const route=async(req,res,path)=>{
  if(path==='/api/integrations'&&req.method==='GET'){sendJson(res,200,await flags());return true;}
  if(path.startsWith('/api/calibre/')&&!await calibreEnabled())throw new HttpError('Calibre integration is disabled in Settings.',403);
  if((path.endsWith('/codebase/open')||path==='/api/inbox/app-items')&&!await codevizEnabled())throw new HttpError('Codeviz integration is disabled in Settings.',403);
  return false;
 };
 return {codevizEnabled,calibreEnabled,autoFetchXThreads,autoRecover:async()=>(await read()).autoRecover!==false,route};
}
