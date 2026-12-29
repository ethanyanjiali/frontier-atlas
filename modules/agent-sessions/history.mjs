// Explicit project history reads only. Never ask the outgoing model for a report.
import {open,mkdtemp,rm,stat} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {records} from './records.mjs';
import {codexLog} from './codex-import.mjs';
import {readCodexHistory} from './codex-thread.mjs';

async function boundedText(path){
 const file=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW);
 try{
  const info=await file.stat();
  if(!info.isFile()||info.size>64*1024*1024)throw Error('History unavailable');
  return (await file.readFile('utf8'));
 }finally{await file.close();}
}
export function parseLog(text,client,id){
 const messages=[];
 let partial=false;
 for(const line of text.split('\n')){
  if(!line.trim())continue;
  let item;
  try{item=JSON.parse(line);}catch{partial=true;continue;}
  if(client==='codex'){
   if(item.type==='session_meta'&&item.payload?.id!==id)throw Error('Unexpected session');
   if(item.type!=='event_msg'||!['user_message','agent_message'].includes(item.payload?.type))continue;
   messages.push({role:item.payload.type==='user_message'?'user':'assistant',text:item.payload.message,at:item.timestamp});
  }else{
   const message=claudeMessage(item,id);
   if(message)messages.push(message);
  }
 }
 return {messages,partial};
}

function claudeMessage(item,id){
 if(!item||item.sessionId&&item.sessionId!==id||item.isSidechain||item.isMeta||item.isCompactSummary||!['user','assistant'].includes(item.type))return;
 const body=item.message?.content;
 const text=typeof body==='string'?body:Array.isArray(body)?body.filter(b=>b?.type==='text'&&typeof b.text==='string').map(b=>b.text).join('\n'):'';
 if(text)return {role:item.type,text,at:item.timestamp};
}

// Tool output can dwarf the conversation. Bound individual records and the
// extracted transcript independently of the size of the native log.
export async function readClaudeLog(path,id,{maxLine,limit=64*1024*1024,statsOnly=false}={}){
 const messages=[];
 let partial=false;
 for await(const {row} of records(path,{maxLine,acceptFinal:true})){
  if(!row){partial=true;continue;}
  const message=claudeMessage(row,id);
  if(!message)continue;
  if(statsOnly){messages.push({role:message.role,at:message.at});continue;}
  limit-=Buffer.byteLength(message.text)+100;
  if(limit<0){partial=true;break;}
  messages.push(message);
 }
 return {messages,partial};
}
export function historyReader({activity,readConfig,binary,profile,environment,runner,readAntigravity}){
 return async(session,id)=>{
  const config=await readConfig();
  if(config.provider==='debug-disabled')throw Error('Disabled');
  const options={env:environment(),prefixArgs:profile.args||[],cwd:session.directory||tmpdir()};
  if(session.client==='codex'){
   const local=await activity('codex',id,{includePath:true});
   if(local?.path&&(session.surface==='desktop'||local.bytes>64*1024*1024))return codexLog(local.path,id);
   const exe=!profile.executable&&config.codexBinary&&config.codexBinary!=='codex'?config.codexBinary:await binary('codex');
   try{
    const messages=await readCodexHistory(exe,{...options,threadId:id});
    if(messages.length)return {messages};
   }catch{/* Older CLIs can expose the exact local rollout instead. */}
  }
  if(['codex','claude-code'].includes(session.client)){
   const info=await activity(session.client,id,{refresh:true,includePath:true});
   if(!info?.path)throw Error('Missing session');
   if(session.client==='codex')return codexLog(info.path,id);
   return readClaudeLog(info.path,id);
  }
  if(session.client==='antigravity'){
   // An old workspace can be gone when moving from the CLI to desktop.
   if(!(await stat(options.cwd).catch(()=>null))?.isDirectory())options.cwd=tmpdir();
   return readAntigravity(await binary('agy'),id,{...options,transcript:true});
  }
  if(session.client==='grok'){
   const cwd=await mkdtemp(join(tmpdir(),'atlas-export-'));
   try{
    const file=join(cwd,'export.md');
    const result=await runner(await binary('grok'),[...options.prefixArgs,'export',id,file],{cwd,env:options.env,timeout:30000});
    if(result.code!==0)throw Error('Export unavailable');
    return {messages:[{role:'transcript',text:await boundedText(file)}]};
   }finally{await rm(cwd,{recursive:true,force:true});}
  }
 };
}
