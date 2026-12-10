import {readJson,sendJson,HttpError} from '../../lib/http.mjs';
export function dashboardRoutes({ready}){return async(req,res,path)=>{
 if(!path.startsWith('/api/dashboard'))return false;let service;try{service=await ready;}catch{throw new HttpError('Dashboard storage is unavailable.',503);}
 if(req.method==='GET'&&path==='/api/dashboard'){const since=new URL(req.url,'http://local').searchParams.get('since');sendJson(res,200,await service.state(since));return true;}
 if(path==='/api/dashboard/chat/models'&&req.method==='GET'){sendJson(res,200,await service.chatModels());return true;}
 const chat=path.match(/^\/api\/dashboard\/chat\/([0-9a-f-]{36})(\/messages)?$/);
 if(chat){if(req.method==='GET'&&!chat[2]){sendJson(res,200,await service.chat(chat[1]));return true;}if(req.method==='PATCH'&&!chat[2]){sendJson(res,200,await service.chatSettings(chat[1],await readJson(req,32000)));return true;}if(req.method==='POST'&&chat[2]){const b=await readJson(req,24*1024*1024);sendJson(res,202,await service.ask(chat[1],b.text,b.images));return true;}}
 if(req.method!=='POST')return false;const input=await readJson(req,32000),action=path.slice('/api/dashboard/'.length);
 if(action==='check-due'){await service.tick({dashboardId:input.dashboardId});sendJson(res,202,{accepted:true});return true;}
 if(action==='refresh'){sendJson(res,202,await service.refresh(input.id));return true;}
 if(action==='ask'){sendJson(res,202,await service.ask(input.id,input.question));return true;}
 const method={create:'create',tile:'tile',layout:'layout'}[action];if(!method)return false;sendJson(res,200,await service[method](input));return true;
};}
