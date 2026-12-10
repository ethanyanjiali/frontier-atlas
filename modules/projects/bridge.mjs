import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {pipeline} from 'node:stream/promises';
import {HttpError,readJson,sendJson} from '../../lib/http.mjs';
import {sourcePage,contextMarkdown} from './context.mjs';
// Capability server is independent of the desktop's all-API session token.
export class ProjectBridge{
 constructor(service){this.service=service;this.tokens=new Map();}
 async start(){if(!this.starting)this.starting=(async()=>{this.server=createServer((req,res)=>this.handle(req,res));this.server.requestTimeout=30000;await new Promise((resolve,reject)=>{this.server.once('error',reject);this.server.listen(0,'127.0.0.1',resolve);});this.url='http://127.0.0.1:'+this.server.address().port;})().catch(error=>{this.starting=null;throw error;});await this.starting;}
 async connect(projectId,sessionId){await this.start();for(const [token,c]of this.tokens)if(c.expires<Date.now())this.tokens.delete(token);if(this.tokens.size>=100)throw new HttpError('Too many active project connections.',429);const token=randomBytes(32).toString('hex'),expires=Date.now()+7*86400000;this.tokens.set(token,{projectId,sessionId,expires});return {token,url:this.url,expiresAt:new Date(expires).toISOString()};}
 activate(token){const active=this.tokens.get(token);if(!active)return;for(const [key,c]of this.tokens)if(key!==token&&c.projectId===active.projectId&&c.sessionId===active.sessionId)this.tokens.delete(key);}
 revoke(projectId){for(const [key,c]of this.tokens)if(c.projectId===projectId)this.tokens.delete(key);}
 async handle(req,res){try{
 if(req.headers.host!==new URL(this.url).host||req.headers.origin)throw new HttpError('Unknown origin.',403);
 const token=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1],c=this.tokens.get(token);if(!c||c.expires<Date.now())throw new HttpError('Project connection expired or revoked. Re-read the original CONTEXT.md; if still connected, use Show/Open agent in Atlas to renew access.',401);
 const url=new URL(req.url,this.url),ref=Object.fromEntries(url.searchParams);
 if(req.method==='GET'&&url.pathname==='/context.md'){const state=await this.service.context(c.projectId);const markdown=contextMarkdown(state.project,state,{url:this.url,token,expiresAt:new Date(c.expires).toISOString()});res.writeHead(200,{'Content-Type':'text/markdown; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(markdown);return;}
 if(req.method==='GET'&&url.pathname==='/context'){const state=await this.service.context(c.projectId);const p=state.project;sendJson(res,200,{id:p.id,name:p.name,objective:p.objective,status:p.status,revision:state.revision,changes:state.changes,sourceCount:state.sources.length,latestCheckpoint:p.progress.at(-1)||null});return;}
 if(req.method==='GET'&&url.pathname==='/sources'){sendJson(res,200,sourcePage(await this.service.context(c.projectId),ref));return;}
 if(req.method==='GET'&&url.pathname==='/source'){delete ref.key;sendJson(res,200,await this.service.source(c.projectId,ref));return;}
 if(req.method==='GET'&&url.pathname==='/file'){if(!ref.key)throw new HttpError('Specify a file key.');const f=await this.service.source(c.projectId,ref);res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':f.size,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});await pipeline(f.stream,res);return;}
 if(req.method==='POST'&&url.pathname==='/progress'){const value=await this.service.progress(c.projectId,await readJson(req,24000),c.sessionId);sendJson(res,201,{saved:true,id:value.progress.at(-1).id});return;}
 throw new HttpError('Not found.',404);
 }catch(error){if(res.headersSent){res.destroy();return;}sendJson(res,error.status||500,{error:error.status?error.message:'Project context is unavailable.'});}}
 async close(){this.tokens.clear();if(this.starting)await this.starting.catch(()=>{});if(this.server){this.server.closeAllConnections();await new Promise(r=>this.server.close(r));}}
}
