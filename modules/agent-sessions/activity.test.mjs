import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,appendFile,rm,symlink} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {sessionActivity} from './activity.mjs';
const id='11111111-2222-4333-8444-555555555555',other='22222222-2222-4333-8444-555555555555';
async function fixture(t){const home=await mkdtemp(join(tmpdir(),'atlas-activity-'));t.after(()=>rm(home,{recursive:true,force:true}));return home;}
test('only exact selected-session file metadata is returned for Codex and Claude',async t=>{
 const home=await fixture(t);for(const client of ['codex','claude-code']){const directory=join(home,client==='codex'?'.codex/sessions/2026/12/05':'.claude/projects/project');await mkdir(directory,{recursive:true});const filename=client==='codex'?`rollout-2026-12-05T12-00-00-${id}.jsonl`:`${id}.jsonl`,path=join(directory,filename);await writeFile(path,'not JSON; content must never be parsed');await writeFile(join(directory,filename.replace(id,other)),'other private contents');const probe=sessionActivity({home});const value=await probe(client,id);assert.equal(value.bytes,Buffer.byteLength('not JSON; content must never be parsed'));assert.deepEqual(Object.keys(value).sort(),['bytes','identity','modifiedAt']);await appendFile(path,' growth');assert.equal((await probe(client,id)).bytes,value.bytes+7);assert.equal((await probe(client,id)).identity,value.identity);}
});
test('missing, ambiguous and symlinked sessions fail closed; negative lookups retry later',async t=>{
 const home=await fixture(t),root=join(home,'.claude/projects'),a=join(root,'a'),b=join(root,'b');await mkdir(a,{recursive:true});let now=0;const probe=sessionActivity({home,now:()=>now});assert.equal(await probe('claude-code',id),null);await writeFile(join(a,id+'.jsonl'),'fixture');assert.equal(await probe('claude-code',id),null);now=600001;assert.equal((await probe('claude-code',id)).bytes,7);
 await mkdir(b);await writeFile(join(b,id+'.jsonl'),'duplicate');assert.equal(await sessionActivity({home})('claude-code',id),null);
 await rm(join(b,id+'.jsonl'));await rm(join(a,id+'.jsonl'));await writeFile(join(home,'outside'),'private');await symlink(join(home,'outside'),join(a,id+'.jsonl'));assert.equal(await sessionActivity({home})('claude-code',id),null);
 assert.equal(await probe('other',id),null);assert.equal(await probe('codex','../../outside'),null);
});
test('configured client roots are honored without accessing a real profile',async t=>{const home=await fixture(t),root=join(home,'custom'),dir=join(root,'sessions/2026/12/05');await mkdir(dir,{recursive:true});await writeFile(join(dir,`rollout-today-${id}.jsonl`),'fixture');assert.equal((await sessionActivity({home,env:{CODEX_HOME:root}})('codex',id)).bytes,7);});
