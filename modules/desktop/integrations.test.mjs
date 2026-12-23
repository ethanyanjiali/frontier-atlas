import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {integrationSettings} from '../../lib/integration-settings.mjs';import {prepareProviderSettings} from './providers.mjs';import {codebaseAgent} from '../graph/codebase-agent.mjs';
test('Codeviz defaults on, persists off, and blocks discovery, tools, launches and intake without deleting links',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-integrations-'));try{
 const config=integrationSettings(dir);assert.equal(await config.codevizEnabled(),true);
 const off=prepareProviderSettings({provider:'codex',codevizEnabled:false},{},{},[]);assert.equal(off.codevizEnabled,false);assert.equal(prepareProviderSettings({provider:'codex'},off,{},[]).codevizEnabled,false);assert.throws(()=>prepareProviderSettings({provider:'codex',codevizEnabled:'off'},{},{},[]),/Codeviz/);
 await writeFile(join(dir,'settings.json'),JSON.stringify(off));assert.equal(await config.codevizEnabled(),false);
 const agent=codebaseAgent({enabled:config.codevizEnabled,readGraph:()=>assert.fail('must not read links'),readPreferences:()=>assert.fail('must not read links'),client:{repositories:()=>assert.fail('must not contact Codeviz'),query:()=>assert.fail('must not query Codeviz')}});
 assert.deepEqual(await agent.catalog(),[]);for(const action of ['list','repositories','ask','overview','status'])await assert.rejects(agent.tool({}, {action}),e=>e.status===403);
 for(const path of ['/api/nodes/example/codebase/open','/api/inbox/app-items'])await assert.rejects(config.route({method:'POST'},{},path),e=>e.status===403);
 assert.equal(await config.route({method:'GET'},{},'/api/artifacts'),false);
 await writeFile(join(dir,'settings.json'),JSON.stringify({...off,codevizEnabled:true}));assert.equal(await config.codevizEnabled(),true);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('Calibre defaults on and persists independently of Codeviz, with all catalogue endpoints guarded',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-calibre-settings-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const config=integrationSettings(dir);
 assert.equal(await config.calibreEnabled(),true);
 const off=prepareProviderSettings({provider:'codex',calibreEnabled:false},{},{},[]);
 assert.equal(off.calibreEnabled,false);assert.equal(off.codevizEnabled,true);
 assert.equal(prepareProviderSettings({provider:'codex'},off,{},[]).calibreEnabled,false);
 assert.throws(()=>prepareProviderSettings({provider:'codex',calibreEnabled:'no'},{},{},[]),/Calibre/);
 await writeFile(join(dir,'settings.json'),JSON.stringify(off));
 for(const action of ['connect','list','link','open'])await assert.rejects(config.route({method:action==='list'?'GET':'POST'},{},'/api/calibre/'+action),e=>e.status===403);
 let flags;
 await config.route({method:'GET'},{writeHead(){},end(body){flags=JSON.parse(body);}},'/api/integrations');
 assert.deepEqual(flags,{calibre:false,codeviz:true});
 assert.equal(await config.route({method:'GET'},{},'/api/studies/excerpts'),false);
 await writeFile(join(dir,'settings.json'),JSON.stringify({...off,calibreEnabled:true,codevizEnabled:false}));
 assert.equal(await config.route({method:'GET'},{},'/api/calibre/list'),false);
 assert.equal(await config.codevizEnabled(),false);
});

test('automatic X thread search is opt-in, validated and retained across unrelated settings saves',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-x-settings-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const config=integrationSettings(dir);
 assert.equal(await config.autoFetchXThreads(),false);
 const initial=prepareProviderSettings({provider:'codex'},{},{},[]);
 assert.equal(initial.autoFetchXThreads,false);
 assert.throws(()=>prepareProviderSettings({provider:'codex',autoFetchXThreads:'yes'},initial,{},[]),/X thread/);
 const on=prepareProviderSettings({provider:'codex',autoFetchXThreads:true},initial,{},[]);
 const next=prepareProviderSettings({provider:'codex',calibreEnabled:false},on,{},[]);
 await writeFile(join(dir,'settings.json'),JSON.stringify(next));
 assert.equal(await config.autoFetchXThreads(),true);
 await writeFile(join(dir,'settings.json'),JSON.stringify(prepareProviderSettings({provider:'codex',autoFetchXThreads:false},next,{},[])));
 assert.equal(await config.autoFetchXThreads(),false);
});

test('automatic article recovery defaults on and respects opt-out across unrelated settings changes',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-recovery-settings-'));t.after(()=>rm(dir,{recursive:true,force:true}));
 const config=integrationSettings(dir);
 assert.equal(await config.autoRecover(),true);
 const off=prepareProviderSettings({provider:'codex',autoRecover:false},{},{},[]);
 const saved=prepareProviderSettings({provider:'codex'},off,{},[]);
 await writeFile(join(dir,'settings.json'),JSON.stringify(saved));
 assert.equal(await config.autoRecover(),false);
 assert.throws(()=>prepareProviderSettings({provider:'codex',autoRecover:1},off,{},[]),/automatic capture/);
});
