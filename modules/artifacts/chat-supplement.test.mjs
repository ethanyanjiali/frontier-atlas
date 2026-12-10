import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {ArtifactStore} from './store.mjs';
import {artifactChatSupplement} from './chat-supplement.mjs';
import {extractArtifact} from './extract.mjs';

async function fixture(t){
 const root=await mkdtemp(join(tmpdir(),'atlas-chat-supplement-')),store=await new ArtifactStore(root,{titles:{generate:async(item,path)=>({summary:(await extractArtifact(item,path)).text,summaryGeneration:{status:'ready'}})}}).init();
 t.after(async()=>{await store.settled();await rm(root,{recursive:true,force:true});});
 const item=await store.text({text:'Original source',title:'Original title',nodeIds:['topic'],autoSummary:false});
 return {root,store,item,owner:{type:'artifact',id:item.id}};
}

test('chat supplement saves verbatim UTF-8 on the same artifact and repeated concurrent calls do not duplicate files',async t=>{
 const f=await fixture(t),add=artifactChatSupplement({getStore:async()=>f.store});
 const passage="  中文 Piñata 🚀 e\u0301\r\n\nLiteral &#39; &amp; <tag>\n    code indentation\n";
 const results=await Promise.all(Array.from({length:3},()=>add(f.owner,{filename:'原文.md',text:passage})));await f.store.settled();
 assert.equal(new Set(results.map(r=>r.file.key)).size,1);
 const item=await f.store.get(f.item.id),file=item.source.attachments[0];assert.equal(item.source.attachments.length,1);assert.equal((await f.store.all()).length,1);
 assert.deepEqual(await readFile(join(f.root,'objects',file.key)),Buffer.from(passage));assert.equal(await readFile(f.store.objectPath(item.id),'utf8'),'Original source');
 assert.equal(item.title,f.item.title);assert.deepEqual(item.nodeIds,['topic']);assert.match(item.summary,/Piñata/);assert.match(item.summary,/Original source/);assert.equal(file.mimeType,'text/markdown');
 assert.equal((await readdir(join(f.root,'objects'))).length,2,'Duplicate temporary objects are reclaimed');
 const reopened=await new ArtifactStore(f.root).init();assert.deepEqual((await reopened.get(item.id)).source.attachments,[file]);
});

test('chat supplement requires the right owner, explicit topic target, writable graph and bounded safe input',async t=>{
 const f=await fixture(t),other=await f.store.text({title:'Other',text:'Other',autoSummary:false});let writable=true;
 const add=artifactChatSupplement({getStore:async()=>f.store,canWrite:async()=>writable}),before=JSON.stringify(f.store.data);
 for(const input of [{text:''},{text:'   '},{text:12},{text:'x'.repeat(1024*1024+1)},{text:'Text',filename:'../file.txt'},{text:'Text',filename:'file.html'},{text:'Text',filename:'bad\u0000.txt'},{text:'Text',source:{}},{artifactId:other.id,text:'Text'}])await assert.rejects(add(f.owner,input));
 await assert.rejects(add({type:'node',id:'topic'},{text:'Text'}),/artifact ID/);
 writable=false;await assert.rejects(add(f.owner,{text:'Text'}),{status:423});writable=true;
 assert.equal(JSON.stringify(f.store.data),before);
 const result=await add({type:'node',id:'topic'},{artifactId:f.item.id,text:'Explicit target'});await f.store.settled();assert.equal(result.artifactId,f.item.id);assert.equal(result.file.filename,'Supplement.txt');assert.equal((await f.store.get(other.id)).source.attachments,undefined);
 await f.store.remove(f.item.id);await assert.rejects(add(f.owner,{text:'Gone'}),{status:404});
});

test('failed persistence and locked Inbox promotion leave no supplemental file behind',async t=>{
 const f=await fixture(t),before=JSON.stringify(f.store.data),persist=f.store.persist;
 const locked=artifactChatSupplement({getStore:async()=>{throw Object.assign(Error('Inbox item is being saved.'),{status:409});}});
 await assert.rejects(locked(f.owner,{text:'Passage'}),{status:409});
 f.store.persist=async()=>{throw Error('Disk full');};
 try{await assert.rejects(artifactChatSupplement({getStore:async()=>f.store})(f.owner,{text:'Passage'}),/Disk full/);}finally{f.store.persist=persist;}
 assert.equal(JSON.stringify(f.store.data),before);assert.equal((await readdir(join(f.root,'objects'))).length,1);
});
