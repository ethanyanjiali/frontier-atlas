import {codexImporter,codexIndex,codexLog,inspectCodex,codexBoundary,codexRecent} from './codex-import.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm,appendFile,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {join} from 'node:path';

test('bounded local import skips oversized tool rows but retains a late correction and verifies identity',async t=>{
 const root=await mkdtemp(join(tmpdir(),'session-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const id=randomUUID(),path=join(root,'log.jsonl');
 await writeFile(join(root,'session_index.jsonl'),JSON.stringify({id,thread_name:'Catalog',updated_at:'2026-12-26'})+'\n');
 assert.equal((await codexIndex(root,'catalog'))[0].id,id);
 await writeFile(path,JSON.stringify({type:'session_meta',payload:{id,cwd:root}})+'\n');
 const activity=async()=>({path,identity:'fixture'});
 const importer=codexImporter(root,activity),link='codex://threads/'+id;
 assert.equal(importer.normalize(link),id);
 assert.equal(importer.normalize(id.toUpperCase()),id);
 assert.equal(importer.normalize('https://example.com/'+id),null);
 assert.equal(importer.normalize(link+'/extra'),null);
 assert.equal((await importer.search(link))[0].id,id);
 assert.equal((await inspectCodex(activity,id)).cwd,root);
 await assert.rejects(inspectCodex(activity,randomUUID()),/mismatch/);
 const message=(text,role='user')=>JSON.stringify({type:'response_item',payload:{type:'message',role,content:[{type:'input_text',text}]}})+'\n';
 await appendFile(path,message('Retire both')+message('do not include','developer')+message('<environment_context>ignore'));
 const row=JSON.stringify({type:'response_item',payload:{type:'function_call_output',output:'x'.repeat(5*1024*1024)}})+'\n';
 for(let i=0;i<13;i++)await appendFile(path,row);
 await appendFile(path,message('Keep the catalog'));
 const result=await codexLog(path,id);
 assert.equal(result.partial,true);
 assert.deepEqual(result.messages.map(m=>m.text),['Retire both','Keep the catalog']);
 await assert.rejects(codexLog(path,randomUUID()),/Unexpected/);
});

test('large screenshots retain surrounding text and byte offsets without relaxing text limits',async t=>{
 const root=await mkdtemp(join(tmpdir(),'session-images-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const id=randomUUID(),path=join(root,'images.jsonl');
 const meta=JSON.stringify({type:'session_meta',payload:{id}})+'\n';
 const message=content=>JSON.stringify({type:'response_item',payload:{type:'message',role:'user',content}})+'\n';
 const text=value=>({type:'input_text',text:value});
 const image=size=>({type:'input_image',image_url:'data:image/png;base64,'+'A'.repeat(size*1024*1024)});
 const example='Use this literal {"image_url":"data:image/png;base64,AAAA"}';
 const first=message([text('前文'),image(2),text(example),image(9),text('後文')]);
 const boundary=Buffer.byteLength(meta+first);
 await writeFile(path,meta+first+message([image(1),text('x'.repeat(4*1024*1024))])+message([text('Later correction')]));
 const preview=await codexLog(path,id,{end:boundary});
 assert.equal(preview.partial,true);
 assert.equal(preview.textIncomplete,false);
 assert.equal(preview.omittedImages,2);
 assert.equal(preview.through,boundary);
 assert.deepEqual(preview.messages.map(m=>m.text),['前文\n'+example+'\n後文']);
 const tail=await codexLog(path,id,{offset:boundary});
 assert.equal(tail.partial,true);
 assert.equal(tail.textIncomplete,true);
 assert.deepEqual(tail.messages.map(m=>m.text),['Later correction']);
 const limited=await codexLog(path,id,{budget:10});
 assert.equal(limited.partial,true);
 assert.equal(limited.textIncomplete,true);
 assert.equal(limited.messages.length,0);
});

test('incremental reads respect both ends of the approved range and reject rewritten history',async t=>{
 const {codexBoundary,codexDelta}=await import('./codex-import.mjs');
 const root=await mkdtemp(join(tmpdir(),'delta-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const id=randomUUID(),path=join(root,'log.jsonl');
 const line=text=>JSON.stringify({type:'event_msg',payload:{type:'user_message',message:text}})+'\n';
 let log=line('earlier');
 await writeFile(path,log);
 const activity=async()=>({path,identity:'fixture',bytes:Buffer.byteLength(log)});
 const from=await codexBoundary(activity,id);
 log+=line('new');await writeFile(path,log);
 const to=await codexBoundary(activity,id);
 log+=line('later');await writeFile(path,log);
 assert.deepEqual((await codexDelta(activity,id,{from,to})).messages.map(m=>m.text),['new']);
 await writeFile(path,log.replace('earlier','changed'));
 await assert.rejects(codexDelta(activity,id,{from,to}),/replaced/);
});

test('import filters internal and archived threads before the limit and preserves genuine titles',async t=>{
 const root=await mkdtemp(join(tmpdir(),'session-index-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const {DatabaseSync}=await import('node:sqlite');
 const db=new DatabaseSync(join(root,'state_10.sqlite'));
 const rows=[];
 function add(thread_name,source,archived=0){
  const id=randomUUID();
  rows.push(JSON.stringify({id,thread_name,updated_at:new Date(rows.length*1000).toISOString()}));
  db.prepare('INSERT INTO threads VALUES (?,?,?)').run(id,source,archived);
  return id;
 }
 db.exec('CREATE TABLE threads(id TEXT PRIMARY KEY, source TEXT, archived INTEGER)');
 const real=add('Project','cli'),sameTitle=add('Guardian review','vscode');
 add('Old','vscode',1);
 add('Renamed',JSON.stringify({subagent:{thread_spawn:{}}}));
 for(let i=0;i<65;i++)add('Guardian review',JSON.stringify({subagent:{other:'guardian'}}));
 db.close();
 await writeFile(join(root,'state_9.sqlite'),'old schema');
 await writeFile(join(root,'session_index.jsonl'),rows.join('\n')+'\n');
 assert.deepEqual((await codexIndex(root)).map(r=>r.id),[sameTitle,real]);
 assert.deepEqual((await codexIndex(root,'guardian')).map(r=>r.id),[sameTitle]);
});

test('index fallback allows exact IDs but preview independently rejects subagent logs',async t=>{
 const root=await mkdtemp(join(tmpdir(),'session-fallback-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const id=randomUUID(),path=join(root,'log.jsonl'),project=randomUUID();
 const index=[{id,thread_name:'Guardian review'},{id:project,thread_name:'Project'}];
 await writeFile(join(root,'session_index.jsonl'),index.map(r=>JSON.stringify(r)).join('\n')+'\n');
 const importer=codexImporter(root,async()=>({path}));
 assert.deepEqual((await importer.search('')).map(r=>r.id),[project]);
 await writeFile(join(root,'state_5.sqlite'),'incompatible');
 assert.deepEqual((await importer.search('')).map(r=>r.id),[project]);
 assert.equal((await importer.search('codex://threads/'+id))[0].id,id);
 await writeFile(path,JSON.stringify({type:'session_meta',payload:{id,source:{subagent:{other:'guardian'}}}})+'\n');
 await assert.rejects(importer.inspect(id),/top-level/);
});

test('recent chat is bounded, pinned and excludes tool output, internal context and subsequent messages',async t=>{
 const root=await mkdtemp(join(tmpdir(),'recent-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const id=randomUUID(),path=join(root,'log.jsonl');
 const message=text=>({type:'response_item',payload:{type:'message',role:'user',content:[{type:'input_text',text}]}});
 const rows=[{type:'session_meta',payload:{id}},{type:'tool',payload:'x'.repeat(9*1024*1024)},
  ...Array.from({length:25},(_,i)=>message('note '+i)),message('<environment_context>ignore'),{type:'tool',payload:'secret'}];
 const body=rows.map(r=>JSON.stringify(r)+'\n').join('');
 await writeFile(path,body);
 const activity=async()=>({path,identity:'fixture',bytes:Buffer.byteLength(body)});
 const to=await codexBoundary(activity,id);
 await appendFile(path,JSON.stringify(message('newer'))+'\n');
 const {messages}=await codexRecent(activity,id,to);
 assert.equal(messages.length,20);
 assert.equal(messages[0].text,'note 5');
 assert.equal(messages.at(-1).text,'note 24');
 await assert.rejects(codexRecent(activity,id,{...to,hash:'bad'}),/changed/);
 await assert.rejects(codexRecent(activity,randomUUID(),to),/mismatch/);
});

test('text-only reads distinguish omitted screenshots from unreadable chat in the same range',async t=>{
 const {codexDelta}=await import('./codex-import.mjs');
 const root=await mkdtemp(join(tmpdir(),'dream-images-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const id=randomUUID(),path=join(root,'log.jsonl');
 const line=(type,payload)=>JSON.stringify({type,payload})+'\n';
 const message=content=>line('response_item',{type:'message',role:'user',content});
 let log=line('session_meta',{id});
 const activity=async()=>({path,identity:'fixture',bytes:Buffer.byteLength(log)});
 await writeFile(path,log);
 const from=await codexBoundary(activity,id);
 const image={type:'input_image',image_url:'data:image/png;base64,'+'A'.repeat(1024*1024)};
 const text=value=>({type:'input_text',text:value});
 log+=message([text('Before'),...Array(6).fill(image),text('After')]);
 log+=line('response_item',{type:'message',role:'assistant',content:[{type:'output_text',text:'OK'}]});
 await writeFile(path,log);
 const to=await codexBoundary(activity,id);
 const delta=await codexDelta(activity,id,{from,to});
 assert.equal(delta.partial,true);
 assert.equal(delta.textIncomplete,false);
 const recent=await codexRecent(activity,id,to);
 assert.equal(recent.partial,false);
 for(const result of [delta,recent]){
  assert.equal(result.omittedImages,6);
  assert.deepEqual(result.messages.map(m=>m.text),['Before\nAfter','OK']);
 }
 for(const bad of ['invalid JSON\n',message([text('Valid'),{type:'input_text'}]),line('event_msg',{type:'user_message',message:null})]){
  await writeFile(path,log+bad);
  const current=async()=>({...await activity(),bytes:Buffer.byteLength(log+bad)});
  const mixed=await codexDelta(current,id,{from,to:await codexBoundary(current,id)});
  assert.equal(mixed.omittedImages,6);
  assert.equal(mixed.textIncomplete,true);
 }
});

test('large Codex compaction snapshots do not block or replay unread messages',async t=>{
 const {codexDelta}=await import('./codex-import.mjs');
 const root=await mkdtemp(join(tmpdir(),'dream-compaction-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const id=randomUUID(),path=join(root,'log.jsonl');
 const line=(type,payload)=>JSON.stringify({timestamp:'2026-12-27T23:07:50.606Z',ordinal:3,type,payload})+'\n';
 const message=text=>line('response_item',{type:'message',role:'user',content:[{type:'input_text',text}]});
 const activity=async()=>({path,identity:'fixture',bytes:(await stat(path)).size});
 await writeFile(path,line('session_meta',{id}));
 const from=await codexBoundary(activity,id);
 await appendFile(path,message('before')+line('compacted',{replacement_history:[]}).slice(0,-4)+'"');
 const chunk='a'.repeat(1024*1024);
 for(let n=0;n<65;n++)await appendFile(path,chunk);
 await appendFile(path,'"]}}\n'+message('after'));
 const delta=async()=>codexDelta(activity,id,{from,to:await codexBoundary(activity,id)});
 const result=await delta();
 assert.deepEqual(result.messages.map(m=>m.text),['before','after']);
 assert.equal(result.textIncomplete,false);
 await appendFile(path,message('compacted'+chunk.repeat(5)));
 assert.equal((await delta()).textIncomplete,true);
});

test('a busy chat pages by whole messages and pins a verifiable boundary for each window',async t=>{
 const {codexDelta}=await import('./codex-import.mjs');
 const root=await mkdtemp(join(tmpdir(),'dream-pages-'));
 t.after(()=>rm(root,{recursive:true,force:true}));
 const id=randomUUID(),path=join(root,'log.jsonl');
 const activity=async()=>({path,identity:'fixture',bytes:(await stat(path)).size});
 await writeFile(path,JSON.stringify({type:'session_meta',payload:{id}})+'\n');
 const from=await codexBoundary(activity,id);
 const text='绿'.repeat(100000);
 const message=n=>JSON.stringify({type:'response_item',payload:{type:'message',role:'user',content:[{type:'input_text',text:n+text}]}})+'\n';
 await appendFile(path,message('1')+message('2'));
 const to=await codexBoundary(activity,id);
 const whole=await codexDelta(activity,id,{from,to,windowed:true,whole:true});
 assert.deepEqual(whole.messages.map(m=>m.text),['1'+text,'2'+text]);
 assert.equal(whole.nextBoundary,undefined);
 assert.equal(whole.through,to.bytes);
 const first=await codexDelta(activity,id,{from,to,windowed:true});
 assert.equal(first.textIncomplete,false);
 assert.equal(first.messages.length,1);
 assert.equal(first.messages[0].text,'1'+text);
 const second=await codexDelta(activity,id,{from:first.nextBoundary,to,windowed:true});
 assert.equal(second.messages.length,1);
 assert.equal(second.messages[0].text,'2'+text);
 assert.equal(second.nextBoundary,undefined);
 assert.equal(second.through,to.bytes);
});
