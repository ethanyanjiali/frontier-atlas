import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,stat} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {startLocalIntake} from './local-intake.mjs';import {appItem,APP_ITEM_LIMIT} from './app-item.mjs';
const item={filename:'conversation.md',mimeType:'text/markdown',text:'# Example\nEvidence',kind:'codeviz-conversation',source:{app:'codeviz',codeviz_url:'codeviz://open?source=%2Ftmp%2Fexample'},idempotencyKey:'a'.repeat(64)};
test('local intake authenticates, routes, rotates, disables and discovers after restart',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'atlas-intake-'));let server;const received=[];
 const options={directory,graphs:async()=>({graphs:[{id:'one',name:'Example',readOnly:false},{id:'locked',name:'Locked',readOnly:true}],default_graph:'one'}),receive:async(graph,input)=>{received.push({graph,input});return {id:'draft',status:'review'};}};
 try{server=await startLocalIntake(options);const discovery=JSON.parse(await readFile(join(directory,'intake.json'),'utf8'));assert.equal(discovery.url,server.origin);assert.equal((await stat(discovery.token_file)).mode&0o777,0o600);assert.equal((await stat(join(directory,'intake.json'))).mode&0o777,0o600);
 let token=(await readFile(discovery.token_file,'utf8')).trim();const request=(path,options={})=>fetch(server.origin+path,{...options,headers:{Authorization:'Bearer '+token,...options.headers}});const post=body=>request('/v1/items',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await fetch(server.origin+'/v1/health')).status,401);assert.equal((await request('/v1/health',{headers:{Origin:'null'}})).status,403);
 assert.equal((await request('/v1/health',{headers:{Authorization:'Bearer '+'é'.repeat(64)}})).status,401);
 assert.equal((await (await request('/v1/health')).json()).max_bytes,APP_ITEM_LIMIT);
 assert.equal((await post({...item,graph:'missing'})).status,404);assert.equal((await post({...item,graph:'locked'})).status,403);
 assert.equal((await post({...item,mimeType:'text/html'})).status,415);
 const result=await post(item);assert.equal(result.status,201);assert.equal((await result.json()).graph,'one');assert.equal(received.length,1);assert.equal((await server.status()).apps[0].app,'codeviz');
 await server.rotate();assert.equal((await request('/v1/health')).status,401);token=(await readFile(discovery.token_file,'utf8')).trim();assert.equal((await request('/v1/health')).status,200);
 await server.configure(false);assert.equal((await post(item)).status,403);await server.close();server=await startLocalIntake(options);assert.equal((await server.status()).enabled,false);assert.equal((await readFile(discovery.token_file,'utf8')).trim(),token);await server.configure(true);assert.equal((await request('/v1/health')).status,200);
 }finally{await server?.close();await rm(directory,{recursive:true,force:true});}
});
test('item validation rejects ambiguous payloads and paths and enforces decoded byte limit',()=>{
 assert.equal(appItem(item).bytes.toString(),item.text);
 for(const patch of [{filename:'../escape.md'},{contentBase64:'AAAA'},{source:{app:'other'}},{idempotencyKey:'bad'},{mimeType:'image/png',text:undefined,contentBase64:'AAAA'}])assert.throws(()=>appItem({...item,...patch}));
 assert.throws(()=>appItem({...item,text:'a'.repeat(APP_ITEM_LIMIT+1)}),e=>e.status===413);
});
