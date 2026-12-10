import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {createPackage} from '@electron/asar';
import {auditDesktopArchive} from './audit.mjs';
const required=['desktop/main.mjs','desktop/ui/index.html','dist/desktop-settings.js','examples/private-provider/README.md','examples/private-provider/contract-types.txt','examples/private-provider/verify.mjs','examples/INTEGRATION-KIT.md','examples/inbox-integration/README.md','examples/inbox-integration/enqueue.mjs','examples/inbox-integration/verify.mjs','modules/desktop-updates/updater.mjs','desktop/ui/updates.js'];
async function fixture(extra,run){const dir=await mkdtemp(join(tmpdir(),'atlas-binary-audit-'));try{const source=join(dir,'app');for(const [name,content] of Object.entries({...Object.fromEntries(required.map(n=>[n,'// fixture'])),...extra})){const file=join(source,name);await mkdir(dirname(file),{recursive:true});await writeFile(file,content);}const archive=join(dir,'app.asar');await createPackage(source,archive);await run(archive);}finally{await rm(dir,{recursive:true,force:true});}}
test('public package permits runtime and readable plugin kit',()=>fixture({},p=>assert.equal(auditDesktopArchive(p).developerKit,true)));
test('public package rejects accidental environment and library exports',async()=>{await fixture({'.env.local':'fixture'},p=>assert.throws(()=>auditDesktopArchive(p),/Private path/));await fixture({'dist/server/snapshot.json':'{}'},p=>assert.throws(()=>auditDesktopArchive(p),/Private path/));await fixture({'desktop/local.mjs':'const path="/Users/private-user/private"'},p=>assert.throws(()=>auditDesktopArchive(p),/Local data marker/));});
