import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,rm} from 'node:fs/promises';import {join} from 'node:path';import {tmpdir} from 'node:os';import {ArtifactStore} from './store.mjs';import {artifactChatEdit} from './chat-edit.mjs';
test('chat edits only its artifact and validates link targets while preserving concurrent topic links',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-chat-edit-'));try{
 const store=await new ArtifactStore(dir).init();const item=await store.text({title:'Original',text:'Original bytes',autoSummary:false,nodeIds:['a']});
 const nodes=[{id:'a',title:'Same',parent:'p'},{id:'b',title:'Same',parent:'q'},{id:'c',title:'Concurrent'},{id:'gone',archivedAt:'now'}];const before=structuredClone(nodes);
 const edit=artifactChatEdit({ready:Promise.resolve(store),getNodes:async()=>nodes});
 await store.update(item.id,{addNodeIds:['c']});
 const result=await edit({type:'artifact',id:item.id},{title:'Renamed',summary:'My summary',addNodeIds:['b'],removeNodeIds:['a'],eventDate:'2026-11'});
 assert.deepEqual(result.nodeIds,['c','b']);assert.equal(result.title,'Renamed');assert.equal(result.summary,'My summary');assert.equal(result.eventDate.precision,'month');assert.deepEqual(nodes,before);
 for(const owner of [{type:'node',id:'a'}])await assert.rejects(edit(owner,{title:'No'}),/artifact/);
 await assert.rejects(edit({type:'artifact',id:item.id},{source:{}}),/Only artifact/);
 await assert.rejects(edit({type:'artifact',id:item.id},{addNodeIds:['gone']}),/active/);
 await assert.rejects(edit({type:'artifact',id:item.id},{addNodeIds:['missing']}),/not found/);
 const reopened=await new ArtifactStore(dir).init();assert.deepEqual((await reopened.get(item.id)).nodeIds,['c','b']);assert.equal((await reopened.get(item.id)).sha256,item.sha256);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('topic discussion can correct an explicitly identified artifact date without automatic overwrite',async()=>{const dir=await mkdtemp(join(tmpdir(),'atlas-date-chat-'));try{const store=await new ArtifactStore(dir).init(),a=await store.text({title:'Report',text:'Published 2026-11-17',autoSummary:false}),b=await store.text({title:'Other',text:'Other',autoSummary:false}),edit=artifactChatEdit({ready:store,getNodes:async()=>[]});const result=await edit({type:'node',id:'topic'},{artifactId:a.id,eventDate:'2026-11-17'});assert.equal(result.eventDate.value,'2026-11-17');assert.equal((await store.get(a.id)).eventDateManual,true);await assert.rejects(edit({type:'artifact',id:b.id},{artifactId:a.id,eventDate:'2020'}),/Only this artifact/);await assert.rejects(edit({type:'node',id:'topic'},{artifactId:a.id,eventDate:'yesterday'}),/Use YYYY/);assert.equal((await store.get(b.id)).eventDate,undefined);}finally{await rm(dir,{recursive:true,force:true});}});
