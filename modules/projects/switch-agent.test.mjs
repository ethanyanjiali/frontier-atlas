import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile,realpath,symlink} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {tmpdir} from 'node:os';
import {Projects} from './service.mjs';
import {resolveContext} from './context.mjs';
import {prepareMemory} from './memory.mjs';

async function fixture(t){
 const root=await realpath(await mkdtemp(join(tmpdir(),'atlas-switch-')));
 const calls=[],creates=[],exports=[];
 const history={codex:[{role:'user',text:'Initial request'},{role:'assistant',text:'Updated renderer'}],antigravity:[{role:'user',text:'Keep colors'}]};
 const terminal={
  workspaceMemory:true,
  prepare:async({client,session,directory})=>({client,reference:session?.reference,directory:session?.directory||directory||root}),
  create:async prepared=>{creates.push(prepared);return randomUUID();},
  open:async(prepared,s,options)=>{calls.push({prepared,s,options});return {opened:true};},
  close:async()=>{}
 };
 const sessions={terminal,list:()=>Object.keys(history).map(id=>({id,capabilities:{terminalLaunch:true}})),transcript:async s=>{exports.push(s.client);return {messages:history[s.client]};}};
 const options={directory:join(root,'Projects'),graphId:'fixture',sessions,knowledge:{catalog:async()=>({nodes:[],artifacts:[]})}};
 const service=await new Projects(options).init();
 service.bridge.start=async()=>{service.bridge.url='http://127.0.0.1:12345';};
 t.after(async()=>{await service.close();await rm(root,{recursive:true,force:true});});
 const p=await service.create({name:'Example',objective:'Build renderer'});
 const project=()=>service.store.get(p.id);
 const launch=async(client,switchAgent=true,allowPartial=false)=>service.launch(p.id,{client,switchAgent,allowPartial,version:(await project()).version});
 await launch('codex',false);
 return {service,options,terminal,calls,creates,exports,history,project,launch,root,id:p.id,folder:join(root,'.atlas',p.id)};
}
test('switch alone exports, reuses the original session and records each delta once across restarts',async t=>{
 const {service,options,creates,calls,exports,project,launch,history,folder,id}=await fixture(t);
 const initial=(await project()).sessions[0],token=[...service.bridge.tokens.keys()][0];
 await writeFile(join(folder,'DECISIONS.md'),'Keep WebGL');
 await launch('codex',false);assert.deepEqual(exports,[]);
 const first=await launch('antigravity');
 assert.equal(first.through,2);assert.equal(service.bridge.tokens.has(token),false);
 const second=await launch('codex');
 assert.equal(second.resumed,true);assert.equal(second.sessionId,initial.id);
 assert.equal(calls.at(-1).s.reference,initial.reference);
 assert.equal(calls.at(-1).options.fresh,false);assert.equal(calls.at(-1).options.handoff,true);
 assert.equal(calls.at(-1).prepared.directory,initial.directory);
 assert.equal(await readFile(join(folder,'DECISIONS.md'),'utf8'),'Keep WebGL');
 assert.match(await readFile(join(folder,'HANDOFF.md'),'utf8'),/messages 3–3/);
 history.codex.push({role:'user',text:'Next change'});
 await launch('antigravity');
 assert.equal(creates.length,2);assert.equal((await project()).sessions.length,2);
 assert.deepEqual(exports,['codex','antigravity','codex']);
 const reopened=await new Projects(options).init();
 try{
  const data=await reopened.memory(id,{},true);
  assert.equal(data.notes.DECISIONS,'Keep WebGL');
  assert.deepEqual(data.messages.map(m=>m.text),['Initial request','Updated renderer','Keep colors','Next change']);
  assert.equal((await reopened.memory(id,{q:'colors',after:'2'})).messages[0].number,3);
  assert.equal((await reopened.memory(id,{after:'3'})).messages.length,1);
 }finally{await reopened.close();}
});
test('failed switch preserves previous handoff, token and session',async t=>{
 const {service,terminal,launch,project,folder}=await fixture(t);
 const before=await project(),token=[...service.bridge.tokens.keys()][0];
 terminal.open=async()=>{throw Error('Terminal unavailable');};
 await assert.rejects(launch('antigravity'),/Terminal unavailable/);
 assert.deepEqual(await project(),before);
 assert.deepEqual([...service.bridge.tokens.keys()],[token]);
 assert.match(await readFile(join(folder,'HANDOFF.md'),'utf8'),/No agent switch/);
});
test('history failures require an explicit decision and never discard saved history',async t=>{
 const {service,launch,project,id}=await fixture(t);
 await launch('antigravity');
 const before=await project();
 service.sessions.transcript=async()=>{throw Error('sensitive error');};
 assert.deepEqual(await launch('codex'),{needsConfirmation:true,coverage:'unavailable'});
 assert.deepEqual(await project(),before);
 assert.equal((await launch('codex',true,true)).coverage,'unavailable');
 assert.equal((await service.memory(id)).total,2);
});
test('workspace memory never follows a substituted .atlas folder',async t=>{
 const root=await realpath(await mkdtemp(join(tmpdir(),'atlas-folder-')));
 t.after(()=>rm(root,{recursive:true,force:true}));
 await symlink(root,join(root,'.atlas'));
 await assert.rejects(prepareMemory(root,{id:randomUUID()}),/symbolic links/);
});
test('in-scope personal writing and objective mentions are recommended without widening scope',()=>{
 const p={scope:[{type:'node',id:'n'}],excluded:[],objective:'Refer to the Writing Guide'};
 const artifacts=['Other','Writing Guide','Opinion','Outside'].map((title,i)=>({id:String(i),title,nodeIds:i===3?[]:['n'],authoredByUser:i>=2}));
 assert.deepEqual(resolveContext(p,{nodes:[{id:'n',title:'Test'}],artifacts}).sources.filter(s=>s.type==='artifact'&&s.recommended).map(s=>s.title),['Opinion','Writing Guide']);
});
test('new plugin can read its pending handoff before returning, and stale access is then revoked',async t=>{
 const {service,terminal,launch,id}=await fixture(t);
 const oldToken=[...service.bridge.tokens.keys()][0];
 const request=async token=>{
  let status,value;
  await service.bridge.handle({method:'GET',url:'/conversation?recent=1',headers:{host:'127.0.0.1:12345',authorization:'Bearer '+token}},{
   writeHead(code){status=code;},end(body){value=JSON.parse(body);}
  });
  return {status,value};
 };
 terminal.open=async(prepared,s,{markdown})=>{
  const token=markdown.match(/Bearer token: ([a-f0-9]{64})/)[1];
  const result=await request(token);
  assert.equal(result.status,200);assert.equal(result.value.messages[1].text,'Updated renderer');
  assert.equal((await service.store.get(id)).sessions.length,1);
  return {opened:true};
 };
 await launch('antigravity');
 assert.equal((await request(oldToken)).status,401);
});
test('imported native prefix appears only once in the Atlas archive',async t=>{
 const {terminal,history,launch,service,id}=await fixture(t);
 terminal.create=async()=>({reference:randomUUID(),imported:true});
 history.antigravity.unshift(...history.codex);
 await launch('antigravity');
 await launch('codex');
 assert.deepEqual((await service.memory(id)).messages.map(m=>m.text),['Initial request','Updated renderer','Keep colors']);
});
