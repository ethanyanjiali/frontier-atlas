import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile,utimes,symlink} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {InboxStore} from './store.mjs';import {inboxService} from './service.mjs';import {envelope} from './envelope.mjs';
async function fixture(run,overrides={}){const dir=await mkdtemp(join(tmpdir(),'atlas-inbox-'));let service;try{const store=await new InboxStore(join(dir,'state.json')).init();const captured=[],removed=[];let locked=false,fail=false;const folder=join(dir,'incoming');service=await inboxService({store,configFile:join(dir,'config.json'),defaultFolder:folder,isReadOnly:async()=>locked,ingest:async input=>{if(fail)throw Error('Source unavailable');captured.push(input);return{id:input.intakeId,title:'Saved'};},removeArtifact:async id=>removed.push(id),...overrides}).init();const put=async(name='one.atlas.txt',text='https://example.com/article')=>{const file=join(folder,name);await writeFile(file,text);await utimes(file,new Date(0),new Date(0));return file;};await service.configure({enabled:true});await service.scan();await run({service,store,folder,dir,captured,removed,put,lock:value=>locked=value,fail:value=>fail=value});}finally{await service?.close();await rm(dir,{recursive:true,force:true});}}
test('saved transport is cleaned only after durable review; accept keeps artifact across reopen',()=>fixture(async({service,store,dir,put,captured,removed})=>{const file=await put();await service.scan();assert.equal(captured.length,1);await assert.rejects(readFile(file),{code:'ENOENT'});const [item]=(await service.status()).items;assert.equal(item.status,'review');assert.equal((await new InboxStore(join(dir,'state.json')).init().then(s=>s.all()))[0].artifactId,item.artifactId);await service.action(item.id,'accept');assert.equal((await service.status()).items.length,0);assert.equal(removed.length,0);await put();await service.scan();assert.equal(captured.length,1);assert.equal((await store.all()).length,1);}));
test('failed captures retain links, back off and retry; discard trashes only its saved artifact',()=>fixture(async({service,put,fail,captured,removed})=>{const file=await put();fail(true);await service.scan();const [item]=(await service.status()).items;assert.equal(item.status,'error');assert.match(await readFile(file,'utf8'),/example/);fail(false);await service.scan();assert.equal(captured.length,0);await service.action(item.id,'retry');assert.equal(captured.length,1);await service.action(item.id,'discard');assert.equal(removed.length,1);assert.equal((await service.status()).items.length,0);}));
test('read-only, disabled, unfinished files and symlinks are not ingested',()=>fixture(async({service,put,lock,captured,folder})=>{const file=await put();lock(true);await service.scan(true);assert.equal(captured.length,0);assert.match((await service.status()).lastError,/read-only/);await assert.rejects(service.configure({enabled:false}),/read-only/);lock(false);await service.configure({enabled:false});await service.scan(true);assert.equal(captured.length,0);await utimes(file,new Date(),new Date());await symlink(file,join(folder,'link.atlas.txt'));await service.configure({enabled:true});await service.scan();assert.equal(captured.length,0);}));
test('malformed input remains actionable; changed transport cannot be deleted by an old receipt',()=>fixture(async({service,put,folder})=>{await put('bad.atlas.txt','not a url');await service.scan();const [bad]=(await service.status()).items;assert.equal(bad.status,'error');await writeFile(join(folder,bad.filename),'https://example.com/replacement');await service.action(bad.id,'discard');assert.equal(await readFile(join(folder,bad.filename),'utf8'),'https://example.com/replacement');}));
test('scans coalesce and drain the queued batch',()=>fixture(async({service,put,captured})=>{for(let i=0;i<8;i++)await put(i+'.atlas.txt','https://example.com/'+i);await Promise.all([service.scan(),service.scan(),service.scan()]);assert.equal(captured.length,8);await service.scan();assert.equal(captured.length,8);}));
test('link envelopes reject credential URLs and unsupported versions; IDs are deterministic',()=>{assert.throws(()=>envelope(Buffer.from('https://user:password@example.com'),'a.atlas.txt'));assert.throws(()=>envelope(Buffer.from('{"version":2}'),'a.atlas.json'));const a=envelope(Buffer.from('https://example.com'),'a.atlas.txt');assert.deepEqual(a,envelope(Buffer.from('https://example.com'),'a.atlas.txt'));});

test('cleanup failure retries without recapturing committed artifact',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-inbox-cleanup-'));let service;try{
 const store=await new InboxStore(join(dir,'state.json')).init();let calls=0,fail=true;const file=join(dir,'input','one.atlas.txt');
 service=await inboxService({store,configFile:join(dir,'config.json'),defaultFolder:join(dir,'input'),isReadOnly:async()=>false,ingest:async()=>{calls++;return{id:'artifact',title:'Saved'};},removeArtifact:async()=>{},removeFile:async path=>{if(fail)throw Error('Cloud busy');await rm(path);}}).init();
 await service.configure({enabled:true});await service.scan();await writeFile(file,'https://example.com');await utimes(file,new Date(0),new Date(0));await service.scan();assert.equal(calls,1);assert.equal((await service.status()).items[0].status,'review');assert.match((await service.status()).lastError,/cleanup/);fail=false;await service.scan();assert.equal(calls,1);await assert.rejects(readFile(file),{code:'ENOENT'});
 }finally{await service?.close();await rm(dir,{recursive:true,force:true});}
});
test('untrusted imported receipts cannot escape the intake folder',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-inbox-invalid-'));try{const id='a'.repeat(64),file=join(dir,'state.json');await writeFile(file,JSON.stringify({schema:1,items:{[id]:{id,filename:'../outside.atlas.txt',digest:id,status:'review',at:'2026-01-01'}}}));await assert.rejects(new InboxStore(file).init(),/Invalid/);}finally{await rm(dir,{recursive:true,force:true});}
});

test('readable-folder migration preserves old Shortcut delivery and receipts after restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-inbox-name-'));let service;try{
 const {mkdir}=await import('node:fs/promises');const legacy=join(dir,'old-uuid'),friendly=join(dir,'AI--old-uuid'),configFile=join(dir,'config.json');await mkdir(legacy);await writeFile(configFile,JSON.stringify({enabled:true,folder:legacy}));
 const file=join(legacy,'old.atlas.txt');await writeFile(file,'https://example.com/old');await utimes(file,new Date(0),new Date(0));const calls=[];
 const store=await new InboxStore(join(dir,'state.json')).init();const options={store,configFile,defaultFolder:friendly,legacyFolder:legacy,isReadOnly:async()=>false,ingest:async item=>{calls.push(item);return{id:item.intakeId,title:'Saved'};},removeArtifact:async()=>{}};
 service=await inboxService(options).init();await service.scan();assert.equal((await service.status()).config.folder,friendly);assert.equal(calls.length,1);await assert.rejects(readFile(file),{code:'ENOENT'});await service.close();service=await inboxService(options).init();await service.scan();
 for(const [folder,name] of [[legacy,'legacy'],[friendly,'new']]){const f=join(folder,name+'.atlas.txt');await writeFile(f,'https://example.com/'+name);await utimes(f,new Date(0),new Date(0));}
 await service.scan();assert.equal(calls.length,3);assert.equal((await service.status()).items.length,3);
 }finally{await service?.close();await rm(dir,{recursive:true,force:true});}
});

test('automatic collection needs no enable step and supersedes saved disabled setting',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-inbox-auto-'));let service;try{
 const {mkdir}=await import('node:fs/promises');const folder=join(dir,'incoming'),configFile=join(dir,'config.json');await mkdir(folder);await writeFile(configFile,JSON.stringify({enabled:false,folder}));const file=join(folder,'shared.atlas.txt');await writeFile(file,'https://example.com/shared');await utimes(file,new Date(0),new Date(0));let captures=0;
 service=await inboxService({store:await new InboxStore(join(dir,'state.json')).init(),configFile,defaultFolder:folder,automatic:true,isReadOnly:async()=>false,ingest:async()=>{captures++;return{id:'saved',title:'Shared'};},removeArtifact:async()=>{}}).init();await service.scan();assert.equal(captures,1);assert.equal((await service.status()).items[0].status,'review');await assert.rejects(readFile(file),{code:'ENOENT'});
 }finally{await service?.close();await rm(dir,{recursive:true,force:true});}
});

test('reading an Inbox item persists independently of processing; read items can still be discarded',()=>fixture(async({service,store,put,removed,dir})=>{
 await put();await service.scan();const [item]=(await service.status()).items;
 await service.action(item.id,'read');const [read]=(await service.status()).items;assert.equal(read.status,'review');assert.ok(read.readAt);assert.equal(removed.length,0);
 assert.equal((await new InboxStore(join(dir,'state.json')).init().then(s=>s.all()))[0].readAt,read.readAt);
 await service.action(item.id,'read');assert.equal((await store.all())[0].readAt,read.readAt);
 await service.action(item.id,'discard');assert.equal((await service.status()).items.length,0);assert.deepEqual(removed,[item.artifactId]);
}));

test('Keep publishes before clearing review and leaves review available when publication fails',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-inbox-keep-'));let service;try{
 const {mkdir}=await import('node:fs/promises');const folder=join(dir,'incoming');await mkdir(folder);const file=join(folder,'one.atlas.txt');await writeFile(file,'https://example.com');await utimes(file,new Date(0),new Date(0));const store=await new InboxStore(join(dir,'state.json')).init();let fail=true,published=0;
 service=await inboxService({store,configFile:join(dir,'config.json'),defaultFolder:folder,automatic:true,isReadOnly:async()=>false,ingest:async()=>({id:'artifact',title:'Pending'}),removeArtifact:async()=>{},keepArtifact:async()=>{assert.equal((await store.all())[0].status,'review');if(fail)throw Error('Disk unavailable');published++;}}).init();await service.scan();const [item]=(await service.status()).items;await assert.rejects(service.action(item.id,'accept'),/Disk unavailable/);assert.equal((await service.status()).items.length,1);fail=false;await service.action(item.id,'accept');assert.equal(published,1);assert.equal((await service.status()).items.length,0);
 }finally{await service?.close();await rm(dir,{recursive:true,force:true});}
});

test('36 links drain with three captures at a time and existing review remains usable',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-inbox-burst-'));let service,release;try{
 const folder=join(dir,'incoming'),store=await new InboxStore(join(dir,'state.json')).init();let running=0,maximum=0,calls=0,block=false;const gate=new Promise(r=>release=r);
 service=await inboxService({store,configFile:join(dir,'config.json'),defaultFolder:folder,automatic:true,isReadOnly:async()=>false,ingest:async input=>{calls++;running++;maximum=Math.max(maximum,running);if(block)await gate;running--;return{id:input.intakeId,title:'Saved'};},removeArtifact:async()=>{}}).init();await service.scan();
 const put=async(i)=>{const file=join(folder,i+'.atlas.txt');await writeFile(file,'https://example.com/'+i);await utimes(file,new Date(0),new Date(0));};await put('old');await service.scan();const old=(await service.status()).items[0];block=true;
 for(let i=0;i<36;i++)await put(i);const scan=service.scan();while(running<3)await new Promise(r=>setImmediate(r));assert.equal(maximum,3);await service.action(old.id,'read');await service.action(old.id,'accept');assert.ok(!(await service.status()).items.some(i=>i.id===old.id));release();await scan;assert.equal(calls,37);assert.equal(maximum,3);assert.equal((await service.status()).items.filter(i=>i.status==='review').length,36);
 }finally{release?.();await service?.close();await rm(dir,{recursive:true,force:true});}
});

test('status caps visible receipts but counts every unread receipt and retains overflow',()=>fixture(async({service,store})=>{
 for(let i=0;i<105;i++){const id=i.toString(16).padStart(64,'0');await store.save({id,digest:id,filename:i+'.atlas.txt',status:'review',at:new Date(1700000000000+i*1000).toISOString()});}
 const first=await service.status();assert.equal(first.items.length,100);assert.equal(first.total,105);assert.equal(first.unreadCount,105);assert.equal(first.items[0].id,(104).toString(16).padStart(64,'0'));
 await service.action(first.items[0].id,'accept');const next=await service.status();assert.equal(next.items.length,100);assert.equal(next.total,104);assert.equal(next.unreadCount,104);assert.equal(next.items.at(-1).id,'4'.padStart(64,'0'));assert.equal((await store.all()).length,105);
}));

for(const status of [404,503])test(`Inbox stale artifact lookup ${status} does not masquerade as a successful preview`,()=>fixture(async({service,store,put})=>{
 await put();await service.scan();const [item]=(await service.status()).items;
 assert.equal(item.unavailable,status===404?true:undefined);
 assert.equal(item.artifactId===null,status===404);
 assert.equal(item.status,status===404?'error':'review');
 assert.equal((await store.get(item.id)).status,'review');
 if(status===404){await service.action(item.id,'discard');assert.equal((await service.status()).items.length,0);}
 },{getProcessing:async()=>{throw Object.assign(Error('Lookup failed'),{status});},removeArtifact:async()=>{throw Object.assign(Error('Not found'),{status:404});}}));
