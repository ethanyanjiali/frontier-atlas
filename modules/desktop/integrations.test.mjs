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
