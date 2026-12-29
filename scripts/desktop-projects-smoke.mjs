import {agentTasks,agentsRoutes,AgentAccess} from '../modules/agents/index.mjs';
import {Memory,attributes} from '../modules/memory/index.mjs';
import {checkDarkAppearance} from './dark-appearance-fixture.mjs';
// Isolated renderer/connector contract probe. No personal stores, credentials or model calls.
import {app,BrowserWindow} from 'electron';
import {createServer} from 'node:http';
import {mkdtemp,rm,readFile,writeFile,realpath} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';import assert from 'node:assert/strict';
import {sendJson} from '../lib/http.mjs';
import {assets} from '../lib/assets.mjs';import {createApplication} from '../lib/application.mjs';
import {PresentationStore,validatePreferences,presentationRoutes} from '../modules/library/state.mjs';
import {agentAdapters} from '../modules/projects/adapters.mjs';
import {Projects} from '../modules/projects/service.mjs';import {projectRoutes} from '../modules/projects/routes.mjs';
const root=await mkdtemp(join(tmpdir(),'atlas-projects-smoke-'));app.setPath('userData',join(root,'profile'));app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{app.dock?.hide();let win,server,service;try{
 const catalog={nodes:[{id:'career',title:'Career',summary:'Professional growth',parentId:null}],artifacts:[{id:'review',title:'2026 self-review and team highlights',summary:'Led the inference platform migration, reduced tail latency and mentored two engineers.',summaryStatus:'ready',nodeIds:['career'],topicPaths:['Career'],createdAt:'2026-12-01',coverage:'Saved document',files:[{key:'original',name:'self-review.pdf'},{key:'notes',name:'team-highlights.txt'}]}]};
 const activeAgents=agentTasks();
 const memories=new Memory({readPublic:async()=>'',runTask:activeAgents.run,directory:join(root,'Memory'),scheduleDirectory:join(root,'Dreaming'),preferenceDirectory:join(root,'Shared'),graphId:'fixture',canWrite:async()=>true,provider:async()=>'fixture',generation:{
  models:async()=>({provider:'fixture',defaultModel:'opus',models:[{id:'opus',label:'Claude Opus',contextWindow:272000},{id:'sonnet',label:'Claude Sonnet'}]}),
  generateText:async r=>r.jsonSchema?.properties?.possible?{text:JSON.stringify({possible:[]})}:({text:JSON.stringify({changes:JSON.parse(r.input).evidence.some(v=>v.text==='Write from selected evidence')?[]:[{kind:'preference',text:'Keep the original style of the document.',sources:[JSON.parse(r.input).evidence[0].key],replaces:''}]})})
 }});
 service=await new Projects({memories,directory:join(root,'Projects'),graphId:'fixture',generation:{generateText:async r=>({text:JSON.stringify({outcome:'Fixture delivered.',decisions:'Check the evidence.',followUp:'Review the result.'}),model:'fixture-model'})},sessions:{list:()=>[...agentAdapters,{...agentAdapters[0],id:'plugin:local-1234567890abcdef1234567890abcdef',label:'Private agent'}]},knowledge:{catalog:async()=>structuredClone(catalog),read:async()=>({text:'Saved fixture source'})}}).init();
 const fixtureId='aaaaaaaa-2222-4333-8444-555555555555';
 let searches=0;
 service.sessions.importers=new Map([['codex',{normalize:v=>v,inspect:async()=>({cwd:root}),search:async()=>{
  searches++;return [{id:fixtureId,title:'Fixture session',updated:'2026-12-26'}];
 }}]]);
 let planned=await service.create({name:'Planned blog',objective:'Write from selected evidence'});planned=await service.update(planned.id,{version:planned.version,scope:[{type:'node',id:'career',descendants:true}]});
 let p=await service.create({name:'Prepare my next resume',objective:'Turn my reviews and project highlights into a focused engineering resume.'});p=await service.update(p.id,{version:p.version,status:'active',scope:[{type:'node',id:'career',descendants:true}]});p=await service.addSession(p.id,{version:p.version,client:'codex',label:'Resume draft',reference:'11111111-2222-4333-8444-555555555555'});p=await service.progress(p.id,{text:'Collected the core sources. Next: select the strongest impact stories.'});
 let handler;server=createServer((req,res)=>handler(req,res));await new Promise(r=>server.listen(0,'127.0.0.1',r));const port=server.address().port;
 const wrapper='<title>Fixture graph</title><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/library/sidebar.css"><main class="workspace"><div class="graph-controls"><button id="expand-graph">Graph</button><button id="expand-details">Details</button></div><div class="graph-library-actions">Dashboard Projects</div><div class="graph-find-toolbar"><div class="graph-view-switch">Tiles Graph</div><div id="graph-search"></div><div id="recent-nodes">Recent</div></div><div class="library-sidebar">Library</div></main><button id="launch">Projects</button><button id="branch">Career branch</button><script type="module">import "/panel-layout.js";import {mountGraphSearch} from "/graph-search.js";mountGraphSearch({root:document.getElementById("graph-search"),getNodes:()=>[{id:"career",title:"Career",parent:null}],onSelect:id=>document.dispatchEvent(new CustomEvent("atlas:graph-picked",{detail:{uuid:id,title:"Career"}}))});import {mountProjects} from "/projects/host.js";import {mountAgents} from "/agents/host.js";window.openAgents=mountAgents();const host=mountProjects();document.addEventListener("atlas:artifact-open",e=>window.openedArtifact=e.detail.id);document.getElementById("launch").onclick=()=>host.open();document.getElementById("branch").onclick=()=>document.dispatchEvent(new CustomEvent("atlas:graph-picked",{detail:{uuid:"career",title:"Career"}}));</script>';
 let legacyPreview=true;
 const fixtureAssets=new Map(assets);
 fixtureAssets.delete('/projects/view.js');
 const workspace=await new PresentationStore(join(root,'workspace.json'),{validate:validatePreferences}).init();
 const preferencesRoute=presentationRoutes({graphId:'fixture',workspace});
 const compatibility=async(req,res,path)=>{
  if(await preferencesRoute(req,res,path))return true;
  if(legacyPreview&&path.endsWith('/context-preview')){sendJson(res,404,{error:'Not found.'});return true;}
  return false;
 };
 const firstLoad=Promise.withResolvers();
 const holdIndex=async(req,res,path)=>{if(path==='/api/projects'&&req.method==='GET')await firstLoad.promise;return false;};
 const access=new AgentAccess({file:join(root,'access.json'),canWrite:service.canWrite,
  targets:()=>service.memoryScopes(),
  summary:id=>memories.summary(id),shared:()=>memories.shared(),change:(id,input)=>service.longTerm(id,input)});
 const agents=agentsRoutes({access,tasks:activeAgents,graphName:'Fixture graph',scopes:()=>service.memoryScopes(),summary:id=>memories.summary(id),shared:()=>memories.shared(),
  canWrite:service.canWrite,change:(id,input)=>service.longTerm(id,input),unshare:v=>memories.unshare(v)});
 handler=createApplication({port,handlers:[agents,holdIndex,compatibility,projectRoutes({ready:Promise.resolve(service)})],assets:fixtureAssets,readAsset:file=>file==='index.html'?wrapper:readFile(new URL('../dist/'+file,import.meta.url))});
 win=new BrowserWindow({show:false,width:1360,height:950,webPreferences:{sandbox:true,contextIsolation:true}});await win.loadURL('http://127.0.0.1:'+port);const run=s=>win.webContents.executeJavaScript(s).catch(error=>{throw new Error('Fixture renderer error during '+s.slice(0,150),{cause:error});});
 const wait=async(expression,attempts=120)=>{for(let i=0;i<attempts;i++){if(await run(expression))return;await new Promise(r=>setTimeout(r,25));}throw Error('Timed out: '+expression);};
 await wait('!!document.getElementById("launch")');await run('document.getElementById("launch").click()');
 // Even a missing dependency must leave an independent way out. Reopening retries.
 await wait('document.querySelector("iframe")?.contentDocument?.readyState==="complete"&&!!document.querySelector("iframe").contentDocument.querySelector("#close")');
 assert.ok(await run('!!document.querySelector(".projects-start:not([hidden]) [data-close]")'));
 await run('document.querySelector(".projects-start [data-close]").click()');
 await wait('!document.querySelector(".projects-host").open');
 fixtureAssets.set('/projects/view.js',assets.get('/projects/view.js'));
 await run('document.getElementById("launch").click()');
 await wait('!!document.querySelector("iframe")?.contentDocument?.querySelector("main[inert]")&&document.querySelector(".projects-start").hidden');
 assert.match(await run('document.querySelector("iframe").contentDocument.getElementById("notice").textContent'),/Loading saved projects/);
 firstLoad.resolve();
 await wait('!!document.querySelector("iframe")?.contentDocument?.querySelector(".project-row")');
 const d='document.querySelector("iframe").contentDocument';await wait(`${d}.querySelectorAll('#context-list .source-card').length===2`);
 assert.match(await run(`${d}.getElementById('context-list').textContent`),/reduced tail latency/);assert.match(await run(`${d}.getElementById('context-list').textContent`),/team-highlights.txt/);
 // First project opens automatically; Planned projects expose their context before connecting.
 assert.equal(await run(`${d}.querySelector('.project-row[aria-current=true]').dataset.id`),p.id);
 await run(`${d}.querySelector('[data-id="${planned.id}"]').click()`);await wait(`${d}.querySelector('.title-line h2')?.textContent==='Planned blog'`);
 await run(`${d}.getElementById('overview-tab').click();${d}.querySelector('.overview-context').open=true`);await wait(`${d}.getElementById('agent-document').textContent.includes('reduced tail latency')`);
 assert.equal(await run(`${d}.getElementById('overview-tab').textContent`),'Overview');
 assert.equal(await run(`${d}.getElementById('connect-session').closest('[role=tabpanel]').id`),'overview-panel');
 assert.match(await run(`${d}.querySelector('.overview-context').textContent`),/Not exported/);
 assert.equal(service.bridge.tokens.size,0);assert.equal((await service.store.get(planned.id)).lastSharedAt,undefined);
 await wait(`(async()=>{const r=await fetch('/api/presentation/workspace');return (await r.json()).value['atlas.workspace.project']==='${planned.id}'})()`);
 // A new renderer/host uses the graph's persisted selection, not origin-local storage.
 await win.loadURL('http://127.0.0.1:'+port);await wait('!!document.getElementById("launch")');await run('document.getElementById("launch").click()');
 await wait(`${d}.querySelector('.title-line h2')?.textContent==='Planned blog'`);
 await run(`${d}.querySelector('[data-id="${p.id}"]').click()`);await wait(`${d}.querySelector('.title-line h2')?.textContent==='Prepare my next resume'`);
 legacyPreview=false;
 catalog.agentSummaries=new Map([['review',{short:'Migration lowered latency.'}]]);
 assert.equal(await run('document.title'),'Atlas Projects');
 assert.equal(await run(`${d}.querySelectorAll('.session-line').length`),1);assert.equal(await run(`${d}.querySelector('#project-status')`),null);assert.equal(await run(`${d}.getElementById('progress-form')`),null);
 assert.equal(await run(`${d}.querySelectorAll('.status-group').length`),0);assert.match(await run(`${d}.querySelector('.project-status').textContent`),/Active/);
 await run(`${d}.getElementById('complete-project').click()`);await wait(`${d}.getElementById('project-closure').open`);assert.equal(await run(`${d}.querySelector('#project-closure input[type=file]')`),null);await run(`${d}.getElementById('closure-cancel').click()`);assert.equal((await service.store.get(p.id)).status,'active');
 await run(`${d}.getElementById('context-tab').click()`);assert.equal(await run(`${d}.getElementById('context-panel').hidden`),false);
 // Custom switch updates inclusion; the document is a non-mutating live view.
 assert.equal(await run(`${d}.querySelectorAll('#context-panel input[type=checkbox]').length`),0);
 assert.equal(await run(`${d}.querySelector('[data-subtopics]').getAttribute('role')`),'switch');
 assert.equal(await run(`getComputedStyle(${d}.querySelector('.toggle-track')).backgroundColor`),'rgb(54, 95, 72)');
 await run(`${d}.querySelector('[data-subtopics]').click()`);await wait(`${d}.querySelector('[data-subtopics]').getAttribute('aria-checked')==='false'`);assert.equal((await service.store.get(p.id)).scope[0].descendants,false);
 await run(`${d}.querySelector('[data-subtopics]').click()`);await wait(`${d}.querySelector('[data-subtopics]').getAttribute('aria-checked')==='true'`);
 const beforePreview=(await service.store.get(p.id)).version;await run(`${d}.getElementById('overview-tab').click();${d}.querySelector('.overview-context').open=true`);await wait(`${d}.getElementById('agent-document').textContent.includes('Migration lowered latency.')`);
 assert.doesNotMatch(await run(`${d}.getElementById('agent-document').textContent`),/team-highlights.txt|mentored two engineers/);
 assert.equal((await service.store.get(p.id)).version,beforePreview);assert.equal(service.bridge.tokens.size,0);assert.equal(await run(`${d}.getElementById('agent-document').isContentEditable`),false);
 const oldRevision=await run(`${d}.getElementById('agent-document').dataset.revision`);catalog.agentSummaries.clear();catalog.artifacts[0].summary='Updated fixture evidence from the team review.';
 await run(`${d}.getElementById('refresh-context').click()`);await wait(`${d}.getElementById('agent-document').textContent.includes('Updated fixture evidence')`);assert.notEqual(await run(`${d}.getElementById('agent-document').dataset.revision`),oldRevision);
 await run(`${d}.getElementById('overview-tab').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}))`);assert.equal(await run(`${d}.activeElement.id`),'dream-tab');
 await run(`${d}.getElementById('dream-tab').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}))`);assert.equal(await run(`${d}.activeElement.id`),'memory-tab');
 await run(`${d}.getElementById('memory-tab').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true,cancelable:true}))`);assert.equal(await run(`${d}.activeElement.id`),'context-tab');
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
 const memoryShot=async name=>{
  if(!process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT)return;
  await run(`${d}.getAnimations().forEach(a=>{if(a.effect.getTiming().iterations!==Infinity)a.finish()})`);
  // Allow the offscreen compositor to paint newly opened popovers.
  await new Promise(resolve=>setTimeout(resolve,name.startsWith('dream-')||['memory-agent','relinked-desktop','reminder','reminder-copied'].includes(name)?950:150));
  await writeFile(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT+'.'+name+'.png',(await win.webContents.capturePage()).resize({width:win.getSize()[0]}).toPNG());
 };
 assert.equal(await run(`${d}.querySelector('#timeline-tab,#agent-tab,#auto-progress,#check-progress')`),null);
 assert.equal(await run(`Array.from(${d}.querySelectorAll('.project-tabs button'),b=>b.dataset.tab).join(',')`),'overview,context,memory,dream');
 await run(`${d}.getElementById('overview-tab').click()`);
 assert.match(await run(`${d}.querySelector('.current-state p').textContent`),/Collected the core sources/);
 await run(`${d}.getElementById('close').click()`);await wait('!document.querySelector(".projects-host").open');
 await service.store.change(p.id,undefined,draft=>{
  draft.currentState={sessionId:draft.currentSessionId,origin:'dream',summary:'Drafted impact stories for the platform migration.',blockers:'Waiting on the latency measurements.',nextStep:'Verify the figures with the team.',checkedAt:new Date().toISOString()};
 });
 await run('document.getElementById("launch").click()');await wait(`${d}.querySelector('.current-state p')?.textContent.includes('Drafted impact stories')`);
 assert.match(await run(`${d}.querySelector('.current-state dl').textContent`),/Blockers.*Waiting.*Next step.*Verify/s);
 await memoryShot('overview-active');
 await run(`${d}.getElementById('context-tab').click()`);

 // Live branch membership changes without editing the project selection.
 catalog.artifacts.push({...catalog.artifacts[0],id:'new',title:'New impact evidence'});await run(`${d}.getElementById('refresh-context').click()`);await wait(`${d}.querySelectorAll('#context-list .source-card').length===3`);
 await run(`${d}.getElementById('overview-tab').click()`);assert.match(await run(`${d}.querySelector('.current-state').textContent`),/Drafted impact stories/);assert.equal(await run(`getComputedStyle(${d}.querySelector('#overview-panel')).borderTopWidth`),'0px');
 if(process.env.ATLAS_SMOKE_SCREENSHOTS==='1'){await run(`${d}.getElementById('overview-tab').click();${d}.querySelector('.overview-context').open=true`);await wait(`${d}.getElementById('agent-document').textContent.includes('CONTEXT.md')`);win.showInactive();await new Promise(r=>setTimeout(r,200));await writeFile('/private/tmp/atlas-projects-agent-context.png',(await win.webContents.capturePage()).toPNG());}
 await run(`${d}.getElementById('context-tab').click();${d}.getElementById('add-source').click()`);await wait(`${d}.getElementById('sources').open`);await run(`${d}.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`);
 assert.equal(await run(`${d}.getElementById('sources').open`),false);assert.equal(await run('document.querySelector(".projects-host").open'),true);
 await run(`${d}.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`);await wait('!document.querySelector(".projects-host").open && document.title==="Fixture graph"');assert.equal(await run('document.title'),'Fixture graph');
 // Export through the real renderer/download path, then use it as an external client.
 await run('document.getElementById("launch").click()');
 const download=new Promise((resolve,reject)=>win.webContents.session.once('will-download',(_event,item)=>{item.setSavePath(join(root,'CONTEXT.md'));item.once('done',(_event,state)=>state==='completed'?resolve():reject(Error('Download '+state)));}));
 await run(`${d}.getElementById('overview-tab').click();${d}.getElementById('export-context').click()`);await Promise.race([download,new Promise((_,reject)=>setTimeout(()=>reject(Error('Context download timed out')),5000))]);
 const markdown=await readFile(join(root,'CONTEXT.md'),'utf8'),url=markdown.match(/Base URL: (.+)/)[1],token=markdown.match(/Bearer token: (.+)/)[1],headers={Authorization:'Bearer '+token};
 assert.equal((await fetch(url+'/sources')).status,401);const sources=await (await fetch(url+'/sources',{headers})).json();assert.equal(sources.sources.length,3);
 assert.equal((await fetch(url+'/source?type=artifact&id=private-other',{headers})).status,403);const liveDocument=await fetch(url+'/context.md',{headers});assert.equal(liveDocument.status,200);assert.match(liveDocument.headers.get('content-type'),/text\/markdown/);assert.match(await liveDocument.text(),/Updated fixture evidence/);
 const posted=await fetch(url+'/progress',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({text:'Drafted selected impact stories.',contextRevision:sources.revision})});assert.equal(posted.status,404);
 const saved=await service.store.get(p.id);assert.deepEqual(saved.progress,p.progress);await service.revoke(p.id);assert.equal((await fetch(url+'/sources',{headers})).status,401);
 // The primary agent action starts/resumes directly; the native terminal is injected.
 let preparedCount=0,createdCount=0,openedCount=0,focusedCount=0,running=false,failLaunch=false;const terminalCalls=[];
 service.sessions.terminal={isRunning:async()=>running,focus:async()=>{if(running)focusedCount++;return running;},prepare:async input=>{preparedCount++;return {client:input.client,directory:await realpath(root),reference:input.session?.reference};},create:async()=>{createdCount++;return '22222222-3333-4444-8555-666666666666';},open:async(prepared,session,handoff)=>{if(failLaunch)throw Error('Fixture Terminal could not open');openedCount++;terminalCalls.push({prepared,session,handoff});return {opened:true,contextFile:join(root,session.id,'CONTEXT.md')};},close:async()=>{}};
 await service.store.change(planned.id,undefined,p=>{delete p.formatVersion;});
 await run(`${d}.querySelector('[data-id="${planned.id}"]').click()`);await wait(`${d}.querySelector('.title-line h2')?.textContent==='Planned blog'`);await run(`${d}.getElementById('overview-tab').click()`);
 await run(`${d}.getElementById('setup-memory').click()`);
 await wait(`${d}.querySelector('#memory-panel button.primary')?.textContent==='Enable project memory'`);
 assert.match(await run(`${d}.querySelector('.memory-setup').textContent`),/available conversation text.*provider/);
 assert.ok(await run(`(()=>{const card=${d}.querySelector('.memory-setup');return card.scrollWidth<=card.clientWidth+1&&card.querySelector('button.primary').getBoundingClientRect().top-card.querySelector('details').getBoundingClientRect().bottom>=12})()`));
 if(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT){
  win.setSize(1020,800);
  await run(`${d}.querySelector('.memory-setup').scrollIntoView({block:'center'})`);
  await new Promise(r=>setTimeout(r,300));
  await writeFile(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT+'.setup.png',(await win.webContents.capturePage()).resize({width:1020}).toPNG());
  win.setSize(1360,950);
 }
 await run(`${d}.querySelector('#memory-panel button.primary').click()`);
 await wait(`${d}.getElementById('memory-panel').textContent.includes('Handoff archive')`);
 assert.equal((await service.store.get(planned.id)).formatVersion,2);
 await service.lifecycle.settled(planned.id);
 await run(`${d}.getElementById('overview-tab').click()`);
 let desktopStarts=0,desktopSearches=0;
 service.sessions.importers.set('antigravity',{});
 service.sessions.startAntigravityDesktop=async()=>{desktopStarts++;return {opened:true};};
 service.sessions.desktopImporter={search:async()=>{desktopSearches++;return [];}};
 await win.loadURL('http://127.0.0.1:'+port);await wait('!!document.getElementById("launch")');await run('document.getElementById("launch").click()');
 await wait(`${d}.querySelector('.title-line h2')?.textContent==='Planned blog'`);
 await run(`${d}.getElementById('overview-tab').click()`);
 for(const client of ['codex','antigravity']){
  await run(`${d}.querySelector('[data-agent="${client}"]').click()`);
  assert.equal(await run(`${d}.getElementById('start-surface').hidden`),false);
  await run(`(()=>{const select=${d}.getElementById('start-surface');select.value='desktop';select.onchange()})()`);
  assert.match(await run(`${d}.getElementById('connect-session').title`),/desktop/);
 }
 await run(`${d}.getElementById('connect-session').click()`);
 await wait(`${d}.querySelector('#editor[open] [data-refresh-chats]')!=null`);
 assert.equal(desktopStarts,1);
 assert.equal(await run(`${d}.querySelector('#import-session [name=provider]').value`),'antigravity');
 assert.equal(await run(`${d}.querySelector('#import-session [name=surface]').value`),'desktop');
 await run(`${d}.querySelector('[data-refresh-chats]').click()`);
 await wait(`${d}.querySelector('#import-session .session-matches').textContent.includes('No matches')`);
 assert.equal(desktopSearches,2);
 await run(`${d}.querySelector('#import-session [data-close]').click()`);
 assert.equal((await service.store.get(planned.id)).sessions.length,0);
 assert.equal(preparedCount,0);
 service.sessions.importers.delete('antigravity');
 for(const choice of ['claude-code','grok','antigravity','plugin:local-1234567890abcdef1234567890abcdef']){
  await run(`${d}.querySelector('[data-agent="${choice}"]').click()`);
  await wait(`(async()=>{const r=await fetch('/api/presentation/workspace');return (await r.json()).value['atlas.workspace.project-agent.${planned.id}']==='${choice}'})()`);
  assert.equal((await new PresentationStore(workspace.file,{validate:validatePreferences}).init().then(s=>s.read())).value['atlas.workspace.project-agent.'+planned.id],choice);
  await win.loadURL('http://127.0.0.1:'+port);await wait('!!document.getElementById("launch")');await run('document.getElementById("launch").click()');
  await wait(`${d}.querySelector('.title-line h2')?.textContent==='Planned blog'`);await run(`${d}.getElementById('overview-tab').click()`);
  await wait(`${d}.querySelector('[data-agent="${choice}"]')?.getAttribute('aria-pressed')==='true'`);
  assert.doesNotMatch(await run(`${d}.getElementById('notice').textContent`),/Invalid workspace preferences/);
 }
 assert.equal(await run(`${d}.getElementById('session-dialog')`),null);await run(`${d}.querySelector('[data-agent="claude-code"]').click()`);assert.match(await run(`${d}.getElementById('connect-session').textContent`),/Start Claude Code/);
 if(process.env.ATLAS_SMOKE_SCREENSHOTS==='1'){await run(`${d}.querySelector('.overview-context').open=true`);await wait(`${d}.getElementById('agent-document').textContent.includes('CONTEXT.md')`);await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');await new Promise(r=>setTimeout(r,200));await checkDarkAppearance(win,'projects',d);await writeFile('/private/tmp/atlas-projects-terminal-start.png',(await win.webContents.capturePage()).toPNG());}
 await run(`${d}.getElementById('connect-session').click()`);await wait(`${d}.getElementById('connect-session').textContent.includes('Open Claude Code')`);assert.equal(openedCount,1);assert.equal(createdCount,1);assert.equal(terminalCalls[0].handoff.fresh,true);assert.match(terminalCalls[0].handoff.markdown,/Bearer token:/);
 assert.equal(await run(`getComputedStyle(${d}.querySelector('.agent-info')).columnGap`),'36px');

 if(process.env.ATLAS_SMOKE_SCREENSHOTS==='1'){await run('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');await new Promise(r=>setTimeout(r,200));await writeFile('/private/tmp/atlas-projects-terminal-resume.png',(await win.webContents.capturePage()).toPNG());}
 running=true;await run(`${d}.getElementById('overview-tab').click()`);await wait(`${d}.getElementById('connect-session').textContent.includes('Show Claude Code')`);assert.equal(focusedCount,0);assert.equal(openedCount,1);assert.equal(await run(`${d}.getElementById('agent-reminder').hidden`),true);await run(`${d}.getElementById('connect-session').click()`);await wait(`${d}.getElementById('connect-session').getAttribute('aria-busy')==='false'`);assert.equal(focusedCount,1);assert.equal(openedCount,1);assert.equal(preparedCount,1);running=false;await run(`${d}.getElementById('overview-tab').click()`);await wait(`${d}.getElementById('connect-session').textContent.includes('Open Claude Code')`);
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
 running=true;
 const reminder=`${d}.getElementById('agent-reminder')`;
 await run(`${d}.getElementById('overview-tab').click()`);
 await wait(`${d}.getElementById('connect-session').textContent.includes('Show Claude Code')`);
 assert.equal(await run(`${reminder}.hidden`),true,'A newly connected chat receives read-only instructions');
 // Simulate an older session that received a context file before Atlas dropped progress reports.
 await service.store.change(planned.id,undefined,project=>{
  const session=project.sessions.find(s=>s.id===project.currentSessionId);
  assert.ok(session.contextFile);
  delete session.readOnlyContext;
 });
 await run(`${d}.querySelector('[data-id="${planned.id}"]').click()`);
 await wait(`${reminder}?.querySelector('[data-copy]')?.checkVisibility()`);
 await memoryShot('reminder');
 // Keep both clipboard paths inside the test frame.
 const copyReminder=mode=>run(`(doc=>{
  const win=doc.defaultView,nav=win.navigator,button=doc.querySelector('#agent-reminder [data-copy]');
  let text='',asyncCalls=0;
  const width=button.offsetWidth;
  doc.execCommand=command=>{
   if(command!=='copy'||${JSON.stringify(mode)}!=='command')return false;
   const clipboardData=new win.DataTransfer();
   const event=new win.ClipboardEvent('copy',{cancelable:true,clipboardData});
   doc.dispatchEvent(event);
   text=clipboardData.getData('text/plain');
   return event.defaultPrevented;
  };
  Object.defineProperty(nav,'clipboard',{configurable:true,value:{writeText:async value=>{
   asyncCalls++;
   if(${JSON.stringify(mode)}==='blocked')throw Error('Clipboard unavailable');
   text=value;
  }}});
  try{button.click();return {text,asyncCalls,width};}
  finally{delete nav.clipboard;delete doc.execCommand;}
 })(${d})`);
 const copied=await copyReminder('command');
 assert.match(copied.text,/Reread.*CONTEXT.md.*Stop sending progress reports/);
 assert.doesNotMatch(copied.text,/Bearer|127\.0\.0\.1|\/Users\//);
 assert.equal(copied.asyncCalls,0);
 const copyButton=`${reminder}.querySelector('[data-copy]')`;
 await wait(`${copyButton}.classList.contains('copied')&&${copyButton}.textContent==='Copied'`);
 assert.equal(await run(copyButton+'.offsetWidth'),copied.width);
 await memoryShot('reminder-copied');
 await wait(`${copyButton}.textContent==='Copy instruction'`);
 await copyReminder('blocked');
 await wait(`${reminder}.querySelector('.copy-error').checkVisibility()&&${copyButton}.textContent==='Try again'`);
 const retry=await copyReminder('async');
 assert.equal(retry.text,copied.text);
 assert.equal(retry.asyncCalls,1);
 await wait(`${reminder}.querySelector('.copy-error').hidden&&${copyButton}.textContent==='Copied'`);
 await run(`${reminder}.querySelector('[data-done]').click();${d}.getElementById('overview-tab').click()`);
 await wait(`${reminder}.hidden`);
 running=true;await run(`${d}.querySelector('[data-id="${p.id}"]').click()`);await wait(`${d}.getElementById('connect-session').textContent.includes('Show Codex')`);assert.equal(focusedCount,1);
 await run(`${d}.getElementById('revoke').click();(doc=>{const button=doc.querySelector('[data-unlink]');if(button){const copy=doc.querySelector('#import-session input');if(copy)copy.checked=false;button.click()}})(${d})`);await wait(`${d}.querySelector('[data-agent="grok"]')!==null`);assert.equal((await service.store.get(p.id)).currentSessionId,undefined);assert.ok((await service.store.get(p.id)).progress.length);assert.ok([...service.bridge.tokens.values()].every(c=>c.projectId!==p.id));assert.ok([...service.bridge.tokens.values()].some(c=>c.projectId===planned.id));
 running=false;failLaunch=false;await run(`${d}.querySelector('[data-agent="grok"]').click()`);assert.match(await run(`${d}.getElementById('connect-session').textContent`),/Start Grok Build/);await run(`${d}.getElementById('connect-session').click()`);await wait(`${d}.getElementById('connect-session').textContent.includes('Open Grok Build')`);assert.equal(terminalCalls.at(-1).session.client,'grok');assert.equal(terminalCalls.at(-1).handoff.fresh,true);
 await run(`${d}.getElementById('revoke').click();(doc=>{const button=doc.querySelector('[data-unlink]');if(button){const copy=doc.querySelector('#import-session input');if(copy)copy.checked=false;button.click()}})(${d})`);await wait(`${d}.querySelector('[data-agent="antigravity"]')!==null`);
 await run(`${d}.querySelector('[data-agent="antigravity"]').click();${d}.getElementById('connect-session').click()`);await wait(`${d}.getElementById('connect-session').textContent.includes('Open Antigravity')`);
 assert.equal(terminalCalls.at(-1).session.client,'antigravity');assert.equal(terminalCalls.at(-1).handoff.fresh,true);
 const antiReference=terminalCalls.at(-1).session.reference,antiCreates=createdCount;
 await run(`${d}.getElementById('connect-session').click()`);await wait(`${d}.getElementById('connect-session').getAttribute('aria-busy')==='false'`);
 assert.equal(terminalCalls.at(-1).session.reference,antiReference);assert.equal(terminalCalls.at(-1).handoff.fresh,false);assert.equal(createdCount,antiCreates);
 running=true;await run(`${d}.getElementById('overview-tab').click()`);await wait(`${d}.getElementById('connect-session').textContent.includes('Show Antigravity CLI')`);
 const antiOpens=openedCount;await run(`${d}.getElementById('connect-session').click()`);await wait(`${d}.getElementById('connect-session').getAttribute('aria-busy')==='false'`);assert.equal(openedCount,antiOpens);
 running=false;
 // Simulate a slow rebuild and advance a single batch between renderer polls.
 const readMemory=service.longTerm.bind(service);
 const progress={id:'fixture-run',mode:'rebuild',provider:'claude-code',model:'opus',total:4,done:0};
 service.longTerm=async(id,input)=>{
  const view=await readMemory(id,input);
  if(id===p.id&&!input)view.job=progress;
  return view;
 };
 await run(`${d}.getElementById('memory-tab').click()`);
 await wait(`${d}.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')==='0'`);
 await run(`${d}.querySelector('.mem-progress button').focus()`);
 progress.done=1;
 await wait(`${d}.querySelector('[role=progressbar]')?.getAttribute('aria-valuenow')==='1'`,200);
 assert.equal(await run(`${d}.activeElement.dataset.do`),'cancel');
 const meter=`${d}.querySelector('.mem-progress')`;
 assert.match(await run(`${meter}.textContent`),/Batch 2 of 4[\s\S]*Antigravity[\s\S]*Claude Code[\s\S]*Claude Opus/);
 assert.equal(await run(`${meter}.querySelector('.mem-track').style.getPropertyValue('--complete')`),'25%');
 assert.ok(await run(`(doc=>{const view=doc.defaultView;return view.getComputedStyle(doc.querySelector('.mem-track b'),'::after').animationName===(view.matchMedia('(prefers-reduced-motion: reduce)').matches?'none':'memory-sweep')})(${d})`));
 if(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT){
  win.setSize(970,800);
  await run(`${d}.documentElement.dataset.appearance='dark';${meter}.querySelector('button').blur();${meter}.scrollIntoView({block:'center'})`);
  await new Promise(r=>setTimeout(r,200));
  await run(`${d}.getAnimations().forEach(a=>{if(a.animationName==='memory-sweep'){a.pause();a.currentTime=925;}else if(a.effect.getTiming().iterations!==Infinity)a.finish()})`);
  await writeFile(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT+'.progress.png',(await win.webContents.capturePage()).resize({width:970}).toPNG());
  win.setSize(1360,950);
 }
 // Large memory views start compact and page each category independently.
 const sample=Object.entries({decision:25,preference:6,procedure:3,fact:3,episode:3}).flatMap(([kind,count])=>
  Array.from({length:count},(_,i)=>({id:kind+i,kind,text:'Example '+kind+' '+(i+1),origin:'inferred',options:{}})));
 for(const c of sample)c.attributes=attributes({...c,importance:'high',volatility:'low',evidence:[{role:['fact2','preference5'].includes(c.id)?'assistant':'user'}]});
 Object.assign(sample.find(entry=>entry.id==='fact2'),{text:'The team uses a shared calendar.'});
 sample.find(entry=>entry.id==='preference5').text='Start with the reader’s question. Use a short example from the team’s work to explain what changed, then show the result. Keep the timeline and the decisions together so readers can see why the team chose this approach.';
 service.longTerm=async(id,input)=>{
  const view=await readMemory(id,input);
  if(id===p.id&&!input){
   view.claims=sample;
   view.reviewReasons={fact2:'Only supported by assistant messages',preference5:'Only supported by assistant messages',decision19:'Replaced earlier guidance'};
   view.last={at:'2026-12-26T18:39:41Z',coverage:'Available saved and native text · Messages 1–55'};
   view.history=[{id:'fixture',action:'rebuild',at:view.last.at,count:sample.length}];
  }
  return view;
 };
 await wait(`${d}.querySelectorAll('.claim-group').length===5`,200);
 assert.equal(await run(`${d}.querySelectorAll('.claim').length`),0);
 const group=kind=>`${d}.querySelector('.claim-group[data-kind="${kind}"]')`;
 const decisions=group('decision'),prefs=group('preference');
 const checkReviewCounts=async filtered=>{
  const counts=await run(`Array.from(${d}.querySelectorAll('.claim-group'),g=>[g.dataset.kind,g.querySelector('.category-review').textContent,g.querySelector('.mem-count').textContent])`);
  const all=[['decision','1 to review','25'],['preference','1 to review','6'],['procedure','0 to review','3'],['fact','1 to review','3'],['episode','0 to review','3']];
  assert.deepEqual(counts,filtered?all.filter(([,review])=>review!=='0 to review'):all);
 };
 await checkReviewCounts(false);
 const help=`${decisions}.querySelector('.claim-info')`;
 const checkMemoryLayout=async()=>assert.ok(await run(`(doc=>{
  const rect=s=>doc.querySelector(s).getBoundingClientRect();
  const panel=doc.getElementById('memory-panel');
  const box=panel.querySelector('.mem-claims');
  return box.children.length===5&&box.querySelectorAll(':scope > .claim-group').length===5&&
   parseFloat(doc.defaultView.getComputedStyle(box).borderLeftWidth)>0&&
   panel.scrollWidth<=panel.clientWidth+1&&Math.abs(rect('.view-toolbar').right-rect('.mem-claims').right)<1&&
   Math.abs(rect('.claim-group summary').left-rect('.working-notes summary').left)<1&&
   Math.abs(rect('.claim-group .mem-count').right-rect('.long-term>details .mem-count').right)<1;
 })(${d})`));

 win.setSize(1440,950);
 await run(`${d}.querySelector('.view-toolbar').scrollIntoView({block:'start'});${d}.getElementById('memory-tab').focus({preventScroll:true})`);
 await new Promise(r=>setTimeout(r,200));
 await checkMemoryLayout();
 assert.equal(await run(`${d}.querySelectorAll('.claim-group [role="tooltip"]').length`),5);
 assert.equal(await run(`${d}.querySelector('.handoff-history .history-filter')`),null);
 await memoryShot('wide');
 const guide=`${d}.querySelector('dialog.memory-guide')`;
 await run(`${d}.querySelector('.memory-guide-button').focus();${d}.activeElement.click()`);
 await wait(`${guide}?.open`);
 assert.match(await run(`${guide}.querySelector('.mg-scene').textContent`),/Vendor memory/);
 for(const [index,name] of ['overview','work','notes','dream','handoff'].entries()){
  await run(`${guide}.querySelectorAll('.mg-views button')[${index}].click()`);
  assert.ok(await run(`${guide}.querySelector('.mg-views button[aria-pressed=true]')===${guide}.querySelectorAll('.mg-views button')[${index}]`));
  const readGuide=expression=>run(`(dialog=>${expression})(${guide})`);
  const routes=await readGuide("dialog.querySelector('.mg-compact').textContent");
  if(name==='overview'||name==='work')assert.match(routes,/Vendor memory ↔ Project agent/);
  if(name==='work')assert.match(routes,/Project agent ↔ Working notes/);
  if(name==='notes')assert.equal(await readGuide("dialog.querySelectorAll('.mg-files:not([hidden]) dt').length"),6);
  assert.doesNotMatch(await readGuide("dialog.textContent"),/checkpoint/i);
  if(name==='dream'){
   assert.match(routes,/Linked chat → Memory agentExtract claims/);
   assert.match(routes,/Working notes → Memory agentCurrent state/);
   assert.match(routes,/Atlas memory → Working notesSync entries/);
   assert.match(routes,/Memory agent → Project OverviewUpdate status/);
   assert.match(await readGuide("Array.from(dialog.querySelectorAll('.mg-route.optional'),r=>r.textContent.trim()).join(',')"),/^Current state,Consult$/);
  }
  if(name==='handoff')assert.match(routes,/Working notes → Incoming agent.*Previous chat → Incoming agent/);
  await memoryShot('guide-'+name);
 }
 await run(`${guide}.style.width='320px';${guide}.querySelector('.mg-views button').click()`);
 assert.ok(await run(`${guide}.scrollWidth<=${guide}.clientWidth+1&&${guide}.querySelector('.mg-compact').clientWidth>100`));
 await memoryShot('guide-mobile');
 if(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT){
  await run(`${guide}.style.width='';${d}.documentElement.dataset.appearance='light'`);
  await memoryShot('guide-light');
  await run(`${d}.documentElement.dataset.appearance='dark'`);
 }
 await run(`${guide}.querySelector('header button').click()`);
 await wait(`!${guide}&&${d}.activeElement.matches('.memory-guide-button')`);
 const checkExpanded=async()=>assert.ok(await run(`(group=>{
  const rect=s=>group.querySelector(s).getBoundingClientRect();
  const end=rect('.mem-count').right;
  return Math.abs(rect('.claim-pages').left-rect('.entry-body').left)<1&&
   Math.abs(rect('.claim-pages button:last-child').right-end)<1&&
   [...group.querySelectorAll('.entry-more')].every(b=>Math.abs(b.getBoundingClientRect().right-end)<1)&&
   group.scrollWidth<=group.clientWidth+1;
 })(${prefs})`));
 await run(`${prefs}.querySelector('summary').click()`);
 await wait(`${prefs}.querySelectorAll('.claim').length===5`);
 await checkExpanded();
 await memoryShot('expanded-wide');
 const attrs=`${prefs}.querySelector('.claim .memory-attributes')`;
 assert.equal(await run(`${prefs}.querySelectorAll('.claim .memory-attributes').length`),5);
 await run(`${attrs}.querySelector('summary').click()`);
 await wait(`${attrs}.open&&${attrs}.textContent.includes('Volatility Low')`);
 await checkExpanded();
 await memoryShot('attributes');
 await run(`${attrs}.querySelector('summary').click()`);
 await run(`${prefs}.querySelector('summary').click()`);
 await wait(`!${prefs}.open`);
 // An inactive, offscreen BrowserWindow updates activeElement without dispatching focus.
 await run(`${help}.focus();if(!${d}.hasFocus())${help}.dispatchEvent(new FocusEvent('focus'))`);
 assert.ok(await run(`${d}.activeElement===${help}`));
 await wait(`${d}.querySelector('.claim-tip:popover-open')?.textContent.includes('choice')`);
 assert.ok(await run(`${decisions}.querySelector('.claim-tip').getBoundingClientRect().left>=${help}.getBoundingClientRect().right`));
 await memoryShot('help');
 await run(`${d}.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`);
 assert.ok(await run(`!${d}.querySelector('.claim-tip:popover-open')&&document.querySelector('.projects-host').open`));
 await run(`${help}.click()`);
 assert.ok(await run(`${d}.querySelector('.claim-tip:popover-open')&&!${decisions}.open`));
 await run(`${help}.click()`);
 assert.ok(await run(`!${d}.querySelector('.claim-tip:popover-open')&&!${decisions}.open`));
 win.setSize(970,800);
 await run(`${d}.querySelector('.long-term').scrollIntoView({block:'center'});${help}.blur()`);
 await new Promise(r=>setTimeout(r,200));
 await checkMemoryLayout();
 await memoryShot('groups');
 const episode=group('episode');
 await run(`${episode}.querySelector('.claim-name').dispatchEvent(new PointerEvent('pointerenter',{pointerType:'mouse'}))`);
 assert.ok(await run(`(tip=>!!tip&&tip.getBoundingClientRect().bottom<=${d}.documentElement.clientHeight)(${episode}.querySelector('.claim-tip:popover-open'))`));
 await memoryShot('episode');
 await run(`${episode}.querySelector('.claim-name').dispatchEvent(new PointerEvent('pointerleave',{pointerType:'mouse'}))`);
 assert.ok(await run(`!${d}.querySelector('.claim-tip:popover-open')`));
 await run(`${decisions}.querySelector('summary').click();${prefs}.querySelector('summary').click()`);
 await wait(`${decisions}.querySelectorAll('.claim').length===5&&${prefs}.querySelectorAll('.claim').length===5`);
 await checkExpanded();
 if(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT)await run(`${prefs}.scrollIntoView({block:'start'})`);
 await checkReviewCounts(false);
 await memoryShot('expanded-narrow');
 await run(`${decisions}.querySelector('nav button:last-child').click();${prefs}.querySelector('nav button:last-child').click()`);
 assert.equal(await run(`${decisions}.querySelector('.claim').dataset.id`),'decision19');
 assert.equal(await run(`${prefs}.querySelectorAll('.claim').length`),1);
 assert.ok(await run(`${prefs}.querySelector('nav button:last-child').disabled`));
 await run(`${d}.querySelector('.mem-fold').click()`);
 await wait(`!${d}.querySelector('.claim-group[open]')&&${d}.querySelector('.mem-fold').textContent==='Expand all'`);
 await run(`${d}.querySelector('.mem-fold').click()`);
 await wait(`${d}.querySelectorAll('.claim-group[open]').length===5`);
 assert.equal(await run(`${decisions}.querySelector('nav span').textContent`),'6–10 of 25');
 await run(`${decisions}.querySelector('nav button').click()`);
 assert.equal(await run(`${decisions}.querySelector('nav span').textContent`),'1–5 of 25');
 assert.equal(await run(`${prefs}.querySelector('nav span').textContent`),'6 of 6');
 const filter=`${d}.querySelector('.mem-filter')`;
 assert.equal(await run(`${filter}.textContent`),'Needs review · 3');
 await run(`${filter}.click();${d}.querySelector('.long-term').scrollIntoView({block:'start'})`);
 assert.ok(await run(`${filter}.getAttribute('aria-pressed')==='true'&&${d}.querySelectorAll('.claim-group[open]').length===3`));
 assert.deepEqual(await run(`Array.from(${d}.querySelectorAll('.claim'),c=>c.dataset.id)`),['decision19','preference5','fact2']);
 assert.match(await run(`${group('fact')}.querySelector('.claim-reason').textContent`),/Needs review · Only supported by assistant messages/);
 assert.match(await run(`${prefs}.querySelector('.claim-reason').textContent`),/Needs review · Only supported by assistant messages/);
 assert.deepEqual(await run(`Array.from(${prefs}.querySelectorAll('.claim-actions button'),b=>[b.textContent,b.querySelector('svg')!==null])`),[['Approve',true],['Revoke',true],['Forget',true]]);
 await checkReviewCounts(true);
 assert.equal(await run(`${group('fact')}.querySelector('.memory-kind').textContent`),'Fact');
 await memoryShot('review');
 const revoke=`${prefs}.querySelector('.claim-actions [data-do="revoke"]')`;
 await run(`${revoke}.focus({preventScroll:true});if(!${d}.hasFocus())${revoke}.dispatchEvent(new FocusEvent('focusin',{bubbles:true}))`);
 await wait(`${d}.querySelector('.claim-tip:popover-open')?.textContent.includes('reinstate')`);
 await memoryShot('review-tip');
 await run(`${filter}.focus()`);
 await run(`${filter}.click()`);
 await checkMemoryLayout();
 assert.equal(await run(`${prefs}.querySelector('nav span').textContent`),'6 of 6');
 if(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT){
  await run(`${d}.querySelector('.long-term').scrollIntoView({block:'start'})`);
  await new Promise(r=>setTimeout(r,150));
  await writeFile(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT+'.entries.png',(await win.webContents.capturePage()).resize({width:970}).toPNG());
 }
 win.setSize(1360,950);
 service.longTerm=readMemory;
 await run(`${d}.getElementById('overview-tab').click()`);
 service.sessions.transcript=async()=>({messages:[{role:'user',text:'Keep the original style.'}]});
 await run(`${d}.getElementById('switch-client').click()`);
 await wait(`${d}.getElementById('switch-agent').open`);
 const switchForm=`${d}.querySelector('#switch-agent form')`;
 const unscoped='ad111111-2222-4333-8444-555555555555';
 service.sessions.importers.set('antigravity',{});
 service.sessions.desktopImporter={normalize:v=>v,inspect:async()=>({cwd:'',title:'Golf simulator'}),search:async()=>[{id:unscoped,title:'Golf simulator'}]};
 await run(`${switchForm}.elements.client.value='antigravity';${switchForm}.elements.client.onchange();${switchForm}.elements.surface.value='desktop';void ${switchForm}.elements.surface.onchange()`);
 await wait(`${switchForm}.elements.desktopReference.options.length===2`);
 await run(`${switchForm}.elements.desktopReference.value='${unscoped}';void ${switchForm}.elements.desktopReference.onchange()`);
 await wait(`!${switchForm}.elements.confirmDesktopFolder.parentElement.hidden`);
 assert.ok(await run(`${switchForm}.querySelector('button[type=submit]').disabled`));
 await run(`${switchForm}.elements.confirmDesktopFolder.click()`);
 assert.ok(!await run(`${switchForm}.querySelector('button[type=submit]').disabled`));
 service.sessions.importers.delete('antigravity');
 await run(`${switchForm}.elements.client.value='codex';${switchForm}.elements.client.onchange()`);
 assert.equal(await run(`${switchForm}.elements.surface.parentElement.hidden`),false);
 await run(`${switchForm}.elements.surface.value='desktop';${switchForm}.elements.surface.onchange()`);
 await wait(`${switchForm}.querySelector('[role=status]').textContent.includes('desktop app')`);
 await memoryShot('switch-desktop');
 const handoffGate=Promise.withResolvers(),consolidate=memories.consolidate.bind(memories);
 memories.consolidate=async()=>{await handoffGate.promise;throw Error('Fixture provider unavailable');};
 try{
  await run(`${switchForm}.elements.surface.value='terminal';${switchForm}.elements.surface.onchange();${switchForm}.requestSubmit()`);
  // An unfocused fixture polls at 6 × 800 ms. Allow a full dashboard tick.
  await wait(`!${d}.getElementById('switch-agent').open&&${d}.querySelector('#handoff-progress .spinner')&&${d}.querySelector('.project-row[aria-current=true] small').textContent.includes('Updating memory')`,320);
  assert.ok(await run(`${d}.getElementById('connect-session').disabled`));
  await memoryShot('handoff');
  await run(`${d}.getElementById('context-tab').click()`);
  await wait(`!${d}.getElementById('context-panel').hidden`);
  handoffGate.resolve();
  await wait(`${d}.querySelector('#handoff-progress [data-choice=retry]')&&!${d}.getElementById('connect-session').disabled`,320);
  await run(`${d}.getElementById('overview-tab').click()`);
 }finally{handoffGate.resolve();memories.consolidate=consolidate;}
 await run(`${d}.querySelector('#handoff-progress [data-choice=retry]').click()`);
 await wait(`${d}.getElementById('connect-session').textContent.includes('Open Codex CLI')`,320);
 await run(`${d}.getElementById('memory-tab').click()`);
 await wait(`${d}.getElementById('memory-panel').textContent.includes('Keep the original style.')`);
 assert.ok(await run(`${d}.getElementById('memory-panel').textContent.includes('conversation-${p.id}-')`));
 await run(`${d}.querySelector('.history-filter input').value='original style';${d}.querySelector('.history-filter').requestSubmit()`);
 await wait(`${d}.querySelector('.history-entries').textContent.includes('Keep the original style.')`);
 await service.lifecycle.settled(p.id);
 await wait(`${d}.querySelector('.mem-browse [data-do="add"]')?.textContent==='Add memory'`,220);
 assert.ok(!await run(`${d}.querySelector('[data-do="update"],[data-do="archive"]')`));
 const clickMemory=async action=>{
  const selector=`${d}.querySelector('[data-do="${action}"]')`;
  await wait(selector+' && !'+selector+'.disabled');
  await run(selector+'.click()');
 };

 await wait(`${d}.querySelector('[data-do="evidence"]')`,220);
 await run(`${d}.querySelector('.claim .entry-more').click()`);
 await wait(`${d}.querySelector('.entry-menu:popover-open')`);
 await run(`${d}.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`);
 assert.ok(await run('document.querySelector(".projects-host").open'));
 await clickMemory('evidence');await wait(`${d}.querySelector('.mem-evidence .memory-text')`);
 await clickMemory('evidence');
 await wait(`${d}.querySelector('[data-do="share"]')`);
 await clickMemory('approve');
 await wait(`${d}.querySelector('.claim-approved')?.textContent==='Approved'`);
 assert.ok((await service.longTerm(p.id)).claims[0].approvedAt);
 await run(`${d}.querySelector('.memory-maintenance').open=true`);
 await clickMemory('rebuild');
 await wait(`${d}.querySelector('.mem-work [name=memoryModel]')?.value==='opus'`);
 await run(`(el=>{el.value='sonnet';el.dispatchEvent(new Event('change',{bubbles:true}))})(${d}.querySelector('.mem-work [name=memoryModel]'))`);
 const batchSize=`${d}.querySelector('.mem-work [name=extractionTokens]')`;
 assert.equal(await run(`${batchSize}.placeholder.replace(/[^0-9]/g,'')`),'32000');
 assert.ok(await run(`${batchSize}.getBoundingClientRect().width>=200`),'Allow room for Auto, the token count and number controls');
 if(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT){
  win.setSize(1120,860);
  await run(`${d}.querySelector('.mem-work').scrollIntoView({block:'center'})`);
  await new Promise(r=>setTimeout(r,350));
  await memoryShot('picker');
 }
 assert.equal(await run(`${d}.querySelectorAll('.mem-work [name=repository],.mem-work [name=git]').length`),0);
 assert.ok(await run(`${d}.querySelector('.mem-work [name=native]').checked`),'Rebuild includes linked chat by default');
 await clickMemory('estimate');
 await wait(`${d}.querySelector('.mem-work').textContent.includes('model call')`);
 assert.ok(await run(`${d}.querySelector('.mem-work [data-do=run]').getBoundingClientRect().width>0`));
 assert.match(await run(`${d}.querySelector('.mem-work .mem-participants').textContent`),/Project agent[\s\S]*Codex[\s\S]*Memory provider[\s\S]*fixture/);
 assert.match(await run(`${d}.querySelector('.mem-work .mem-participants').textContent`),/sonnet/i);
 await memoryShot('estimate');
 await clickMemory('sources');
 assert.ok(await run(`${d}.querySelector('.mem-work [name=native]').checked`));
 // A malformed response should reopen the same source choices without
 // dispatching another request until the user confirms a new preview.
 const generation=memories.generation;
 let attempts=0;
 memories.generation={models:generation.models,async generateText(){
  attempts++;
  return {text:JSON.stringify({changes:[{kind:'fact',text:'Invalid',sources:['invented']}]})};
 }};
 await clickMemory('estimate');
 await clickMemory('run');
 await wait(`${d}.querySelector('.mem-interruption')?.textContent.includes('citations')`,220);
 await run(`${d}.querySelector('.long-term').scrollIntoView({block:'start'})`);
 if(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT){
  win.setSize(970,800);
  await new Promise(r=>setTimeout(r,350));
  await memoryShot('interrupted');
  win.setSize(1360,950);
 }
 await clickMemory('resume');
 await wait(`${d}.querySelector('.mem-work [name=memoryModel]')?.value==='sonnet'`);
 assert.ok(await run(`${d}.querySelector('.mem-work [name=native]').checked`));
 assert.equal(await run(`${d}.querySelector('.mem-work strong').textContent`),'Rebuild project memory');
 await clickMemory('estimate');
 await wait(`${d}.querySelector('.mem-work [data-do=run]')`);
 assert.equal(attempts,1);
 // Closing Projects pauses only the display. A real backend job using a
 // deferred fixture provider must finish without an attached memory view.
 const release=Promise.withResolvers();
 let backgroundCalls=0;
 memories.generation={models:generation.models,async generateText(request){
  assert.equal(request.model,'sonnet');
  backgroundCalls++;
  await release.promise;
  const result=await generation.generateText(request),value=JSON.parse(result.text);
  value.changes.push({kind:'fact',text:'password=omit-this-test-value',sources:['S1']});
  return {...result,text:JSON.stringify(value)};
 }};
 try{
  await clickMemory('run');
  await wait(`${d}.querySelector('.mem-progress')?.textContent.includes('leave this view')`);
  await run(`${d}.getElementById('overview-tab').click();${d}.getElementById('memory-tab').click()`);
  await wait(`${d}.querySelector('.mem-track')`);
  await run(`${d}.getElementById('close').click()`);
  await wait(`!document.querySelector('.projects-host').open&&${d}.documentElement.hasAttribute('data-projects-hidden')`);
  assert.equal((await service.longTerm(p.id)).job.stopping,false);
  const task=activeAgents.list().find(t=>t.role==='consolidation'&&t.subject===p.id);
  assert.ok(task?.canStop&&task.progress.total>0);
  await run('window.openAgents()');
  const agentsView="document.querySelector('iframe[title=Agents]')?.contentDocument";
  await wait(`${agentsView}?.querySelector('[data-role=consolidation] small:not([hidden])')`);
  await run(`${agentsView}.getElementById('directory-tab').click();${agentsView}.querySelector('[data-role=consolidation]').click()`);
  assert.ok(await run(`${agentsView}.querySelector('#running').textContent.includes(${JSON.stringify((await service.store.get(p.id)).name)})`));
  assert.ok(await run(`!!${agentsView}.querySelector('#running [data-stop]:enabled')`));
  await memoryShot('memory-agent');
  await run(`${agentsView}.getElementById('close').click()`);
 }finally{release.resolve();}
 await memories.settled(p.id);
 assert.equal(backgroundCalls,1);
 assert.equal((await memories.summary(p.id)).runs[0].status,'completed');
 memories.generation=generation;
 await run('document.getElementById("launch").click()');
 await wait(`${d}.querySelector('.mem-skipped')?.textContent.includes('Skipped 1 suggestion')`);
 await wait(`!${d}.querySelector('.mem-interruption,.mem-progress,.mem-work .mem-box')&&${d}.querySelector('.claim')`,220);
 await run(`${d}.querySelector('.long-term').scrollIntoView({block:'center'})`);
 assert.ok(await run(`${d}.querySelector('.long-term').scrollWidth<=${d}.querySelector('.long-term').clientWidth+1`));
 // Exercise the actual trigger and history projection without opening a native conversation.
 service.sessions.canConsult=()=>true;
 service.sessions.consult=async()=>'';
 const modifiedAt=Date.now()-720000;
 let bytes=10;
 Object.assign(service.sessions,{
  activity:async()=>({identity:'example',bytes,modifiedAt}),
  codexBoundary:async()=>({identity:'example',bytes}),
  codexRecent:async()=>({omittedImages:6,messages:[{role:'user',text:'Previous draft',at:new Date(modifiedAt).toISOString()}]}),
  codexDelta:async()=>({partial:true,textIncomplete:false,omittedImages:6,messages:[{role:'user',text:'Use consistent metrics in the next resume.'.padEnd(8999,' More detail')+'.',at:new Date(modifiedAt).toISOString()}]})
 });
 // Explicitly opt out of linked tracking for the recent-chat preview below.
 await service.longTerm(p.id,{action:'schedule',enabled:false,scheduleVersion:(await memories.scheduler.local.read(p.id)).version});
 // Manual dispatch must work without a charger.
 memories.scheduler.onAC=async()=>false;
 const dreamReport=memories.dream.bind(memories);
 // Exercise the owner interface with representative review candidates.
 const firstDream=Promise.withResolvers(),historyGate=Promise.withResolvers();
 const readDetails=memories.scheduler.flow.details.bind(memories.scheduler.flow);
 memories.scheduler.flow.details=async (source,options)=>{
  if(!options?.snapshot)await historyGate.promise;
  return readDetails(source,options);
 };
 memories.dream=async id=>{
  await firstDream.promise;
  const report=await dreamReport(id);
  report.available.review=['first','second'];
  report.available.permitted=['first','second'];
  report.available.age.dated=109;
  report.available.age.byRank=['first'];
  report.available.older=['first'];
  report.names.first={kind:'decision',text:'Keep the resume to one page for initial applications.'};
  report.names.second={kind:'procedure',text:'Verify each performance number against the original report.'};
  return report;
 };
 await run(`${d}.getElementById('dream-tab').click()`);
 try{
  await wait(`${d}.querySelector('.df-placeholder [role=status]')`);
  await memoryShot('dream-loading');
 }finally{firstDream.resolve();}
 try{
  await wait(`${d}.querySelector('.df-map .df-node')&&${d}.querySelector('[data-flow=run]:disabled .df-dot')`);
  assert.equal(await run(`${d}.defaultView.getComputedStyle(${d}.querySelector('.df-checking .df-dot')).animationName`),'df-spin');
  await memoryShot('dream-checking');
 }finally{historyGate.resolve();memories.scheduler.flow.details=readDetails;}
 await run(`${d}.querySelector('.df-panel').scrollIntoView({block:'start'})`);
 await wait(`${d}.querySelector('[data-flow=run]:enabled')`);
 await run(`${d}.querySelector('[data-node=trigger]').click()`);
 assert.ok(await run(`!!${d}.querySelector('.df-info [data-flow=run]:enabled')&&!${d}.querySelector('.df-info [name=mode]')`));
 if(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT){
  win.setSize(1350,960);
  await new Promise(r=>setTimeout(r,450));
  await run(`${d}.querySelector('.df-info').scrollIntoView({block:'end'})`);
  await memoryShot('dream-trigger');
 }
 await run(`${d}.querySelector('[data-node=schedule]').click()`);
 assert.equal(await run(`${d}.querySelector('[name=saveResearch],[name=dfNotes],[name=runResearch]')`),null);
 await run(`${d}.querySelector('[data-flow=budget]').click()`);
 await wait(`${d}.querySelector('[name=saveResearch]')`);
 for(const name of ['saveResearch','saveDocs','webResearch'])
  assert.equal(await run(`${d}.querySelector('[name=${name}]')?.checked`),true,name);
 await run(`${d}.querySelector('[data-flow=flow]').click()`);
 await run(`${d}.querySelector('[data-node=publishers]').click()`);
 await wait(`${d}.querySelector('.df-publishers')?.innerText.includes('Bing')`);
 const editSite=async (op,domain='')=>{
  await run(`${d}.querySelector('[name=publisherDomain]').value='${domain}';${d}.querySelector('[data-op="${op}"]').click()`);
 };
 await editSite('add','observatory.example');
 await wait(`${d}.querySelector('.df-publisher')?.innerText.includes('observatory.example')`);
 await run(`${d}.querySelector('.df-publisher [data-op=block]').click()`);
 await wait(`${d}.querySelector('.df-publisher')?.innerText.includes('Blocked')`);
 await run(`${d}.querySelector('.df-publisher [data-op=remove]').click()`);
 await wait(`!${d}.querySelector('.df-publisher')`);
 await run(`${d}.querySelector('[data-node=lookup]').click()`);
 await memoryShot('dream-off');
 await run(`${d}.querySelector('[data-flow=files]').click()`);
 await wait(`${d}.querySelector('[data-flow=files]')?.getAttribute('aria-pressed')==='true'`);
 await wait(`${d}.querySelector('[name=depth]')?.value==='6'`);
 await run(`${d}.querySelector('.df-info').scrollIntoView({block:'end'})`);
 await memoryShot('dream-depth');
 await run(`${d}.querySelector('[name=depth]').value='1';${d}.querySelector('[data-flow=depth]').click()`);
 await wait(`${d}.querySelector('.df-error')?.textContent.includes('depth saved')`);
 assert.equal((await memories.scheduler.local.read(p.id)).files.depth,1);
 assert.equal((await memories.scheduler.snapshot(p.id)).enabled,false);
 await run(`${d}.querySelector('[data-node=agent]').click()`);
 const consultSwitch=d+'.querySelector("[data-flow=consult]")';
 assert.equal(await run(consultSwitch+'.getAttribute("aria-checked")'),'true');
 await run(`${d}.querySelector('.df-info').scrollIntoView({block:'end'})`);
 await memoryShot('dream-consult');
 await run(consultSwitch+'.click()');
 await wait(consultSwitch+'?.getAttribute("aria-checked")==="false"');
 await run(consultSwitch+'.click()');
 await wait(consultSwitch+'?.getAttribute("aria-checked")==="true"');
 await run(`${d}.querySelector('[data-node=older]').click()`);
 await run(`(el=>{el.value='10';el.dispatchEvent(new Event('change',{bubbles:true}))})(${d}.querySelector('[name=olderPercent]'))`);
 await run(`(el=>{el.dataset.previous='true';el.click()})(${d}.querySelector('[data-flow=age]'))`);
 await wait(`${d}.querySelector('[data-flow=age]:disabled:not([data-previous])')&&${d}.querySelector('[name=olderPercent]').value==='10'`);
 await run(`${d}.querySelector('.df-info').scrollIntoView({block:'end'})`);
 await memoryShot('dream-older');
 assert.equal(await run(`${d}.querySelector('.df-info').innerText.includes('Ties stay together')`),false);
 // A scroll event dismisses open help. Let scrollIntoView finish before hovering.
 await run(`new Promise(resolve=>${d}.defaultView.requestAnimationFrame(()=>resolve(true)))`);
 const rankingHelp=`${d}.querySelector('.df-title .claim-info')`;
 await run(`${rankingHelp}.dispatchEvent(new PointerEvent('pointerenter',{pointerType:'mouse'}))`);
 await wait(`${d}.querySelector('.df-info .claim-tip:popover-open')?.textContent.includes('109 dated memories')`);
 await memoryShot('dream-age-tip');
 await run(`${rankingHelp}.dispatchEvent(new PointerEvent('pointerleave',{pointerType:'mouse'}))`);
 assert.equal(await run(`${d}.querySelector('.df-info .claim-tip:popover-open')`),null);
 assert.equal((await memories.dream(p.id)).available.age.percent,10);
 await run(`${d}.querySelector('[data-node=fresh]').click()`);
 await run(`${d}.querySelector('[data-flow=preview-recent]').click()`);
 await wait(`${d}.querySelector('[data-flow=cancel]')`);
 assert.equal(await run(`${d}.querySelector('.df-once').textContent.includes('Research project files')`),false);
 assert.ok(await run(`${d}.querySelector('.df-once').textContent.includes('Tracking stays off')`));
 assert.ok(await run(`${d}.querySelector('.df-once').textContent.includes('may repeat')&&${d}.querySelector('.df-info').textContent.includes('Recent Codex chat')`));
 assert.ok(await run(`${d}.querySelector('[data-node=fresh]').textContent.includes('1 message')`));
 assert.ok(await run(`${d}.querySelector('.df-info').textContent.includes('6 images excluded')`));
 await memoryShot('dream-once');
 await run(`${d}.querySelector('[data-node=fresh]').click()`);
 await memoryShot('dream-input');
 await run(`${d}.querySelector('[data-flow=cancel]').click()`);
 assert.equal((await memories.scheduler.snapshot(p.id)).enabled,false);
 await run(`${d}.querySelector('[data-node=schedule]').click()`);
 assert.deepEqual(await run(`Array.from(${d}.querySelectorAll('.df-info [name=mode] option'),o=>o.textContent)`),['Readiness','Delayed readiness','Time']);
 const scheduleSwitch=`${d}.querySelector('.df-info [role=switch][data-flow=scheduleOn]')`;
 const toggleSchedule=()=>run(scheduleSwitch+'.click()');
 const assertSwitchPosition=async()=>{
  const aligned=await run(`(button=>{
   const box=button.getBoundingClientRect(),header=button.closest('.df-section').getBoundingClientRect();
   return Math.abs(header.right-box.right)<2&&Math.abs(header.top+header.height/2-box.top-box.height/2)<2;
  })(${scheduleSwitch})`);
  assert.ok(aligned,'The schedule switch should stay at the right of its heading');
 };
 await assertSwitchPosition();
 assert.equal(await run(scheduleSwitch+'.getAttribute("aria-checked")'),'false');
 assert.ok(await run(`${d}.querySelector('.df-info [name=mode]').checkVisibility()`));
 const changeMode=value=>run(`(()=>{const field=${d}.querySelector('.df-info [name=mode]');field.value='${value}';field.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await changeMode('scheduled');
 assert.ok(await run(`${d}.querySelector('[name=clock]').checkVisibility()&&!${d}.querySelector('[name=threshold]').checkVisibility()`));
 await changeMode('delayed');
 assert.ok(await run(`${d}.querySelector('[name=clock]').checkVisibility()&&${d}.querySelector('[name=threshold]').checkVisibility()`));
 await run(`(field=>{field.value='weekly';field.dispatchEvent(new Event('change',{bubbles:true}));})(${d}.querySelector('[name=repeat]'))`);
 await run(`${d}.querySelector('[name=clock]').value='03:15'`);
 const triggerAction=`${d}.querySelector('.df-info [data-flow=save]')`;
 const enableRule=`${d}.querySelector('.df-info [data-flow=enableSchedule]')`;
 const savedRule=`${d}.querySelector('.df-info .df-saved')?.textContent`;
 assert.equal(await run(triggerAction+'.textContent'),'Save while off');
 assert.ok(await run(enableRule+'.checkVisibility()'));
 await run(`${d}.querySelector('.df-info [data-flow=save]').click()`);
 await wait(`${d}.querySelector('.df-info [data-flow=off]')`);
 assert.equal((await memories.scheduler.local.read(p.id)).schedule.mode,'manual');
 const moon=`${d}.querySelector('.project-row[aria-current=true] .scheduled-dream')`;
 await wait(`${moon}.hidden`);
 assert.equal(await run(savedRule),'Delayed readiness saved · Off');
 assert.equal(await run(`${d}.querySelector('[data-node=schedule] small').textContent`),'Delayed · Off');
 await run(`${d}.querySelector('[data-node=trigger]').click()`);
 await run(`${d}.querySelector('[data-node=schedule]').click()`);
 assert.equal(await run(scheduleSwitch+'.getAttribute("aria-checked")'),'false');
 assert.equal(await run(`${d}.querySelector('[name=mode]').value`),'delayed');
 assert.equal(await run(`${d}.querySelector('[name=clock]').value`),'03:15');
 await run(`${d}.querySelector('.df-info').scrollIntoView({block:'end'})`);
 await memoryShot('dream-paused');
 await toggleSchedule();
 assert.equal(await run(scheduleSwitch+'.getAttribute("aria-checked")'),'true');
 assert.equal(await run(triggerAction+'.textContent'),'Save trigger');
 assert.equal(await run(enableRule+'.checkVisibility()'),false);
 await toggleSchedule();
 await run(enableRule+'.click()');
 const scheduleStatus=`${d}.querySelector('[data-node=schedule][data-event=on] small')?.textContent`;
 await wait(`/^[0-9]+% · (in |Due)/.test(${scheduleStatus})`);
 assert.equal(await run(savedRule),'Delayed readiness saved · On');
 await wait(`${moon}.checkVisibility()&&${moon}.title.includes('Delayed readiness')`);
 assert.equal(await run(scheduleSwitch+'.getAttribute("aria-checked")'),'true');
 assert.equal((await memories.scheduler.local.read(p.id)).schedule.mode,'delayed');
 await run(`${d}.querySelector('[data-flow=refresh]').click()`);
 await wait(`${savedRule}==='' && /^[0-9]+% · (in |Due)/.test(${scheduleStatus})`);
 assert.ok(await run(`${d}.querySelector('[data-node=trigger][data-event=on] small').textContent==='Run once'`));
 await run(`${d}.querySelector('.df-panel').scrollIntoView({block:'start'})`);
 await memoryShot('dream-events');
 assert.equal(await run(`${d}.querySelector('[name=clock]').value`),'03:15');
 assert.deepEqual((await memories.scheduler.local.read(p.id)).schedule.calendar,{time:'03:15',days:[0,6]});
 await run(`${d}.querySelector('.df-info').scrollIntoView({block:'end'})`);
 await assertSwitchPosition();
 await memoryShot('dream-schedule');
 await changeMode('scheduled');
 await run(`${d}.querySelector('.df-info [data-flow=save]').click()`);
 await wait(`/^(in |Due)/.test(${scheduleStatus})`);
 assert.ok(await run(`!${d}.querySelector('.df-map .df-ring')&&${d}.querySelector('.df-caption').textContent.includes('Next check')`));
 await wait(`${moon}.title.endsWith('Time')`);
 await memoryShot('dream-time');
 await changeMode('automatic');
 await run(`${d}.querySelector('.df-info [data-flow=save]').click()`);
 await wait(`${scheduleStatus}==='0%'`);
 await wait(`${moon}.title.endsWith('Readiness')`);
 await memoryShot('dream-readiness');
 await toggleSchedule();
 assert.equal(await run(triggerAction+'.textContent'),'Save & turn off');
 assert.equal(await run(moon+'.hidden'),false);
 await run(`${d}.querySelector('.df-info [name=threshold]').value='early'`);
 await run(`${d}.querySelector('.df-info [data-flow=save]').click()`);
 await wait(`${d}.querySelector('[data-node=schedule][data-event=off]')?.textContent.includes('Off')`);
 await wait(moon+'.hidden');
 assert.ok(await run(`${d}.querySelector('[name=mode]').checkVisibility()&&${d}.querySelector('[name=mode]').value==='automatic'`));
 await memoryShot('dream-manual-readiness');
 bytes++;
 await run(`${d}.querySelector('[data-flow=refresh]').click()`);
 await wait(`${d}.querySelector('[data-node=fresh]')?.textContent.includes('1 message')`);
 assert.equal(await run(`${d}.querySelector('[data-node=trigger] small').textContent`),'150%');
 assert.ok(await run(`${d}.querySelector('.df-caption').textContent.includes('Dream readiness · 150%')`));
 assert.equal(await run(`${d}.querySelector('.df-ring circle:last-child').getAttribute('stroke-dasharray')`),'100 100');
 await run(`${d}.querySelector('[data-node=fresh]').click()`);
 assert.ok(await run(`${d}.querySelector('.df-sources').textContent.includes('1 user message')`));
 assert.ok(await run(`${d}.querySelector('.df-sources').textContent.includes('6 images excluded')`));
 assert.equal(await run(`${d}.querySelectorAll('.df-info .df-item').length`),0);
 assert.equal(await run(`${d}.querySelector('.df-sources').textContent.includes('Project memory')`),false);
 await memoryShot('dream-sources');
 await run(`${d}.querySelector('[data-node=prior]').click()`);
 assert.ok(await run(`${d}.querySelector('.df-title').textContent.includes('Project memory')&&${d}.querySelectorAll('.df-info .df-item').length===2`));
 await memoryShot('dream-prior');
 await run(`${d}.querySelector('[data-node=review]').click()`);
 assert.deepEqual(await run(`Array.from(${d}.querySelectorAll('.df-item .memory-kind'),b=>b.textContent)`),['Decision','Procedure']);
 await run(`${d}.querySelector('.df-panel').scrollIntoView({block:'start'})`);
 if(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT){
  win.setSize(1360,1110);
  await new Promise(resolve=>setTimeout(resolve,350));
  await run(`${d}.querySelector('.view-toolbar').scrollIntoView({block:'start'})`);
 }
 await memoryShot('dream-review');
 memories.dream=dreamReport;
 const graphTop=()=>run(`${d}.querySelector('.df-map').getBoundingClientRect().top`);
 const beforeNode=await graphTop();
 await run(`${d}.querySelector('[data-node=merge]').click()`);
 assert.ok(Math.abs(await graphTop()-beforeNode)<2,'Changing inspectors keeps the diagram in place '+beforeNode+' -> '+await graphTop());
 if(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT){
  win.setSize(1350,955);
  await new Promise(resolve=>setTimeout(resolve,500));
  await run(`${d}.querySelector('.view-toolbar').scrollIntoView({block:'start'})`);
  await memoryShot('dream-flow');
 }
 assert.ok(await run(`${d}.querySelector('.df-map [data-node=trigger]')&&!${d}.querySelector('.df-panel').textContent.includes('Not reached')`));
 assert.equal(await run(`${d}.querySelector('[data-node=merge]').dataset.state`),'waiting');
 const checkFlow=()=>run(`(doc=>{
   const map=doc.querySelector('.df-map'),bounds=map.getBoundingClientRect();
   const boxes=Array.from(map.querySelectorAll('[data-node]'),b=>b.getBoundingClientRect());
   const branches=Array.from(map.querySelectorAll('path[data-from]'));
   let error='';
   const clear=branches.length===47&&['review','older'].every(from=>branches.some(p=>p.dataset.from===from&&p.dataset.to==='agent'))&&branches.every(path=>{
    for(let i=0;i<=path.getTotalLength();i+=2){
     const {x,y}=path.getPointAtLength(i);
     const hit=boxes.findIndex(b=>x+bounds.left>b.left&&x+bounds.left<b.right&&y+bounds.top>b.top&&y+bounds.top<b.bottom);
     if(hit!==-1){error=path.dataset.from+' → '+path.dataset.to+' crosses '+map.querySelectorAll('[data-node]')[hit].dataset.node+' at width '+bounds.width+' ('+x+','+y+')';return false;}
    }
    return true;
   });
   return error||clear&&boxes.length===27&&boxes.every((b,i)=>b.left>=bounds.left&&b.right<=bounds.right&&
    boxes.slice(i+1).every(a=>a.right<=b.left||a.left>=b.right||a.top>=b.bottom||a.bottom<=b.top));
 })(${d})`).then(result=>{if(typeof result==='string')throw Error(result);return result;});
 assert.ok(await checkFlow(),'Dream nodes fit the visible project pane without overlapping');
 assert.ok(await run(`${d}.querySelector('.df-launch').textContent.includes('1 unread message')&&${d}.querySelector('.df-launch').textContent.includes('model call')`));
 // Render a representative large-project ranking without any real model call.
 let researching=false;
 memories.dream=async (...args)=>{
  const report=structuredClone(await dreamReport(...args));
  if((report.latest?.status==='completed'||researching&&report.latest?.status==='running')&&report.latest.flow?.staged){
   const flow=report.latest.flow;
   flow.matches=[{ids:[],candidate:'new1',action:'add'},{ids:['first','second'],sources:['both','local'],candidate:'new2',action:'add'}];
   flow.compared=['first','second'];
   flow.extracted=2;
   report.latest.duplicates=0;
   report.latest.items=['new1','new2'];
   report.names.new1={kind:'decision',text:'Keep editorial planning separate from the publication calendar.'};
   report.names.new2={kind:'procedure',text:'Record the source for each metric in the release report.'};
   flow.review=['first','second'];
   flow.older=['first'];
   flow.corroboration=flow.checks=flow.review;
   flow.forgetting=flow.older;
   flow.outcomes=[{id:'first',result:'supported'},{id:'second',result:'unresolved',reason:'noCitation'}];
   flow.reviewAfter=1;
   report.names.first={kind:'procedure',text:'Verify metrics against the original report before publishing.'};
   report.names.second={kind:'procedure',text:'Check numbers against the source report.'};
   flow.ranking={status:'ranked',model:'fixture-economy',count:112,local:2,union:2,recovered:0};
   flow.peerRanking={status:'ranked',model:'fixture-economy',count:112,pairs:[{id:'first',target:'second'}]};
   const done=report.latest.status==='completed';
   report.names.third={kind:'procedure',text:'Publish preliminary metrics before checking source reports.'};
   flow.saved={entries:112,total:8,lexical:5,vector:6,ranked:1,screened:7,reused:0,selected:1,checked:done?1:0,
    candidates:[{id:'first',target:'second',search:true,model:true,relation:done?'duplicate':undefined,held:done?'overlap':undefined},{id:'first',target:'third',lexical:true,search:true,model:true,relation:done?'conflict':undefined}],
    pairs:done?[{id:'first',target:'third',result:'conflict'}]:[]};
   if(!done)delete flow.saved.selected;
   flow.flatQueries=2;
   flow.search={queries:2,vectorQueries:2};
   flow.encoder='local';
   if(researching&&report.latest.status==='running'){
    report.latest.items=[];
    const more=['Use the source date when citing a report.','Check changes against the previous issue.','Keep a dated record of each release.'];
    const extra=Array.from({length:46},(_,i)=>'match'+i);
    for(const id of extra)report.names[id]={kind:'fact',text:'Earlier comparison '+id};
    more.forEach((text,i)=>{
     const candidate='draft'+i;
     report.names[candidate]={kind:'decision',text};
     flow.matches.push({candidate,ids:extra.slice(i*16,i*16+16)});
    });
    flow.extracted=flow.matches.length;
    flow.compared.push(...extra);flow.reconcile=flow.compared;
    report.latest.nodes={extract:'done',current:'done',merge:'done',check:'running',retire:'running',resolve:'running',search:'done',lookup:'done',agent:'done'};
    flow.phase='researching';flow.outcomes=[];flow.agent='consulted';flow.questions=['first'];flow.hints=1;
    report.latest.hintRows=[{target:'first',text:'Read the original metric in reports.js.'}];
    const files=[{path:'reports.js',targets:['first'],start:2,end:7}];
    const branch={status:'running',depth:6,hints:1,covered:1,ids:['first'],rounds:[{requests:0,added:0}],files};
    flow.investigation={status:'matched',requested:1,covered:1,initial:1,files,
     branches:{corroboration:branch,forgetting:{...branch,rounds:[{requests:1,tools:['read'],added:1},...branch.rounds]},reconciliation:branch}};
   }
  }
  return report;
 };
 const gate=Promise.withResolvers();
 memories.generation={models:generation.models,async generateText(request){await gate.promise;return generation.generateText(request);}};
 let runningTop;
 try{
  await run(`${d}.querySelector('[data-flow=run]').click()`);
  await wait(`${d}.querySelector('.df-run[data-state=running]')?.textContent.includes('Extraction')`,220);
  await run(`${d}.querySelector('.df-panel').scrollIntoView({block:'start'})`);
  await memoryShot('dream-analyzing');
  researching=true;
  await run(`${d}.querySelector('[data-flow=refresh]').click()`);
  await wait(`${d}.querySelector('[data-node=check][data-state=running]')&&${d}.querySelector('[data-node=current][data-state=complete]')`);
  assert.deepEqual(await run(`Array.from(${d}.querySelectorAll('.df-node[data-state=running]>.df-dot'),el=>el.parentElement.dataset.node).sort()`),['check','resolve','retire']);
  assert.ok(await checkFlow(),'Research activity fits the drawing');
  await run(`${d}.querySelector('[data-node=retire]').click()`);
  await wait(`${d}.querySelector('.df-info')?.textContent.includes('Turn 2 of 6')`);
  await memoryShot('dream-research');
  await run(`${d}.querySelector('[data-node=search]').click()`);
  await wait(`${d}.querySelector('.df-group')&&${d}.querySelector('[data-route=merge]')`);
  await run(`${d}.querySelector('[data-route=merge]').click()`);
  await wait(`${d}.querySelectorAll('.df-info .df-group').length===5`);
  assert.ok(await run(`${d}.querySelector('.df-info').innerText.includes('5 claims · 48 comparisons')&&${d}.querySelector('.df-info').innerText.includes('Keep a dated record')`));
  assert.ok(await run(`${d}.querySelector('.df-info').innerText.includes('Keep editorial planning')&&${d}.querySelector('.df-info').innerText.includes('Record the source')`));
  await run(`${d}.querySelector('.df-info').scrollIntoView({block:'end'})`);
  await memoryShot('dream-claims');
  await run(`${d}.querySelector('[data-node=agent]').click()`);
  await wait(`${d}.querySelector('.df-info')?.textContent.includes('Read the original metric')`);
  await run(`${d}.querySelector('.df-info').scrollIntoView({block:'end'})`);
  assert.ok(await run(`['lookup','check','retire','resolve'].every(id=>${d}.querySelector('[data-route='+id+']'))`));
  await memoryShot('dream-live');
  await run(`${d}.querySelector('[data-flow=budget]').click()`);
  await wait(`${d}.querySelector('.df-usage')&&${d}.querySelector('[data-flow=stop]')`);
  await run(`${d}.querySelector('[data-flow=flow]').click()`);
  await wait(`${d}.querySelector('.df-map')&&${d}.querySelector('[data-flow=stop]')`);
  runningTop=await graphTop();
 }finally{gate.resolve();memories.generation=generation;}
 await wait(`${d}.querySelector('[data-flow=past]')||${d}.querySelector('.df-error')?.textContent`,220);
 assert.equal(await run(`${d}.querySelector('.df-error').textContent`),'');
 assert.equal((await memories.dream(p.id)).latest.status,'completed');
 assert.ok(await run(`${d}.querySelector('.df-run[data-state=complete]').textContent.includes('Needs review')`));
 assert.ok(Math.abs(await graphTop()-runningTop)<2,'Completion keeps the graph anchored '+runningTop+' -> '+await graphTop());
 await memoryShot('dream-complete');
 await run(`${d}.querySelector('[data-node=search]').click()`);
 await wait(`${d}.querySelector('.df-info')?.textContent.includes('fixture-economy')`);
 await run(`${d}.querySelector('.df-info').scrollIntoView({block:'end'})`);
 await memoryShot('dream-ranking');
 const completedFixture=memories.dream;
 memories.dream=dreamReport;
 assert.ok(await checkFlow(),'Completed output labels and routes fit the drawing');
 assert.ok(await run(`${d}.querySelector('[data-node=check]').textContent.includes('1/2 verified')&&${d}.querySelector('[data-node=memory]').textContent.includes('2 new · 1 updated')`));
 assert.ok(await run(`!${d}.querySelector('[data-route=existing]')&&${d}.querySelectorAll('.df-group').length===2`));
 await run(`${d}.querySelector('.df-group summary').click()`);
 assert.ok(await run(`${d}.querySelector('.df-group[open]').textContent.includes('Local · Compared')`));
 await run(`${d}.querySelector('[data-node=peers]').click()`);
 assert.ok(await run(`!${d}.querySelector('[data-route=merge]')&&${d}.querySelector('[data-route=existing]').textContent.includes('2 saved pairs')&&${d}.querySelectorAll('.df-group').length===2`));
 await run(`${d}.querySelector('[data-route=existing]').click()`);
 await wait(`${d}.querySelector('.df-info')?.textContent.includes('To Reconciliation')&&${d}.querySelector('[data-route=saved]')`);
 await run(`${d}.querySelector('.df-info').scrollIntoView({block:'end'})`);
 await memoryShot('dream-existing');
 await run(`${d}.querySelector('[data-route=saved]').click()`);
 await wait(`${d}.querySelector('.df-group')?.textContent.includes('Human review')&&${d}.querySelector('[data-route=result]')`);
 await run(`${d}.querySelector('.df-info').scrollIntoView({block:'end'})`);
 await memoryShot('dream-saved');
 await run(`${d}.querySelector('[data-node=search]').click()`);
 await run(`${d}.querySelector('[data-route=merge]').click()`);
 assert.ok(await run(`${d}.querySelector('.df-outcome')?.textContent.includes('2 new claims')&&${d}.querySelector('.df-route[data-route=result]')&&!${d}.querySelector('.df-route[data-route=resolve]')`));
 await run(`${d}.querySelector('.df-input [data-route=search]').click()`);
 assert.ok(await run(`${d}.querySelector('[data-node=search][aria-pressed=true]')`));
 await run(`${d}.querySelector('.df-route[data-route=merge]').click()`);
 await memoryShot('dream-consolidation');
 // A late failure happens after the operators finish. Render a failed copy
 // without replacing the successful fixture's checkpoint.
 memories.dream=async(...args)=>{
  const report=await completedFixture(...args);
  const {latest:r}=report,f=r.flow;
  Object.assign(r,{status:'failed',reason:'source',items:[]});
  f.phase='validating';
  f.agent='offline';f.agentFailure='timeout';delete f.hints;
  f.incomingConflicts=[{id:'new2',target:'first',result:'compatible'}];
  f.matches[1].conflicts=['first'];
  f.questions=Array.from({length:44},(_,i)=>'question-'+i);
  r.questions=f.questions.map((target,i)=>({target,id:'Q'+(i+1),text:'Verify the original metric in the annual report '+(i+1)}));
  f.investigation={status:'matched',initial:1,files:[{path:'report.js',start:15,end:22,targets:['first']}]};
  f.failedRange=0;
  f.outcomes=f.checks.map(id=>({id,result:'unresolved',reason:'noCitation'}));
  f.saved.pairs[0].result='compatible';
  Object.assign(f.matches[1],{action:'replace',target:'second'});
  return report;
 };
 await run(`${d}.querySelector('[data-flow=refresh]').click()`);
 await wait(`${d}.querySelector('.df-run[data-state=failed]')?.textContent.includes('report.js')`);
 assert.ok(await checkFlow(),'Completed assessments and failed publication fit together');
 assert.ok(await run(`${d}.querySelector('[data-node=human][data-state=skipped]').textContent.includes('0 sent')&&
  ${d}.querySelector('[data-node=result][data-state=failed]').textContent.includes('Not published')&&
  ${d}.querySelector('[data-node=saved]').textContent.includes('1 compatible')`));
 await run(`${d}.querySelector('[data-node=retire]').click()`);
 assert.ok(await run(`${d}.querySelector('.df-info').innerText.includes('No retirement proposed')`));
 await run(`${d}.querySelector('[data-node=resolve]').click()`);
 await run(`${d}.querySelector('.df-info summary').click()`);
 await run(`${d}.querySelector('.df-info').scrollIntoView({block:'end'})`);
 await memoryShot('dream-late-failure');
 await run(`${d}.querySelector('[data-node=agent]').click()`);
 await wait(`${d}.querySelector('.df-questions summary')?.textContent.includes('44 project questions')`);
 await run(`${d}.querySelector('.df-questions summary').click()`);
 assert.ok(await run(`${d}.querySelector('.df-questions').innerText.includes('Q44')&&${d}.querySelector('.df-outcome').innerText.includes('Timed out')`));
 await run(`${d}.querySelector('.df-info').scrollIntoView({block:'end'})`);
 await memoryShot('dream-questions');
 await run(`${d}.querySelector('[data-node=existing]').click()`);
 await run(`${d}.querySelector('.df-info .df-outcome .claim-info').scrollIntoView({block:'center'})`);
 await run(`new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))`);
 await run(`${d}.querySelector('.df-info .df-outcome .claim-info').click()`);
 await wait(`${d}.querySelector('.df-outcome .claim-tip:popover-open')?.innerText.includes('Independent')`);
 await memoryShot('dream-output-tip');
 memories.dream=dreamReport;
 await run(`${d}.querySelector('[data-node=merge]').click()`);
 await run(`${d}.querySelector('[data-flow=refresh]').click()`);
 await wait(`${d}.querySelector('.df-run[data-state=complete]')`);
 await run(`${d}.defaultView.dispatchEvent(new Event('focus'))`);
 await new Promise(resolve=>setTimeout(resolve,450));
 assert.ok(await run(`${d}.querySelector('[data-flow=past][aria-pressed=true]')&&${d}.querySelector('[data-node=merge][aria-pressed=true]')`));
 await run(`${d}.querySelector('[data-flow=rerun]:enabled').click()`);
 await wait(`${d}.querySelector('[data-flow=confirm]:enabled')`);
 assert.ok(await run(`${d}.querySelector('.df-once').textContent.includes('New chat stays unread')`));
 await memoryShot('dream-repeat');
 await run(`${d}.querySelector('[data-flow=cancel]').click()`);
 await run(`${d}.querySelector('[data-flow=next]').click()`);
 await wait(`${d}.querySelector('[data-flow=next][aria-pressed=true]')`);
 // A stopped dream must offer the unread range, even with an older replay available.
 const previousPoint=await memories.scheduler.local.read(p.id);
 const pausedDream=Promise.withResolvers();
 bytes++;
 memories.generation={models:generation.models,async generateText(request){await pausedDream.promise;return generation.generateText(request);}};
 try{
  await run(`${d}.querySelector('[data-flow=refresh]').click()`);
  await wait(`${d}.querySelector('.df-launch')?.textContent.includes('1 unread message')`);
  await run(`${d}.querySelector('[data-flow=run]').click()`);
  await wait(`${d}.querySelector('[data-flow=stop]:enabled')`);
  await run(`${d}.querySelector('[data-node=agent]').click()`);
  await wait(`${consultSwitch}?.getAttribute('aria-checked')==='true'&&${consultSwitch}?.disabled`);
  assert.equal(await run(consultSwitch+'.getAttribute("aria-checked")'),'true');
  assert.match(await run(consultSwitch+'.parentElement.querySelector(".claim-tip").textContent'),/finish/);
  await run(`${d}.querySelector('[data-flow=stop]').click()`);
  await wait(`${d}.querySelector('[data-flow=unread]')`,220);
  await wait(`${d}.querySelector('[data-flow=consult]:enabled[aria-checked=true]')`);
  assert.match(await run(`${d}.querySelector('[data-node=agent]').textContent`),/Not reached|Consulted|Not needed|No reply|hint|Stopped/);
  assert.ok(await checkFlow(),'Stopped run fits the diagram');
  await run(`${d}.querySelector('.df-info').scrollIntoView({block:'end'})`);
  await memoryShot('dream-agent-stopped');
  await run(consultSwitch+'.click()');
  await wait(consultSwitch+'?.getAttribute("aria-checked")==="false"');
  assert.match(await run(`${d}.querySelector('[data-node=agent]').textContent`),/Not reached|Consulted|Not needed|No reply|hint|Stopped/);
  assert.equal(await run(`!!${d}.querySelector('[data-flow=rerun],[data-flow=resume]')`),false);
  const stopped=await memories.scheduler.local.read(p.id);
  assert.deepEqual(stopped.schedule,previousPoint.schedule);
  assert.deepEqual(stopped.checkpoint,previousPoint.checkpoint);
  await run(`${d}.querySelector('[data-flow=unread]').click()`);
  await wait(`${d}.querySelector('[data-flow=run]:enabled')&&${d}.querySelector('[data-node=fresh][aria-pressed=true]')`);
 }finally{pausedDream.resolve();memories.generation=generation;}
 // A project launch still blocks reads. A recent manual run does not.
 service.launches.set(p.id,true);
 await run(`${d}.querySelector('[data-flow=refresh]').click()`);
 // Wait for the completed check, not the temporary disabled spinner.
 await wait(`${d}.querySelector('.df-disabled [data-flow=run]:disabled')`);
 const previewHelp=`${d}.querySelector('[data-flow=run]:disabled').parentElement`;
 await run(`${d}.querySelector('.df-panel').scrollIntoView({block:'start'})`);
 await new Promise(r=>setTimeout(r,200));
 await run(`${previewHelp}.dispatchEvent(new PointerEvent('pointerenter',{pointerType:'mouse'}))`);
 await wait(`${d}.querySelector('.df-disabled .claim-tip:popover-open')?.textContent.includes('project activity')`);
 await memoryShot('dream-busy');
 await run(`${previewHelp}.dispatchEvent(new PointerEvent('pointerleave',{pointerType:'mouse'}))`);
 assert.equal(await run(`${d}.querySelectorAll('.df-disabled .claim-tip:popover-open').length`),0);
 await run(`${previewHelp}.focus();if(!${d}.hasFocus())${previewHelp}.dispatchEvent(new FocusEvent('focus'))`);
 await wait(`${d}.querySelector('.df-disabled .claim-tip:popover-open')?.textContent.includes('project activity')`);
 service.launches.delete(p.id);
 await run(`${d}.querySelector('[data-flow=refresh]').focus()`);
 await run(`${d}.querySelector('[data-flow=budget]').click()`);
 await wait(`${d}.querySelectorAll('.df-bars button').length===7`);
 assert.ok(await run(`${d}.querySelectorAll('.df-limits input[type=number][placeholder=Unlimited]').length===6`));
 await run(`(el=>{el.value='4';el.dispatchEvent(new Event('change',{bubbles:true}))})(${d}.querySelector('[name=max-saved]'))`);
 await run(`(el=>{el.value='17';el.dispatchEvent(new Event('change',{bubbles:true}))})(${d}.querySelector('[name=max-check]'))`);
 await run(`${d}.querySelector('.df-panel').scrollIntoView({block:'start'})`);
 await run(`(el=>{el.value='18000';el.dispatchEvent(new Event('input',{bubbles:true}))})(${d}.querySelector('.df-settings [name=extractionTokens]'))`);
 await memoryShot('dream-budget');
 await run(`${d}.querySelector('[data-flow=save]').click()`);
 await wait(`${d}.querySelector('.df-map')`);
 assert.deepEqual((await memories.scheduler.local.read(p.id)).schedule.limits,{check:17,saved:4});
 assert.equal((await memories.scheduler.local.read(p.id)).extractionTokens,18000);
 await wait(`${d}.querySelector('.df-map')`);
 if(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT){
  win.setSize(970,800);
  await run(`(doc=>{doc.documentElement.dataset.appearance='dark';doc.querySelector('.view-toolbar').scrollIntoView({block:'start'})})(${d})`);
  await new Promise(r=>setTimeout(r,300));
  await run(`${d}.getAnimations().forEach(a=>a.finish())`);
  await writeFile(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT,(await win.webContents.capturePage()).resize({width:970}).toPNG());
  await run(`${d}.querySelector('.df-panel').scrollIntoView({block:'start'})`);
  await memoryShot('dream-small');
  assert.ok(await checkFlow(),'Dream nodes fit the compact project pane');
  for(const width of [760,820,1090,1120]){
   win.setSize(width,850);
   await new Promise(resolve=>setTimeout(resolve,200));
   assert.ok(await checkFlow(),'Non-overlapping dream nodes at '+width);
  }
  win.setSize(1360,950);
 }
 // Recover a real failed fixture batch through the same route the panel posts.
 memories.generation={models:generation.models,async generateText(){throw Error('fixture unavailable');}};
 try{
  await run(`${d}.querySelector('[data-flow=next]').click()`);
  await wait(`${d}.querySelector('[data-flow=run]:enabled')`);
  await run(`${d}.querySelector('[data-flow=run]').click()`);
  await wait(`${d}.querySelector('.df-run[data-state=failed]')&&${d}.querySelector('[data-flow=resume]:enabled')`,220);
 }finally{memories.generation=generation;}
 const interrupted=(await memories.dream(p.id)).latest.id;
 await run(`${d}.querySelector('.df-panel').scrollIntoView({block:'start'})`);
 await memoryShot('dream-resume');
 await run(`${d}.querySelector('[data-flow=resume]').click()`);
 await wait(`${d}.querySelector('.df-run[data-state=complete]')`,220);
 assert.equal((await memories.dream(p.id)).latest.flow.resumedFrom,interrupted);
 assert.equal((await memories.scheduler.local.read(p.id)).resume,undefined);
 await run(`${d}.getElementById('create').click()`);
 assert.equal(searches,0);
 await run(`(doc=>{doc.querySelector('#project-form [name=name]').value='Draft';doc.getElementById('import-project').click()})(${d})`);
 await wait(`${d}.querySelector('#import-session [data-ref]')`);
 assert.deepEqual(await run(`Array.from(${d}.querySelectorAll('#import-session [data-client]:enabled'),b=>b.dataset.client)`),['codex']);
 assert.ok(await run(`${d}.querySelectorAll('#import-session [data-client]:disabled').length>=4`));
 await run(`${d}.querySelector('#import-session [data-ref]').click()`);
 await wait(`${d}.querySelector('#import-session .import-folder:not([hidden]) .memory-text')?.textContent===${JSON.stringify(root)}`);
 assert.equal(await run(`${d}.querySelector('#project-modes [aria-pressed=true]').id`),'import-project');
 assert.equal(await run(`${d}.querySelector('#import-session [data-preview]').disabled`),false);
 if(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT){
  await run(`${d}.getAnimations().forEach(a=>a.finish())`);
  win.setSize(1240,930);
  await new Promise(r=>setTimeout(r,450));
  await writeFile(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT+'.import.png',(await win.webContents.capturePage()).resize({width:1020}).toPNG());
 }
 await run(`${d}.querySelector('#import-session [data-preview]').click()`);
 await wait(`${d}.querySelector('#import-session [data-back]')`);
 assert.equal(await run(`${d}.querySelector('#import-session [name=memoryModel]').value`),'opus');
 assert.equal(await run(`${d}.querySelector('#import-session [name=connectNotes]').checked`),true);
 const tokenInput=`${d}.querySelector('#import-session [name=extractionTokens]')`;
 assert.equal(await run(`${tokenInput}.placeholder.replace(/[^0-9]/g,'')`),'68000');
 await run(`(el=>{el.value='sonnet';el.dispatchEvent(new Event('change',{bubbles:true}))})(${d}.querySelector('#import-session [name=memoryModel]'))`);
 assert.equal(await run(`${tokenInput}.placeholder.replace(/[^0-9]/g,'')`),'32000');
 await memoryShot('import-review');
 await run(`${d}.querySelector('#import-session [data-back]').click()`);
 assert.equal(await run(`${d}.querySelectorAll('#import-session [data-client]:enabled').length`),1);
 await run(`${d}.getElementById('new-project').click()`);
 assert.equal(await run(`${d}.querySelector('#project-form [name=name]').value`),'Draft');
 await run(`${d}.querySelector('#editor header [data-dismiss]').click()`);
 await run(`${d}.getElementById('overview-tab').click()`);
 // Relink is a project action, without an implicit memory run.
 await run(`${d}.getElementById('relink').click()`);
 await wait(`${d}.querySelector('#import-session [data-ref]')`);
 await run(`${d}.querySelector('#import-session [name=surface]').value='desktop';${d}.querySelector('#import-session [data-ref]').click();${d}.querySelector('#import-session [data-preview]').click()`);
 await wait(`${d}.querySelector('#import-session [data-attach]')`);
 assert.equal(await run(`${d}.querySelector('#import-session [name=memoryModel]')===null`),true);
 await memoryShot('relink');
 const guiId='bbbbbbbb-2222-4333-8444-555555555555';
 service.sessions.importers.set('antigravity',{search:async()=>[],normalize:v=>v});
 service.sessions.localStats=async s=>s.reference===guiId?{total:94,users:38,lastAt:'2026-12-28T19:13:00Z'}:undefined;
 service.sessions.desktopImporter={normalize:v=>v,inspect:async()=>({cwd:'',title:'Mobile input'}),search:async()=>[{id:guiId,title:'Mobile input',updated:'2026-12-28'}]};
 await run(`(doc=>{for(const field of doc.querySelectorAll('#import-session [type=checkbox]'))field.checked=field.name==='confirm';doc.querySelector('[data-attach]').click()})(${d})`);
 await wait(`!${d}.getElementById('editor').open&&${d}.getElementById('connect-session').textContent.includes('Codex desktop')`);
 await run(`${d}.getElementById('overview-tab').click()`);
 await run(`${d}.getElementById('relink').click()`);
 await run(`(el=>{el.value='antigravity';el.dispatchEvent(new Event('change'))})(${d}.querySelector('#import-session [name=provider]'))`);
 await wait(`${d}.querySelector('[data-ref="${guiId}"]')`);
 await run(`${d}.querySelector('[data-ref="${guiId}"]').click();${d}.querySelector('#import-session [data-preview]').click()`);
 await wait(`${d}.querySelector('#import-session [data-attach]')`);
 await run(`(doc=>{for(const field of doc.querySelectorAll('#import-session [type=checkbox]'))field.checked=field.name==='confirm';doc.querySelector('[data-attach]').click()})(${d})`);
 await wait(`!${d}.getElementById('editor').open&&${d}.getElementById('connect-session').textContent.includes('Antigravity desktop')`);
 await run(`${d}.getElementById('overview-tab').click()`);
 assert.ok(await run(`${d}.querySelector('#overview-panel').textContent.includes('Mobile input')`));
 await wait(`${d}.querySelector('.thread-stats')?.textContent.includes('94 messages')`);
 await run(`${d}.querySelector('.project-conversations').scrollIntoView({block:'center'})`);
 await wait(`${d}.getElementById('connect-session').title==='Open Antigravity desktop'`);
 assert.equal(await run(`${d}.getElementById('agent-reminder').hidden`),true,'An Antigravity link does not inherit another chat’s progress instructions');
 await memoryShot('relinked-desktop');
 const threads=await run(`${d}.querySelectorAll('.project-thread').length`);
 assert.ok(threads>=2);
 await run(`${d}.querySelector('[data-primary]').click()`);
 await wait(`${d}.getElementById('agent-reference').textContent!=='${guiId}'`);
 await run(`${d}.querySelector('.project-thread:has([data-primary]) [data-unlink-id]').click()`);
 await wait(`${d}.querySelector('[data-unlink]')`);
 await run(`${d}.querySelector('[data-unlink]').click()`);
 await wait(`${d}.querySelectorAll('.project-thread').length===${threads-1}`);
 await run(`${d}.getElementById('pause-project').click()`);
 await wait(`${d}.querySelector('.project-status.paused')&&${d}.getElementById('resume-project')`);
 const filterProjects=value=>run(`${d}.getElementById('filter').value='${value}';${d}.getElementById('filter').onchange()`);
 await filterProjects('active');
 assert.equal(await run(`${d}.querySelector('.project-row[aria-current=true]')===null`),true);
 await filterProjects('paused');
 await wait(`${d}.querySelector('.project-row[aria-current=true] .list-status.paused')`);
 await run(`${d}.getElementById('detail').scrollTop=0`);
 await memoryShot('project-paused');
 await run(`${d}.getElementById('resume-project').click()`);
 await wait(`${d}.querySelector('.project-status.active')&&${d}.getElementById('pause-project')`);
 await filterProjects('');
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
 assert.equal(await run(`${d}.querySelectorAll('.output-pill').length`),2);assert.equal(await run(`${d}.getElementById('overview-panel').hidden`),false);await memoryShot('overview-complete');assert.equal(await run(`${d}.querySelector('[data-output-artifact="resume"]').getAttribute('href')`),'/artifact/resume');
 if(process.env.ATLAS_SMOKE_SCREENSHOTS==='1'){await new Promise(r=>setTimeout(r,100));await writeFile('/private/tmp/atlas-projects-closed-overview.png',(await win.webContents.capturePage()).toPNG());}
 await run(`${d}.getElementById('add-outputs').click()`);await wait(`${d}.querySelector('[data-output="review"]')!==null`);
 assert.equal(await run(`${d}.querySelector('#closure-note,[data-output="resume"]')===null && ${d}.getElementById('closure-submit').disabled`),true);
 assert.ok(await run(`${d}.querySelector('#add-outputs svg').getBoundingClientRect().width<=21`));
 await run(`${d}.querySelector('[data-output="review"]').click();${d}.getElementById('closure-submit').click()`);
 await wait(`${d}.querySelectorAll('.output-pill').length===3`);
 await service.analyses.settled();
 const appended=await service.store.get(p.id);assert.equal(appended.status,'completed');assert.deepEqual(appended.scope,closed.scope);
 assert.equal(appended.progress.at(-1).analysis.outputCount,3);assert.deepEqual(appended.progress.at(-1),{...closed.progress.at(-1),analysis:appended.progress.at(-1).analysis,artifacts:[...closed.progress.at(-1).artifacts,{id:'review',title:catalog.artifacts[0].title}]});
 await run(`${d}.querySelector('[data-output-artifact="resume"]').click()`);await wait('window.openedArtifact==="resume" && !document.querySelector(".projects-host").open');
 await service.lifecycle.settled(p.id);
 const state=await service.longTerm(p.id);
 await service.longTerm(p.id,{action:'share',claim:state.claims[0].id,scope:'graph',text:'Preserve the original document style.',confirm:true,version:state.version});
 const fixtureTask=(role,subject)=>activeAgents.run({role,subject,label:role==='dates'?'Estimate date':'Planning conversation'},signal=>
  new Promise(resolve=>signal.addEventListener('abort',resolve))).catch(e=>assert.equal(e.code,'agent-stopped'));
 const examples=[fixtureTask('dates','Fixture date <safe>'),fixtureTask('dates','Second date'),fixtureTask('dates','Third date'),fixtureTask('planning','Other task')];
 await run('window.openAgents()');
 const agentsDoc=`document.querySelector('iframe[title="Agents"]')?.contentDocument`;
 await wait(`${agentsDoc}?.querySelector(".levels")`);
 const agentQuery=s=>`${agentsDoc}.querySelector('${s}')`;
 await wait(`${agentQuery('[data-role=dates] small')}?.textContent==='3'`);
 assert.equal(await run(`${agentQuery('#running')}.closest('#directory').hidden`),true);
 await run(`${agentQuery('#directory-tab')}.click();${agentQuery('[data-role=dates]')}.click()`);
 assert.equal(await run(`${agentsDoc}.defaultView.getComputedStyle(${agentQuery('[data-role=dates] small')},'::before').animationName`),'agent-spin');
 assert.equal(await run(`${agentQuery('[data-role=study] small')}.hidden`),true);
 assert.match(await run(`${agentQuery('#running')}.textContent`),/Fixture date <safe>.*Second date.*Third date/);
 assert.doesNotMatch(await run(`${agentQuery('#running')}.textContent`),/Other task/);
 await run(`${agentQuery('#running [data-stop]')}.click()`);
 for(const count of [2,1]){
  await wait(`${agentQuery('[data-role=dates] small')}.textContent==='${count}'`);
  await run(`${agentQuery('#running [data-stop]')}.click()`);
 }
 await wait(`${agentQuery('[data-role=dates] small')}.hidden`);
 assert.deepEqual(activeAgents.list().map(t=>t.role),['planning']);
 await run(`${agentQuery('[data-role=planning]')}.click()`);
 assert.match(await run(`${agentQuery('#running')}.textContent`),/Other task/);
 await run(`${agentQuery('#running [data-stop]')}.click()`);
 await wait(`${agentQuery('#running')}.hidden`);
 await Promise.all(examples);assert.deepEqual(activeAgents.list(),[]);
 await run(`${agentQuery('#memory-tab')}.click()`);
 assert.equal(await run(`${agentsDoc}.getElementById('memory-title').textContent`),'Memory by scope');
 assert.match(await run(`${agentsDoc}.getElementById('metrics').textContent`),/Needs review/);
 assert.equal(await run(`${agentsDoc}.getElementById('graph-name').textContent`),'Graph · Fixture graph');
 assert.deepEqual(await run(`Array.from(${agentsDoc}.querySelectorAll('.levels button'),b=>[b.dataset.id,b.querySelector('b').textContent])`),[['personal','0'],['graph','1'],['project','1']]);
 assert.equal(await run(`${agentsDoc}.querySelector('.project-count small').textContent`),'in 1 project');
 await run(`${agentsDoc}.querySelector('.levels [data-id="personal"]').click()`);
 assert.match(await run(`${agentsDoc}.getElementById('rows').textContent`),/No personal preferences/);
 for(const tab of ['overview','graph','project','activity']){
  await run(`(function(doc){doc.querySelector('[data-tab="${tab}"]').click();const row=doc.querySelector('#rows details');if(row)row.open=true;if(["project","activity"].includes("${tab}"))doc.documentElement.dataset.appearance="dark";})(${agentsDoc})`);
  assert.ok(await run(`!!${agentsDoc}.querySelector("#overview:not([hidden]) .levels, #rows:not([hidden]) article")`));
  if(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT){
   win.setSize(tab==='activity'?710:970,900);
   await new Promise(r=>setTimeout(r,350));
   // A hidden window can throttle theme transitions until capture.
   await run(`${agentsDoc}.getAnimations().forEach(a=>a.finish())`);
   assert.ok(await run(`${agentsDoc}.body.scrollWidth<=${agentsDoc}.documentElement.clientWidth`));
   await writeFile(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT+'.'+tab+'.png',(await win.webContents.capturePage()).resize({width:tab==='activity'?710:970}).toPNG());
  }
 }
 await run(`(doc=>{doc.getElementById('directory-tab').click();doc.querySelector('[data-role="analysis"]').click();})(${agentsDoc})`);
 await wait(`${agentsDoc}.querySelector('[name="entry"]')`);
 await run(`(doc=>{doc.querySelector('[name="entry"]').click();doc.getElementById('save-access').click();})(${agentsDoc})`);
 await wait(`${agentsDoc}.getElementById('notice').textContent.includes('Access saved')`);
 assert.equal((await access.read()).grants['analysis:default'].length,1);
 await run(`(doc=>{doc.querySelector('[data-role="study"]').click();doc.getElementById('notice').textContent='';doc.querySelectorAll('.scope-box')[1].open=true;})(${agentsDoc})`);
 assert.equal(await run(`${agentsDoc}.querySelector('.inspector h2').textContent`),'Study discussion');
 assert.equal(await run(`${agentsDoc}.querySelectorAll('[data-instance]').length`),0);
 if(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT){
  win.setSize(970,900);
  await new Promise(r=>setTimeout(r,300));
  assert.ok(await run(`${agentsDoc}.body.scrollWidth<=${agentsDoc}.documentElement.clientWidth`));
  await writeFile(process.env.ATLAS_MEMORY_FIXTURE_SCREENSHOT+'.directory.png',(await win.webContents.capturePage()).resize({width:970}).toPNG());
 }
 assert.equal(await run(`${agentsDoc}.querySelectorAll('#agent-picker,#add-agent,.inspector .agent-bar').length`),0);
 await run(`(doc=>{doc.getElementById('memory-tab').click();doc.querySelector('[data-tab="graph"]').click();})(${agentsDoc})`);
 assert.ok(await run(`!!${agentsDoc}.querySelector('[data-action="access"][data-project="analysis"]')`));
 await run(`${agentsDoc}.querySelector('[data-tab="project"]').click()`);
 assert.equal(await run(`${agentsDoc}.querySelectorAll('.project-jump').length`),(await service.memoryScopes()).length);
 assert.equal(await run(`${agentsDoc}.querySelector('#rows .entry-body')`),null);
 assert.equal(await run(`${agentsDoc}.getElementById('metrics').getBoundingClientRect().height`),0);
 const projectRow=`${agentsDoc}.querySelector('.project-jump[data-project="${p.id}"]')`;
 await run(`${projectRow}.parentElement.querySelector('.entry-more').click()`);
 await wait(`${agentsDoc}.querySelector('.entry-menu:popover-open')`);
 await run(`${agentsDoc}.querySelector('.entry-menu:popover-open [data-action="review"]').click()`);
 assert.equal(await run(`${agentsDoc}.querySelector('[data-action="access"][data-project="consolidation"]').textContent`),'Memory agent ↗');
 assert.equal(await run(`${agentsDoc}.getElementById('memory-title').textContent`),p.name);
 await run(`${agentsDoc}.getElementById('back-projects').click();${projectRow}.click()`);
 await wait(`document.querySelector('.projects-host').open && ${d}.getElementById('memory-tab').getAttribute('aria-selected')==='true'`);
 // Exercise provider handoff through the real paused-work controls. Make
 // two parts without changing the project fixture's source text.
 let activeProvider='claude-code';
 const portions=[];
 let expectedEvidence;
 memories.provider=async()=>activeProvider;
 memories.generation={
  models:async()=>({provider:activeProvider,defaultModel:'example',models:[{id:'example',label:'Example'}]}),
  async generateText(request){
   const {evidence}=JSON.parse(request.input);
   if(!expectedEvidence){
    assert.ok(evidence.length>1);
    expectedEvidence=evidence.map(e=>e.text);
    throw Object.assign(Error('Split once'),{code:'context-length'});
   }
   if(portions.length&&activeProvider==='claude-code')throw Object.assign(Error('Quota'),{code:'subscription-limit'});
   portions.push({provider:request.expectedProvider,texts:evidence.map(e=>e.text)});
   return {provider:activeProvider,text:JSON.stringify({changes:[{kind:'decision',text:'Fixture rule '+portions.length,sources:[evidence[0].key]}]})};
  }
 };
 await wait(`${d}.querySelector('.memory-maintenance')`);
 await run(`${d}.querySelector('.memory-maintenance').open=true`);
 await clickMemory('rebuild');
 await clickMemory('estimate');
 await clickMemory('run');
 await wait(`${d}.querySelector('.mem-interruption [data-do=resume]')`,220);
 assert.equal((await service.longTerm(p.id)).staged,1);
 activeProvider='antigravity';
 await clickMemory('resume');
 await clickMemory('estimate');
 await wait(`${d}.querySelector('.mem-work [data-do=run]')?.textContent==='Continue with Antigravity'`);
 assert.match(await run(`${d}.querySelector('.mem-work').textContent`),/Claude Code → Antigravity · 1 completed batch preserved/);
 assert.equal(portions.length,1);
 await clickMemory('run');
 await wait(`${d}.querySelector('.mem-work [data-do=run]')===null`);
 await memories.settled(p.id);
 const resumed=await service.longTerm(p.id);
 assert.equal(resumed.error,undefined);
 assert.equal(resumed.staged,0);
 assert.deepEqual(portions.map(r=>r.provider),['claude-code','antigravity']);
 // Citation handles restart at S1 for each call. Check actual content and order.
 assert.deepEqual(portions.flatMap(r=>r.texts),expectedEvidence);
 console.log('Projects smoke passed: provider handoff, live context, graph picker, Overview and status, saved output selection/closure/navigation, scoped handoff, and direct start/resume with visible failures.');
 }catch(error){console.error(error);process.exitCode=1;}finally{win?.destroy();await service?.close();if(server)await new Promise(r=>{server.close(r);server.closeAllConnections();});await rm(root,{recursive:true,force:true});app.exit(process.exitCode||0);}});
