import {HttpError} from '../../lib/http.mjs';
export function mentionRefs(value=[]){
 if(!Array.isArray(value)||value.length>12)throw new HttpError('Choose up to 12 mentions.');
 const seen=new Set();return value.map(ref=>{
  if(!ref||!['node','artifact','thread','codebase'].includes(ref.type)||typeof ref.id!=='string'||!ref.id||ref.id.length>200||typeof ref.title!=='string'||ref.title.length>300)throw new HttpError('Choose a valid mention.');
  const key=ref.type+':'+ref.id;if(seen.has(key))throw new HttpError('Duplicate mention.');seen.add(key);
  return {type:ref.type,id:ref.id,title:ref.title};
 });
}
export async function resolveMentions(refs,context,codebases){
 refs=mentionRefs(refs);if(!refs.length)return [];
 const c=refs.some(r=>r.type!=='codebase')?await context.catalog():null;
 const repositories=refs.some(r=>r.type==='codebase')?(await codebases?.tool({}, {action:'repositories'}))?.repositories||[]:[];
 return refs.map(ref=>{
  const records=ref.type==='codebase'?repositories:ref.type==='node'?c.nodes.filter(n=>n.active):ref.type==='artifact'?c.artifacts:c.threads.filter(t=>!t.archivedAt);
  const found=records.find(v=>(v.codebaseId||v.id)===ref.id);if(!found)throw new HttpError('Mention is unavailable. Remove it or choose it again.');
  return {type:ref.type,id:ref.id,title:found.title||found.name||ref.id};
 });
}
