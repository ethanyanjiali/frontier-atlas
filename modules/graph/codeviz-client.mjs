import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join,isAbsolute,posix} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {HttpError} from '../../lib/http.mjs';

const failure=message=>new HttpError(message,502);
const idPattern=/^[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/;
export function codevizClient({home=homedir(),read=readFile,fetcher=fetch,sleep=delay,now=Date.now,timeout=180000}={}){
 async function connect(){
  let info,token;
  try{info=JSON.parse(await read(join(home,'Library/Application Support/Codeviz/server.json'),'utf8'));}
  catch{throw failure('Open Codeviz to ask about this codebase.');}
  let url;try{url=new URL(info.agent_url);}catch{throw failure('Update and open Codeviz to enable its agent gateway.');}
  if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||!url.port||url.username||url.password||url.pathname!=='/'||url.search||url.hash||!isAbsolute(info.agent_token_file||''))throw failure('Codeviz gateway discovery is invalid. Restart Codeviz.');
  try{token=(await read(info.agent_token_file,'utf8')).trim();}catch{throw failure('Codeviz agent access is unavailable. Restart Codeviz.');}
  if(token.length<32||token.length>1024||/\s/.test(token))throw failure('Codeviz agent access is invalid. Restart Codeviz.');
  return {origin:url.origin,token};
 }
 async function request(path,{body,authorize=async()=>{}}={}){
  for(let retry=0;retry<2;retry++){
   await authorize();const {origin,token}=await connect();let response;
   try{response=await fetcher(origin+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer '+token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(15000)});}
   catch{throw failure('Could not reach Codeviz. Keep Codeviz open and its codebase connected, then retry.');}
   if(response.status===401&&retry===0){await response.body?.cancel();continue;}
   let result;try{
    let total=0;const parts=[];for await(const chunk of response.body){total+=chunk.length;if(total>2*1024*1024)throw Error('large');parts.push(Buffer.from(chunk));}
    result=JSON.parse(Buffer.concat(parts).toString('utf8'));
   }catch{throw failure('Codeviz returned an unreadable or oversized answer.');}
   if(!response.ok){
    if(response.status===401)throw failure('Codeviz access was rejected. Check Codeviz Settings → Integrations.');
    if(response.status===403)throw failure('Enable “Let tools on this Mac query this box” in Codeviz Settings → Connections.');
    if(response.status===503)throw failure('Connect this machine in Codeviz before asking a question.');
    // Do not expose transport URLs, tokens or arbitrary diagnostic response bodies.
    throw failure('Codeviz could not complete this request. Check the codebase in Codeviz and retry.');
   }
   return result;
  }
 }
 return {async query(target,{action,question,authorize=async()=>{},onActivity=async()=>{}}={}){
  const catalog=await request('/v1/codebases',{authorize});
  const backend=target.backend||'local',machines=(catalog.machines||[]).filter(m=>[m.id,m.label,m.host].includes(backend));
  if(machines.length!==1||machines[0].state!=='connected')throw failure('Connect the linked machine and allow tools in Codeviz Settings → Connections.');
  const machine=machines[0].id;
  const normalize=path=>posix.normalize(path).replace(/\/$/,'')||'/';
  const source=machine==='local'&&target.source.startsWith('~/')?join(home,target.source.slice(2)):target.source;
  if(!source.startsWith('/'))throw failure('For agent questions, link the indexed folder path shown in Codeviz Settings → Codebases.');
  const matches=(catalog.codebases||[]).filter(c=>c.id?.startsWith(machine+'/')&&typeof c.path==='string'&&normalize(c.path)===normalize(source));
  if(matches.length!==1||!idPattern.test(matches[0].id))throw failure('The linked folder is not uniquely indexed in Codeviz. Open it there first, then retry.');
  const codebase=matches[0],base='/v1/codebases/'+codebase.id;
  if(action==='overview'){
   const result=await request(base+'/overview',{authorize});
   return {codebase:codebase.name,revision:result.revision||null,madeAt:result.diagram?.made_at||null,indexerOutdated:!!codebase.indexer_outdated,...bounded(result.markdown||JSON.stringify(result))};
  }
  await onActivity({status:'running',codebase:codebase.name});
  let job=await request(base+'/ask',{body:{question,...(target.path?{component:target.path}:{})},authorize});
  if(!/^[A-Za-z0-9]+$/.test(job.id||''))throw failure('Codeviz did not return a valid question job.');
  const jobPath='/v1/jobs/'+machine+'/'+job.id,deadline=now()+timeout;
  while(!['done','error'].includes(job.status)){
   if(now()>=deadline)throw failure('Codeviz has not answered within three minutes. Check Codeviz and retry.');
   await sleep(2000);job=await request(jobPath,{authorize});
  }
  await authorize();
  if(job.status==='error'||typeof job.result?.answer!=='string'||!job.result.answer.trim())throw failure('Codeviz could not answer this question. Check its codebase and model connection, then retry.');
  return {codebase:codebase.name,model:job.result.model||null,revision:job.result.revision||null,indexerOutdated:!!codebase.indexer_outdated,...bounded(job.result.answer)};
 }};
}
function bounded(text){return {text:text.slice(0,24000),partial:text.length>24000};}
