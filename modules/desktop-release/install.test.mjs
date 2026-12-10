import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,symlink,readlink,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {copyAppContents} from './install.mjs';
test('installed framework remains self-contained after staging is deleted',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-install-'));
 try{
  const source=join(dir,'stage'),dest=join(dir,'installed');
  await mkdir(join(source,'Versions/A'),{recursive:true});await writeFile(join(source,'Versions/A/Framework'),'runtime');
  await symlink('A',join(source,'Versions/Current'));await symlink('Versions/Current/Framework',join(source,'Framework'));
  await copyAppContents(source,dest);await rm(source,{recursive:true});
  assert.equal(await readlink(join(dest,'Framework')),'Versions/Current/Framework');
  assert.equal(await readFile(join(dest,'Framework'),'utf8'),'runtime');
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('installer rejects absolute links into a build folder',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-install-'));
 try{const source=join(dir,'stage');await mkdir(source);await symlink(join(dir,'runtime'),join(source,'Framework'));await assert.rejects(copyAppContents(source,join(dir,'installed')),/absolute/);}finally{await rm(dir,{recursive:true,force:true});}
});
