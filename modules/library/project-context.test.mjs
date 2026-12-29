import test from 'node:test';import assert from 'node:assert/strict';import {projectKnowledge} from './project-context.mjs';
test('project catalog reuses summaries, canonicalizes topic links and excludes archived branches and inbox',async()=>{
 const graph={nodes:[{id:'root',uuid:'uuid-root',title:'Career'},{id:'child',uuid:'uuid-child',parent:'root',title:'Reviews'},{id:'archived',title:'Archived',archivedAt:'2026'},{id:'hidden-child',parent:'archived',title:'Hidden'}]};
 const base={id:'artifact',read:true,title:'Review',summary:'Existing review summary',nodeIds:['child'],source:{attachments:[{key:'transcript',filename:'transcript.txt'}]},filename:'original.pdf',createdAt:'2026-11-06',summaryGeneration:{status:'ready',partial:true}};
 const adapter=projectKnowledge({getGraph:async()=>graph,getArtifacts:async()=>({all:async()=>[base,{...base,id:'trash',deletedAt:'2026'},{...base,id:'pending',inboxState:'pending'}]}),getUnderstandings:async()=>[{nodeId:'uuid-child',revisions:[{id:'approved',summary:'Approved summary',markdown:'Knowledge'}]}]});
 const c=await adapter.catalog();assert.deepEqual(c.nodes.map(n=>n.id),['uuid-root','uuid-child']);assert.equal(c.nodes[1].parentId,'uuid-root');assert.equal(c.artifacts.length,1);assert.equal(c.artifacts[0].summary,base.summary);assert.equal(c.artifacts[0].read,true);assert.deepEqual(c.artifacts[0].nodeIds,['uuid-child']);assert.equal(c.artifacts[0].topicPaths[0],'Career › Reviews');assert.equal(c.artifacts[0].files[1].name,'transcript.txt');assert.equal((await adapter.read({type:'node',id:'uuid-child'})).text,'Reviews\n\nKnowledge');
});

test('project source reader exposes original and supplemental text without mutating bytes or allowing foreign file keys',async t=>{
 const {mkdtemp,mkdir,writeFile,readFile,rm,symlink}=await import('node:fs/promises'),{join}=await import('node:path'),{tmpdir}=await import('node:os');const dir=await mkdtemp(join(tmpdir(),'atlas-project-source-'));t.after(()=>rm(dir,{recursive:true,force:true}));await mkdir(join(dir,'objects'));
 await writeFile(join(dir,'objects','original'),'Original evidence');await writeFile(join(dir,'objects','supplement'),'Associated transcript');await writeFile(join(dir,'private'),'Outside file');await symlink(join(dir,'private'),join(dir,'objects','linked'));
 const a={id:'a',title:'Article',filename:'original.txt',mimeType:'text/plain',size:17,source:{type:'upload',attachments:[{key:'supplement',filename:'transcript.txt',mimeType:'text/plain',size:21}]}};
 const store={directory:dir,objectPath:()=>join(dir,'objects','original'),all:async()=>[a],get:async()=>a},adapter=projectKnowledge({getGraph:async()=>({nodes:[]}),getArtifacts:async()=>store});
 // The scope layer checks ownership before calling this adapter; the adapter also checks file membership.
 const source=await adapter.read({type:'artifact',id:'a'});assert.match(source.text,/Original evidence/);assert.match(source.text,/Associated transcript/);assert.equal(source.files.length,2);
 const file=await adapter.file({type:'artifact',id:'a',key:'supplement'});let bytes='';for await(const chunk of file.stream)bytes+=chunk;assert.equal(bytes,'Associated transcript');
 await assert.rejects(adapter.file({type:'artifact',id:'a',key:'../private'}),e=>e.status===404);a.source.attachments.push({key:'linked',filename:'linked.txt',mimeType:'text/plain',size:12});await assert.rejects(adapter.read({type:'artifact',id:'a'}),e=>e.status===404);await assert.rejects(adapter.file({type:'artifact',id:'a',key:'linked'}),e=>e.status===404);
 assert.equal(await readFile(join(dir,'objects','original'),'utf8'),'Original evidence');a.deletedAt='2026-12-04';await assert.rejects(adapter.file({type:'artifact',id:'a',key:'original'}),e=>e.status===404);
});

test('content revisions track full node text, approved knowledge, long summaries and attachment replacements',async()=>{
 const n={id:'topic',uuid:'stable-topic',title:'Topic',content:'A'.repeat(1400)+'old'},a={id:'a',title:'Artifact',summary:'B'.repeat(1700)+'old',nodeIds:['topic'],sha256:'original-hash',source:{attachments:[{key:'supplement',filename:'notes.txt',sha256:'v1'}]}};
 const doc={nodeId:'stable-topic',revisions:[{id:'approved',summary:'Knowledge',markdown:'Original full knowledge'}]};const adapter=projectKnowledge({getGraph:async()=>({nodes:[n]}),getArtifacts:async()=>({all:async()=>[a]}),getUnderstandings:async()=>[doc]});
 let before=await adapter.catalog();n.content='A'.repeat(1400)+'new';let after=await adapter.catalog();assert.equal(after.nodes[0].summary,before.nodes[0].summary);assert.notEqual(after.nodes[0].contentRevision,before.nodes[0].contentRevision);assert.equal((await adapter.read({type:'node',id:n.uuid})).contentRevision,after.nodes[0].contentRevision);
 before=after;doc.revisions[0].markdown='Edited full knowledge';after=await adapter.catalog();assert.notEqual(after.nodes[0].contentRevision,before.nodes[0].contentRevision);
 before=after;a.summary='B'.repeat(1700)+'new';after=await adapter.catalog();assert.equal(after.artifacts[0].summary,before.artifacts[0].summary);assert.notEqual(after.artifacts[0].contentRevision,before.artifacts[0].contentRevision);
 before=after;a.source.attachments[0].sha256='v2';after=await adapter.catalog();assert.notEqual(after.artifacts[0].contentRevision,before.artifacts[0].contentRevision);
 before=after;a.sha256='replacement-original';after=await adapter.catalog();assert.notEqual(after.artifacts[0].contentRevision,before.artifacts[0].contentRevision);
 before=after;n.x=123;n.y=456;after=await adapter.catalog();assert.equal(after.nodes[0].contentRevision,before.nodes[0].contentRevision,'visual movement does not change content');
});
