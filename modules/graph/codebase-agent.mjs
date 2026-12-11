import {HttpError} from '../../lib/http.mjs';
import {codebasePreferenceKey,codebaseQueryKey,codebaseTarget} from '../../dist/graph-codebase-link.js';
import {codevizClient} from './codeviz-client.mjs';

// Inject this public Graph projection into chats. No caller sees discovery tokens
// or can supply an arbitrary gateway, machine, repository ID or filesystem path.
export function codebaseAgent({readGraph,readPreferences,enabled=async()=>true,client=codevizClient()}){
 async function linked(){
  if(!await enabled())return [];
  const {nodes}=await readGraph(),prefs=await readPreferences(),index=new Map(nodes.map(n=>[n.id,n]));
  return nodes.filter(n=>{const seen=new Set();for(let p=n;p;p=index.get(p.parent)){if(p.archivedAt||seen.has(p.id))return false;seen.add(p.id);}return !!prefs[codebasePreferenceKey(n.uuid)];}).map(n=>{
   const source=prefs[codebasePreferenceKey(n.uuid)];return {nodeId:n.id,uuid:n.uuid,title:n.title,source,enabled:prefs[codebaseQueryKey(n.uuid)]===source};
  });
 }
 const catalog=async()=> (await linked()).slice(0,100).map(({nodeId,title,enabled})=>({nodeId,title,enabled}));
 return {enabled,catalog,async tool(owner,args,{onActivity}={}){
  if(!await enabled())throw new HttpError('Codeviz integration is disabled in Settings.',403);
  if(args.action==='list')return {codebases:await catalog()};
  if(args.action==='repositories')return {repositories:await client.repositories()};
  if(!['overview','ask','status'].includes(args.action))throw new HttpError('Use list, overview, ask or status for Codeviz.');
  if(args.codebaseId){
   if(typeof args.codebaseId!=='string'||! /^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/.test(args.codebaseId))throw new HttpError('Choose a codebaseId from Codeviz repositories.');
   if(args.action==='ask'&&(typeof args.question!=='string'||!args.question.trim()||args.question.length>6000))throw new HttpError('Ask a coding question of at most 6,000 characters.');
   if(args.action==='status'&&(typeof args.jobId!=='string'||! /^[A-Za-z0-9]+$/.test(args.jobId)))throw new HttpError('Use the jobId returned by Codeviz.');
   let grant=null;
   const authorize=async resolved=>{
    if(!await enabled())throw new HttpError('Codeviz integration is disabled in Settings.',403);
    const nodes=await linked();
    if(resolved){const matches=nodes.filter(n=>{const t=codebaseTarget(n.source);return t.source.replace(/\/$/,'')===resolved.source.replace(/\/$/,'')&&resolved.aliases.includes(t.backend||'local');});if(matches.length){const allowed=matches.find(n=>n.enabled);if(!allowed)throw new HttpError('Enable Allow agent questions in the linked topic’s Codebase settings.',403);grant={uuid:allowed.uuid,source:allowed.source};}}
    if(grant&&!nodes.some(n=>n.uuid===grant.uuid&&n.enabled&&n.source===grant.source))throw new HttpError('Codebase permission was revoked.',403);
   };
   const result=await client.query({codebaseId:args.codebaseId},{action:args.action,question:args.question?.trim(),jobId:args.jobId,authorize,onActivity});
   return {source:'Codeviz',codebaseId:args.codebaseId,...result};
  }
  const id=args.nodeId||(owner.type==='node'?owner.id:null),node=(await linked()).find(n=>n.nodeId===id||n.uuid===id);
  if(!node)throw new HttpError('Choose a topic linked to Codeviz.',404);
  const authorize=async()=>{const current=(await linked()).find(n=>n.uuid===node.uuid);if(!current?.enabled||current.source!==node.source)throw new HttpError('Enable Allow agent questions in this topic’s Codebase settings.',403);};
  await authorize();
  if(args.action==='ask'&&(typeof args.question!=='string'||!args.question.trim()||args.question.length>6000))throw new HttpError('Ask a coding question of at most 6,000 characters.');
  if(args.action==='status'&&(typeof args.jobId!=='string'||! /^[A-Za-z0-9]+$/.test(args.jobId)))throw new HttpError('Use the jobId returned by Codeviz.');
  const result=await client.query(codebaseTarget(node.source),{action:args.action,question:args.question?.trim(),jobId:args.jobId,authorize,onActivity});
  return {nodeId:node.nodeId,title:node.title,source:'Codeviz',...result};
 }};
}
