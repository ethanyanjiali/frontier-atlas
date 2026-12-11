import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {HttpError,sendJson} from './http.mjs';
export function integrationSettings(directory){
 const codevizEnabled=async()=>{try{return JSON.parse(await readFile(join(directory,'settings.json'),'utf8')).codevizEnabled!==false;}catch(e){if(e.code==='ENOENT')return true;throw e;}};
 const route=async(req,res,path)=>{
  if(path==='/api/integrations'&&req.method==='GET'){sendJson(res,200,{codeviz:await codevizEnabled()});return true;}
  if((path.endsWith('/codebase/open')||path==='/api/inbox/app-items')&&!await codevizEnabled())throw new HttpError('Codeviz integration is disabled in Settings.',403);
  return false;
 };
 return {codevizEnabled,route};
}
