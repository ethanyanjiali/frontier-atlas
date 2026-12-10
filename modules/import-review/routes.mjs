import {HttpError,readJson,sendJson} from '../../lib/http.mjs';
import {uploadLimit} from './limits.mjs';
export function importReviewRoutes({ready}){return async(req,res,path)=>{
 if(!path.startsWith('/api/import-review'))return false;const service=await ready;const base='/api/import-review';
 if(path===base&&req.method==='GET'){sendJson(res,200,await service.list());return true;}
 if(path===base&&req.method==='POST'){sendJson(res,201,await service.create());return true;}
 if(path===base+'/glossary'&&req.method==='PUT'){sendJson(res,200,await service.glossary((await readJson(req)).entries));return true;}
 const match=path.match(/^\/api\/import-review\/([0-9a-f-]{36})(?:\/(files|run|approve|pdf)(?:\/([0-9a-f-]{36}))?)?$/);if(!match)return false;const [,id,action,fileId]=match;
 if(!action&&req.method==='GET'){sendJson(res,200,await service.get(id));return true;}
 if(!action&&req.method==='PATCH'){sendJson(res,200,await service.edit(id,await readJson(req)));return true;}
 if(!action&&req.method==='DELETE'){await service.discard(id);sendJson(res,200,{ok:true});return true;}
 if(action==='pdf'&&req.method==='GET'){const bytes=await service.previewPdf(id);res.writeHead(200,{'Content-Type':'application/pdf','Content-Length':bytes.length,'Content-Disposition':'inline; filename=combined-preview.pdf','Cache-Control':'no-store'});res.end(bytes);return true;}
 if(action==='files'&&fileId&&req.method==='DELETE'){sendJson(res,200,await service.removeFile(id,fileId));return true;}
 if(action==='files'&&fileId&&req.method==='GET'){const f=await service.file(id,fileId);res.writeHead(200,{'Content-Type':f.mimeType,'Content-Length':f.bytes.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(f.bytes);return true;}
 if(action==='files'&&!fileId&&req.method==='POST'){const mime=req.headers['content-type']||'',limit=uploadLimit(mime),chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>limit.bytes)throw new HttpError(limit.message,413);chunks.push(chunk);}let name;try{name=decodeURIComponent(req.headers['x-file-name']||'Source');}catch{throw new HttpError('Invalid filename.');}sendJson(res,201,await service.add(id,Buffer.concat(chunks),name,mime));return true;}
 if(action==='run'&&req.method==='POST'){sendJson(res,202,await service.run(id,await readJson(req)));return true;}
 if(action==='approve'&&req.method==='POST'){sendJson(res,201,await service.approve(id));return true;}
 return false;
};}
