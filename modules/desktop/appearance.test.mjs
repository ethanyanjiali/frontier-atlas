import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';
import {DesktopSettings} from './settings.mjs';
test('appearance persists independently of providers and survives a stale Settings form save',async t=>{
 const root=await mkdtemp(join(tmpdir(),'atlas-appearance-'));t.after(()=>rm(root,{recursive:true,force:true}));const crypto={encrypt:async text=>text,decrypt:async bytes=>bytes.toString()};const store=new DesktopSettings(root,crypto);
 await store.save({schema:1,library:{type:'folder',path:root},provider:'codex',fields:{},plugins:[]});
 const stale=await store.read();await store.updateAppearance('dark');await store.save({...stale,model:'fixture-model'});
 const saved=await new DesktopSettings(root,crypto).read();assert.equal(saved.appearance,'dark');assert.equal(saved.provider,'codex');assert.equal(saved.model,'fixture-model');
 const before=await readFile(join(root,'settings.json'),'utf8');assert.throws(()=>store.updateAppearance({theme:'dark'}),/Invalid appearance/);assert.equal(await readFile(join(root,'settings.json'),'utf8'),before);
 await store.updateAppearance('system');assert.equal((await store.read()).appearance,'system');
});
