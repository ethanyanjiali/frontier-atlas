import {checkDarkAppearance} from './dark-appearance-fixture.mjs';
// Isolated renderer/connector contract probe. No personal stores, credentials or model calls.
import {app,BrowserWindow} from 'electron';
import {createServer} from 'node:http';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';import assert from 'node:assert/strict';
import {sendJson} from '../lib/http.mjs';
import {assets} from '../lib/assets.mjs';import {createApplication} from '../lib/application.mjs';
import {PresentationStore,validatePreferences,presentationRoutes} from '../modules/library/state.mjs';
import {agentAdapters} from '../modules/projects/adapters.mjs';
import {Projects} from '../modules/projects/service.mjs';import {projectRoutes} from '../modules/projects/routes.mjs';
const root=await mkdtemp(join(tmpdir(),'atlas-projects-smoke-'));app.setPath('userData',join(root,'profile'));app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{app.dock?.hide();let win,server,service;try{
 const catalog={nodes:[{id:'career',title:'Career',summary:'Professional growth',parentId:null}],artifacts:[{id:'review',title:'2026 self-review and team highlights',summary:'Led the inference platform migration, reduced tail latency and mentored two engineers.',summaryStatus:'ready',nodeIds:['career'],topicPaths:['Career'],createdAt:'2026-12-01',coverage:'Saved document',files:[{key:'original',name:'self-review.pdf'},{key:'notes',name:'team-highlights.txt'}]}]};
 service=await new Projects({directory:join(root,'Projects'),graphId:'fixture',generation:{generateText:async r=>({text:JSON.stringify(r.purpose==='projects.final-analysis'?{outcome:'Fixture delivered.',decisions:'Check the evidence.',followUp:'Review the result.'}:r.purpose==='projects.progress-question'?{question:'What changed?'}:{summary:'Impact stories are drafted; evidence review is next.',delta:'Drafted impact stories.',hasChanges:true,blockers:'None reported',nextStep:'Review the evidence.'}),model:'fixture-model'})},sessions:{list:()=>[...agentAdapters,{...agentAdapters[0],id:'plugin:local-1234567890abcdef1234567890abcdef',label:'Private agent'}],supports:()=>true,ask:async session=>({text:'Drafted impact stories, awaiting evidence review.',client:session.client,sessionId:session.reference})},knowledge:{catalog:async()=>structuredClone(catalog),read:async()=>({text:'Saved fixture source'})}}).init();
 let planned=await service.create({name:'Planned blog',objective:'Write from selected evidence'});planned=await service.update(planned.id,{version:planned.version,scope:[{type:'node',id:'career',descendants:true}]});
 let p=await service.create({name:'Prepare my next resume',objective:'Turn my reviews and project highlights into a focused engineering resume.'});p=await service.update(p.id,{version:p.version,status:'active',scope:[{type:'node',id:'career',descendants:true}]});p=await service.addSession(p.id,{version:p.version,client:'codex',label:'Resume draft',reference:'11111111-2222-4333-8444-555555555555'});await service.progress(p.id,{text:'Collected the core sources. Next: select the strongest impact stories.'});
 let handler;server=createServer((req,res)=>handler(req,res));await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;
 const wrapper='<title>Fixture graph</title><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/library/sidebar.css"><main class="workspace"><div class="graph-controls"><button id="expand-graph">Graph</button><button id="expand-details">Details</button></div><div class="graph-library-actions">Dashboard Projects</div><div class="graph-find-toolbar"><div class="graph-view-switch">Tiles Graph</div><div id="graph-search"></div><div id="recent-nodes">Recent</div></div><div class="library-sidebar">Library</div></main><button id="launch">Projects</button><button id="branch">Career branch</button><script type="module">import "/panel-layout.js";import {mountGraphSearch} from "/graph-search.js";mountGraphSearch({root:document.getElementById("graph-search"),getNodes:()=>[{id:"career",title:"Career",parent:null}],onSelect:id=>document.dispatchEvent(new CustomEvent("atlas:graph-picked",{detail:{uuid:id,title:"Career"}}))});import {mountProjects} from "/projects/host.js";const host=mountProjects();document.addEventListener("atlas:artifact-open",e=>window.openedArtifact=e.detail.id);document.getElementById("launch").onclick=()=>host.open();document.getElementById("branch").onclick=()=>document.dispatchEvent(new CustomEvent("atlas:graph-picked",{detail:{uuid:"career",title:"Career"}}));</script>';
 let legacyPreview=true;
 const workspace=await new PresentationStore(join(root,'workspace.json'),{validate:validatePreferences}).init();
 const preferencesRoute=presentationRoutes({graphId:'fixture',workspace});
 const compatibility=async(req,res,path)=>{
  if(await preferencesRoute(req,res,path))return true;
  if(legacyPreview&&path.endsWith('/context-preview')){sendJson(res,404,{error:'Not found.'});return true;}
  return false;
 };
 handler=createApplication({port,handlers:[compatibility,projectRoutes({ready:Promise.resolve(service)})],assets,readAsset:file=>file==='index.html'?wrapper:readFile(new URL('../dist/'+file,import.meta.url))});
 win=new BrowserWindow({show:false,width:1360,height:950,webPreferences:{sandbox:true,contextIsolation:true}});await win.loadURL('http://127.0.0.1:'+port);const run=s=>win.webContents.executeJavaScript(s);
 const wait=async(expression,attempts=120)=>{for(let i=0;i<attempts;i++){if(await run(expression))return;await new Promise(r=>setTimeout(r,25));}throw Error('Timed out: '+expression);};
 await wait('!!document.getElementById("launch")');await run('document.getElementById("launch").click()');
 await wait('!!document.querySelector("iframe")?.contentDocument?.querySelector(".project-row")');
 const d='document.querySelector("iframe").contentDocument';await wait(`${d}.querySelectorAll('#context-list .source-card').length===2`);
 assert.match(await run(`${d}.getElementById('context-list').textContent`),/reduced tail latency/);assert.match(await run(`${d}.getElementById('context-list').textContent`),/team-highlights.txt/);
 // First project opens automatically; Planned projects expose their context before connecting.
 assert.equal(await run(`${d}.querySelector('.project-row[aria-current=true]').dataset.id`),p.id);
 await run(`${d}.querySelector('[data-id="${planned.id}"]').click()`);await wait(`${d}.querySelector('.title-line h2')?.textContent==='Planned blog'`);
 await run(`${d}.getElementById('agent-tab').click()`);await wait(`${d}.getElementById('agent-document').textContent.includes('team-highlights.txt')`);
 assert.equal(await run(`${d}.getElementById('agent-tab').textContent`),'Agent');
 assert.equal(await run(`${d}.getElementById('connect-session').closest('[role=tabpanel]').id`),'agent-panel');
 assert.match(await run(`${d}.querySelector('.agent-stats').textContent`),/Not exported/);
 assert.equal(service.bridge.tokens.size,0);assert.equal((await service.store.get(planned.id)).lastSharedAt,undefined);
 await wait(`(async()=>{const r=await fetch('/api/presentation/workspace');return (await r.json()).value['atlas.workspace.project']==='${planned.id}'})()`);
 // A new renderer/host uses the graph's persisted selection, not origin-local storage.
 await win.loadURL('http://127.0.0.1:'+port);await wait('!!document.getElementById("launch")');await run('document.getElementById("launch").click()');
 await wait(`${d}.querySelector('.title-line h2')?.textContent==='Planned blog'`);
 await run(`${d}.querySelector('[data-id="${p.id}"]').click()`);await wait(`${d}.querySelector('.title-line h2')?.textContent==='Prepare my next resume'`);
 legacyPreview=false;
 assert.equal(await run('document.title'),'Atlas Projects');
 assert.equal(await run(`${d}.querySelectorAll('.session-line').length`),1);assert.equal(await run(`${d}.querySelector('#project-status')`),null);assert.equal(await run(`${d}.getElementById('progress-form')`),null);
 assert.equal(await run(`${d}.querySelectorAll('.status-group').length`),0);assert.match(await run(`${d}.querySelector('.project-status').textContent`),/Active/);
 await run(`${d}.getElementById('complete-project').click()`);await wait(`${d}.getElementById('project-closure').open`);assert.equal(await run(`${d}.querySelector('#project-closure input[type=file]')`),null);await run(`${d}.getElementById('closure-cancel').click()`);assert.equal((await service.store.get(p.id)).status,'active');
 await run(`${d}.getElementById('context-tab').click()`);assert.equal(await run(`${d}.getElementById('context-panel').hidden`),false);
 // Custom switch updates inclusion; the document is a non-mutating live view.
 assert.equal(await run(`${d}.querySelectorAll('input[type=checkbox]').length`),0);
 assert.equal(await run(`${d}.querySelector('[data-subtopics]').getAttribute('role')`),'switch');
 assert.equal(await run(`getComputedStyle(${d}.querySelector('.toggle-track')).backgroundColor`),'rgb(54, 95, 72)');
 await run(`${d}.querySelector('[data-subtopics]').click()`);await wait(`${d}.querySelector('[data-subtopics]').getAttribute('aria-checked')==='false'`);assert.equal((await service.store.get(p.id)).scope[0].descendants,false);
 await run(`${d}.querySelector('[data-subtopics]').click()`);await wait(`${d}.querySelector('[data-subtopics]').getAttribute('aria-checked')==='true'`);
 const beforePreview=(await service.store.get(p.id)).version;await run(`${d}.getElementById('agent-tab').click()`);await wait(`${d}.getElementById('agent-document').textContent.includes('team-highlights.txt')`);
 assert.equal((await service.store.get(p.id)).version,beforePreview);assert.equal(service.bridge.tokens.size,0);assert.equal(await run(`${d}.getElementById('agent-document').isContentEditable`),false);
 const oldRevision=await run(`${d}.getElementById('agent-document').dataset.revision`);catalog.artifacts[0].summary='Updated fixture evidence from the team review.';
 await run(`${d}.getElementById('refresh-context').click()`);await wait(`${d}.getElementById('agent-document').textContent.includes('Updated fixture evidence')`);assert.notEqual(await run(`${d}.getElementById('agent-document').dataset.revision`),oldRevision);
 await run(`${d}.getElementById('agent-tab').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}))`);assert.equal(await run(`${d}.activeElement.id`),'context-tab');
 if(process.env.ATLAS_SMOKE_SCREENSHOTS==='1'){win.showInactive();await new Promise(r=>setTimeout(r,100));await writeFile('/private/tmp/atlas-projects-context-controls.png',(await win.webContents.capturePage()).toPNG());}
 // Graph picker stages branch choices; cancellation never writes and commit returns to the same project.
 const beforePick=(await service.store.get(p.id)).version;
 await run(`${d}.getElementById('choose-branches').click()`);await wait('!document.querySelector(".projects-host").open && !!document.querySelector(".project-branch-picker")');
 for(const selector of ['.graph-controls','.graph-library-actions','.graph-view-switch','#recent-nodes','.library-sidebar'])assert.equal(await run('getComputedStyle(document.querySelector('+JSON.stringify(selector)+')).display'),'none',selector);
 assert.notEqual(await run('getComputedStyle(document.querySelector(".graph-find-toolbar")).display'),'none');
 await run('(()=>{const i=document.querySelector("#graph-search input");i.value="Career";i.dispatchEvent(new Event("input"));i.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}));})()');
 assert.equal(await run('!!document.querySelector(".project-branch-picker")'),true);
 assert.equal(await run('document.getElementById("node-search-results").hidden'),true);
 await run('(()=>{const i=document.querySelector("#graph-search input");i.value="Career";i.dispatchEvent(new Event("input"));i.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true}));})()');
 assert.match(await run('document.querySelector(".project-pick-chips").textContent'),/Career/);assert.equal((await service.store.get(p.id)).version,beforePick);
 await run('document.dispatchEvent(new KeyboardEvent("keydown",{key:"Escape",bubbles:true,cancelable:true}))');await wait('document.querySelector(".projects-host").open && !document.querySelector(".project-branch-picker")');assert.equal((await service.store.get(p.id)).version,beforePick);assert.equal(await run('document.body.dataset.graphPicking'),'false');
 await run(`${d}.getElementById('choose-branches').click()`);await wait('!!document.querySelector(".project-branch-picker")');await run('document.getElementById("branch").click();document.querySelector(".project-pick-controls .primary").click()');await wait('document.querySelector(".projects-host").open && !document.querySelector(".project-branch-picker")');await wait(`${d}.querySelectorAll('#context-list .source-card').length===2`);
 assert.equal(await run(`${d}.querySelector('.current-state p').textContent`),'No progress summary yet.');
 const originalAsk=service.sessions.ask;service.sessions.ask=async()=>{throw Error('Fixture progress failure');};
 await run(`${d}.getElementById('check-progress').click()`);await wait(`${d}.querySelector('.current-state p')?.textContent==='Progress check failed.'`);
 assert.ok(await run(`${d}.querySelector('.check-error time').getAttribute('datetime')`));
 let completeAsk;service.sessions.ask=(...args)=>new Promise(resolve=>{completeAsk=()=>resolve(originalAsk(...args));});
 await run(`${d}.getElementById('retry-progress').click()`);await wait(`${d}.querySelector('.current-state p')?.textContent==='Checking progress…'`);assert.equal(await run(`${d}.querySelector('#detail .check-error')`),null);completeAsk();
 // An unfocused Electron window polls running jobs every six seconds.
 await wait(`${d}.querySelector('.progress-entry')?.textContent.includes('Drafted impact stories')`,360);service.sessions.ask=originalAsk;assert.equal((await service.store.get(p.id)).progress.at(-1).evidence.client,'codex');

 // Background completion is visible immediately on reopening, without Refresh.
 await run(`${d}.getElementById('close').click()`);await wait('!document.querySelector(".projects-host").open');
 const originalGeneration=service.checks.generation.generateText;
 service.checks.generation.generateText=async r=>({text:JSON.stringify(r.purpose==='projects.final-analysis'?{outcome:'Fixture delivered.',decisions:'Check the evidence.',followUp:'Review the result.'}:r.purpose==='projects.progress-question'?{question:'Recent progress?'}:{summary:'Automatic check finished while Projects was hidden.',delta:'Published the new fixture revision.',hasChanges:true,blockers:'',nextStep:'Review'})});
 await service.checks.start(p.id,{automatic:true});await service.checks.close();
 await run('document.getElementById("launch").click()');await wait(`${d}.querySelector('.current-state p')?.textContent==='Automatic check finished while Projects was hidden.'`);
 assert.match(await run(`${d}.querySelector('.progress-timeline').textContent`),/Published the new fixture revision/);
 assert.match(await run(`${d}.getElementById('progress-check-result').textContent`),/Timeline updated/);
 const checkpointCount=(await service.store.get(p.id)).progress.length;
 await run(`${d}.getElementById('check-progress').click()`);await wait(`${d}.getElementById('progress-check-result')?.textContent.includes('no new timeline update identified')`);
 assert.equal((await service.store.get(p.id)).progress.length,checkpointCount);
 service.checks.generation.generateText=originalGeneration;

 // Live branch membership changes without editing the project selection.
 catalog.artifacts.push({...catalog.artifacts[0],id:'new',title:'New impact evidence'});await run(`${d}.getElementById('refresh-context').click()`);await wait(`${d}.querySelectorAll('#context-list .source-card').length===3`);
 await run(`${d}.getElementById('timeline-tab').click()`);assert.match(await run(`${d}.querySelector('.current-state').textContent`),/Automatic check finished/);assert.equal(await run(`getComputedStyle(${d}.querySelector('#timeline-panel')).borderTopWidth`),'0px');
 if(process.env.ATLAS_SMOKE_SCREENSHOTS==='1'){await run(`${d}.getElementById('agent-tab').click()`);await wait(`${d}.getElementById('agent-document').textContent.includes('CONTEXT.md')`);win.showInactive();await new Promise(r=>setTimeout(r,200));await writeFile('/private/tmp/atlas-projects-agent-context.png',(await win.webContents.capturePage()).toPNG());}
 await run(`${d}.getElementById('context-tab').click();${d}.getElementById('add-source').click()`);await wait(`${d}.getElementById('sources').open`);await run(`${d}.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`);
 assert.equal(await run(`${d}.getElementById('sources').open`),false);assert.equal(await run('document.querySelector(".projects-host").open'),true);
 await run(`${d}.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`);await wait('!document.querySelector(".projects-host").open && document.title==="Fixture graph"');assert.equal(await run('document.title'),'Fixture graph');
 // Export through the real renderer/download path, then use it as an external client.
 await run('document.getElementById("launch").click()');
 const download=new Promise((resolve,reject)=>win.webContents.session.once('will-download',(_event,item)=>{item.setSavePath(join(root,'CONTEXT.md'));item.once('done',(_event,state)=>state==='completed'?resolve():reject(Error('Download '+state)));}));
 await run(`${d}.getElementById('agent-tab').click();${d}.getElementById('export-context').click()`);await Promise.race([download,new Promise((_,reject)=>setTimeout(()=>reject(Error('Context download timed out')),5000))]);
 const markdown=await readFile(join(root,'CONTEXT.md'),'utf8'),url=markdown.match(/Base URL: (.+)/)[1],token=markdown.match(/Bearer token: (.+)/)[1],headers={Authorization:'Bearer '+token};
 assert.equal((await fetch(url+'/sources')).status,401);const sources=await (await fetch(url+'/sources',{headers})).json();assert.equal(sources.sources.length,3);
 assert.equal((await fetch(url+'/source?type=artifact&id=private-other',{headers})).status,403);const liveDocument=await fetch(url+'/context.md',{headers});assert.equal(liveDocument.status,200);assert.match(liveDocument.headers.get('content-type'),/text\/markdown/);assert.match(await liveDocument.text(),/Updated fixture evidence/);
 const posted=await fetch(url+'/progress',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({text:'Drafted selected impact stories.',contextRevision:sources.revision})});assert.equal(posted.status,201);
 const saved=await service.store.get(p.id);assert.equal(saved.progress.at(-1).sessionId,p.currentSessionId);await service.revoke(p.id);assert.equal((await fetch(url+'/sources',{headers})).status,401);
 // The primary agent action starts/resumes directly; the native terminal is injected.
 let preparedCount=0,createdCount=0,openedCount=0,focusedCount=0,running=false,failLaunch=false;const terminalCalls=[];
 service.sessions.terminal={isRunning:async()=>running,focus:async()=>{if(running)focusedCount++;return running;},prepare:async input=>{preparedCount++;return {client:input.client,directory:'/fixture/project',reference:input.session?.reference};},create:async()=>{createdCount++;return '22222222-3333-4444-8555-666666666666';},open:async(prepared,session,handoff)=>{if(failLaunch)throw Error('Fixture Terminal could not open');openedCount++;terminalCalls.push({prepared,session,handoff});},close:async()=>{}};
 await run(`${d}.querySelector('[data-id="${planned.id}"]').click()`);await wait(`${d}.querySelector('.title-line h2')?.textContent==='Planned blog'`);await run(`${d}.getElementById('agent-tab').click()`);
 for(const choice of ['claude-code','grok','antigravity','plugin:local-1234567890abcdef1234567890abcdef']){
  await run(`${d}.querySelector('[data-agent="${choice}"]').click()`);
  await wait(`(async()=>{const r=await fetch('/api/presentation/workspace');return (await r.json()).value['atlas.workspace.project-agent.${planned.id}']==='${choice}'})()`);
  assert.equal((await new PresentationStore(workspace.file,{validate:validatePreferences}).init().then(s=>s.read())).value['atlas.workspace.project-agent.'+planned.id],choice);
  await win.loadURL('http://127.0.0.1:'+port);await wait('!!document.getElementById("launch")');await run('document.getElementById("launch").click()');
  await wait(`${d}.querySelector('.title-line h2')?.textContent==='Planned blog'`);await run(`${d}.getElementById('agent-tab').click()`);
  await wait(`${d}.querySelector('[data-agent="${choice}"]')?.getAttribute('aria-pressed')==='true'`);
  assert.doesNotMatch(await run(`${d}.getElementById('notice').textContent`),/Invalid workspace preferences/);
 }
 assert.equal(await run(`${d}.getElementById('session-dialog')`),null);await run(`${d}.querySelector('[data-agent="claude-code"]').click()`);assert.match(await run(`${d}.getElementById('connect-session').textContent`),/Start Claude Code/);
 if(process.env.ATLAS_SMOKE_SCREENSHOTS==='1'){await wait(`${d}.getElementById('agent-document').textContent.includes('CONTEXT.md')`);await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');await new Promise(r=>setTimeout(r,200));await checkDarkAppearance(win,'projects',d);await writeFile('/private/tmp/atlas-projects-terminal-start.png',(await win.webContents.capturePage()).toPNG());}
 await run(`${d}.getElementById('connect-session').click()`);await wait(`${d}.getElementById('connect-session').textContent.includes('Open Claude Code')`);assert.equal(openedCount,1);assert.equal(createdCount,1);assert.equal(terminalCalls[0].handoff.fresh,true);assert.match(terminalCalls[0].handoff.markdown,/Bearer token:/);
 assert.equal(await run(`getComputedStyle(${d}.querySelector('.agent-stats')).columnGap`),'36px');
 assert.equal(await run(`getComputedStyle(${d}.querySelector('.agent-stats>div:nth-child(3) dd')).fontSize`),'14px');
 assert.equal(await run(`getComputedStyle(${d}.querySelector('.agent-stats>div:nth-child(3) dd')).fontFamily`),await run(`getComputedStyle(${d}.querySelector('.agent-info dd')).fontFamily`));
 assert.ok(await run(`(()=>{const [a,b]=${d}.querySelectorAll('.agent-stats>div');return b.getBoundingClientRect().left-a.getBoundingClientRect().right>=35})()`));
 if(process.env.ATLAS_SMOKE_SCREENSHOTS==='1'){await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');await new Promise(r=>setTimeout(r,200));await writeFile('/private/tmp/atlas-projects-terminal-resume.png',(await win.webContents.capturePage()).toPNG());}
 running=true;await run(`${d}.getElementById('agent-tab').click()`);await wait(`${d}.getElementById('connect-session').textContent.includes('Show Claude Code')`);assert.equal(focusedCount,0);assert.equal(openedCount,1);await run(`${d}.getElementById('connect-session').click()`);await wait(`${d}.getElementById('connect-session').getAttribute('aria-busy')==='false'`);assert.equal(focusedCount,1);assert.equal(openedCount,1);assert.equal(preparedCount,1);running=false;await run(`${d}.getElementById('agent-tab').click()`);await wait(`${d}.getElementById('connect-session').textContent.includes('Open Claude Code')`);
 await run(`${d}.getElementById('connect-session').click()`);await wait(`${d}.getElementById('connect-session').getAttribute('aria-busy')==='false'`);assert.equal(openedCount,2);assert.equal(createdCount,1);assert.equal(terminalCalls[1].session.reference,terminalCalls[0].session.reference);assert.equal(terminalCalls[1].handoff.fresh,false);
 failLaunch=true;await run(`${d}.getElementById('connect-session').click()`);await wait(`${d}.getElementById('notice').textContent.includes('Fixture Terminal could not open')`);assert.equal(createdCount,1);assert.equal(preparedCount,3);
 // Switch the existing project to a saved session without creating another Terminal or sending input.
 const replacement='abcdef01-2222-4333-8444-555555555555';
 service.sessions.activity=async s=>s.reference===replacement?{bytes:256}:null;
 await run(`${d}.getElementById('change-session').click()`);
 assert.equal(await run(`${d}.activeElement.id`),'session-reference');
 if(process.env.ATLAS_SMOKE_SCREENSHOTS==='1'){await new Promise(r=>setTimeout(r,100));await writeFile('/private/tmp/atlas-projects-switch.png',(await win.webContents.capturePage()).toPNG());}
 await run(`${d}.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`);
 assert.equal(await run(`${d}.getElementById('session-editor').open`),false);
 await run(`${d}.getElementById('change-session').click();${d}.getElementById('session-reference').value='bad-id';${d}.getElementById('session-form').requestSubmit()`);
 await wait(`${d}.getElementById('session-error').textContent.includes('full Claude Code')`);
 await run(`${d}.getElementById('session-reference').value='${replacement}';${d}.getElementById('session-form').requestSubmit()`);
 await wait(`${d}.getElementById('agent-reference').textContent==='${replacement}'`);
 assert.equal(createdCount,1);assert.equal(openedCount,2);
 assert.ok(![...service.bridge.tokens.values()].some(c=>c.projectId===planned.id));
 failLaunch=false;await run(`${d}.getElementById('connect-session').click()`);await wait(`${d}.getElementById('connect-session').getAttribute('aria-busy')==='false'`);
 assert.equal(terminalCalls.at(-1).session.reference,replacement);assert.equal(terminalCalls.at(-1).handoff.fresh,false);
 running=true;await run(`${d}.querySelector('[data-id="${p.id}"]').click()`);await wait(`${d}.getElementById('connect-session').textContent.includes('Show Codex')`);assert.equal(focusedCount,1);
 await run(`${d}.getElementById('revoke').click()`);await wait(`${d}.querySelector('[data-agent="grok"]')!==null`);assert.equal((await service.store.get(p.id)).currentSessionId,undefined);assert.ok((await service.store.get(p.id)).progress.length);assert.ok([...service.bridge.tokens.values()].every(c=>c.projectId!==p.id));assert.ok([...service.bridge.tokens.values()].some(c=>c.projectId===planned.id));
 running=false;failLaunch=false;await run(`${d}.querySelector('[data-agent="grok"]').click()`);assert.match(await run(`${d}.getElementById('connect-session').textContent`),/Start Grok Build/);await run(`${d}.getElementById('connect-session').click()`);await wait(`${d}.getElementById('connect-session').textContent.includes('Open Grok Build')`);assert.equal(terminalCalls.at(-1).session.client,'grok');assert.equal(terminalCalls.at(-1).handoff.fresh,true);
 await run(`${d}.getElementById('revoke').click()`);await wait(`${d}.querySelector('[data-agent="antigravity"]')!==null`);
 await run(`${d}.querySelector('[data-agent="antigravity"]').click();${d}.getElementById('connect-session').click()`);await wait(`${d}.getElementById('connect-session').textContent.includes('Open Antigravity')`);
 assert.equal(terminalCalls.at(-1).session.client,'antigravity');assert.equal(terminalCalls.at(-1).handoff.fresh,true);
 const antiReference=terminalCalls.at(-1).session.reference,antiCreates=createdCount;
 await run(`${d}.getElementById('connect-session').click()`);await wait(`${d}.getElementById('connect-session').getAttribute('aria-busy')==='false'`);
 assert.equal(terminalCalls.at(-1).session.reference,antiReference);assert.equal(terminalCalls.at(-1).handoff.fresh,false);assert.equal(createdCount,antiCreates);
 running=true;await run(`${d}.getElementById('agent-tab').click()`);await wait(`${d}.getElementById('connect-session').textContent.includes('Show Antigravity')`);
 const antiOpens=openedCount;await run(`${d}.getElementById('connect-session').click()`);await wait(`${d}.getElementById('connect-session').getAttribute('aria-busy')==='false'`);assert.equal(openedCount,antiOpens);
 // Close using saved artifacts only. Cancel is inert; final pills navigate through the host.
 catalog.artifacts.push({id:'resume',title:'Final résumé',summary:'Final engineering leadership résumé.',nodeIds:[]},{id:'handoff',title:'Project handoff',summary:'Final decisions and next steps.',nodeIds:[]});
 const beforeClose=await service.store.get(p.id);
 await run(`${d}.getElementById('complete-project').click()`);await wait(`${d}.querySelector('[data-output="resume"]')!==null`);
 await run(`${d}.querySelector('[data-output="resume"]').click()`);await wait(`${d}.querySelector('[data-output="resume"]').getAttribute('aria-pressed')==='true'`);
 await run(`${d}.querySelector('[data-output="handoff"]').click()`);await wait(`${d}.querySelectorAll('[data-remove-output]').length===2`);
 await run(`${d}.getElementById('closure-note').value='Final résumé and handoff are ready.'`);
 if(process.env.ATLAS_SMOKE_SCREENSHOTS==='1'){await new Promise(r=>setTimeout(r,100));await writeFile('/private/tmp/atlas-projects-close-dialog.png',(await win.webContents.capturePage()).toPNG());}
 await run(`${d}.getElementById('closure-submit').click()`);await wait(`${d}.querySelector('.project-status.completed')!==null`);
 await wait(`${d}.querySelector('.final-analysis')?.textContent.includes('Fixture delivered.')`);
 const closed=await service.store.get(p.id);assert.equal(closed.progress.length,beforeClose.progress.length+1);assert.deepEqual(closed.scope,beforeClose.scope);assert.deepEqual(closed.progress.at(-1).artifacts.map(a=>a.id),['resume','handoff']);
 assert.equal(await run(`${d}.querySelectorAll('.output-pill').length`),2);assert.equal(await run(`${d}.getElementById('timeline-panel').hidden`),false);assert.equal(await run(`${d}.getElementById('check-progress').disabled`),true);assert.equal(await run(`${d}.querySelector('[data-output-artifact="resume"]').getAttribute('href')`),'/artifact/resume');
 if(process.env.ATLAS_SMOKE_SCREENSHOTS==='1'){await new Promise(r=>setTimeout(r,100));await writeFile('/private/tmp/atlas-projects-closed-timeline.png',(await win.webContents.capturePage()).toPNG());}
 await run(`${d}.getElementById('add-outputs').click()`);await wait(`${d}.querySelector('[data-output="review"]')!==null`);
 assert.equal(await run(`${d}.querySelector('#closure-note,[data-output="resume"]')===null && ${d}.getElementById('closure-submit').disabled`),true);
 assert.ok(await run(`${d}.querySelector('#add-outputs svg').getBoundingClientRect().width<=21`));
 await run(`${d}.querySelector('[data-output="review"]').click();${d}.getElementById('closure-submit').click()`);
 await wait(`${d}.querySelectorAll('.output-pill').length===3`);
 await service.analyses.settled();
 const appended=await service.store.get(p.id);assert.equal(appended.status,'completed');assert.deepEqual(appended.scope,closed.scope);
 assert.equal(appended.progress.at(-1).analysis.outputCount,3);assert.deepEqual(appended.progress.at(-1),{...closed.progress.at(-1),analysis:appended.progress.at(-1).analysis,artifacts:[...closed.progress.at(-1).artifacts,{id:'review',title:catalog.artifacts[0].title}]});
 await run(`${d}.querySelector('[data-output-artifact="resume"]').click()`);await wait('window.openedArtifact==="resume" && !document.querySelector(".projects-host").open');
 console.log('Projects smoke passed: live context, graph picker, status/timeline/progress, saved output selection/closure/navigation, scoped handoff, and direct start/resume with visible failures.');
 }catch(error){console.error(error);process.exitCode=1;}finally{win?.destroy();await service?.close();if(server)await new Promise(r=>server.close(r));await rm(root,{recursive:true,force:true});app.exit(process.exitCode||0);}});
