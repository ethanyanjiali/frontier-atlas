import {HttpError,sendJson} from './http.mjs';
import {parsePageRoute} from '../dist/page-routes.js';

// Composition boundary: feature handlers and asset reading are injected.
// Importing or testing this handler never opens a server, reads user data, or starts a model.
export function createApplication({port,handlers,assets,readAsset,logError=console.error,accessToken}){
  const origin=`http://127.0.0.1:${port}`,hosts=[`127.0.0.1:${port}`,`localhost:${port}`],origins=[origin,`http://localhost:${port}`];
  return async(req,res)=>{
    try{
      if(accessToken&&req.headers['x-atlas-session']!==accessToken)throw new HttpError('Open Atlas in the desktop app.',401);
      if(!hosts.includes(req.headers.host))throw new HttpError('Unknown host.',403);
      const path=new URL(req.url,origin).pathname;
      if(path.startsWith('/api/')){
        if(req.method!=='GET'&&req.headers.origin&&!origins.includes(req.headers.origin))throw new HttpError('Unknown origin.',403);
        for(const handle of handlers)if(await handle(req,res,path))return;
        throw new HttpError('Not found.',404);
      }
      const asset=assets.get(path)||(parsePageRoute(path)&&assets.get('/'));
      if(req.method==='GET'&&asset){
        const [file,type]=asset,content=await readAsset(file);
        res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(content);
      }
      if(path==='/favicon.ico'){res.writeHead(204);return res.end();}
      throw new HttpError('Not found.',404);
    }catch(error){
      if(!error.status)logError(error);
      if(res.headersSent){res.destroy();return;}
      sendJson(res,error.status||500,{...(error.status&&/^AGENT_[A-Z_]+$/.test(error.code)?{code:error.code}:{}),error:error.status?error.message:'Could not complete the request. Existing saved data was kept.'});
    }
  };
}
