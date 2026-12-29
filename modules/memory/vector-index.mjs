import {mkdir,lstat,open,rename,unlink} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {hash,redact} from './claims.mjs';
import {normalize,similarity,words,phrases,vote,permittedMemories} from './retrieval.mjs';

const text=c=>redact(c.text).slice(0,400);
const chunk=48;
function profile(adapter){
 return {provider:adapter.id,model:adapter.model||adapter.id,revision:adapter.revision||'1',
  preprocessing:'redact-400-v1',normalization:'l2',metric:'cosine'};
}
function vector(row){
 const v=normalize(row);
 return v&&typeof v.space==='string'&&v.space&&v.space!=='default'?v:null;
}
function compatible(r,c){
 return r?.id===c.id&&r.digest===hash(c.text)&&r.dimensions===r.vector?.length&&
  typeof r.space==='string'&&!!vector(r);
}

function summary(adapter,rows,bytes){
 const dimensions=[...new Set(rows.map(r=>r.dimensions))].sort((a,b)=>a-b);
 return {encoder:adapter.id,model:adapter.encode?profile(adapter).model:undefined,dimensions,bytes};
}

// One private file per scope. Generations can coexist, but lookup always joins
// against the current authorized ledger snapshot. No chat, excerpts or queries.
export class VectorIndex{
 constructor(root){this.root=join(root,'vectors');this.queue=Promise.resolve();}
 async read(id,metadata){
  let f;
  try{
   if(!(await lstat(this.root)).isDirectory())throw Error();
   f=await open(join(this.root,hash(id)+'.json'),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
   const stat=await f.stat();
   if(!stat.isFile()||stat.nlink!==1||stat.size>128*1024*1024)throw Error();
   const index=JSON.parse(await f.readFile('utf8'));
   if(index.scope===hash(id)&&Array.isArray(index.generations)){
    if(metadata)metadata.bytes=stat.size;
    return index;
   }
  }catch(e){if(e.code!=='ENOENT'&&!(e instanceof SyntaxError))throw e;}
  finally{await f?.close();}
  return {scope:hash(id),generations:[]};
 }
 change(id,mutate,guard){
  const task=this.queue.then(async()=>{
   const index=await this.read(id);
   if(mutate(index)===false)return;
   await mkdir(this.root,{recursive:true,mode:0o700});
   if(!(await lstat(this.root)).isDirectory())throw Error();
   const path=join(this.root,randomUUID()+'.tmp');
   const file=await open(path,'wx',0o600);
   try{
    const serialized=JSON.stringify(index);
    try{await file.writeFile(serialized);await file.sync();}finally{await file.close();}
    await guard();
    await rename(path,join(this.root,hash(id)+'.json'));
    return Buffer.byteLength(serialized);
   }finally{await unlink(path).catch(()=>{});}
  });
  this.queue=task.catch(()=>{});
  return task;
 }
 purge(data){
  const valid=new Map(permittedMemories(data).map(c=>[c.id,c]));
  return this.change(data.projectId,index=>{
   let changed=false;
   for(const g of index.generations){
    const keep=g.rows.filter(r=>valid.has(r.id)&&r.digest===hash(valid.get(r.id).text));
    changed||=keep.length!==g.rows.length;
    g.rows=keep;
   }
   return changed;
  },async()=>{});
 }
 async preview(data,adapter){
  const metadata={bytes:0};
  const index=await this.read(data.projectId,metadata);
  const g=index.generations.find(g=>hash(g.profile)===hash(profile(adapter)));
  const rows=new Map(g?.rows.map(r=>[r.id,r]));
  const claims=permittedMemories(data);
  const compatibleRows=adapter.encode?claims.filter(c=>compatible(rows.get(c.id),c)).map(c=>rows.get(c.id)):[];
  const reusable=compatibleRows.length;
  return {...summary(adapter,compatibleRows,metadata.bytes),eligible:claims.length,reusable,requests:adapter.encode?Math.ceil((claims.length-reusable)/chunk):0};
 }
 async sync(data,adapter,signal,guard,run={}){
  const claims=permittedMemories(data),id=data.projectId;
  const p=profile(adapter),key=hash(p);
  const metadata={bytes:0};
  const index=await this.read(id,metadata);
  const stored=index.generations.find(g=>hash(g.profile)===key);
  const rows=new Map(stored?.rows.map(r=>[r.id,r]));
  const next=new Map(),missing=[];
  for(const c of claims){
   if(compatible(rows.get(c.id),c))next.set(c.id,rows.get(c.id));
   else missing.push(c);
  }
  const reused=next.size;
  const save=async complete=>this.change(id,index=>{
   index.generations=index.generations.filter(g=>hash(g.profile)!==key);
   index.generations.push({profile:p,rows:[...next.values()]});
   if(complete)index.active=key;
  },guard);
  for(let i=0;i<missing.length;i+=chunk){
   signal.throwIfAborted();
   await guard();
   const part=missing.slice(i,i+chunk);
   run.embeddingBatches=(run.embeddingBatches||0)+1;
   const result=await adapter.encode(part.map(text),signal);
   if(result.length!==part.length)throw Error('Incomplete index.');
   part.forEach((c,j)=>{
    const v=vector(result[j]);
    if(v)next.set(c.id,{id:c.id,digest:hash(c.text),space:v.space,dimensions:v.values.length,vector:v.values});
   });
   signal.throwIfAborted();
   metadata.bytes=await save(next.size===claims.length);
  }
  if(!missing.length&&index.active!==key)metadata.bytes=await save(true);
  return {...summary(adapter,[...next.values()],metadata.bytes),vectors:new Map([...next].map(([id,r])=>[id,vector(r)])),reused,indexed:next.size,missing:claims.length-next.size};
 }
}

// Use the same English words and overlapping Chinese compounds for both searches.
function terms(text){
 const result=words(text);
 for(const [han] of text.matchAll(/[\p{Script=Han}]{2,}/gu))
  for(let i=1;i<han.length;i++)result.add(han.slice(i-1,i+1));
 return result;
}

// Directed neighborhoods, then an undirected union. A short rule can be a
// strong match from just one side. Never embed the same saved entry again.
export async function searchSaved(claims,vectors,signal){
 const rows=claims.map(c=>({id:c.id,terms:terms(c.text),vector:vectors.get(c.id)}));
 const df=new Map(),pairs=new Map(),ranks=new Map();
 const phrasesByName=new Map();
 for(const c of claims)for(const phrase of phrases(c.text)){
  if(!phrasesByName.has(phrase))phrasesByName.set(phrase,[]);
  phrasesByName.get(phrase).push(c.id);
 }
 for(const row of rows)for(const token of row.terms)df.set(token,(df.get(token)||0)+1);
 const weight=t=>1+Math.log((rows.length+1)/(df.get(t)+1));
 for(const row of rows)row.mass=[...row.terms].reduce((n,w)=>n+weight(w),0);
 let last=Date.now();
 for(const a of rows){
  if(Date.now()-last>12){await new Promise(resolve=>setTimeout(resolve,0));last=Date.now();}
  signal.throwIfAborted();
  const scores=[],neighbors=[];
  let best=0;
  for(const b of rows){
   if(a===b)continue;
   let shared=0;
   for(const word of a.terms)if(b.terms.has(word))shared+=weight(word);
   const lexical=shared/Math.sqrt(a.mass*b.mass||1);
   best=Math.max(best,lexical);
   const x=a.vector,y=b.vector;
   const semantic=similarity(x,y);
   if(x&&y&&x.space===y.space&&x.values.length===y.values.length)scores.push(semantic);
   neighbors.push({b,lexical,semantic});
  }
  scores.sort((a,b)=>a-b);
  const median=scores[Math.floor((scores.length-1)/2)]||0,peak=scores.at(-1)||0;
  ranks.set(a.id,{best:peak,fifth:scores.at(-5)??-Infinity});
  const flat=scores.length>=8&&peak-median<.025;
  const cutoff=flat?Infinity:scores.length>=8?Math.max(.55,median+.68*(peak-median)):.55;
  for(const {b,lexical,semantic} of neighbors){
   const words=lexical>=Math.max(.10,best*.5),vector=semantic>=cutoff;
   if(!words&&!vector)continue;
   const [id,target]=[a.id,b.id].sort();
   const key=id+'|'+target,old=pairs.get(key);
   // Preserve both independent admission paths. Weak overlap can help order
   // nearby cosine scores even when it cannot nominate a pair on its own.
   const byWords=words||!!old?.lexical,byVector=vector||!!old?.vector;
   pairs.set(key,{id,target,lexical:byWords,vector:byVector,
    score:(byVector?semantic:0)+(byWords?lexical:.2*lexical),semantic});
  }
 }
 // A single loose neighborhood can otherwise send a whole topic to
 // Consolidation. Preserve either side's best hit and mutual top-five
 // neighbors. Word matches and later model nominations stand on their own.
 for(const [key,pair] of pairs){
  const {id,target,semantic}=pair;
  delete pair.semantic;
  if(!pair.vector)continue;
  const a=ranks.get(id),b=ranks.get(target);
  if(semantic<Math.min(a.best,b.best)&&semantic<Math.max(a.fifth,b.fifth)){
   if(pair.lexical){pair.vector=false;pair.score-=semantic;}
   else pairs.delete(key);
  }
 }
 // Keep a narrow lexical path for long, differently worded rules.
 // Both words must be uncommon and the phrase shared by only 2–3 entries.
 for(const [phrase,ids] of phrasesByName){
  if(ids.length<2||ids.length>3||phrase.split(' ').some(w=>df.get(w)>rows.length*.1))continue;
  for(const id of ids)for(const target of ids)if(id<target){
   const key=id+'|'+target;
   const pair=pairs.get(key)||{id,target,vector:false,score:0};
   pair.lexical=true;
   pairs.set(key,pair);
  }
 }
 return pairs;
}

export async function searchClaims(candidates,claims,adapter,vectors,signal,run){
 let inputs=[];
 if(adapter.encode&&vectors.size&&candidates.length){
  try{
   run.embeddingBatches=(run.embeddingBatches||0)+1;
   inputs=(await adapter.encode(candidates.map(text),signal)).map(vector);
   if(inputs.length!==candidates.length){inputs=[];run.embeddingFallback=true;}

  }catch{signal.throwIfAborted();run.embeddingFallback=true;}
 }
 let vectorQueries=0;
 const tokens=claims.map(c=>terms(c.text));
 const segmented=claims.map(c=>words(c.text));
 const frequency=new Map();
 for(const set of tokens)for(const term of set)frequency.set(term,(frequency.get(term)||0)+1);
 const weight=t=>1+Math.log((claims.length+1)/(1+(frequency.get(t)||0)));
 const mass=set=>[...set].reduce((n,t)=>n+weight(t),0);
 const sizes=segmented.map(mass);
 run.flow.flatQueries=0;
 const matches=new Map();
 run.flow.matches=candidates.map((c,i)=>{
  const query=terms(c.text);
  const scores=[],original=words(c.text),size=mass(original);
  const focus=[...original].filter(w=>/\p{L}/u.test(w)&&frequency.get(w)<=claims.length/10)
   .map(term=>({term,extra:c.text.toLowerCase().split(term).length-2})).filter(x=>x.extra>0);
  const rows=claims.map(({id},j)=>{
   const shared=mass([...original].filter(w=>segmented[j].has(w)));
   const adjacent=mass([...query].filter(w=>tokens[j].has(w)));
   // Repeated, uncommon subjects also match a short mention in an older note.
   const bonus=focus.reduce((n,{term,extra})=>n+(segmented[j].has(term)?weight(term)*Math.min(extra,2):0),0);
   const lexical=(shared+2*bonus+.4*(adjacent-shared))/Math.sqrt(size*sizes[j]||1);
   const v=vectors.get(id),q=inputs[i];
   const semantic=similarity(q,v);
   if(q&&v&&q.space===v.space&&q.values.length===v.values.length)scores.push(semantic);
   return {id,lexical,semantic,score:0};
  });
  if(scores.length)vectorQueries++;
  // Calibrate within the compatible query population. A saturated encoder
  // cannot supply a useful absolute cutoff, even with near-unit cosines.
  scores.sort((a,b)=>a-b);
  const median=scores[Math.floor(scores.length/2)]||0,peak=scores.at(-1)||0;
  const flat=scores.length>=8&&median>.9&&peak-median<.08;
  if(flat)run.flow.flatQueries++;
  const threshold=flat ? .999999 : scores.length>=8?Math.max(.55,median+.65*(peak-median),median+.025):.55;
  const minimum=Math.max(.10,rows.reduce((n,r)=>Math.max(n,r.lexical),0)*.45);
  for(const r of rows){
   if(r.lexical<minimum)r.lexical=0;
   if(r.semantic<threshold)r.semantic=0;
  }
  vote(rows,'lexical');vote(rows,'semantic');
  const ids=rows.filter(r=>r.score).sort((a,b)=>b.score-a.score).map(r=>{
   matches.set(r.id,Math.max(matches.get(r.id)||0,r.score));return r.id;
  });
  return {candidate:c.id,ids};
 });
 if(adapter.encode&&claims.length&&vectorQueries<candidates.length)run.embeddingFallback=true;
 run.flow.search={queries:claims.length?candidates.length:0,vectorQueries};
 const byId=new Map(claims.map(c=>[c.id,c]));
 return [...matches].sort((a,b)=>b[1]-a[1]).map(([id])=>byId.get(id));
}
