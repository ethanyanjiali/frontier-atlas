import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable,Writable} from 'node:stream';
import {ArtifactStore} from './store.mjs';
import {artifactRoutes} from './routes.mjs';
import {graphRoutes} from '../graph/routes.mjs';
import {readJson} from '../../lib/http.mjs';
import {createArtifactApi} from '../../dist/artifacts/api.js';
import {createApplication} from '../../lib/application.mjs';

function response(){const chunks=[];const res=new Writable({write(chunk,encoding,callback){chunks.push(chunk);callback();}});res.writeHead=(status,headers)=>{res.status=status;res.headers=headers;};res.body=()=>Buffer.concat(chunks);return res;}
function request(method,body='',headers={}){return Object.assign(Readable.from([Buffer.from(body)]),{method,headers});}

test('UI supplement removal API deletes only the selected file and revokes its download endpoint',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-delete-supplement-route-'));try{
  const store=await new ArtifactStore(dir).init(),item=await store.text({text:'Original source',title:'Source',autoSummary:false});
  const extra=await store.addSupplement(item.id,Readable.from(['Transcript']),{filename:'transcript.txt',mimeType:'text/plain'});await store.settled();const key=extra.source.attachments[0].key;
  const route=artifactRoutes({ready:Promise.resolve(store),getNodes:async()=>[]});
  const api=createArtifactApi({fetcher:async(path,options)=>{const res=response();try{assert.equal(await route(request(options.method),res,path),true);return {ok:res.status===200,json:async()=>JSON.parse(res.body())};}catch(error){return {ok:false,json:async()=>({error:error.message})};}}});
  const updated=await api.removeSupplement(item.id,key);assert.equal(updated.id,item.id);assert.deepEqual(updated.source.attachments,[]);await store.settled();
  await assert.rejects(route(request('GET'),response(),`/api/artifacts/${item.id}/attachment/${key}`),{status:404});
  await assert.rejects(api.removeSupplement(item.id,key),/not found/);
  const res=response(),req=request('GET');req.url=`/api/artifacts/${item.id}/content`;await route(req,res,req.url);assert.equal(res.body().toString(),'Original source');assert.equal((await store.all()).length,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('desktop application dispatch deletes an Inbox draft supplement without creating a saved artifact',async()=>{
 const root=await mkdtemp(join(tmpdir(),'atlas-draft-delete-'));try{
  const saved=await new ArtifactStore(join(root,'Artifacts')).init(),drafts=await new ArtifactStore(join(root,'Inbox','Drafts')).init();
  const item=await drafts.text({title:'Draft',text:'Draft original',autoSummary:false});
  const extra=await drafts.addSupplement(item.id,Readable.from(['Image fixture']),{filename:'photo.jpeg',mimeType:'image/jpeg'});await drafts.settled();const key=extra.source.attachments[0].key;
  const handler=createApplication({port:4173,accessToken:'fixture',assets:new Map(),readAsset:assert.fail,handlers:[artifactRoutes({ready:Promise.resolve(saved),resolveStore:async(id,store)=>drafts.has(id)?drafts:store,getNodes:async()=>[]})]});
  const api=createArtifactApi({fetcher:async(path,options)=>{const req=request(options.method);req.url=path;req.headers={host:'127.0.0.1:4173',origin:'http://127.0.0.1:4173','x-atlas-session':'fixture'};const res=response();await handler(req,res);return {ok:res.status===200,json:async()=>JSON.parse(res.body())};}});
  const result=await api.removeSupplement(item.id,key);await drafts.settled();assert.deepEqual(result.source.attachments,[]);assert.equal(result.id,item.id);assert.equal((await saved.all()).length,0);assert.equal((await drafts.all()).length,1);
  assert.deepEqual((await drafts.get(item.id)).source.attachments,[]);await assert.rejects(api.removeSupplement(item.id,key),/Supplemental file not found/);
 }finally{await rm(root,{recursive:true,force:true});}
});

test('artifact endpoints validate links, preview local HTML safely, serve ranges, and isolate artifact failures',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'atlas-routes-'));
  try{
    const store=await new ArtifactStore(dir).init(),handler=artifactRoutes({ready:Promise.resolve(store),getNodes:async()=>[{id:'infra'}]});
    const input={mode:'text',text:'<script>bad()</script><p>Saved text</p>',title:'Web evidence',nodeIds:['infra']};
    let res=response();assert.equal(await handler(request('POST',JSON.stringify(input)),res,'/api/artifacts'),true);
    assert.equal(res.status,201);const item=JSON.parse(res.body()).artifact;
    res=response();await handler(request('GET','',{range:'bytes=0-6'}),res,`/api/artifacts/${item.id}/content`);
    assert.equal(res.status,206);assert.equal(res.body().toString(),'<script');assert.match(res.headers['Content-Disposition'],/attachment/);
    const html=await store.put(Readable.from(['<script>bad()</script><p>Saved HTML</p>']),{title:'HTML'},{mimeType:'text/html',filename:'source.html'});
    res=response();await handler(request('GET'),res,`/api/artifacts/${html.id}/preview`);
    const preview=JSON.parse(res.body());assert.match(preview.text,/Saved HTML/);assert.ok(!preview.text.includes('bad()'));assert.equal(preview.limited,true);
    await assert.rejects(handler(request('PATCH',JSON.stringify({nodeIds:['missing']})),response(),`/api/artifacts/${item.id}`),/no longer exists/);
    // Rejected store initialization has a distinct 503 boundary; the graph router has no artifact dependency.
    const rejected=Promise.reject(Error('bad index'));rejected.catch(()=>{});
    await assert.rejects(artifactRoutes({ready:rejected,getNodes:async()=>[]})(request('GET'),response(),'/api/artifacts'),e=>e.status===503);
    res=response();await graphRoutes({read:async()=>({nodes:[{id:'world'}]})})(request('GET'),res,'/api/graph');assert.equal(res.status,200);
  }finally{await rm(dir,{recursive:true,force:true});}
});

test('shared JSON parsing preserves multibyte note text across request chunks',async()=>{
  const bytes=Buffer.from(JSON.stringify({text:'中文 notes 🧠'}));
  const req=Readable.from([...bytes].map(byte=>Buffer.from([byte])));
  assert.equal((await readJson(req)).text,'中文 notes 🧠');
});

test('topic suggestions read saved bytes through an injected service without updating artifact links',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-suggestions-'));
 try{const store=await new ArtifactStore(dir).init(),item=await store.text({title:'Local note',text:'CUDA',nodeIds:[]});let called=false;
 const handler=artifactRoutes({ready:Promise.resolve(store),getNodes:async()=>[],suggestLinks:async(saved,path)=>{called=true;assert.equal(saved.id,item.id);assert.equal(path,store.objectPath(item.id));return {suggestions:[{id:'a',reason:'Kernels'}]};}});
 const res=response();await handler(request('POST'),res,`/api/artifacts/${item.id}/suggestions`);assert.equal(res.status,200);assert.ok(called);assert.deepEqual((await store.get(item.id)).nodeIds,[]);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('browser PDF upload persists provenance and bytes without fetching source or choosing topics',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-browser-pdf-'));
 try{
  const store=await new ArtifactStore(dir,{capture:()=>{throw Error('Browser PDFs must not refetch');}}).init();
  const handler=artifactRoutes({ready:Promise.resolve(store),getNodes:async()=>[]});
  const caps=response();await handler(request('GET'),caps,'/api/artifacts/browser-capture');assert.equal(caps.status,200);assert.deepEqual(JSON.parse(caps.body()).protocolVersions,[1]);
  const metadata={filename:'article.pdf',mimeType:'application/pdf',nodeIds:[],autoSummary:false,capture:{protocolVersion:1,method:'chrome-print',url:'https://example.com/article',title:'Browser article'}};
  const res=response();await handler(request('POST','%PDF-original-browser-bytes',{'x-artifact-metadata':encodeURIComponent(JSON.stringify(metadata))}),res,'/api/artifacts/upload');
  assert.equal(res.status,201);const item=JSON.parse(res.body()).artifact;
  assert.equal(item.source.originalUrl,metadata.capture.url);assert.equal(item.source.captureMethod,'chrome-print');assert.deepEqual(item.nodeIds,[]);
  const reopened=await new ArtifactStore(dir).init();assert.deepEqual((await reopened.get(item.id)).source,item.source);
  const download=response();await handler(request('GET'),download,'/api/artifacts/'+item.id+'/content');assert.equal(download.body().toString(),'%PDF-original-browser-bytes');
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('remove and restore routes retain source while excluding Trash from normal listing',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-trash-'));try{
 const store=await new ArtifactStore(dir).init(),handler=artifactRoutes({ready:Promise.resolve(store),getNodes:async()=>[]});
 const item=await store.text({title:'Old',text:'Keep',autoSummary:false});let res=response();await handler(request('DELETE'),res,'/api/artifacts/'+item.id);assert.equal(res.status,200);
 res=response();await handler(request('GET'),res,'/api/artifacts');assert.deepEqual(JSON.parse(res.body()).artifacts,[]);
 res=response();await handler(request('GET'),res,'/api/artifacts/trash');assert.equal(JSON.parse(res.body()).artifacts[0].id,item.id);
 await assert.rejects(handler(request('GET'),response(),'/api/artifacts/'+item.id+'/content'),e=>e.status===404);
 res=response();await handler(request('POST'),res,'/api/artifacts/'+item.id+'/restore');assert.equal(res.status,200);assert.equal((await store.all()).length,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('browser URL import uses only dedicated capture and cached initial suggestions avoid duplicate model calls',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-browser-api-'));
 try{
  let captures=0,suggestions=0;
  const suggestLinks=async()=>{suggestions++;return {suggestions:[{id:'topic',path:'AI / Topic',reason:'Relevant'}]};};
  const store=await new ArtifactStore(dir,{capture:async url=>{captures++;return {stream:Readable.from(['Saved X source']),mimeType:'text/plain',filename:'post.txt',originalUrl:url,finalUrl:url,captureMethod:'x-api'};},suggestLinks}).init();
  const handler=artifactRoutes({ready:Promise.resolve(store),getNodes:async()=>[],suggestLinks});
  let res=response();await handler(request('POST',JSON.stringify({url:'https://example.com/article'})),res,'/api/artifacts/browser-capture/url');assert.equal(JSON.parse(res.body()).supported,false);assert.equal(captures,0);
  res=response();await handler(request('POST',JSON.stringify({url:'https://x.com/user/status/123456'})),res,'/api/artifacts/browser-capture/url');assert.equal(res.status,201);const item=JSON.parse(res.body()).artifact;assert.equal(captures,1);assert.deepEqual(item.nodeIds,[]);
  res=response();await handler(request('POST',JSON.stringify({initial:true,excludeNodeIds:[]})),res,`/api/artifacts/${item.id}/suggestions`);assert.equal(JSON.parse(res.body()).suggestions[0].id,'topic');assert.equal(suggestions,1);assert.deepEqual((await store.get(item.id)).nodeIds,[]);
  res=response();await handler(request('POST',JSON.stringify({excludeNodeIds:['topic']})),res,`/api/artifacts/${item.id}/suggestions`);assert.equal(suggestions,2);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('original browser PDFs retain original-download provenance without fetching again',async()=>{
 const {browserUploadSource,browserCaptureCapabilities}=await import('./browser-source.mjs');
 assert.equal(browserCaptureCapabilities.originalPdfUpload,true);
 const source=browserUploadSource({mimeType:'application/pdf',capture:{protocolVersion:1,method:'chrome-pdf',url:'https://example.com/report.pdf',title:'Report'}});
 assert.equal(source.captureMethod,'chrome-pdf');assert.match(source.coverage,/Original PDF/);
 assert.throws(()=>browserUploadSource({mimeType:'text/html',capture:{protocolVersion:1,method:'chrome-pdf',url:'https://example.com/report.pdf',title:'Report'}}));
});

test('supplement upload is attached to the existing artifact and served by its attachment key',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-supplement-route-'));
 try{
  const store=await new ArtifactStore(dir).init(),item=await store.text({title:'Original',text:'Source',autoSummary:false});
  const handler=artifactRoutes({ready:Promise.resolve(store),getNodes:async()=>[]});let res=response();
  await handler(request('POST','%PDF-supplement',{'x-artifact-metadata':encodeURIComponent(JSON.stringify({filename:'second.pdf',mimeType:'application/pdf'}))}),res,`/api/artifacts/${item.id}/supplements`);
  assert.equal(res.status,201);const saved=JSON.parse(res.body()).artifact;assert.equal(saved.id,item.id);assert.equal(saved.summaryGeneration.status,'pending');assert.equal((await store.all()).length,1);
  const path=`/api/artifacts/${item.id}/attachment/${saved.source.attachments[0].key}`;res=response();const req=request('GET');req.url=path;await handler(req,res,path);assert.equal(res.body().toString(),'%PDF-supplement');assert.equal(res.headers['Content-Type'],'application/pdf');
  await store.settled();
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('draft detail and bytes resolve independently while saved and Trash listings exclude it',async()=>{
 const root=await mkdtemp(join(tmpdir(),'atlas-draft-routes-'));try{
 const saved=await new ArtifactStore(join(root,'Artifacts')).init(),drafts=await new ArtifactStore(join(root,'Inbox','Drafts')).init();
 const item=await drafts.put(Readable.from(['draft bytes']),{title:'Inbox draft',autoSummary:false},{mimeType:'text/plain',stageInbox:true});
 const handler=artifactRoutes({ready:Promise.resolve(saved),resolveStore:async(id,store)=>drafts.has(id)?drafts:store,getNodes:async()=>[]});
 for(const path of ['/api/artifacts','/api/artifacts/trash']){const res=response();await handler(request('GET'),res,path);assert.deepEqual(JSON.parse(res.body()).artifacts,[]);}
 let res=response();await handler(request('GET'),res,'/api/artifacts/'+item.id);assert.equal(JSON.parse(res.body()).artifact.id,item.id);
 res=response();await handler(request('GET'),res,'/api/artifacts/'+item.id+'/content');assert.equal(res.body().toString(),'draft bytes');
 }finally{await rm(root,{recursive:true,force:true});}
});

test('duplicate URL ingestion warns before mutation, including Chrome imports and fragment variants',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-duplicate-'));try{
 const store=await new ArtifactStore(dir).init();const item=await store.put(Readable.from(['saved']),{title:'Original',autoSummary:false},{source:{type:'url',originalUrl:'https://example.com/article'}});
 const handler=artifactRoutes({ready:Promise.resolve(store),getNodes:async()=>[]});const before=JSON.stringify(store.data);
 for(const [path,input] of [['/api/artifacts',{mode:'url',url:'https://example.com/article#heading'}],['/api/artifacts/browser-capture/url',{url:'https://example.com/article'}]]){
 const res=response();await handler(request('POST',JSON.stringify(input)),res,path);assert.equal(res.status,409);assert.equal(JSON.parse(res.body()).artifactId,item.id);assert.equal(JSON.parse(res.body()).duplicate,true);
 }assert.equal(JSON.stringify(store.data),before);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('podcast supplement endpoint separates discovery from explicit attachment',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-podcast-route-'));try{
  const store=await new ArtifactStore(dir).init(),item=await store.text({text:'Episode',title:'Episode',autoSummary:false}),calls=[];
  const route=artifactRoutes({ready:Promise.resolve(store),getNodes:async()=>[],podcast:{find:async(s,id)=>{assert.equal(s,store);calls.push(['find',id]);return {candidates:[{token:'verified'}]};},attach:async(s,id,token)=>{calls.push(['attach',id,token]);return item;}}});
  const path='/api/artifacts/'+item.id+'/podcast-supplements',found=response();assert.equal(await route(request('POST','{}'),found,path),true);assert.equal(JSON.parse(found.body()).candidates[0].token,'verified');assert.deepEqual(calls,[['find',item.id]]);
  const saved=response();await route(request('POST','{"token":"verified"}'),saved,path);assert.equal(JSON.parse(saved.body()).artifact.id,item.id);assert.deepEqual(calls[1],['attach',item.id,'verified']);
  await assert.rejects(route(request('POST','{"token":123}'),response(),path),/Invalid transcript selection/);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('SVG serves a static preview but downloads exact original bytes; Codeviz opening is explicitly injected',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-svg-route-'));try{const store=await new ArtifactStore(dir).init(),raw='<svg xmlns="http://www.w3.org/2000/svg" onload="bad()"><text>Diagram</text><script>bad()</script></svg>',item=await store.put(Readable.from([raw]),{title:'Diagram',autoSummary:false},{filename:'diagram.svg',mimeType:'image/svg+xml',source:{type:'app',app:'codeviz',codeviz_url:'codeviz://open?source=%2Ftmp%2Fexample'}});let opened;
 const route=artifactRoutes({ready:Promise.resolve(store),getNodes:async()=>[],openCodeviz:async url=>{opened=url;}});
 const path='/api/artifacts/'+item.id;let res=response();await route({...request('GET'),url:path+'/content'},res,path+'/content');assert.equal(res.headers['Content-Type'],'image/svg+xml');assert.doesNotMatch(res.body().toString(),/script|onload/);assert.match(res.headers['Content-Security-Policy'],/sandbox/);
 res=response();await route({...request('GET'),url:path+'/download'},res,path+'/download');assert.equal(res.body().toString(),raw);
 res=response();await route(request('POST'),res,path+'/codeviz');assert.equal(opened,item.source.codeviz_url);await store.settled();
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('PDF content and ranges resolve extension-suffixed blobs; missing previews explain recovery',async()=>{
 const {rename,readFile}=await import('node:fs/promises');const dir=await mkdtemp(join(tmpdir(),'atlas-pdf-filename-'));
 try{const store=await new ArtifactStore(dir).init(),raw='%PDF-1.7\noriginal PDF bytes',item=await store.put(Readable.from([raw]),{title:'Example',autoSummary:false},{filename:'example.pdf',mimeType:'application/pdf'});await store.settled();const canonical=store.objectPath(item.id);await rename(canonical,canonical+'.pdf');assert.equal(store.objectPath(item.id),canonical+'.pdf');const before=await readFile(join(dir,'index.json'));
 const route=artifactRoutes({ready:Promise.resolve(store),getNodes:async()=>[]}),path='/api/artifacts/'+item.id;
 for(const action of ['content','download']){const res=response();await route({...request('GET'),url:path+'/'+action},res,path+'/'+action);assert.equal(res.status,200);assert.equal(res.body().toString(),raw);}
 let res=response();await route({...request('GET','',{range:'bytes=0-4'}),url:path+'/content'},res,path+'/content');assert.equal(res.status,206);assert.equal(res.body().toString(),'%PDF-');assert.deepEqual(await readFile(join(dir,'index.json')),before);
 await rm(canonical+'.pdf');res=response();await route({...request('GET'),url:path+'/content'},res,path+'/content');assert.equal(res.status,404);assert.match(res.headers['Content-Type'],/text\/html/);assert.match(res.body().toString(),/PDF preview unavailable/);assert.match(res.body().toString(),/iCloud/);assert.doesNotMatch(res.body().toString(),new RegExp(dir));
 await assert.rejects(route({...request('GET'),url:path+'/download'},response(),path+'/download'),e=>e.status===404&&/saved PDF file/.test(e.message));
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('standalone PDF preview retains exit controls when the underlying file is missing',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-pdf-exit-'));try{const store=await new ArtifactStore(dir).init(),item=await store.put(Readable.from(['%PDF-fixture']),{title:'Example <PDF>',autoSummary:false},{filename:'example.pdf',mimeType:'application/pdf'});await store.settled();await rm(store.objectPath(item.id));const route=artifactRoutes({ready:Promise.resolve(store),getNodes:async()=>[]}),path='/api/artifacts/'+item.id+'/content',req=request('GET');req.url=path+'?viewer=1';const res=response();await route(req,res,path);assert.equal(res.status,200);const html=res.body().toString();assert.match(html,/Close preview/);assert.match(html,/Back to artifact/);assert.match(html,/Example &lt;PDF&gt;/);assert.ok(html.includes('src="'+path+'#navpanes=0"'));assert.doesNotMatch(html,/src="[^\"]*viewer=1/);const raw=response(),rawReq=request('GET');rawReq.url=path;await route(rawReq,raw,path);assert.equal(raw.status,404);assert.match(raw.body().toString(),/PDF preview unavailable/);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('editor routes preserve artifact identity and separate writing from journals and uploaded files',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-writing-'));
 const store=await new ArtifactStore(dir).init();
 t.after(async()=>{await store.settled();await rm(dir,{recursive:true,force:true});});
 const route=artifactRoutes({ready:Promise.resolve(store),getNodes:async()=>[{id:'topic'}]});
 const api=createArtifactApi({fetcher:async(path,options)=>{
  const body=options.body instanceof File?await options.body.text():options.body;
  const req=request(options.method||'GET',body,Object.fromEntries(new Headers(options.headers)));req.url=path;
  const res=response();assert.equal(await route(req,res,path),true);
  return {ok:res.status<300,json:async()=>JSON.parse(res.body())};
 }});
 const draft={mode:'text',format:'markdown',title:'Thoughts',text:'## A new idea',nodeIds:['topic'],authoredByUser:true,autoSummary:false};
 const a=await api.create(draft);
 assert.equal(a.source.editableText,true);assert.ok(!a.source.note);assert.equal(a.mimeType,'text/markdown');
 assert.equal((await api.list()).length,1);
 await api.update(a.id,{tags:['essay']});
 await store.commit(items=>{items[a.id].createdAt='2025-01-01T00:00:00.000Z';});
 const newer=await api.create({...draft,title:'More recent'});
 await store.commit(items=>{items[newer.id].createdAt='2025-01-02T00:00:00.000Z';});
 assert.equal((await api.list())[0].id,newer.id);
 const next=await api.reviseText(a,{title:'Revised',text:'An *idea*'});
 assert.equal(next.createdAt,'2025-01-01T00:00:00.000Z');
 assert.equal(next.textEditedAt,next.updatedAt);
 assert.ok(next.textEditedAt>next.createdAt);
 assert.equal((await api.list())[0].id,a.id);
 await api.update(a.id,{starred:true});
 assert.equal((await api.list())[0].textEditedAt,next.textEditedAt);
 assert.equal(a.id,next.id);assert.deepEqual(next.tags,['essay']);assert.deepEqual(next.nodeIds,['topic']);
 assert.equal(next.contentHistory[0].key,a.id);assert.equal((await api.preview(a.id)).text,'An *idea*');
 await assert.rejects(api.reviseText(a,draft),{status:409});
 await assert.rejects(api.create({...draft,text:'  '}),{status:400});
 await assert.rejects(api.create({...draft,text:'é'.repeat(524289)}),{status:413});
 const journal=await store.createNote({title:'Entry',markdown:'Personal',nodeIds:['topic']});
 await assert.rejects(api.reviseText(journal.item,draft),{status:404});
 const pasted=await api.create({...draft,format:undefined});
 assert.equal(pasted.mimeType,'text/plain');await assert.rejects(api.reviseText(pasted,draft),{status:404});
 const md=new File(['## Extra idea'],'Detail.md',{type:'text/markdown'});
 await assert.rejects(api.supplement(a.id,new File(['   '],'Empty.md',{type:'text/markdown'}),{}),{status:400});
 const regular=await api.supplement(a.id,md),uploaded=regular.source.attachments[0];
 await assert.rejects(api.supplement(a.id,md,{replaceKey:uploaded.key}),{status:409});
 const saved=await api.supplement(a.id,md,{}),file=saved.source.attachments[1];
 const revised=await api.supplement(a.id,new File(['Changed'],'Second.md',{type:'text/markdown'}),{replaceKey:file.key});
 assert.equal(revised.source.attachments.length,2);assert.equal(revised.source.attachments[1].filename,'Second.md');
 await assert.rejects(api.supplement(a.id,md,{replaceKey:file.key}),{status:409});
 await store.settled();
 const reopened=await new ArtifactStore(dir).init({resume:false});
 assert.equal((await reopened.get(a.id)).source.attachments.length,2);
});
