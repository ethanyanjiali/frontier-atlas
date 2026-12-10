import {readJson,sendJson,HttpError} from '../../lib/http.mjs';
export function planningRoutes({ready,graphId}){return async(req,res,path)=>{
 if(path!=='/api/planning'&&!path.startsWith('/api/planning/'))return false;
 let service;try{service=await ready;}catch{throw new HttpError('Planning is unavailable; your graph remains usable.',503);}
 if(req.method==='GET'&&path==='/api/planning'){sendJson(res,200,{...await service.state(),graphId});return true;}
 if(req.method==='GET'&&path==='/api/planning/models'){sendJson(res,200,await service.models());return true;}
 if(req.method==='GET'&&path==='/api/planning/sources'){const u=new URL(req.url,'http://local');sendJson(res,200,{sources:await service.sources(u.searchParams.get('q')||'')});return true;}
 if(req.method==='GET'&&path==='/api/planning/source'){const u=new URL(req.url,'http://local');sendJson(res,200,await service.source(Object.fromEntries(u.searchParams)));return true;}
 if(req.method==='GET'&&path==='/api/planning/review-later'){const u=new URL(req.url,'http://local');sendJson(res,200,await service.reviewStatus(u.searchParams.get('artifactId')));return true;}
 if(req.method==='POST'){
 const input=await readJson(req,64000),fn={'/api/planning/review-later':()=>service.reviewLater(input),'/api/planning/action':()=>service.action(input),'/api/planning/messages':()=>service.ask(input),'/api/planning/enrich':()=>service.enrich(input.id)}[path];if(fn){sendJson(res,200,await fn());return true;}
 }return false;
};}
