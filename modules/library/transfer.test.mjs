import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir,rm,readdir,symlink} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join,dirname} from 'node:path';import {randomUUID,createHash} from 'node:crypto';import {gunzipSync,gzipSync} from 'node:zlib';
import {createLibrary} from './location.mjs';import {addGraph,listGraphs} from './catalog.mjs';import {atlasPaths} from '../../lib/storage-paths.mjs';import {exportLibrary,importLibrary,inspectArchive} from './transfer.mjs';
async function fixture(fn){const dir=await mkdtemp(join(tmpdir(),'atlas-transfer-'));try{const {location}=await createLibrary(dir,'AI');const paths=await atlasPaths('',{config:{dataRoot:location.path}});await fn({dir,location,paths});}finally{await rm(dir,{recursive:true,force:true});}}
async function save(path,value){await mkdir(dirname(path),{recursive:true});await writeFile(path,typeof value==='string'?value:JSON.stringify(value));}
const sha=b=>createHash('sha256').update(b).digest('hex');
test('selected graphs round trip with artifact bytes, history and layout, excluding installation secrets',()=>fixture(async({dir,location,paths})=>{
 await save(join(paths.graphRoot,'Studies/studies.json'),{schema:1,studies:{fixture:{source:{text:'Pinned source'},annotations:[]}}});
 const importFile=randomUUID();await save(join(paths.graphRoot,'Imports/drafts.json'),{schema:1,glossary:[{term:'NVLink',aliases:'NV link',meaning:'GPU interconnect'}],drafts:{}});await writeFile(join(paths.graphRoot,'Imports',importFile),Buffer.from('original scan'));
 await save(join(paths.graphRoot,'Dashboard/config.json'),{schema:1,dashboards:[{name:'Watchlist'}]});
 await save(join(paths.graphRoot,'Dashboard','credentials.json'),{sample:'DO NOT EXPORT'});
 const golf=await addGraph(location,'Golf');const attachment=randomUUID(),key=randomUUID(),pdf=randomUUID(),bytes=Buffer.from('My own writing'),pdfBytes=Buffer.from('%PDF fixture');
 const item={id:key,title:'Writing',filename:'note.txt',mimeType:'text/plain',size:bytes.length,sha256:sha(bytes),tags:[],nodeIds:['world'],source:{type:'text',attachments:[{key:attachment,filename:'attachment.txt',mimeType:'text/plain',size:bytes.length,sha256:sha(bytes)}]},createdAt:'2026-01-01',updatedAt:'2026-01-01',read:true,starred:true,authoredByUser:true,pdf:{status:'ready',key:pdf,size:pdfBytes.length,sha256:sha(pdfBytes)}};
 await save(join(paths.artifacts,'index.json'),{schema:1,revision:4,artifacts:{[key]:item}});await mkdir(join(paths.artifacts,'objects'));await writeFile(join(paths.artifacts,'objects',attachment),bytes);await writeFile(join(paths.artifacts,'objects',key),bytes);await writeFile(join(paths.artifacts,'objects',pdf),pdfBytes);
 for(const file of [paths.discussions,paths.understanding,paths.layout,paths.workspace])await save(file,{schema:1,fixture:'preserved',id:randomUUID()});
 await save(join(paths.graphRoot,'Inbox/Drafts/index.json'),{schema:1,revision:1,artifacts:{[key]:{...item,inboxState:'pending'}}});
 for(const [k,b] of [[key,bytes],[attachment,bytes],[pdf,pdfBytes]]){await mkdir(join(paths.graphRoot,'Inbox/Drafts/objects'),{recursive:true});await writeFile(join(paths.graphRoot,'Inbox/Drafts/objects',k),b);};
 await save(join(paths.graphRoot,'Inbox/state.json'),{schema:1,items:{}});await save(join(location.path,'Inbox',paths.graphId,'unsaved.atlas.txt'),'DO NOT EXPORT');
 await save(join(paths.graphRoot,'credentials.enc'),'DO NOT EXPORT');await save(join(location.path,'settings.json'),'DO NOT EXPORT');
 const archive=join(dir,'selected.atlas-library'),source=await readFile(join(location.path,'atlas.json'));
 await exportLibrary({location,graphIds:[paths.graphId],destination:archive});
 assert.deepEqual((await inspectArchive(archive)).graphs,[{id:paths.graphId,name:'AI'}]);assert.ok(!gunzipSync(await readFile(archive)).includes(Buffer.from('DO NOT EXPORT')));
 const result=await importLibrary({file:archive,parent:dir}),imported=await atlasPaths('',{config:{dataRoot:result.location.path}});
 assert.deepEqual(JSON.parse(await readFile(join(imported.graphRoot,'Inbox/state.json'),'utf8')),{schema:1,items:{}});
 assert.deepEqual(await readFile(join(imported.graphRoot,'Studies/studies.json')),await readFile(join(paths.graphRoot,'Studies/studies.json')));
 assert.deepEqual(await readFile(join(imported.graphRoot,'Dashboard/config.json')),await readFile(join(paths.graphRoot,'Dashboard/config.json')));
 assert.deepEqual(await readdir(join(imported.graphRoot,'Dashboard')),['config.json']);
 assert.deepEqual(await readFile(join(imported.graphRoot,'Imports/drafts.json')),await readFile(join(paths.graphRoot,'Imports/drafts.json')));assert.equal((await readFile(join(imported.graphRoot,'Imports',importFile))).toString(),'original scan');
 assert.deepEqual(await readFile(join(imported.graphRoot,'Inbox/Drafts/objects',key)),bytes);
 assert.deepEqual(await readFile(join(imported.graphRoot,'Inbox/Drafts/index.json')),await readFile(join(paths.graphRoot,'Inbox/Drafts/index.json')));
 assert.equal(imported.graphId,paths.graphId);assert.notEqual(imported.libraryId,paths.libraryId);assert.equal((await listGraphs(result.location)).graphs.length,1);
 for(const k of ['graph','discussions','understanding','layout','workspace'])assert.deepEqual(await readFile(imported[k]),await readFile(paths[k]));
 assert.deepEqual(await readFile(join(imported.artifacts,'objects',attachment)),bytes);assert.deepEqual(await readFile(join(imported.artifacts,'objects',key)),bytes);assert.deepEqual(await readFile(join(imported.artifacts,'objects',pdf)),pdfBytes);
 assert.deepEqual(await readFile(join(location.path,'atlas.json')),source);
 const all=join(dir,'all.atlas-library');await exportLibrary({location,graphIds:[golf.id,paths.graphId],destination:all});assert.equal((await inspectArchive(all)).graphs.length,2);
 const second=await importLibrary({file:archive,parent:dir});assert.notEqual(second.location.path,result.location.path);
}));
test('corrupt, truncated, traversing and unsupported archives never publish a partial library',()=>fixture(async({dir,location,paths})=>{
 const file=join(dir,'ok.atlas-library');await exportLibrary({location,graphIds:[paths.graphId],destination:file});const raw=gunzipSync(await readFile(file));const length=raw.readUInt32BE(),original=JSON.parse(raw.subarray(4,4+length));
 const cases=[{...original,version:99},{...original,files:original.files.map(f=>({...f,path:'Graphs/'+paths.graphId+'/../../escape'}))},{...original,files:original.files.map(f=>({...f,sha256:'0'.repeat(64)}))}];
 for(const [i,header] of cases.entries()){const json=Buffer.from(JSON.stringify(header)),prefix=Buffer.alloc(4);prefix.writeUInt32BE(json.length);const bad=join(dir,'bad'+i+'.atlas-library');await writeFile(bad,gzipSync(Buffer.concat([prefix,json,raw.subarray(4+length)])));const before=await readdir(dir);await assert.rejects(importLibrary({file:bad,parent:dir}));assert.deepEqual(await readdir(dir),before);}
 const truncated=join(dir,'truncated.atlas-library');await writeFile(truncated,gzipSync(raw.subarray(0,raw.length-4)));await assert.rejects(importLibrary({file:truncated,parent:dir}),/Truncated/);
 assert.ok(!(await readdir(dir)).some(name=>name.startsWith('.atlas-import-')));
}));
test('export rejects missing graphs and symlinks without replacing an existing archive',()=>fixture(async({dir,location,paths})=>{
 const destination=join(dir,'saved.atlas-library');await writeFile(destination,'existing');
 await assert.rejects(exportLibrary({location,graphIds:[],destination}),/Select/);await assert.rejects(exportLibrary({location,graphIds:[randomUUID()],destination}),/does not exist/);
 await symlink(paths.graph,join(paths.graphRoot,'linked'));await assert.rejects(exportLibrary({location,graphIds:[paths.graphId],destination}),/symbolic/);assert.equal(await readFile(destination,'utf8'),'existing');
}));


test('Dashboard conversations, rendered history and refresh plans survive library transfer',()=>fixture(async({dir,location,paths})=>{
 const tileId=randomUUID(),boardId=randomUUID(),value={messages:[{role:'user',text:'Track this source'}],runs:[{html:'<p>Saved chart</p>',createdAt:'2026-11-26T00:00:00Z'}],fetchPlan:{mode:'public',urls:['https://example.com/data'],instructions:'Read current count'},refresh:{checkedAt:123,hash:'saved-hash'}};
 await save(join(paths.graphRoot,'Dashboard/config.json'),{schema:2,revision:1,dashboards:[{id:boardId,tileIds:[tileId]}],tiles:[{id:tileId,title:'Stock',refreshSeconds:86400}]});
 await save(join(paths.graphRoot,'Dashboard',tileId+'.json'),value);
 await save(join(paths.graphRoot,'Dashboard','private-token.json'),'DO NOT EXPORT');
 await save(join(paths.graphRoot,'Dashboard',tileId+'.json.tmp'),'DO NOT EXPORT');
 const file=join(dir,'dashboard.atlas-library');await exportLibrary({location,graphIds:[paths.graphId],destination:file});
 assert.ok(!gunzipSync(await readFile(file)).includes(Buffer.from('DO NOT EXPORT')));
 const restored=await importLibrary({file,parent:dir}),target=await atlasPaths('',{config:{dataRoot:restored.location.path}});
 assert.deepEqual(await readFile(join(target.graphRoot,'Dashboard',tileId+'.json')),await readFile(join(paths.graphRoot,'Dashboard',tileId+'.json')));
 const config=JSON.parse(await readFile(join(target.graphRoot,'Dashboard/config.json'),'utf8'));assert.equal(config.tiles[0].refreshSeconds,86400);
}));

test('Planning belongs to the exported graph, including archive and continuous chat',()=>fixture(async({dir,location,paths})=>{
 const other=await addGraph(location,'Life'),life=await atlasPaths('',{graphId:other.id,config:{dataRoot:location.path}});
 const planning={schema:1,revision:8,items:[{id:randomUUID(),title:'AI task',status:'completed',timeline:[{text:'Recorded outcome'}]}],messages:[{role:'user',text:'Plan AI work'}]};
 await save(join(paths.planning,'planning.json'),planning);await save(join(life.planning,'planning.json'),{...planning,messages:[{role:'user',text:'PRIVATE LIFE ONLY'}]});await save(join(paths.planning,'planning.json.tmp'),'DO NOT EXPORT');
 const file=join(dir,'planning.atlas-library');await exportLibrary({location,graphIds:[paths.graphId],destination:file});const raw=gunzipSync(await readFile(file));assert.ok(!raw.includes(Buffer.from('PRIVATE LIFE ONLY')));assert.ok(!raw.includes(Buffer.from('DO NOT EXPORT')));
 const restored=await importLibrary({file,parent:dir}),target=await atlasPaths('',{config:{dataRoot:restored.location.path}});assert.deepEqual(await readFile(join(target.planning,'planning.json')),await readFile(join(paths.planning,'planning.json')));
}));

test('Projects transfer exact context, session references and checkpoints without connection files',()=>fixture(async({dir,location,paths})=>{
 const projects={schema:1,projects:[{id:randomUUID(),name:'Resume',status:'active',scope:[{type:'node',id:'topic',descendants:true}],excluded:[],sessions:[{client:'codex',reference:'session-1'}],progress:[{text:'Outline finished'}]}]};
 const archive='conversation-'+projects.projects[0].id+'-'+randomUUID()+'.json';
 await save(join(paths.projects,archive),{messages:[]});
 await save(join(paths.projects,'projects.json'),projects);await save(join(paths.projects,'connections.json'),{token:'DO NOT EXPORT'});await save(join(paths.projects,'projects.json.tmp'),'DO NOT EXPORT');
 const file=join(dir,'projects.atlas-library');await exportLibrary({location,graphIds:[paths.graphId],destination:file});assert.ok(!gunzipSync(await readFile(file)).includes(Buffer.from('DO NOT EXPORT')));
 const restored=await importLibrary({file,parent:dir}),target=await atlasPaths('',{config:{dataRoot:restored.location.path}});assert.deepEqual(await readFile(join(target.projects,'projects.json')),await readFile(join(paths.projects,'projects.json')));
 assert.deepEqual((await readdir(target.projects)).sort(),[archive,'projects.json']);
}));

test('private project memory travels with its graph and excludes staging files',()=>fixture(async({dir,location,paths})=>{
 const name='Memory/'+randomUUID()+'.json';
 await save(join(paths.graphRoot,name),{schema:1,graphId:paths.graphId,revisions:[]});
 await save(join(paths.graphRoot,name+'.initialized'),'');
 await save(join(paths.graphRoot,'Memory','stale.tmp'),'NOT COMMITTED');
 const file=join(dir,'mem.atlas-library');await exportLibrary({location,graphIds:[paths.graphId],destination:file});
 assert.ok(!gunzipSync(await readFile(file)).includes(Buffer.from('NOT COMMITTED')));
 const restored=await importLibrary({file,parent:dir}),target=await atlasPaths('',{config:{dataRoot:restored.location.path}});
 assert.equal((await readFile(join(target.graphRoot,name+'.initialized'))).length,0);
 assert.deepEqual(await readFile(join(target.graphRoot,name)),await readFile(join(paths.graphRoot,name)));
}));
