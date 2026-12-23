// Optional trusted source integration. No CLI command or vendor format is known to Atlas.
import {captureFailure} from '../../lib/capture-errors.mjs';
const MAX=10*1024*1024;
function text(value,max,label){if(typeof value!=='string'||value.length>max)throw Error('Invalid integration '+label);return value;}
function person(value){
 if(typeof value==='string')return {name:text(value,500,'person name')};
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid integration person');
 const out={};for(const key of ['name','email'])if(value[key]!==undefined)out[key]=text(value[key],500,'person '+key);
 if(!out.name&&!out.email)throw Error('Integration person needs a name or email');return out;
}
const identity=p=>p?[(p.name||''),p.email?'('+p.email+')':''].filter(Boolean).join(' '):'Author unavailable';
export function normalizeCapture(result){
 if(!result||typeof result.text!=='string'||!result.text.trim()||Buffer.byteLength(result.text)>MAX||!['text/markdown','text/plain','text/html'].includes(result.mimeType))throw Error('Provider returned invalid capture content.');
 const title=text(result.title,300,'title'),metadata={};
 if(result.metadata!==undefined){if(!result.metadata||typeof result.metadata!=='object'||Array.isArray(result.metadata))throw Error('Invalid integration metadata');
  for(const key of ['createdAt','modifiedAt','publishedAt'])if(result.metadata[key]!==undefined){const value=text(result.metadata[key],40,key);if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)||!Number.isFinite(Date.parse(value)))throw Error('Integration dates require an ISO timestamp with timezone.');metadata[key]=value;}
  for(const key of ['documentId','author','authorEmail'])if(result.metadata[key]!==undefined)metadata[key]=text(result.metadata[key],500,key);
  for(const key of ['authors','owners','contributors'])if(result.metadata[key]!==undefined){const list=result.metadata[key];if(!Array.isArray(list)||list.length>100)throw Error('Invalid integration people');metadata[key]=list.map(person);}
  if(result.metadata.resourceType!==undefined){if(!['post','document'].includes(result.metadata.resourceType))throw Error('Invalid source resource type');metadata.resourceType=result.metadata.resourceType;}
  if(result.metadata.lastModifiedBy!==undefined)metadata.lastModifiedBy=person(result.metadata.lastModifiedBy);
 }
 const coverage=result.coverage===undefined?'Plugin-supplied document body; completeness unspecified.':text(result.coverage,2000,'coverage');
 const comments=result.comments??[];if(!Array.isArray(comments)||comments.length>500)throw Error('Invalid integration comments');
 let commentCount=0;
 function comment(c,reply=false){
  if(!c||typeof c!=='object'||++commentCount>500)throw Error('Invalid integration comments');
  const author=c.author===undefined?undefined:person(c.author);if(c.authorEmail!==undefined){if(!author)c={...c,author:{email:c.authorEmail}};else author.email=text(c.authorEmail,500,'comment email');}
  const out={text:text(c.text,30000,'comment text'),author:author||(c.author?person(c.author):undefined)};
  if(c.createdAt!==undefined)out.createdAt=text(c.createdAt,80,'comment date');
  if(c.resolved!==undefined){if(typeof c.resolved!=='boolean')throw Error('Invalid comment resolved status');out.resolved=c.resolved;}
  if(c.replies!==undefined){if(reply||!Array.isArray(c.replies))throw Error('Invalid comment replies');out.replies=c.replies.map(r=>comment(r,true));}return out;
 }
 const normalized=comments.map(c=>comment(c));
 const people=[];if(metadata.author||metadata.authorEmail)people.push('Author: '+identity({name:metadata.author,email:metadata.authorEmail}));
 for(const [key,label] of [['authors','Author'],['owners','Owner'],['contributors','Contributor']])for(const p of metadata[key]||[])people.push(label+': '+identity(p));
 if(metadata.lastModifiedBy)people.push('Last editor: '+identity(metadata.lastModifiedBy));
 const commentText=c=>identity(c.author)+(c.createdAt?' · '+c.createdAt:'')+(c.resolved?' · Resolved':'')+'\n\n'+c.text+(c.replies?.length?'\n\n'+c.replies.map(r=>'Reply — '+commentText(r)).join('\n\n'):'');
 const dates=Object.entries(metadata).filter(([key])=>['createdAt','modifiedAt','publishedAt','resourceType'].includes(key)).map(([key,value])=>key+': '+value);
 let body=result.text;
 const header=(dates.length?'\n\n## Source date metadata\n\n'+dates.join('\n\n'):'')+(people.length?'\n\n## Document contributors (source metadata)\n\n'+people.join('\n\n'):'');
 const commentsSection=normalized.length?'\n\n## Source comments (separate from document body)\n\n'+normalized.map(commentText).join('\n\n---\n\n'):'';
 if(result.mimeType==='text/html'){const escape=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));body=(header?'<section><pre>'+escape(header)+'</pre></section>':'')+body+(commentsSection?'<section><pre>'+escape(commentsSection)+'</pre></section>':'');}else body=header+'\n\n'+body+commentsSection;
 if(Buffer.byteLength(body)>MAX)throw Error('Integration content exceeds the capture limit.');
 return {title,text:body,mimeType:result.mimeType,metadata,coverage};
}
export function pluginCapture(manifest,adapter){
 const hosts=manifest.capture?.hosts||[];if(!hosts.length)return null;
 if(typeof adapter?.fetch!=='function')throw Error('capture.hosts requires capture.fetch(config, request).');
 return {supports(input){try{const u=new URL(input);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password&&hosts.includes(u.hostname);}catch{return false;}},async fetch(config,url,parent){
  const deadline=AbortSignal.timeout(60000),signal=parent?AbortSignal.any([parent,deadline]):deadline;let timer,invalidResult=false;
  try{const result=await Promise.race([adapter.fetch(config,{url,maxBytes:MAX,signal}),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Object.assign(Error('Source integration timed out'),{code:'ETIMEDOUT'})),60000);})]);invalidResult=true;return normalizeCapture(result);}catch(error){throw captureFailure(error,{integration:true,invalidResult});}finally{clearTimeout(timer);}
 }};
}
