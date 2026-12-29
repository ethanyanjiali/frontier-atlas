import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtemp,rm,readFile,writeFile,symlink,realpath} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Memory} from './index.mjs';
import {Projects} from '../projects/service.mjs';
import {prepareMemory} from '../projects/memory.mjs';

async function fixture(t){
 const root=await realpath(await mkdtemp(join(tmpdir(),'atlas-mem-')));
 const f={write:true,provider:'fixture',calls:[],messages:[]};
 const generation={async generateText(request){
  assert.equal(request.agentPolicy.toolAccess,'none');
  const input=JSON.parse(request.input);
  if(f.capacity&&input.evidence.reduce((n,row)=>n+row.text.length,0)>f.capacity){
   f.refused=(f.refused||0)+1;
   throw Object.assign(Error('Fixture context exceeded'),{code:'context-length'});
  }
  f.calls.push(input);
  const changes=f.generate?await f.generate(input,request):[{kind:'decision',text:'Keep the catalog',sources:[input.evidence[0].key],replaces:''}];
  return {text:JSON.stringify({changes}),provider:f.provider};
 }};
 const config={preferenceDirectory:join(root,'preferences'),graphId:randomUUID(),directory:join(root,'Memory'),canWrite:async()=>f.write,generation,provider:async()=>f.provider};
 const m=new Memory(config);
 const s=await new Projects({...config,directory:join(root,'Projects'),knowledge:{catalog:async()=>({nodes:[],artifacts:[]})},memories:m,
  sessions:{transcript:async()=>({messages:f.messages})}}).init();
 t.after(async()=>{await s.close();await rm(root,{recursive:true,force:true});});
 const p=await s.create({name:'Test',objective:'Keep the catalog. api_key=abc123'});
 const id=p.id;
 const view=()=>s.longTerm(id);
 const act=async(action,fields={})=>s.longTerm(id,{version:(await view()).version,action,...fields});
 async function run(options={}){
  const {key}=await act('preview',options);
  await act('run',{key,...options});
  await m.jobs.get(id)?.promise;
  return view();
 }
 return Object.assign(f,{m,s,config,p,id,root,act,run,view});
}

test('automatic saving before recall, dedup, manual correction, restore as revision and irreversible forget',async t=>{
 const {run,m,id,act,calls,config}=await fixture(t);
 const first=await run();assert.equal(first.claims.length,1);
 assert.doesNotMatch(JSON.stringify(calls),/abc123/);
 assert.equal((await m.recall(id)).claims[0].origin,'inferred');
 assert.equal((await new Memory(config).recall(id)).claims[0].text,'Keep the catalog');
 assert.equal((await act('preview')).calls,0);
 assert.equal((await run({rebuild:true})).history.length,1);
 const edit=await act('save',{id:first.claims[0].id,kind:'decision',text:'Keep and extend the catalog'});
 assert.equal(edit.claims[0].origin,'manual');
 await assert.rejects(act('save',{version:first.version,kind:'fact',text:'Stale'}),/changed/);
 const restored=await act('restore',{revision:first.history[0].id});
 assert.equal(restored.history.length,3);assert.equal(restored.claims[0].text,'Keep the catalog');
 const erased=await act('forget',{id:restored.claims[0].id});
 assert.equal(erased.claims.length,0);
 assert.equal((await act('history',{revision:first.history[0].id})).claims.length,0);
 assert.equal((await act("history",{revision:edit.history[0].id})).claims.length,0);
 assert.equal((await run({rebuild:true})).pending,undefined);
});

test('stale notes block automatic saving and remain byte-for-byte intact alongside ephemeral session deltas',async t=>{
 const f=await fixture(t),{p,s,root,run,act}=f;
 await prepareMemory(root,p);
 const session=await s.addSession(p.id,{client:'codex',reference:randomUUID(),directory:root,version:p.version});
 await s.store.change(p.id,session.version,d=>{d.sessions[0].memoryFolder=true;});
 f.messages=[{role:'user',text:'Retire exporter, keep catalog'}];
 const note=join(root,'.atlas',p.id,'DECISIONS.md');
 f.generate=async({evidence})=>{
  await writeFile(note,'Newer local correction');
  return [{kind:'fact',text:'Outdated',sources:[evidence[0].key]}];
 };
 const interrupted=await run({native:true});
 assert.match(interrupted.error,/could not verify/);assert.equal(interrupted.claims.length,0);
 delete f.generate;
 await act('discard');await run({native:true});
 assert.equal(await readFile(note,'utf8'),'Newer local correction');
 assert.equal((await s.memory(p.id,{})).total,0);
 f.messages.push({role:'user',text:'Add finding'});
 await run({native:true});
 assert.deepEqual(f.calls.at(-1).evidence.map(e=>e.text),['Add finding']);
});

test('revoking inferences survives rebuild, forged evidence and changed provider fail closed',async t=>{
 const f=await fixture(t);
 const {claims:[item]}=await f.run();
 await f.act('revoke',{id:item.id});
 assert.equal((await f.run({rebuild:true})).claims.length,0);
 const preview=await f.act('preview',{rebuild:true});
 f.provider='changed';
 await assert.rejects(f.act('run',{rebuild:true,key:preview.key}),/changed/);
 f.provider='fixture';f.generate=()=>[{kind:'fact',text:'Bogus',sources:['unknown']}];
 const failed=await f.run({rebuild:true});
 assert.match(failed.error,/stopped/);assert.equal(failed.history.length,2);
});

test('canceled second batch resumes from the first staged batch and never exposes partial claims',async t=>{
 const f=await fixture(t);
 f.capacity=31000;
 for(let n=0;n<6;n++)await f.s.store.change(f.id,undefined,p=>{p.progress.push({id:randomUUID(),at:new Date().toISOString(),text:'a'.repeat(10000)});});
 const started=Promise.withResolvers();
 f.generate=async({evidence},request)=>{
  if(f.calls.length===2){started.resolve();await new Promise(resolve=>request.signal.addEventListener('abort',resolve,{once:true}));}
  return [{kind:'fact',text:'Batch '+f.calls.length,sources:[evidence[0].key]}];
 };
 const running=f.run();await started.promise;await f.act('cancel');
 const stopped=await running;
 assert.equal((await f.m.summary(f.id)).runs[0].status,'canceled');
 assert.equal(stopped.staged,1);assert.equal(stopped.claims.length,0);
 const resumed=await f.act('preview');assert.equal(resumed.done,1);
 assert.ok((await f.run()).claims.length);assert.deepEqual(f.calls[1],f.calls[2]);
});

test('write guard, bad graph identity and missing ledger fail safely without blocking projects',async t=>{
 const f=await fixture(t);
 f.write=false;await assert.rejects(f.act('save',{text:'no',kind:'fact'}),/read-only/);
 f.write=true;await f.act('save',{text:'yes',kind:'fact'});
 await assert.rejects(new Memory({...f.config,graphId:'other'}).view(f.id),/unavailable/);
 const path=f.m.store.path(f.id);
 await rm(path);await assert.rejects(f.view(),/unavailable/);
 await assert.rejects(new Memory(f.config).view(f.id),/unavailable/);
 await symlink(join(f.root,'Projects','projects.json'),path);await assert.rejects(f.view(),/unavailable/);
 assert.equal((await f.s.list()).projects.length,1);
});

test('sharing requires approval, carries only reviewed wording, supports exceptions and never travels to a different library',async t=>{
 const {act,id,m,config,root}=await fixture(t);
 const {claims:[c]}=await act('save',{kind:'preference',text:'Private project A wants shared icons'});
 const second=new Memory({...config,graphId:randomUUID(),directory:join(root,'other')});
 const other=randomUUID();
 const input={scope:'personal',claim:c.id,text:'Reuse icons'};
 await assert.rejects(act('share',input),/Review/);
 await act('share',{...input,scope:'graph',confirm:true});
 assert.equal((await second.view(other)).shared.length,0);
 await act('share',{...input,confirm:true});
 const {shared:[p]}=await second.view(other);
 assert.equal(p.text,'Reuse icons');
 assert.doesNotMatch(JSON.stringify(await second.view(other)),/Private|project A/);
 assert.equal((await second.recall(other)).claims[0].scope,'personal');
 await second.operate(other,{version:null,action:'override',hide:true,id:p.id});
 assert.equal((await second.recall(other)).claims.length,0);
 await second.operate(other,{version:(await second.view(other)).version,action:'override',hide:false,id:p.id});
 assert.equal((await second.recall(other)).claims.length,1);
 await act('unshare',{...p,confirm:true});assert.equal((await second.recall(other)).claims.length,0);
 assert.equal((await m.view(id)).shared.length,1);
 const separate=new Memory({...config,preferenceDirectory:join(root,'otherLibrary')});
 assert.deepEqual((await separate.view(id)).shared,[]);
});

test('workspace projection previews only marked changes, avoids recursive extraction and preserves conflicting edits',async t=>{
 const f=await fixture(t);
 await prepareMemory(f.root,f.p);
 const session=await f.s.addSession(f.id,{client:'codex',reference:randomUUID(),directory:f.root,version:f.p.version});
 await f.s.store.change(f.id,session.version,d=>{d.sessions[0].memoryFolder=true;});
 const path=join(f.root,'.atlas',f.id,'DECISIONS.md');
 // Seed the ledger directly so this test can exercise the two-phase sync
 // independently of the project's automatic projection on save.
 await f.m.operate(f.id,{action:'save',version:(await f.view()).version,kind:'decision',text:'Keep the catalog'});
 const preview=await f.act('sync-preview');
 assert.equal(preview.changes.length,2);
 await writeFile(path,'Local decision\n');
 await assert.rejects(f.act('sync',{key:preview.key}),/changed/);
 assert.equal(await readFile(path,'utf8'),'Local decision\n');
 const next=await f.act('sync-preview');
 await f.act('sync',{key:next.key});
 assert.equal((await f.act('sync-preview')).changes.length,0);
 assert.deepEqual((await f.s.evidence(f.id,{})).rows.find(r=>r.id==='DECISIONS').text,'Local decision\n');
 const edited=(await readFile(path,'utf8')).replace('Keep the catalog','Local correction');
 await writeFile(path,edited);
 await assert.rejects(f.act('sync-preview'),/local edits/);
 assert.equal(await readFile(path,'utf8'),edited);
});

test('late correction replaces a staged idea, review exposes only real redacted evidence',async t=>{
 const f=await fixture(t);
 f.capacity=31000;
 await f.s.addSession(f.id,{client:'codex',reference:randomUUID(),directory:f.root,version:f.p.version});
 f.messages=[{role:'user',text:'Drop catalog'},{role:'assistant',text:'a'.repeat(39000)},{role:'user',text:'Keep catalog. Authorization: Bearer example-secret'}];
 f.generate=({known,evidence})=>evidence.filter(m=>m.role==='user').map(m=>({
  kind:'decision',text:m.text.includes('Keep')?'Keep catalog':'Drop catalog',sources:[m.key],replaces:known[0]?.id||''
 }));
 const result=await f.run({native:true});
 assert.equal(result.claims.length,1);
 const [item]=result.claims;
 assert.equal(item.text,'Keep catalog');
 const rows=await f.act('evidence',{id:item.id});
 assert.equal(rows.length,1);assert.match(rows[0].text,/Keep catalog/);assert.doesNotMatch(rows[0].text,/example-secret/);
 await assert.rejects(f.act('evidence',{id:randomUUID()}),/changed/);
 assert.equal((await f.run({rebuild:true,native:true})).claims.length,1);
});

test('save chat only on confirmation, recheck before commit, restrict extraction to selected messages',async t=>{
 const f=await fixture(t);
 const linked=await f.s.addSession(f.id,{client:'codex',reference:randomUUID(),directory:f.root,version:f.p.version});
 f.messages=[{role:'user',text:'private'},{role:'user',text:'selected'}];
 const preview=await f.act('archive-preview');
 assert.equal(preview.count,2);
 await assert.rejects(f.act('archive-chat',{key:preview.key}),/Review/);
 f.messages[1].text='changed';
 await assert.rejects(f.act('archive-chat',{key:preview.key,confirm:true}),/Review/);
 const {key}=await f.act('archive-preview');
 await f.act('archive-chat',{key,confirm:true});
 assert.equal((await f.act('archive-preview')).count,0);
 assert.equal((await f.s.memory(f.id,{})).total,2);
 assert.equal((await f.s.store.get(f.id)).currentSessionId,linked.currentSessionId);
 assert.equal(f.calls.length,0);
 await f.run({first:2,last:2});
 assert.equal(f.calls[0].evidence.at(-1).text,'changed');
 assert.doesNotMatch(JSON.stringify(f.calls),/private/);
});

test('access changed while generating prevents any further calls or suggestions',async t=>{
 const f=await fixture(t);
 await f.s.addSession(f.id,{client:'codex',reference:randomUUID(),directory:f.root,version:f.p.version});
 f.messages=[{role:'user',text:'b'.repeat(70000)}];
 f.generate=async()=>{
  await f.s.store.change(f.id,undefined,d=>{d.contextRevoked=true;});
  return [];
 };
 const view=await f.run({native:true});
 assert.equal(f.calls.length,1);assert.equal(view.pending,undefined);assert.match(view.error,/stopped/);
});

test('private agent endpoint reads accepted guidance only and honors immediate revocation',async t=>{
 const f=await fixture(t);
 const p=await f.s.addSession(f.id,{client:'codex',reference:randomUUID(),directory:f.root,version:f.p.version});
 const {url,token}=await f.s.bridge.connect(p.id,p.currentSessionId);
 const read=()=>fetch(url+'/memory?projectId='+randomUUID(),{headers:{authorization:'Bearer '+token}});
 assert.deepEqual((await (await read()).json()).claims,[]);
 await f.run();
 const view=await (await read()).json();
 assert.equal(view.claims[0].text,'Keep the catalog');assert.equal(view.claims[0].evidence,undefined);
 const task=await fetch(url+'/memory?task=update+catalog+index',{headers:{authorization:'Bearer '+token}});
 assert.equal((await task.json()).claims[0].text,'Keep the catalog');
 const page=await fetch(url+'/memory?q=catalog+keep&offset=1',{headers:{authorization:'Bearer '+token}});
 assert.deepEqual((await page.json()).claims,[]);
 const invalid=await fetch(url+'/memory?offset=-1',{headers:{authorization:'Bearer '+token}});
 assert.equal(invalid.status,400);
 f.s.bridge.revoke(f.id);
 assert.equal((await read()).status,401);
});

test('restart after final checkpoint needs no second dispatch',async t=>{
 const f=await fixture(t);
 const change=f.m.store.change.bind(f.m.store);
 let writes=0;
 f.m.store.change=(...args)=>++writes===2?Promise.reject(Error('simulated failure')):change(...args);
 const failed=await f.run();
 assert.equal(failed.staged,1);
 assert.match(failed.error,/could not save/);
 const restart=new Memory(f.config);
 const source=options=>f.s.evidence(f.id,options);
 const input={version:failed.version,action:'preview'};
 const preview=await restart.operate(f.id,input,source);
 assert.equal(preview.finalize,true);assert.equal(preview.calls,0);
 await restart.operate(f.id,{...input,action:'run',key:preview.key},source);
 await restart.jobs.get(f.id).promise;
 assert.equal(f.calls.length,1);assert.equal((await restart.view(f.id)).claims.length,1);
 await restart.close();
});

test('local repository evidence is opt-in, excludes code and exposes only Git subjects',async t=>{
 const f=await fixture(t);
 const {execFileSync}=await import('node:child_process');
 const git=(...args)=>execFileSync('/usr/bin/git',args,{cwd:f.root,env:{PATH:'/usr/bin:/bin',GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',HOME:f.root}});
 git('init','-q');
 git('-c','user.email=fixture@example.invalid','-c','user.name=Fixture','commit','--allow-empty','-m','Retain catalog','-m','unselected body');
 await writeFile(join(f.root,'README.md'),'Catalog notes');
 await f.s.addSession(f.id,{client:'codex',reference:randomUUID(),directory:f.root,version:f.p.version});
 assert.equal((await f.s.evidence(f.id,{})).rows.length,1);
 const {rows}=await f.s.evidence(f.id,{git:true,repository:true});
 assert.match(JSON.stringify(rows),/Catalog notes/);assert.match(JSON.stringify(rows),/Retain catalog/);
 assert.doesNotMatch(JSON.stringify(rows),/unselected body|fixture@example/);
});

test('manual guidance wins over an inferred replacement and remains intact after revocation',async t=>{
 const f=await fixture(t);
 const {claims:[manual]}=await f.act('save',{kind:'decision',text:'Keep the catalog'});
 f.generate=({known,evidence})=>[{kind:'decision',text:'Retire the catalog',replaces:known[0].id,sources:[evidence[0].key]}];
 const state=await f.run();
 const alt=state.claims[1];
 assert.ok(alt.conflict);
 const summary=await f.m.summary(f.id);
 assert.equal(summary.runs[0].conflicts,1);
 assert.equal(summary.runs[0].items[0].previous,manual.text);
 assert.equal(summary.runs[0].calls,1);
 assert.deepEqual((await f.m.recall(f.id)).claims.map(c=>c.text),[manual.text]);
 await f.act('revoke',{id:alt.id});
 await f.act('restore',{revision:state.history[0].id});
 assert.equal((await f.view()).claims.length,1);
 await f.act('reinstate',{id:alt.id});
 await f.act('forget',{id:alt.id});
 assert.equal((await f.view()).claims[0].text,manual.text);
 assert.equal((await f.m.summary(f.id)).runs[0].items[0].status,'Forgotten');
});

test('activity records failed attempts without exposing source content',async t=>{
 const f=await fixture(t);
 f.generate=()=>{throw Error('hidden provider response');};
 await f.run();
 const report=await f.m.summary(f.id);
 assert.equal(report.runs[0].status,'failed');
 assert.equal(report.runs[0].reason,'provider');
 assert.doesNotMatch(JSON.stringify(report),/hidden provider|abc123/);
});

test('review of legacy suggestions is still possible without silently publishing them',async t=>{
 const f=await fixture(t);
 const {legacyKey}=await f.m.check(await f.m.store.read(f.id),{},options=>f.s.evidence(f.id,options));
 const item={id:randomUUID(),kind:'decision',origin:'inferred',text:'Legacy',evidence:[]};
 const proposal=randomUUID();
 await f.m.store.change(f.id,null,d=>{d.pending={id:proposal,items:[item],base:null,key:legacyKey,options:{},previous:{}};});
 assert.deepEqual((await f.m.recall(f.id)).claims,[]);
 await f.act('review',{proposal,accept:[item.id]});
 assert.equal((await f.view()).claims[0].text,'Legacy');
});

test('consolidation honors selected prior guidance, invalidates earlier previews and keeps hidden claims intact',async t=>{
 const f=await fixture(t);
 const a=await f.act('save',{kind:'preference',text:'Short sentences'});
 const b=await f.act('save',{kind:'fact',text:'Private fact'});
 const {key}=await f.act('preview');
 await assert.rejects(f.act('prior',{ids:['foreign']}),/changed/);
 await f.act('prior',{ids:[a.claims[0].id]});
 await assert.rejects(f.act('run',{key}),/changed/);
 await f.run();
 assert.deepEqual(f.calls[0].known.map(v=>v.text),['Short sentences']);
 await f.act('prior',{ids:[]});
 const latest=await f.run({rebuild:true});
 assert.deepEqual(f.calls[1].known,[]);
 assert.ok(latest.claims.some(c=>c.id===b.claims[1].id));
 assert.equal(latest.claims.length,3);
 await f.act('prior',{ids:null});
 await f.run({rebuild:true});assert.equal(f.calls[2].known.length,3);
});

test('the desktop Preferences file coexists with shared memory and a legacy folder remains readable',async t=>{
 const {root,config}=await fixture(t);
 const {preferencePath}=await import('./index.mjs');
 const profile=join(root,'preferences');
 await writeFile(profile,'fixture preferences');
 const dir=await preferencePath(root,'library');
 assert.equal(dir,join(root,'atlas-memory-preferences','library'));
 const memory=new Memory({...config,preferenceDirectory:dir});
 assert.deepEqual(await memory.shared(),[]);
 await memory.preferences.change({scope:'personal',text:'Use SI units',confirm:true});
 assert.equal((await memory.shared())[0].text,'Use SI units');
 assert.equal(await readFile(profile,'utf8'),'fixture preferences');
 const legacy=await mkdtemp(join(root,'old-'));
 const {mkdir}=await import('node:fs/promises');
 await mkdir(join(legacy,'preferences'));
 assert.equal(await preferencePath(legacy,'lib'),join(legacy,'preferences','lib'));
});

test('a 64-message rebuild uses short batch keys and resolves them to original evidence',async t=>{
 const f=await fixture(t);
 await f.s.addSession(f.id,{client:'codex',reference:randomUUID(),directory:f.root,version:f.p.version});
 f.messages=Array.from({length:64},(_,i)=>({role:'user',text:'Source '+(i+1)}));
 for(let i=0;i<3;i++)await f.s.store.change(f.id,undefined,p=>p.progress.push({id:randomUUID(),text:'Checkpoint '+i,at:new Date().toISOString()}));
 await f.act('save',{kind:'fact',text:'Previous fact'});
 f.generate=({known,evidence},request)=>{
  const fields=request.jsonSchema.properties.changes.items.properties;
  assert.equal(evidence.length,68);
  assert.deepEqual(fields.sources.items.enum,evidence.map(e=>e.key));
  assert.deepEqual(fields.replaces.enum,['',known[0].id]);
  assert.doesNotMatch(request.input,/checkpoint-|message-|@0/);
  return [{kind:'episode',text:'Discussed the last checkpoint',sources:[evidence.at(-1).key,evidence[3].key]}];
 };
 const state=await f.run({native:true,rebuild:true});
 assert.equal(state.error,undefined);
 const entry=state.claims.at(-1);
 assert.equal(entry.evidence[0].key,'message-64@0');
 assert.match(entry.evidence[1].key,/^checkpoint-.*@0$/);
 assert.deepEqual((await f.act('evidence',{id:entry.id})).map(e=>e.text),['Source 64','Checkpoint 2']);
});

test('a bad citation fails the batch atomically and a restarted rebuild retains its exact preview options',async t=>{
 const f=await fixture(t);
 await f.s.addSession(f.id,{client:'codex',reference:randomUUID(),directory:f.root,version:f.p.version});
 f.messages=[{role:'user',text:'Not selected'},{role:'user',text:'Private evidence phrase'}];
 const opts={rebuild:true,native:true,first:2,last:2,git:false,repository:false};
 f.generate=({evidence})=>[{kind:'fact',text:'First item',sources:[evidence[0].key]},
  {kind:'fact',text:'Private model response',sources:['invented-source']}];
 const failed=await f.run(opts);
 assert.match(failed.error,/batch 1 of 1.*citations/);
 assert.equal(failed.claims.length,0);
 const restart=new Memory(f.config);
 t.after(()=>restart.close());
 const view=await restart.view(f.id);
 assert.deepEqual(view.retry,opts);
 assert.equal(view.error,failed.error);
 const report=await restart.summary(f.id);
 assert.equal(report.runs[0].reason,'citation');
 assert.doesNotMatch(JSON.stringify(report),/invented-source|Private model response|Private evidence phrase/);
 assert.equal(f.calls.length,1);
 delete f.generate;
 const retried=await f.run(view.retry);
 assert.deepEqual(f.calls[1],f.calls[0]);
 assert.equal(retried.retry,undefined);
 assert.equal(retried.error,undefined);
});

test('earlier failed rebuilds offer source selection without guessing why or enabling chat',async t=>{
 const f=await fixture(t);
 await f.m.store.change(f.id,null,d=>{d.runs=[{mode:'rebuild',status:'failed',items:[],calls:1,model:'haiku'}];});
 const view=await f.view();
 assert.match(view.error,/did not record the cause/);
 assert.deepEqual(view.retry,{rebuild:true});
 assert.equal(f.calls.length,0);
});

test('response failures and provider limits have separate safe reasons',async t=>{
 const f=await fixture(t);
 for(const [changes,reason] of [
  [null,'format'],
  [[{kind:'fact',text:'A',sources:['S1'],replaces:'unlisted'}],'replacement'],
  [[{kind:'invalid',text:'A',sources:['S1']}],'entry'],
  [()=>{throw Object.assign(Error('private response'),{code:'subscription-limit'});},'quota']
 ]){
  f.generate=typeof changes==='function'?changes:()=>changes;
  const result=await f.run({rebuild:true});
  assert.equal(result.history.length,0);
  assert.equal((await f.m.summary(f.id)).runs[0].reason,reason);
  assert.doesNotMatch(result.error,/private response/);
 }
});

test('an adaptively divided import skips unsafe suggestions, keeps cited text and records counts only',async t=>{
 const f=await fixture(t);
 // A large advertised window can still encounter a tighter runtime limit.
 f.m.generation.models=async()=>({models:[{id:'large',contextWindow:1200000}],defaultModel:'large'});
 f.capacity=24000;
 const source=async()=>({stamp:'fixture',coverage:'Conversation',rows:Array.from({length:16},(_,i)=>({
  id:'message-'+i,role:'user',text:'文'.repeat(11000)
 }))});
 const secret='api_key=hidden-rejection-text';
 f.generate=({known})=>{
  const fact=text=>({text,kind:'fact',sources:['S1']});
  if(f.calls.length===1)return [fact(secret)];
  if(f.calls.length===3)return [
   {...fact('x'.repeat(1201)),replaces:known[0].id},
   {...fact('wrong kind'),kind:'private-type'},fact(''),fact('line\u0000end'),fact('Valid in a mixed reply')
  ];
  return [fact('Valid batch '+f.calls.length)];
 };
 await f.m.consolidate(f.id,{event:'import',source,native:true,validate:async()=>{}});
 const view=await f.view();
 assert.equal(f.calls.length,8);
 assert.equal(f.refused,7);
 assert.equal(view.error,undefined);
 assert.equal(view.claims.length,7);
 assert.ok(view.claims.some(c=>c.text==='Valid batch 2'));
 assert.ok(view.claims.some(c=>c.text==='Valid in a mixed reply'));
 assert.match(view.skippedMessage,/Skipped 5 suggestions/);
 const run=(await f.m.summary(f.id)).runs[0];
 assert.equal(run.status,'completed');
 assert.equal(run.calls,15);
 assert.deepEqual(run.skipped,{sensitive:1,length:1,kind:1,empty:1,control:1});
 assert.equal(run.skippedMessage,view.skippedMessage);
 assert.doesNotMatch(JSON.stringify([await f.m.store.read(f.id),f.calls,run]),/hidden-rejection-text|private-type|wrong kind/);
});

test('a completely invalid import cannot advance the cursor or leave an unusable checkpoint',async t=>{
 const f=await fixture(t);
 const source=async()=>({stamp:'same',coverage:'Conversation',rows:[{id:'input',role:'user',text:'x'.repeat(42000)}]});
 f.generate=()=>[{kind:'fact',text:'password=hidden-rejection-text',sources:['S1']}];
 await f.m.consolidate(f.id,{event:'import',source,native:true,validate:async()=>{}});
 const restarted=new Memory(f.config);
 t.after(()=>restarted.close());
 const view=await restarted.view(f.id);
 assert.equal(view.lifecycle.status,'failed');
 assert.match(view.error,/No valid suggestions.*potentially sensitive/);
 assert.equal(view.staged,0);
 assert.equal(view.history.length,0);
 const data=await restarted.store.read(f.id);
 assert.deepEqual(data.cursor,{});
 assert.equal((await restarted.check(data,{native:true},source)).preview.calls,1);
 assert.doesNotMatch(JSON.stringify(data),/hidden-rejection-text/);
});

test('resumed batches keep previous rejection counts without copying rejected content',async t=>{
 const f=await fixture(t);
 f.capacity=31000;
 await f.s.store.change(f.id,undefined,p=>{for(let n=0;n<4;n++)p.progress.push({id:randomUUID(),at:new Date().toISOString(),text:'a'.repeat(10000)});});
 f.generate=()=>{
  const fact=text=>({kind:'fact',text,sources:['S1']});
  if(f.calls.length===1)return [fact('A'),fact('')];
  if(f.calls.length===2)throw Error('offline');
  return [fact('B'),fact('api_key=hidden-rejection-text')];
 };
 const stopped=await f.run();
 assert.equal(stopped.staged,1);
 assert.equal(stopped.claims.length,0);
 const resumed=await f.run();
 assert.deepEqual(resumed.last.skipped,{empty:1,sensitive:1});
 assert.equal(resumed.claims.length,2);
 assert.equal(f.calls.length,3);
});

test('a rebuild pins its reviewed model and never reuses checkpoints from another model',async t=>{
 const f=await fixture(t);
 f.capacity=31000;
 f.m.generation.models=async()=>({provider:'fixture',defaultModel:'primary',economyModel:'small',
  models:[{id:'primary',label:'Large'},{id:'small'}]});
 const selected={provider:'fixture',model:'small',rebuild:true};
 for(let i=0;i<5;i++)await f.s.store.change(f.id,undefined,p=>p.progress.push({id:randomUUID(),at:new Date().toISOString(),text:'a'.repeat(10000)}));
 const preview=await f.act('preview',{rebuild:true});
 assert.equal(preview.model,'primary');
 await assert.rejects(f.act('run',{...selected,key:preview.key}),/changed/);
 await assert.rejects(f.act('preview',{...selected,provider:'other'}),/changed/);
 await assert.rejects(f.act('preview',{...selected,model:'unlisted'}),/unavailable/);
 assert.equal(f.calls.length,0);
 const models=[];
 f.generate=({evidence},request)=>{
  models.push(request.model);
  if(models.length===2)throw Error('Stop after staging one batch');
  return [{kind:'fact',text:request.model+' batch '+models.length,sources:[evidence[0].key]}];
 };
 const stopped=await f.run(selected);
 assert.equal(stopped.retry.model,'small');
 assert.equal(stopped.staged,1);
 assert.equal((await f.act('preview',stopped.retry)).done,1);
 assert.equal((await f.act('preview',{rebuild:true})).done,0);
 f.capacity=undefined;
 const next=await f.run({rebuild:true});
 assert.deepEqual(models,['small','small',...Array(preview.calls).fill('primary')]);
 assert.equal(next.last.model,'primary');
 assert.equal(next.claims.length,preview.calls);
 assert.ok(next.claims.every(c=>c.model==='primary'));
});

test('new messages during a build wait for the next run and edits to existing evidence block saving',async t=>{
 const f=await fixture(t);
 await f.s.addSession(f.id,{client:'codex',reference:randomUUID(),directory:f.root,version:f.p.version});
 f.messages=[{role:'user',text:'Original request'}];
 const proposal=()=>[{kind:'decision',text:'Keep the originals',sources:['S2']}];
 f.generate=()=>{f.messages.push({role:'user',text:'Appended while building'});return proposal();};
 const state=await f.run({native:true});
 assert.equal(state.claims.length,1);
 assert.match(state.last.coverage,/Messages 1–1/);
 delete f.generate;
 await f.run({native:true});
 assert.deepEqual(f.calls.at(-1).evidence.map(r=>r.text),['Appended while building']);
 for(const change of [()=>{f.messages[0].role='assistant';},()=>{f.messages[0].text='Changed';},()=>{f.messages.pop();}]){
  f.generate=()=>{change();return proposal();};
  const failed=await f.run({native:true,rebuild:true});
  assert.match(failed.error,/could not verify/);
  assert.equal(failed.history.length,2);
  await f.act('discard');
 }
});

test('after a restart the selected model and original prefix can finish from a checkpoint with zero new calls',async t=>{
 const f=await fixture(t);
 await f.s.addSession(f.id,{client:'codex',reference:randomUUID(),directory:f.root,version:f.p.version});
 f.messages=[{role:'user',text:'Earlier preference'}];
 f.m.generation.models=async()=>({provider:'fixture',defaultModel:'primary',models:[{id:'primary'},{id:'chosen'}]});
 const change=f.m.store.change.bind(f.m.store);
 let writes=0;
 // Only the private checkpoint was persisted before the interruption.
 f.m.store.change=(...args)=>++writes>1?Promise.reject(Error('Offline')):change(...args);
 await f.run({native:true,model:'chosen',rebuild:true});
 f.messages.push({role:'user',text:'Later preference'});
 const m=new Memory(f.config);
 const {retry,version}=await m.view(f.id);
 assert.equal(retry.model,'chosen');
 assert.equal(retry.native,true);
 const source=options=>f.s.evidence(f.id,options);
 const input={...retry,version,resume:true};
 const preview=await m.operate(f.id,{...input,action:'preview'},source);
 assert.equal(preview.finalize,true);assert.equal(preview.calls,0);
 await m.operate(f.id,{...input,action:'run',key:preview.key},source);
 await m.settled(f.id);
 assert.equal(f.calls.length,1);
 assert.equal((await m.view(f.id)).claims.length,1);
 const later=await f.act('preview',{native:true});
 assert.equal(later.changed,1);
 await m.close();
});

test('speculation and routine activity do not become memories or block the evidence cursor',async t=>{
 const f=await fixture(t);
 f.generate=()=>[
  {kind:'fact',text:'The team might have 20 members.',sources:['S1']},
  {kind:'fact',basis:'speculation',text:'Unfounded assertion',sources:['S1']},
  {kind:'procedure',basis:'routine',text:'Wait for the upload',sources:['S1']},
  {kind:'episode',importance:'low',text:'Bumped patch version',sources:['S1']}
 ];
 const view=await f.run();
 assert.equal(view.error,undefined);
 assert.deepEqual(view.claims,[]);
 assert.deepEqual(view.last.skipped,{speculation:2,routine:2});
 assert.equal((await f.act('preview')).calls,0);
});

test('review flags are advisory for facts, while approval protects corrections',async t=>{
 const f=await fixture(t);
 await f.s.addSession(f.id,{client:'codex',reference:randomUUID(),directory:f.root,version:f.p.version});
 f.messages=[{role:'assistant',text:'The team has 20 members.'}];
 f.generate=({evidence})=>[{kind:'fact',text:'The team has 20 members.',sources:[evidence.at(-1).key]}];
 const before=await f.run({native:true});
 const item=before.claims[0];
 assert.ok(before.reviewReasons[item.id]);
 assert.deepEqual((await f.m.recall(f.id)).claims.map(c=>c.text),[item.text]);
 assert.ok((await f.m.summary(f.id)).entries[0].reason);
 await f.act('prior',{ids:[item.id]});
 f.generate=()=>[];
 await f.run({native:true,rebuild:true});
 assert.equal(f.calls.at(-1).known[0].text,item.text);
 await f.act('approve',{id:item.id});
 const reopened=new Memory(f.config);
 const updated=await reopened.view(f.id),approved=updated.claims.find(c=>c.id===item.id);
 assert.ok(approved.approvedAt);
 assert.equal(approved.origin,'inferred');
 assert.deepEqual(approved.evidence,item.evidence);
 assert.equal(updated.reviewReasons[item.id],undefined);
 assert.equal((await reopened.summary(f.id)).entries.find(c=>c.id===item.id).reason,'');
 assert.deepEqual((await reopened.recall(f.id)).claims.map(c=>c.text),[item.text]);
 await assert.rejects(f.act('approve',{id:item.id}),/unapproved/);
 f.messages.push({role:'user',text:'Correction, the team has 80 members.'});
 f.generate=({known,evidence})=>[{kind:'fact',text:'Correction',replaces:known[0].id,sources:[evidence.at(-1).key]}];
 const after=await f.run({native:true});
 const conflict=after.claims.find(c=>c.conflict);
 assert.ok(conflict);
 await assert.rejects(f.act('approve',{id:conflict.id}),/resolve/);
 assert.deepEqual((await f.m.recall(f.id)).claims.map(c=>c.text),[item.text]);
 await f.act('revoke',{id:item.id});
 assert.deepEqual((await f.m.recall(f.id)).claims,[]);
 await f.act('reinstate',{id:item.id});
 assert.ok((await f.m.recall(f.id)).claims[0].approvedAt);
 await f.act('forget',{id:item.id});
 assert.equal((await f.m.summary(f.id)).entries.some(c=>c.id===item.id),false);
});

test('bounded recall covers early and late decisions and pages every permitted result once',async()=>{
 const {recallPage}=await import('./recall.mjs');
 const rows=Array.from({length:160},(_,i)=>({kind:i%3?'decision':'procedure',text:'Opening '+i+' '+('x'.repeat(150))+' 结束',origin:'inferred',evidence:[{role:'user'}]}));
 const data={version:'test',revisions:[{claims:[...rows,{kind:'fact',origin:'manual',text:'Reviewed'}, {...rows[0],conflict:true,text:'hidden'}]}],hidden:['private']};
 const shared=[{id:'g',scope:'graph',text:'graph'},{id:'private',scope:'personal',text:'private'},{id:'p',scope:'personal',text:'personal'}];
 const first=recallPage(data,shared);
 assert.equal(first.claims[0].text,'Reviewed');
 assert.ok(first.claims.some(c=>c.text===rows[0].text));
 assert.ok(first.claims.some(c=>c.text===rows.at(-1).text));
 assert.ok(first.more);
 const all=[];
 for(let page=first;page;page=page.more?recallPage(data,shared,{offset:page.nextOffset}):null){
  assert.ok(page.claims.length&&page.claims.reduce((n,r)=>n+r.text.length+100,0)<=6000);
  all.push(...page.claims.map(c=>c.text));
 }
 assert.deepEqual(all.slice(-2),['graph','personal']);
 assert.equal(all.length,163);
 assert.equal(new Set(all).size,163);
 assert.deepEqual(recallPage(data,shared,{q:'结束 157 OPENING'}).claims.map(c=>c.text),[rows[157].text]);
 assert.throws(()=>recallPage(data,shared,{offset:-1}),/offset/);
});

test('a later correction can find a matching early choice beyond the newest guidance window',async t=>{
 const f=await fixture(t);
 await f.s.addSession(f.id,{client:'codex',reference:randomUUID(),directory:f.root,version:f.p.version});
 f.generate=({evidence:[row]})=>Array.from({length:40},(_,i)=>({
  kind:'decision',text:i?'Unrelated project detail '+i+' '+'.'.repeat(300):'Keep the legacy catalog',sources:[row.key]
 }));
 assert.equal((await f.run()).claims.length,40);
 f.messages=[{role:'user',text:'Retire the legacy catalog'}];
 f.generate=({known,evidence:[row]})=>[{kind:'decision',text:row.text,replaces:known[0].id,sources:[row.key]}];
 const result=await f.run({native:true});
 assert.equal(f.calls.at(-1).known[0].text,'Keep the legacy catalog');
 assert.ok(f.calls.at(-1).known.length<40);
 assert.equal(result.claims.length,40);
 assert.ok(result.claims.at(-1).replaces);
 assert.equal(result.claims.at(-1).text,'Retire the legacy catalog');
 assert.equal(result.claims.some(c=>c.text==='Keep the legacy catalog'),false);
});

test('a later assistant statement cannot silently remove a user decision within one build',async t=>{
 const f=await fixture(t);
 f.capacity=31000;
 await f.s.addSession(f.id,{client:'codex',reference:randomUUID(),directory:f.root,version:f.p.version});
 f.messages=[{role:'user',text:'Keep the catalog'},{role:'assistant',text:'z'.repeat(35000)},{role:'assistant',text:'Maybe retire the catalog'}];
 f.generate=({known,evidence})=>evidence.filter(m=>m.text.includes('the catalog')&&m.role!=='project').map(m=>({
  kind:'decision',text:m.text,sources:[m.key],replaces:known[0]?.id||''
 }));
 const result=await f.run({native:true});
 assert.equal(result.claims.length,2);
 assert.equal(result.claims[1].conflict,true);
 assert.deepEqual((await f.m.recall(f.id)).claims.map(c=>c.text),['Keep the catalog']);
});

test('an injected encoder only sees permitted, redacted text and one model decides the match',async t=>{
 const f=await fixture(t),requests=[];
 f.m.embedding={id:'fixture-encoder-v2',encode:async texts=>{requests.push(texts);return texts.map(()=>[1,0]);}};
 const a=await f.act('save',{kind:'preference',text:'Keep short sentences'});
 await f.act('save',{kind:'fact',text:'Excluded subject'});
 await f.act('prior',{ids:[a.claims[0].id]});
 await f.s.addSession(f.id,{client:'codex',reference:randomUUID(),directory:f.root,version:f.p.version});
 const at='2025-03-04T00:00:00.000Z';
 f.messages=[{role:'user',text:'For this demo use a mock server',at}];
 f.generate=({known,evidence},request)=>{
  assert.deepEqual(known.map(c=>c.text),['Keep short sentences']);
  assert.deepEqual(request.jsonSchema.properties.changes.items.properties.volatility.enum,['low','medium','high']);
  assert.match(request.instructions,/never replace on similarity/i);
  assert.match(request.instructions,/decision for an adopted project requirement/i);
  assert.match(request.instructions,/preference for recurring taste/i);
  assert.match(request.instructions,/questions with their surrounding user messages/);
  assert.match(request.instructions,/repeatable method of doing or checking work/);
  assert.match(request.instructions,/external reference actually used/);
  assert.match(request.instructions,/setup, comparison, units, outcome and limits/);
  assert.match(request.instructions,/multiple sentences when needed/i);
  assert.doesNotMatch(request.instructions,/one non-empty sentence/);
  assert.match(request.instructions,/consequential transition in a project or one subsystem/);
  assert.match(request.instructions,/even if the resulting rule is already a decision/);
  assert.match(request.instructions,/check for omissions across the entire evidence range/);
  assert.match(request.instructions,/latest supported meaning, its rationale and scope/);
  assert.match(request.instructions,/separate intent from implementation/i);
  return [{kind:'procedure',text:'Use a mock server for this demo',importance:'high',volatility:'high',sources:[evidence.at(-1).key]}];
 };
 const view=await f.run({native:true});
 assert.equal(view.error,undefined);
 assert.equal(requests.length,1);
 assert.equal(f.calls.length,1);
 assert.doesNotMatch(JSON.stringify(requests),/Excluded subject|abc123/);
 assert.match(JSON.stringify(requests),/Keep short sentences/);
 assert.equal(view.claims.length,3);
 const saved=view.claims.at(-1);
 assert.equal(saved.attributes.estimated,true);
 assert.equal(saved.attributes.days,7);
 assert.equal(saved.attributes.anchor,at);
 const summary=await f.m.summary(f.id);
 assert.equal(summary.runs[0].embedding,'fixture-encoder-v2');
 assert.deepEqual(summary.entries.at(-1).attributes,saved.attributes);
 assert.doesNotMatch(JSON.stringify(await f.m.store.read(f.id)),/"vector"|"attributes"/);
});
test('changing encoder invalidates the preview and losing access during search prevents generation',async t=>{
 const f=await fixture(t);
 await f.act('save',{kind:'decision',text:'Use short titles'});
 const preview=await f.act('preview');
 f.m.embedding={id:'fixture',encode:async texts=>{f.write=false;return texts.map(()=>[1]);}};
 await assert.rejects(f.act('run',{key:preview.key}),/changed/);
 await f.run();
 assert.equal(f.calls.length,0);
 assert.equal((await f.view()).claims.length,1);
});

test('condensing is versioned, preserves human choices and suppresses repeats from the same evidence',async t=>{
 const f=await fixture(t);
 const before=await f.run();
 const remembered=before.claims[0];
 const updated=await f.act('save',{kind:'decision',text:'Do not publish'});
 await assert.rejects(f.m.compact(f.id,before.version,[remembered.id]),/changed/);
 await assert.rejects(f.m.compact(f.id,updated.version,[updated.claims[1].id]),/protected/);
 assert.equal(await f.m.compact(f.id,updated.version,[remembered.id]),1);
 const view=await f.run({rebuild:true});
 assert.deepEqual(view.claims.map(c=>c.text),['Do not publish']);
 const restored=await f.act('restore',{revision:updated.history[0].id});
 assert.equal(restored.claims.length,2);
});
test('automatic consolidation retires only rated minor observations and leaves a restorable revision',async()=>{
 const {claim,compact,active,revise}=await import('./claims.mjs');
 const data={revisions:[],rejected:[]};
 const rows=['episode','procedure','fact','decision','preference','episode','fact','fact','procedure'].map((kind,i)=>({
  ...claim(kind,'record '+i,'inferred',[{role:i===5?'user':'assistant'}]),importance:i===6?'high':'low'
 }));
 rows[7].approvedAt=new Date().toISOString();
 delete rows[8].importance;
 revise(data,rows,'backfill');
 assert.equal(compact(data),3);
 assert.deepEqual(active(data),rows.slice(3));
 assert.deepEqual(data.revisions[0].claims,rows);
 assert.equal(compact(data),0);
});

test('task recall distinguishes intent, explicit plans, implementation reports and withdrawn rules without promoting proposals',async t=>{
 const f=await fixture(t);
 await f.s.addSession(f.id,{client:'codex',reference:randomUUID(),directory:f.root,version:f.p.version});
 const at='2026-12-14T17:00:00.000Z';
 f.messages=[
  {role:'user',text:'Should rice go straight to storage?',at},
  {role:'user',text:'Adopt milling for rice, still pending in farm.js',at},
  {role:'user',text:'Retire the grain quota rule',at},
  {role:'user',text:'I verified the carving in the build',at},
  {role:'assistant',text:'The mill is live',at}
 ];
 f.generate=({evidence},request)=>{
  assert.ok(request.jsonSchema.properties.changes.items.properties.designState.enum.includes('planned'));
  return evidence.filter(e=>e.role!=='project').map((row,i)=>({
   kind:'decision',sources:[row.key],text:row.text,
   designState:['proposal','planned','retired','reported','reported'][i],replaces:''
  }));
 };
 const state=await f.run({native:true});
 assert.deepEqual(state.claims.map(c=>c.designLabel),['Planned','Retired','Implementation reported']);
 const match=await f.m.recall(f.id,{task:'fix grain storage and rice milling pipeline'});
 assert.deepEqual(match.claims.map(c=>c.designState),['planned']);
 assert.equal(match.claims[0].evidenceAt,at);
 assert.match(match.claims[0].text,/farm\.js/);
 assert.deepEqual((await f.m.recall(f.id,{task:'unrelated'})).claims,[]);
 assert.deepEqual((await f.m.recall(f.id,{q:'rice unrelated'})).claims,[]);
 assert.equal(f.calls.length,1);
 await f.act('save',{kind:'decision',text:'农舍水稻必须先送到碓坊'});
 assert.equal((await f.m.recall(f.id,{task:'重新检查水稻物流'})).claims[0].designState,'intent');
});

test('large rebuilds can return more than forty distinct cited decisions in one call',async t=>{
 const f=await fixture(t);
 f.m.generation.models=async()=>({models:[{id:'large',contextWindow:272000}],defaultModel:'large'});
 await f.s.addSession(f.id,{client:'codex',reference:randomUUID(),directory:f.root,version:f.p.version});
 f.messages=Array.from({length:45},(_,i)=>({role:'user',text:'Keep rule '+(i+1)+' '+ '文'.repeat(850)}));
 f.generate=({evidence})=>evidence.slice(1).map(({key,text})=>({kind:'decision',text:text.slice(0,18),sources:[key]}));
 const state=await f.run({native:true,rebuild:true});
 assert.equal(state.error,undefined);
 assert.equal(f.calls.length,1);
 assert.equal(state.claims.length,45);
 assert.equal(state.claims.at(-1).evidence[0].key,'message-45@0');
});

test('model-aware builds size evidence up front, preserve offsets and resume without replaying completed parts',async t=>{
 const f=await fixture(t);
 f.m.generation.models=async()=>({defaultModel:'small',models:[{id:'small',contextWindow:16384},{id:'big',contextWindow:272000}]});
 await f.s.addSession(f.id,{client:'codex',reference:randomUUID(),directory:f.root,version:f.p.version});
 f.messages=[{role:'user',text:'文'.repeat(11999)+'🧭'+'a'.repeat(8100)}];
 const input={native:true,rebuild:true};
 const small=await f.act('preview',input);
 assert.ok(small.calls>1);
 assert.equal((await f.act('preview',{...input,model:'big'})).calls,1);
 assert.equal((await f.act('preview',{...input,extractionTokens:999999})).calls,(await f.act('preview',{...input,extractionTokens:8192})).calls);
 assert.equal(f.calls.length,0);
 const accepted=[];
 f.generate=({evidence})=>{
  if(f.calls.length===2)throw Error('Pause');
  accepted.push(...evidence);
  return [{kind:'fact',text:'Page '+f.calls.length,sources:[evidence.at(-1).key]}];
 };
 const options={...input,extractionTokens:2048};
 const stopped=await f.run(options);
 assert.equal(stopped.staged,1);
 assert.equal(stopped.retry.extractionTokens,2048);
 assert.equal((await f.act('preview',stopped.retry)).done,1);
 assert.equal((await f.act('preview',input)).done,0);
 const done=await f.run(stopped.retry);
 assert.equal(done.error,undefined);
 assert.equal(accepted.slice(1).map(e=>e.text).join(''),f.messages[0].text);
 assert.ok(accepted.every(e=>e.text.isWellFormed()));
 const last=done.claims.at(-1);
 const [ref]=await f.act('evidence',{id:last.id});
 assert.equal(ref.text,accepted.at(-1).text);
});

test('provider handoff across restarts re-plans only the unread suffix of a long message',async t=>{
 const f=await fixture(t);
 const text='文字🧭'.repeat(2500);
 const source=async()=>({stamp:'stable',coverage:'chat',rows:[{id:'message-1',role:'user',text}]});
 f.m.generation.models=async()=>({provider:f.provider,defaultModel:'active',models:[{id:'active',contextWindow:f.provider==='fixture'?16384:6144}]});
 let stop=1;
 const accepted=[];
 f.generate=({evidence})=>{
  if(accepted.length===stop)throw Object.assign(Error('Quota'),{code:'subscription-limit'});
  accepted.push(evidence.map(r=>r.text).join(''));
  return [{kind:'decision',text:'Kept '+accepted.length,sources:['S1']}];
 };
 await f.m.consolidate(f.id,{event:'import',native:true,source,validate:async()=>{}});
 assert.equal((await f.view()).staged,1);
 f.provider='antigravity';
 async function resume(done){
  const m=new Memory(f.config);
  t.after(()=>m.close());
  const state=await m.view(f.id);
  const fields={...state.retry,resume:true,version:state.version,provider:f.provider};
  const preview=await m.operate(f.id,{...fields,action:'preview'},source);
  assert.equal(preview.done,done);
  assert.equal(preview.characters,text.length-accepted.join('').length);
  await m.operate(f.id,{...fields,action:'run',key:preview.key},source);
  await m.settled(f.id);
  return m.view(f.id);
 }
 stop=3;
 assert.equal((await resume(1)).staged,3);
 assert.ok(accepted[1].length<accepted[0].length);
 stop=Infinity;
 const done=await resume(3);
 assert.equal(done.error,undefined);
 assert.equal(done.history.length,1);
 assert.ok(accepted.every(part=>part.isWellFormed()));
 assert.equal(accepted.join(''),text);
 let at=0;
 for(const [i,part] of accepted.entries()){
  const ref=done.claims[i].evidence[0];
  assert.equal(ref.key,'message-1@'+at);
  assert.equal(ref.length,part.length);
  at+=part.length;
 }
});

test('import and rebuild keep quoted notes as context and cite the correction alone',async t=>{
 const f=await fixture(t);
 await f.s.addSession(f.id,{client:'antigravity',reference:randomUUID(),directory:f.root,version:f.p.version});
 f.messages=[
  {role:'assistant',text:'<!-- atlas-reviewed:'+'a'.repeat(64)+' -->\n## Saved Atlas memory\nDesktop only.\n<!-- end-atlas-reviewed -->'},
  {role:'assistant',text:'As in our earlier handoff, the app is desktop only.'},
  {role:'user',text:'“Desktop only.”'},
  {role:'user',text:'> Desktop only.\nChange of plan. Build an iOS app too.'}
 ];
 f.generate=({evidence},request)=>{
  assert.match(request.instructions,/Omit restatements/);
  const [notes,recap,quote,change]=evidence.filter(e=>['user','assistant'].includes(e.role));
  assert.ok(notes.contextOnly&&quote.contextOnly&&!change.contextOnly);
  return [
   {kind:'decision',text:'Desktop only',sources:[notes.key,quote.key]},
   {kind:'fact',text:'Limited to desktop',sources:[recap.key],basis:'restatement'},
   {kind:'decision',text:'Build an iOS app too',sources:[quote.key,change.key],basis:'supported'}
  ];
 };
 for(const rebuild of [false,true]){
  const state=await f.run({native:true,rebuild});
  assert.deepEqual(state.claims.map(c=>c.text),['Build an iOS app too']);
  const rows=await f.act('evidence',{id:state.claims[0].id});
  assert.deepEqual(rows.map(r=>r.text),[f.messages.at(-1).text]);
 }
 assert.equal(f.calls.length,2);
});

test('A published import prefix skips only identical messages and unlink leaves project knowledge intact',async t=>{
 const f=await fixture(t);
 const p=await f.s.addSession(f.id,{client:'codex',reference:randomUUID(),directory:f.root,version:f.p.version});
 const session=p.sessions[0];
 f.messages=[{role:'user',text:'Keep the catalog'}];
 await f.run({native:true});
 const prefix=(await f.m.store.read(f.id)).prefixes[session.id];
 assert.equal(prefix.count,1);
 f.s.sessions.codexDelta=async()=>({messages:f.messages});
 const range={from:{bytes:0},to:{bytes:200},session:session.id,reference:session.reference,prefix};
 f.messages.push({role:'user',text:'Add a shelf'});
 const preview=await f.act('archive-preview');
 await f.act('archive-chat',{key:preview.key,confirm:true});
 const {dreamSource}=await import('../projects/dream-source.mjs');
 const source=dreamSource(f.s,await f.s.store.get(f.id));
 const legacy=await source.archived((await f.m.store.read(f.id)).cursor);
 assert.deepEqual(legacy[session.id],prefix);
 assert.deepEqual(await source.archived({}),{});
 assert.deepEqual((await f.s.evidence(f.id,{range})).rows.map(r=>r.text),['Add a shelf']);
 f.messages[0].text='Rewritten';
 assert.equal((await f.s.evidence(f.id,{range})).rows.length,2);
 await f.s.disconnect(f.id,{version:(await f.s.store.get(f.id)).version,sessionId:session.id});
 await assert.rejects(f.s.evidence(f.id,{range}));
 assert.equal((await f.m.recall(f.id)).claims[0].text,'Keep the catalog');
 assert.equal((await f.view()).claims.length,1);
});
