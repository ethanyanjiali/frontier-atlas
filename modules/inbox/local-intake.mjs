import {createServer} from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {mkdir,readFile,writeFile,rename,chmod,lstat,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {readJson,sendJson,HttpError} from '../../lib/http.mjs';
import {APP_ITEM_LIMIT,APP_JSON_LIMIT,appItem} from './app-item.mjs';
export async function startLocalIntake({directory,graphs,receive}){
 await mkdir(directory,{recursive:true,mode:0o700});
 const tokenFile=join(directory,'intake-token'),discovery=join(directory,'intake.json'),configFile=join(directory,'intake-settings.json');
 async function atomic(file,value){const temp=file+'.'+randomBytes(8).toString('hex')+'.tmp';await writeFile(temp,value,{mode:0o600,flag:'wx'});await rename(temp,file);}
 let config={enabled:true,apps:[]},serial=Promise.resolve(),active=0;
 try{config=JSON.parse(await readFile(configFile,'utf8'));if(typeof config.enabled!=='boolean'||!Array.isArray(config.apps))throw Error('Invalid local intake settings.');}catch(error){if(error.code!=='ENOENT')throw error;}
 try{const stat=await lstat(tokenFile);if(!stat.isFile()||stat.isSymbolicLink())throw Error('Invalid intake token file.');await chmod(tokenFile,0o600);}catch(error){if(error.code!=='ENOENT')throw error;await atomic(tokenFile,randomBytes(32).toString('hex'));}
 const readToken=async()=>{const token=(await readFile(tokenFile,'utf8')).trim();if(!/^[a-f0-9]{64}$/.test(token))throw Error('Invalid local intake token.');return token;};await readToken();
 const save=change=>{const job=serial.then(async()=>{const next=change(structuredClone(config));await atomic(configFile,JSON.stringify(next));config=next;});serial=job.catch(()=>{});return job;};
 let origin;const server=createServer(async(req,res)=>{
  try{
   if(req.socket.remoteAddress!=='127.0.0.1'||req.headers.host!==new URL(origin).host||Object.hasOwn(req.headers,'origin'))throw new HttpError('Browser requests are not allowed.',403);
   const provided=String(req.headers.authorization||'').replace(/^Bearer /,''),token=await readToken();
   if(Buffer.byteLength(provided)!==Buffer.byteLength(token)||!timingSafeEqual(Buffer.from(provided),Buffer.from(token)))throw new HttpError('Invalid local app token.',401);
   if(!config.enabled)throw new HttpError('Local app intake is disabled in Atlas Settings → Integrations.',403);
   if(req.url==='/v1/health'&&req.method==='GET'){sendJson(res,200,{ok:true,api:1,...await graphs(),max_bytes:APP_ITEM_LIMIT});return;}
   if(req.url!=='/v1/items'||req.method!=='POST')throw new HttpError('Local intake route not found.',404);
   if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw new HttpError('Use application/json.',415);
   if(active>=3)throw new HttpError('Atlas is receiving other exports. Retry shortly.',503);
   active++;try{
    const input=await readJson(req,APP_JSON_LIMIT);appItem(input);
    if(!config.enabled)throw new HttpError('Local app intake is disabled.',403);
    const catalog=await graphs(),id=input.graph??catalog.default_graph,target=catalog.graphs.find(g=>g.id===id);
    if(!target)throw new HttpError(input.graph?'Unknown Atlas graph.':'Open a writable Atlas graph first.',input.graph?404:503);
    if(target.readOnly)throw new HttpError('The destination graph is read-only.',403);
    const result=await receive(id,input);
    await save(next=>{const found=next.apps.find(a=>a.app===input.source.app),entry={app:input.source.app,lastReceivedAt:new Date().toISOString()};if(found)Object.assign(found,entry);else next.apps.push(entry);return next;});
    sendJson(res,result.duplicate?200:201,{...result,graph:id});
   }finally{active--;}
  }catch(error){if(!res.headersSent)sendJson(res,error.status||503,{error:error.status?error.message:'Atlas could not receive this export. Try again shortly.'});}
 });
 server.requestTimeout=30000;server.headersTimeout=10000;
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});origin='http://127.0.0.1:'+server.address().port;
 try{await atomic(discovery,JSON.stringify({url:origin,token_file:tokenFile,api:1}));}catch(error){server.close();throw error;}
 return {origin,async status(){await serial;return {enabled:config.enabled,apps:structuredClone(config.apps)};},async configure(enabled){if(typeof enabled!=='boolean')throw new HttpError('Choose whether local app intake is enabled.');await save(next=>({...next,enabled}));return this.status();},async rotate(){await atomic(tokenFile,randomBytes(32).toString('hex'));return this.status();},busy:()=>active>0,async close(){await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));await serial;try{const value=JSON.parse(await readFile(discovery,'utf8'));if(value.url===origin)await unlink(discovery);}catch(error){if(error.code!=='ENOENT')throw error;}}};
}
