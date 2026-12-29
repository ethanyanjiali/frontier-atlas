import {test} from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createHash} from 'node:crypto';
import {validateUnifiedSource,PUBLIC_REPOSITORY} from './unified-source.mjs';
test('unified publisher accepts only matching audited bytes on public linear history',async t=>{const root=await mkdtemp(join(tmpdir(),'atlas-unified-'));t.after(()=>rm(root,{recursive:true,force:true}));await writeFile(join(root,'README.md'),'fixture');const manifest=[{path:'README.md',sha256:createHash('sha256').update('fixture').digest('hex')}];const replies={'remote':PUBLIC_REPOSITORY,'status':'','merge-base':'','rev-list':'new public-base','diff':'README.md'};const git=args=>replies[args[0]];assert.deepEqual(await validateUnifiedSource(root,manifest,{git}),{files:1,commits:1});for(const [key,value] of [['remote','https://github.com/example/private.git'],['status',' M README.md'],['rev-list','new public-base private-parent'],['diff','secret.json']]){const prior=replies[key];replies[key]=value;await assert.rejects(validateUnifiedSource(root,manifest,{git}));replies[key]=prior;}await writeFile(join(root,'README.md'),'different');await assert.rejects(validateUnifiedSource(root,manifest,{git}),/differs/);});

test('an unlisted deletion, modified retired source or different previous contents fail the audit',async()=>{
 const {verifiedRemoval}=await import('./unified-source.mjs');
 const retired='modules/projects/progress.mjs';
 assert.equal(verifiedRemoval('README.md',()=>{throw Error('unexpected lookup');}),false);
 assert.equal(verifiedRemoval(retired,()=>''),false);
 assert.equal(verifiedRemoval(retired,args=>args[0]==='diff'?retired:'other contents'),false);
});
