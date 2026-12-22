import {studyKey} from './identity.mjs';
import {readJson,sendJson,HttpError} from '../../lib/http.mjs';
export function studyRoutes({ready}){return async(req,res,path)=>{
 const figure=path.match(/^\/api\/studies\/([0-9a-f-]{36})\/figure\/(original|[0-9a-f-]{36})\/([a-f0-9]{64})\/(\d{1,4})$/);
 if(figure&&req.method==='GET'){
  const [,id,key,hash,index]=figure,source=key==='original'?'':key;
  studyKey(id,source);
  const bytes=await (await ready).figure(id,source,hash,Number(index));
  res.writeHead(200,{'Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff','Cache-Control':'private, max-age=3600'});res.end(bytes);return true;
 }
 if(path==='/api/studies/excerpts'&&req.method==='GET'){
  const params=new URL(req.url,'http://local').searchParams,artifactId=params.get('artifact')||'';
  if(params.getAll('artifact').length>1)throw new HttpError('Choose one artifact.',400);
  if(params.has('artifact'))studyKey(artifactId);
  const service=await ready;sendJson(res,200,{excerpts:await service.excerpts(artifactId)});return true;
 }
 const m=path.match(/^\/api\/studies\/([0-9a-f-]{36})(?:\/(sources|models|open|place-images|organize|regroup|annotations|ask|insert|remove-insertion|unhighlight|export))?$/);if(!m)return false;
 let service;try{service=await ready;}catch{throw new HttpError('Study storage unavailable.',503);}const [,artifactId,action]=m;const params=new URL(req.url,'http://local').searchParams;if(params.getAll('source').length>1)throw new HttpError('Choose one Study source.',400);const id=studyKey(artifactId,params.get('source')||'');
 if(req.method==='GET'&&action==='models'){sendJson(res,200,await service.models());return true;}
 if(req.method==='GET'&&action==='sources'){sendJson(res,200,{sources:await service.listSources(artifactId)});return true;}
 if(req.method==='GET'&&!action){sendJson(res,200,{study:await service.get(id,params.get('since'))});return true;}
 if(req.method!=='POST'||action==='sources'||action==='models')return false;const input=await readJson(req,action==='ask'?24*1024*1024:1024*1024);
 const result=action==='open'?await service.open(id):action==='place-images'?await service.placeImages(id):action==='organize'?await service.organize(id):action==='regroup'?await service.regroup(id):action==='annotations'?await service.annotate(id,input):action==='ask'?await service.ask(id,input.annotationId,input):action==='insert'?await service.insert(id,input.annotationId,input):action==='unhighlight'?await service.unhighlight(id,input.annotationId):action==='remove-insertion'?await service.removeInsertion(id,input.annotationId,input.insertionId):action==='export'?await service.export(id):null;
 if(!action)return false;sendJson(res,200,action==='export'?{artifact:result}:{study:result});return true;
};}
