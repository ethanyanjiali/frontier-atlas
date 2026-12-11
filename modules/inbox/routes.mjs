import {APP_JSON_LIMIT} from './app-item.mjs';
import {readJson,sendJson,HttpError} from '../../lib/http.mjs';
export function inboxRoutes({ready}){return async(req,res,path)=>{
 if(!path.startsWith('/api/inbox'))return false;let service;try{service=await ready;}catch{throw new HttpError('Inbox unavailable. Other Atlas features remain available.',503);}
 try{
 if(path==='/api/inbox/app-items'&&req.method==='POST'){const result=await service.receive(await readJson(req,APP_JSON_LIMIT));sendJson(res,result.duplicate?200:201,result);return true;}
 if(path==='/api/inbox'&&req.method==='GET'){sendJson(res,200,await service.status());return true;}
 if(path==='/api/inbox/config'&&req.method==='PUT'){sendJson(res,200,await service.configure(await readJson(req)));return true;}
 if(path==='/api/inbox/check'&&req.method==='POST'){void service.scan(true);sendJson(res,202,await service.status());return true;}
 const m=path.match(/^\/api\/inbox\/([a-f0-9]{64})\/(accept|discard|retry|read)$/);if(m&&req.method==='POST'){sendJson(res,200,await service.action(m[1],m[2]));return true;}
 return false;
 }catch(error){if(error instanceof HttpError)throw error;throw new HttpError(error.message,409);}
};}
