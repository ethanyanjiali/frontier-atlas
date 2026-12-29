import {lstat,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {records} from './records.mjs';
import {antigravityMemory} from './antigravity-memory.mjs';

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const unavailable=()=>Error('Antigravity desktop history is unavailable. Finish the turn and check the local conversation.');
function folder(raw){
 try{
  const [uri]=JSON.parse(raw);
  if(typeof uri==='string'&&uri.startsWith('file:///'))return fileURLToPath(uri);
 }catch{}
 return '';
}

// Desktop and agy can index each other's conversations. Never use an ACP
// copy, generated summaries or task logs as a substitute for the linked chat.
export function antigravityDesktop(home,readConfig){
 const root=join(home,'.gemini','antigravity');
 async function check(){
  if((await readConfig?.())?.provider==='debug-disabled')throw unavailable();
 }
 async function local(...parts){
  const path=join(root,...parts),info=await lstat(path);
  if(!info.isFile()||info.nlink!==1||await realpath(path)!==join(await realpath(root),...parts))throw unavailable();
  return path;
 }
 async function log(id){
  if(!uuid.test(id))throw unavailable();
  const dir=['brain',id,'.system_generated','logs'];
  return local(...dir,'transcript_full.jsonl').catch(err=>{
   if(err.code!=='ENOENT')throw err;
   return local(...dir,'transcript.jsonl');
  });
 }
 async function list(){
  await check();
  const {DatabaseSync}=await import('node:sqlite');
  const db=new DatabaseSync(await local('conversation_summaries.db'),{readOnly:true,allowExtension:false});
  let rows;
  try{
   db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF');
   rows=db.prepare("SELECT conversation_id AS id,title,last_modified_time AS updated,workspace_uris AS folders FROM conversation_summaries WHERE nesting_depth=0 AND coalesce(parent_conversation_id,'')='' AND source!='CORTEX_TRAJECTORY_SOURCE_CLI' ORDER BY last_modified_time DESC").all();
  }finally{db.close();}
  const found=[];
  for(const row of rows){
   if(!uuid.test(row.id)||!await log(row.id).catch(()=>null))continue;
   found.push({id:row.id,title:row.title.slice(0,200),updated:row.updated,cwd:folder(row.folders)});
  }
  return found;
 }
 async function load(session,id,{statsOnly=false}={}){
  await check();
  const messages=[],path=await log(id);
  let last=-1;
  for await(const {row} of records(path,{acceptFinal:true,skipOversized:prefix=>/"type"\s*:\s*"GENERIC"/.test(prefix)})){
   if(!row||!Number.isSafeInteger(row.step_index)||row.step_index<=last)throw unavailable();
   last=row.step_index;
   if(row.status!=='DONE'||typeof row.content!=='string')continue;
   let role,text;
   if(row.source==='USER_EXPLICIT'&&row.type==='USER_INPUT'){
    role='user';
    const match=/<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/.exec(row.content);
    if(!match&&/<(?:ADDITIONAL_METADATA|USER_REQUEST)>/.test(row.content))throw unavailable();
    text=match?match[1]:row.content;
   }else if(row.source==='MODEL'&&row.type==='PLANNER_RESPONSE'){
    role='assistant';text=row.content;
   }else continue;
   if(text.trim())messages.push({role,...(!statsOnly&&{text:text.trim()}),at:row.created_at});
  }
  if(!messages.length)throw unavailable();
  return {messages,partial:path.endsWith('/transcript.jsonl')};
 }
 const memory=antigravityMemory(list,load,'antigravity-desktop');
 const inspect=async id=>{
  const item=(await list()).find(s=>s.id===id);
  if(!item)throw unavailable();
  const {cwd,updated,title}=item;
  const {size,mtimeMs}=await lstat(await log(id));
  return {cwd,updated,title,size,mtimeMs,surface:'desktop'};
 };
 return {...memory,importer:{...memory.importer,inspect},load};
}

export async function openDesktop(client,id,{platform=process.platform,readConfig,runner}){
 if(platform!=='darwin'||(await readConfig?.())?.provider==='debug-disabled')throw Error('Desktop launch unavailable.');
 if(!(client==='antigravity'&&id===null)&&(!uuid.test(id)||!['codex','antigravity'].includes(client)))throw Error('Invalid desktop conversation.');
 // Antigravity supports opening the application, without a documented thread URL.
 const exact=client==='codex';
 const args=exact?['codex://threads/'+id]:['-b','com.google.antigravity'];
 if((await runner('/usr/bin/open',args,{timeout:15000})).code!==0)throw Error('Could not open the desktop app. Check that it is installed.');
 return {opened:true,exact};
}
