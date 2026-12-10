import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,mkdir,writeFile,readFile,rm,realpath} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';import {developerSettings,inspectSourceFolder,runtimePlan,refreshWhenIdle} from './development.mjs';import {DesktopSettings} from './settings.mjs';
test('live source requires developer opt-in; debug always reserves an ephemeral port',()=>{assert.deepEqual(runtimePlan({appRoot:'/bundle',developer:{enabled:false,sourceRoot:'/source'}}),{sourceRoot:'/bundle',port:0,allowModels:true});assert.deepEqual(runtimePlan({appRoot:'/bundle',developer:{enabled:true,sourceRoot:'/source'},debug:true}),{sourceRoot:'/source',port:0,allowModels:false});assert.throws(()=>developerSettings({enabled:true,sourceRoot:'relative'}),/absolute/);});
test('refresh never restarts a running job or bypasses developer opt-in',async()=>{let starts=0;const restart=()=>++starts;await assert.rejects(refreshWhenIdle({enabled:false,isBusy:async()=>false,restart}),/Enable developer/);await assert.rejects(refreshWhenIdle({enabled:true,isBusy:async()=>true,restart}),/Wait for active/);assert.equal(starts,0);await refreshWhenIdle({enabled:true,isBusy:async()=>false,restart});assert.equal(starts,1);});
test('developer updates preserve installation and ciphertext without decrypting secrets',async()=>{const dir=await mkdtemp(join(tmpdir(),'atlas-developer-'));try{const s=new DesktopSettings(dir,{decrypt:()=>assert.fail('must not decrypt')});await writeFile(join(dir,'settings.json'),JSON.stringify({provider:'muse',library:{path:'/fixture/library'},model:'selected'}));await writeFile(join(dir,'credentials.enc'),'fixture ciphertext');await s.updateDeveloper({enabled:true,sourceRoot:'/fixture/source'});assert.equal((await s.read()).model,'selected');assert.deepEqual((await s.read()).library,{path:'/fixture/library'});assert.equal(await readFile(join(dir,'credentials.enc'),'utf8'),'fixture ciphertext');}finally{await rm(dir,{recursive:true,force:true});}});
test('source selection rejects unrelated or incomplete projects',async()=>{const root=await mkdtemp(join(tmpdir(),'atlas-source-'));try{await writeFile(join(root,'package.json'),JSON.stringify({name:'other'}));await assert.rejects(inspectSourceFolder(root),/Atlas source/);await writeFile(join(root,'package.json'),JSON.stringify({name:'frontier-atlas'}));await assert.rejects(inspectSourceFolder(root));await mkdir(join(root,'desktop'));await mkdir(join(root,'dist'));for(const f of ['desktop/backend.mjs','server.mjs','dist/index.html'])await writeFile(join(root,f),'fixture');assert.equal(await inspectSourceFolder(root),await realpath(root));}finally{await rm(root,{recursive:true,force:true});}});

test('last graph preference survives reopen without reading secrets or changing library default',async()=>{const dir=await mkdtemp(join(tmpdir(),'atlas-selection-'));try{const store=new DesktopSettings(dir,{decrypt:()=>assert.fail('selection must not access credentials')});await writeFile(join(dir,'settings.json'),JSON.stringify({library:{path:'/fixture'},provider:'muse',model:'selected'}));await writeFile(join(dir,'credentials.enc'),'unchanged');const id='11111111-1111-4111-8111-111111111111';await store.updateGraph('/fixture',id);assert.equal((await new DesktopSettings(dir,{}).read()).graphId,id);assert.equal(await readFile(join(dir,'credentials.enc'),'utf8'),'unchanged');await assert.rejects(store.updateGraph('/another-library',id),/library changed/);assert.equal((await store.read()).library.path,'/fixture');}finally{await rm(dir,{recursive:true,force:true});}});

test('shell changes distinguish a usable restart from a packaged or external-source rebuild',async()=>{
 const {shellUpdateAction}=await import('./development.mjs');
 assert.equal(shellUpdateAction({changed:false,packaged:true,appRoot:'/bundle',sourceRoot:'/source'}),'none');
 assert.equal(shellUpdateAction({changed:true,packaged:true,appRoot:'/bundle',sourceRoot:'/source'}),'rebuild');
 assert.equal(shellUpdateAction({changed:true,packaged:false,appRoot:'/running',sourceRoot:'/other'}),'rebuild');
 assert.equal(shellUpdateAction({changed:true,packaged:false,appRoot:'/running',sourceRoot:'/running'}),'restart');
});
test('settings and page edits are refreshable; preload edits change shell signature',async()=>{
 const {shellFiles,shellSignature,settingsPage}=await import('./development.mjs');const {dirname}=await import('node:path');
 const dir=await mkdtemp(join(tmpdir(),'atlas-shell-signature-'));try{
 for(const file of shellFiles){await mkdir(dirname(join(dir,file)),{recursive:true});await writeFile(join(dir,file),'fixture');}
 await mkdir(join(dir,'desktop/ui'),{recursive:true});await mkdir(join(dir,'dist'),{recursive:true});
 await writeFile(join(dir,'package.json'),JSON.stringify({name:'frontier-atlas'}));await writeFile(join(dir,'desktop/backend.mjs'),'fixture');await writeFile(join(dir,'server.mjs'),'fixture');await writeFile(join(dir,'dist/index.html'),'fixture');
 const before=await shellSignature(dir);
 for(const file of ['desktop/ui/index.html','desktop/ui/setup.js','desktop/ui/phone-sharing.js','desktop/ui/setup.css','dist/index.html'])await writeFile(join(dir,file),'new share instructions');
 assert.equal(await shellSignature(dir),before);
 const selected=await settingsPage({appRoot:'/installed',developer:{enabled:true,sourceRoot:dir}});assert.equal(selected,new URL('file://'+dir+'/desktop/ui/index.html').href);
 assert.equal(await settingsPage({appRoot:dir,developer:{enabled:false,sourceRoot:'/ignored'}}),selected);
 await writeFile(join(dir,'desktop/preload.cjs'),'new native bridge');assert.notEqual(await shellSignature(dir),before);
 }finally{await rm(dir,{recursive:true,force:true});}
});
