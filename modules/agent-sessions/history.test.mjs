import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {readCodexHistory} from './codex-thread.mjs';
import {parseLog} from './history.mjs';
import {agentSessions} from './index.mjs';
const id='aaaaaaaa-bbbb-cccc-dddd-000000000000';

test('Codex history pages by exact ID and excludes tools and reasoning without a turn',async t=>{
 const cwd=await mkdtemp(join(tmpdir(),'atlas-export-'));
 t.after(()=>rm(cwd,{recursive:true,force:true}));
 const script=join(cwd,'server.mjs');
 await writeFile(script,`import {createInterface} from 'node:readline';
 createInterface({input:process.stdin}).on('line',line=>{
  const m=JSON.parse(line);
  if(m.method==='initialized')return;
  if(m.method==='initialize')return console.log(JSON.stringify({id:m.id,result:{}}));
  if(m.method!=='thread/items/list'||m.params.threadId!=='${id}'||m.params.sortDirection!=='asc')process.exit(1);
  const result=m.params.cursor==='next'?{data:[{item:{type:'agentMessage',text:'完成'}}]}:
  {nextCursor:'next',data:[{item:{type:'userMessage',content:[{type:'text',text:'Continue'}]}},{item:{type:'reasoning',text:'private'}},{item:{type:'commandExecution',text:'tool'}}]};
  console.log(JSON.stringify({id:m.id,result}));
 });`);
 const entries=await readCodexHistory(process.execPath,{cwd,threadId:id,spawnProcess:(bin,args,options)=>spawn(bin,[script],options)});
 assert.deepEqual(entries.map(m=>[m.role,m.text]),[['user','Continue'],['assistant','完成']]);
});
test('Claude log reader ignores tool results, reasoning, other sessions and sidechains',()=>{
 const entry={type:'assistant',sessionId:id,message:{content:[{type:'text',text:'Visible'},{type:'thinking',text:'secret'}]}};
 const data=parseLog([entry,{...entry,isSidechain:true},{...entry,sessionId:'other'},{type:'user',message:{content:[{type:'tool_result',text:'private'}]}}].map(x=>JSON.stringify(x)).join('\n'),'claude-code',id);
 assert.deepEqual(data.messages.map(m=>m.text),['Visible']);
});
test('custom migration uses the exact source and checks the exported identity',async()=>{
 const source={client:'codex',sessionId:id};
 const driver={createSession:assert.fail,importHistory:async(c,r)=>{assert.deepEqual(r.source,source);return {sessionId:'native'};},exportHistory:async()=>({sessionId:'wrong',messages:[]})};
 const client='plugin:fixture';
 const sessions=agentSessions({clients:[{id:client,label:'Local',protocol:'custom',driver}]});
 assert.deepEqual(await sessions.terminal.create({directory:tmpdir(),client},'Name',source),{reference:'native',imported:true});
 await assert.rejects(sessions.transcript({client,reference:'native'}),/Unexpected session/);
});

test('Claude streams past large tools without treating compaction or private messages as user evidence',async t=>{
 const {readClaudeLog}=await import('./history.mjs');
 const cwd=await mkdtemp(join(tmpdir(),'atlas-claude-'));
 t.after(()=>rm(cwd,{recursive:true,force:true}));
 const file=join(cwd,'log.jsonl');
 const user={sessionId:id,type:'user',message:{content:'Opening message'}};
 const last={sessionId:id,type:'assistant',message:{content:[{type:'thinking',text:'private'},{type:'text',text:'最后一句'}]}};
 await writeFile(file,[user,{...user,isCompactSummary:true},{...user,isMeta:true},{...user,isSidechain:true},{...user,sessionId:'other'},
  {...user,message:{content:[{type:'tool_result',content:'x'.repeat(300000)}]}},last].map(r=>JSON.stringify(r)).join('\n'));
 const full=await readClaudeLog(file,id);
 assert.deepEqual(full.messages.map(m=>m.text),['Opening message','最后一句']);
 assert.equal(full.partial,false);
 const bounded=await readClaudeLog(file,id,{maxLine:500});
 assert.deepEqual(bounded.messages,full.messages);
 assert.equal(bounded.partial,true);
 const limited=await readClaudeLog(file,id,{limit:120});
 assert.equal(limited.messages.length,1);
 assert.equal(limited.partial,true);
});
