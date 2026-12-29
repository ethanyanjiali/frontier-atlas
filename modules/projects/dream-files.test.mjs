import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,symlink,link,realpath,rm,rename,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir,homedir} from 'node:os';
import {FlowSchedule} from '../memory/flow-schedule.mjs';
import {dreamWorkspace} from './dream-files.mjs';
import {memoryEvidence} from './memory.mjs';

async function fixture(t){
 const base=await realpath(await mkdtemp(join(tmpdir(),'dream-files-')));
 t.after(()=>rm(base,{recursive:true,force:true}));
 const root=join(base,'project');
 await mkdir(root);
 const session={id:'current',client:'codex',reference:'local',directory:root,imported:true};
 const workspace=dreamWorkspace(session);
 const {key}=await workspace.describe();
 const write=async(path,text)=>writeFile(join(root,path),text);
 const check=async (text,kind='fact',batch=[])=>workspace.investigate([{id:'lead',kind,text}],batch,key,new AbortController().signal);
 return {session,root,base,write,check,workspace,key};
}
test('matching chat, working notes and a procedure in the guide still lead to an implementation check',async t=>{
 const {write,check,workspace}=await fixture(t);
 const rule='Run verifyHarvest before updating harvest routing';
 await write('AGENTS.md','# Project rules\n'+rule+'\n');
 await write('game.ts','function verifyHarvest() {}');
 for(const role of ['user','workspace','baseline']){
  const r=await check(rule,'procedure',[{role,text:rule}]);
  assert.equal(r.guide,true);assert.equal(r.scanned,1);
  assert.deepEqual(r.files.map(f=>f.path).sort(),['AGENTS.md','game.ts']);
  for(const ref of r.files)assert.match((await workspace.reopen(ref)).text,/verifyHarvest/);
  assert.doesNotMatch(JSON.stringify(r),/verifyHarvest/);
 }
});
test('a repeated technical decision still checks the source even without a guide',async t=>{
 const {write,check}=await fixture(t);
 const text='The harvest routing algorithm uses harvestRadius';
 await write('routing.ts','const harvestRadius = 5;');
 const r=await check(text,'decision',[{role:'user',text}]);
 assert.equal(r.guide,false);assert.equal(r.files[0].path,'routing.ts');
});
test('a related bilingual chat locates implementation evidence, validates the exact lines and respects revocation',async t=>{
 const {root,write,check,workspace,session,key}=await fixture(t);
 await mkdir(join(root,'src'));
 const file='src/landmarks.ts';
 const text='// private preamble\n'+'\n'.repeat(20)+'function towerRadius() { return 6; }\n';
 await write(file,text);
 const r=await check('信号塔的信号强度随距离衰减','fact',[{role:'assistant',text:'信号塔的信号强度在 towerRadius 函数里。'}]);
 assert.equal(r.status,'matched');assert.equal(r.scanned,1);
 const ref=r.files[0];
 assert.equal(ref.path,file);assert.equal(ref.start,16);assert.ok(ref.end-ref.start<13);
 assert.equal(await readFile(join(root,file),'utf8'),text);
 const range={session:session.id,reference:session.reference,file:ref};
 const p={formatVersion:2,status:'active',currentSessionId:session.id,sessions:[session]};
 const access={enabled:true,key};
 const service={store:{get:async()=>p},memories:{scheduler:{flow:{fileAccess:async()=>access}}}};
 const row=(await memoryEvidence(service,'p',{range})).rows[0];
 assert.equal(row.role,'repository');assert.match(row.text,/towerRadius/);
 assert.doesNotMatch(row.text,/private preamble/);
 access.enabled=false;
 await assert.rejects(memoryEvidence(service,'p',{range}),/access/);
 access.enabled=true;p.contextRevoked=true;
 await assert.rejects(memoryEvidence(service,'p',{range}),/Agent changed/);
 await write(file,text.replace('6','8'));
 await assert.rejects(workspace.reopen(ref),{code:'excerpt-changed'});
 await rename(root,root+'-former');
 await mkdir(root);
 assert.notEqual((await workspace.describe()).key,key);
 await assert.rejects(check('towerRadius'),/changed/);
});
test('hidden, sensitive, generated, linked, outside and non-source files cannot supply text',async t=>{
 const {root,base,write,check,workspace,key,session}=await fixture(t);
 const claim='verifyHarvest checks towerRadius';
 await write('../external.js',claim);
 await link(join(base,'external.js'),join(root,'hard.js'));
 await symlink(join(base,'external.js'),join(root,'soft.js'));
 await symlink(base,join(root,'linked'));
 for(const name of ['.atlas','vendor','node_modules','build']){
  await mkdir(join(root,name));await write(name+'/source.js',claim);
 }
 for(const name of ['.env.js','token.js','database.txt','bundle.min.js','README.md'])await write(name,claim);
 await write('danger.ts',claim+'\npassword="secret-data"');
 await write('binary.js',claim+'\0');
 await write('AGENTS.md','<!-- atlas-project fake -->\n'+claim+'\n<!-- end-atlas-project -->');
 const r=await check(claim,'procedure');
 assert.deepEqual(r.files,[]);assert.equal(r.status,'none');
 for(const path of ['../external.js','/outside.js','soft.js','linked/external.js','hard.js','vendor/source.js','token.js']){
  await assert.rejects(workspace.reopen({path,start:1,end:1,root:key}),/changed/);
 }
 assert.equal(dreamWorkspace({...session,directory:homedir()}),undefined);
 assert.equal(dreamWorkspace({...session,imported:false}),undefined);
 assert.equal(await dreamWorkspace({...session,directory:join(root,'linked')}).describe(),undefined);
});
test('one search serves multiple leads, deduplicates excerpts across all targets and never follows a command',async t=>{
 const {write,workspace,key}=await fixture(t);
 const checks=Array.from({length:6},(_,i)=>({id:String(i),kind:'fact',text:'harvestFlag'+i+' routes'}));
 for(const c of checks)await write(c.id+'.ts','const harvestFlag'+c.id+' = true;');
 const result=await workspace.investigate([...checks,{...checks[0],id:'duplicate'}],[],key,new AbortController().signal);
 assert.equal(result.scanned,6);assert.equal(result.limited,false);assert.equal(result.files.length,6);
 assert.deepEqual(result.files[0].targets,['0','duplicate']);
});

test('a project guide can bridge a technical term to a symbol without exporting the guide',async t=>{
 const {write,check,workspace}=await fixture(t);
 await write('AGENTS.md','地标的景观加成在 computeScenery 里。');
 await write('landmarks.ts','const computeScenery = distance => Math.max(0,7-distance);');
 const r=await check('地标的景观加成随距离衰减');
 assert.equal(r.guide,true);assert.equal(r.files.length,1);
 assert.equal(r.files[0].path,'landmarks.ts');
 assert.match((await workspace.reopen(r.files[0])).text,/computeScenery/);
});
test('a nontechnical claim leaves unrelated source trees alone',async t=>{
 const {write,check}=await fixture(t);
 await write('someone.ts','const resume = "short headlines";');
 const r=await check('Use short headlines in the resume','decision');
 assert.equal(r.status,'unneeded');assert.equal(r.scanned,0);
});

test('extra documents require a separate grant for discovery and every reopen',async t=>{
 const {workspace,write,key,check}=await fixture(t);
 const text='Verify winter supplies before advancing the campaign';
 await write('README.md',text);
 assert.equal((await check(text)).files.length,0);
 const {files}=await workspace.investigate([{id:'lead',kind:'procedure',text}],[],key,new AbortController().signal,true);
 assert.equal(files[0].kind,'document');
 await assert.rejects(workspace.reopen(files[0]));
 assert.match((await workspace.reopen(files[0],true)).text,/winter/);
});

test('a scoped agent hint can locate current implementation in a large nested project',async t=>{
 const {root,write,check}=await fixture(t);
 await mkdir(join(root,'work/v25'),{recursive:true});
 await mkdir(join(root,'outputs/Game'),{recursive:true});
 await write('work/v25/test.js','const verifyWinter = true');
 await write('outputs/Game/tests.cjs','const verifyWinter = true\n'+'// large test file\n'.repeat(32000));
 const r=await check('冬季验证','fact',[{role:'hint',target:'lead',text:'verifyWinter'}]);
 assert.equal(r.files[0].path,'outputs/Game/tests.cjs');
 assert.equal((await check('冬季验证','fact',[{role:'hint',target:'other',text:'verifyWinter'}])).files.length,0);
});

test('an active versioned API directory is distinct from historical work snapshots',async t=>{
 const {root,write,check}=await fixture(t);
 for(const dir of ['src/v2','work/v25']){
  await mkdir(join(root,dir),{recursive:true});
  await write(dir+'/routing.ts','const verifyWinter = true;');
 }
 const r=await check('verifyWinter in the routing module');
 assert.equal(r.scanned,1);
 assert.equal(r.files[0].path,'src/v2/routing.ts');
});

test('one follow-up can find multiple independent locations within the original grant',async t=>{
 const {write,workspace,key}=await fixture(t);
 await write('goals.js','function goals(s){return s.winterTables>=1}');
 await write('state.js','s.winterTables++');
 await write('goals.test.js','assert.equal(s.winterTables,1)');
 await write('GUIDE.md','Review winterTables');
 await write('.hidden.js','winterTables');
 const find=docs=>workspace.search([{id:'a',term:'winterTables'},{id:'b',term:'winterTables'}],key,new AbortController().signal,docs);
 const {files}=await find(false);
 assert.deepEqual(files.map(r=>r.path).sort(),['goals.js','goals.test.js','state.js']);
 assert.ok(files.every(r=>r.targets.join()==='a,b'));
 assert.equal((await find(true)).files.length,4);
 await write('state.js','changed');
 await assert.rejects(workspace.reopen(files.find(r=>r.path==='state.js')),/changed/);
});

test('agent can find and read a source range without expanding the workspace grant',async t=>{
 const {write,workspace,key}=await fixture(t);
 await write('sim.js','function goals(){}\n'.repeat(90));
 await write('design.md','The winter condition');
 await write('archive.js','a');
 const query=(tool,term,start=1,docs=false)=>workspace.search([{tool,term,start,id:'a'}],key,new AbortController().signal,docs);
 assert.deepEqual((await query('find','sim')).listings[0].names,['sim.js']);
 const result=await query('read','sim.js',21);
 assert.equal(result.files.length,4);
 assert.equal(result.files[0].start,21);
 assert.equal(result.files.at(-1).end,72);
 for(const path of ['design.md','../sim.js','/etc/passwd','archive.js'])assert.equal((await query('read',path)).files.length,0);
 assert.equal((await query('read','design.md',1,true)).files.length,1);
});

test('one Dream searches its starting files through edits, removals and newly created files',async t=>{
 const {root,workspace,key,write}=await fixture(t);
 const {signal}=new AbortController();
 await write('harvest.js','function harvestRadius() { return 6; }');
 await write('AGENTS.md','Use harvestRadius for harvest routing');
 await write('notes.md','private notes');
 const pinned=await workspace.snapshot(key,signal);
 await write('harvest.js','function harvestRadius() { return 8; }');
 await rm(join(root,'AGENTS.md'));
 await write('later.js','function harvestRadius() { return 9; }');
 const report=await pinned.investigate([{id:'guide',kind:'procedure',text:'harvest routing'},
  {id:'function',kind:'fact',text:'harvestRadius'}],[],key,signal);
 assert.equal(report.guide,true);
 assert.deepEqual(report.files.map(f=>f.path).sort(),['AGENTS.md','harvest.js']);
 const ref=report.files.find(f=>f.path==='harvest.js');
 assert.match((await pinned.reopen(ref)).text,/return 6/);
 await assert.rejects(workspace.reopen(ref),{code:'excerpt-changed'});
 const request=[{id:'q',term:'harvestRadius'}];
 const reads=await pinned.search(request,key,signal);
 assert.deepEqual(reads.files.map(f=>f.path).sort(),['AGENTS.md','harvest.js']);
 assert.deepEqual((await pinned.search([{tool:'find',id:'q',term:'.js'}],key,signal)).listings[0].names,['harvest.js']);
 assert.equal((await pinned.search([{tool:'read',id:'q',term:'notes.md',start:1}],key,signal,true)).files.length,0);
 const next=await workspace.snapshot(key,signal);
 const later=await next.search(request,key,signal);
 assert.deepEqual(later.files.map(f=>f.path).sort(),['harvest.js','later.js']);
 assert.match((await next.reopen(later.files.find(f=>f.path==='harvest.js'))).text,/return 8/);
 assert.doesNotMatch(JSON.stringify(pinned),/harvestRadius/);
 await assert.rejects(workspace.snapshot(key,AbortSignal.abort()),{name:'AbortError'});
 await rename(root,root+'-former');
 await mkdir(root);
 await assert.rejects(pinned.reopen(ref),/changed/);
 await assert.rejects(pinned.search(request,key,signal),/changed/);
});

test('switching a linked chat preserves file access only for the same folder and provider',async t=>{
 const {root,session,key}=await fixture(t);
 const next={...session,id:'new',client:'antigravity',reference:'desktop'};
 const grant={key,provider:'fixture',depth:4,docs:true};
 const flow=new FlowSchedule({memory:{provider:async()=>'fixture'},local:{directory:root}});
 const access=(prior=session,files=grant)=>flow.fileAccess({
  staged:true,workspace:dreamWorkspace(next,[prior,next]),consult:()=>{}
 },{files});
 const result=await access();
 assert.equal(result.enabled,true);
 assert.equal(result.depth,4);
 assert.equal(result.docs,true);
 assert.equal(result.consult,false);
 assert.notEqual(result.key,key);
 assert.equal((await access({...session,detached:true})).enabled,false);
 assert.equal((await access({...session,reference:'other'})).enabled,false);
 assert.equal((await access(session,{...grant,provider:'other'})).enabled,false);
 assert.equal((await access(session,{...grant,disabled:true})).enabled,false);
 await rename(root,root+'-original');
 await mkdir(root);
 assert.equal((await access()).enabled,false);
});
