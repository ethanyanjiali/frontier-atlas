import {HttpError,readJson,sendJson} from '../../lib/http.mjs';

// The graph router owns only /api/graph and /api/nodes. No artifact dependencies.
export function graphRoutes(store,{suggestIcon}={}){return async(req,res,path)=>{
  if(req.method==='GET'&&path==='/api/graph'){sendJson(res,200,await store.read());return true;}
  if(req.method==='POST'&&path==='/api/graph/undo'){sendJson(res,200,await store.undo());return true;}
  if(req.method==='POST'&&path==='/api/graph/relayout'){sendJson(res,200,await store.relayout());return true;}
  if(req.method==='POST'&&path==='/api/nodes'){const input=await readJson(req,16384);if(input.parent==='world'&&typeof input.title==='string'&&input.title.trim()&&input.title.length<=80&&suggestIcon)input.icon=await suggestIcon(input.title);sendJson(res,201,await store.add(input));return true;}
  const match=path.match(/^\/api\/nodes\/([^/]+)(?:\/(archive|restore))?$/);
  if(!match)return false;
  const id=decodeURIComponent(match[1]);
  let result;
  if(req.method==='PATCH'&&!match[2]){
    const input=await readJson(req,16384);
    if(input.parent!==undefined){if(input.title!==undefined)throw new HttpError('Move and rename a node in separate changes.');result=await store.move(id,input);}
    else result=await store.rename(id,input);
  }
  else if(req.method==='POST'&&match[2]==='archive')result=await store.archive(id);
  else if(req.method==='POST'&&match[2]==='restore')result=await store.restore(id);
  else return false;
  sendJson(res,200,result);return true;
};}
