import {HttpError} from '../../lib/http.mjs';
import {codebasePreferenceKey,codebaseQueryKey,codebaseTarget} from '../../dist/graph-codebase-link.js';
import {codevizClient} from './codeviz-client.mjs';

// Inject this public Graph projection into chats. No caller sees discovery tokens
// or can supply an arbitrary gateway, machine, repository ID or filesystem path.
export function codebaseAgent({readGraph,readPreferences,client=codevizClient()}){
 async function linked(){
  const {nodes}=await readGraph(),prefs=await readPreferences(),index=new Map(nodes.map(n=>[n.id,n]));
  return nodes.filter(n=>{const seen=new Set();for(let p=n;p;p=index.get(p.parent)){if(p.archivedAt||seen.has(p.id))return false;seen.add(p.id);}return !!prefs[codebasePreferenceKey(n.uuid)];}).map(n=>{
   const source=prefs[codebasePreferenceKey(n.uuid)];return {nodeId:n.id,uuid:n.uuid,title:n.title,source,enabled:prefs[codebaseQueryKey(n.uuid)]===source};
  });
 }
 const catalog=async()=> (await linked()).slice(0,100).map(({nodeId,title,enabled})=>({nodeId,title,enabled}));
 return {catalog,async tool(owner,args,{onActivity}={}){
  if(args.action==='list')return {codebases:await catalog()};
  if(!['overview','ask'].includes(args.action))throw new HttpError('Use list, overview or ask for Codeviz.');
  const id=args.nodeId||(owner.type==='node'?owner.id:null),node=(await linked()).find(n=>n.nodeId===id||n.uuid===id);
  if(!node)throw new HttpError('Choose a topic linked to Codeviz.',404);
  const authorize=async()=>{const current=(await linked()).find(n=>n.uuid===node.uuid);if(!current?.enabled||current.source!==node.source)throw new HttpError('Enable Allow agent questions in this topic’s Codebase settings.',403);};
  await authorize();
  if(args.action==='ask'&&(typeof args.question!=='string'||!args.question.trim()||args.question.length>6000))throw new HttpError('Ask a coding question of at most 6,000 characters.');
  const result=await client.query(codebaseTarget(node.source),{action:args.action,question:args.question?.trim(),authorize,onActivity});
  return {nodeId:node.nodeId,title:node.title,source:'Codeviz',...result};
 }};
}
