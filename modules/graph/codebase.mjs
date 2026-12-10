import {execFile} from 'node:child_process';import {promisify} from 'node:util';import {stat} from 'node:fs/promises';
import {homedir} from 'node:os';import {join} from 'node:path';
import {HttpError,sendJson} from '../../lib/http.mjs';
import {codebasePreferenceKey,codebaseTarget,codebaseUrl} from '../../dist/graph-codebase-link.js';

const execute=promisify(execFile);
export async function openCodebase(value,{platform=process.platform,inspect=stat,run=execute,home=homedir()}={}){
 if(platform!=='darwin')throw new HttpError('Opening Codeviz is available on Mac.',422);
 let target;try{target=codebaseTarget(value);}catch(error){throw new HttpError(error.message);}
 const {source,backend}=target;
 // A dev-box path belongs to Codeviz's selected machine; Git URLs are resolved
 // by Codeviz too. A local stat here would reject valid remote destinations.
 if((!backend||backend==='local')&&(source.startsWith('/')||source.startsWith('~/'))){
  try{if(!(await inspect(source.startsWith('~/')?join(home,source.slice(2)):source)).isDirectory())throw Error('not a folder');}catch{throw new HttpError('That codebase folder is unavailable on this Mac. Update the link.',422);}
 }
 try{await run('/usr/bin/open',[codebaseUrl(value)],{timeout:10000,maxBuffer:16384});}
 catch{throw new HttpError('Could not open Codeviz. Check that Codeviz is installed and handles codeviz:// links.',502);}
}

// The route reads only this graph's saved shortcut. Request bodies cannot supply
// commands or arbitrary URLs; launching never changes graph or artifact records.
export function codebaseRoutes({readGraph,readPreferences,launch=openCodebase}){return async(req,res,path)=>{
 const match=path.match(/^\/api\/nodes\/([^/]+)\/codebase\/open$/);if(!match||req.method!=='POST')return false;
 let id;try{id=decodeURIComponent(match[1]);}catch{throw new HttpError('Invalid topic.');}
 const graph=await readGraph(),node=graph.nodes.find(n=>n.uuid===id||n.id===id),byId=new Map(graph.nodes.map(n=>[n.id,n]));
 if(!node)throw new HttpError('Topic not found.',404);
 for(let current=node;current;current=byId.get(current.parent))if(current.archivedAt)throw new HttpError('Restore this topic before opening its codebase.',409);
 const source=(await readPreferences())[codebasePreferenceKey(node.uuid)];
 if(!source)throw new HttpError('Choose a codebase folder for this topic first.',422);
 await launch(source);sendJson(res,200,{opened:true});return true;
};}
