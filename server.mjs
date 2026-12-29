import {captureRecovery} from './modules/artifacts/capture-recovery.mjs';
import {integrationSettings} from './lib/integration-settings.mjs';
import {jobCancellation} from './lib/job-cancellation.mjs';
import {objectFile} from './modules/artifacts/object-file.mjs';
import {fredCsvReader} from './modules/dashboard/fred-download.mjs';
import {calibreLibrary} from './modules/artifacts/calibre.mjs';
import {artifactStudySources} from './modules/artifacts/study-source.mjs';
import {agentSessions} from './modules/agent-sessions/index.mjs';
import {agentsRoutes,agentTasks,AgentAccess} from './modules/agents/index.mjs';
import {embeddingProvider,installedE5} from './modules/embeddings/index.mjs';
import {Memory,preferencePath,publicReader,publicSearch} from './modules/memory/index.mjs';
import {Projects} from './modules/projects/service.mjs';
import {summaryMaintenance} from './modules/artifacts/summary-maintenance.mjs';
import {projectRoutes} from './modules/projects/routes.mjs';
import {projectKnowledge} from './modules/library/project-context.mjs';
import {podcastSupplements} from './modules/artifacts/podcast-supplements.mjs';
import {inboxDrafts} from './modules/inbox/drafts.mjs';
import {PlanningService} from './modules/planning/service.mjs';
import {planningRoutes} from './modules/planning/routes.mjs';
import {planningContext,planningSources} from './modules/library/planning-context.mjs';
import {artifactCaptureTool} from './modules/artifacts/linked-capture.mjs';
import {ImportReview} from './modules/import-review/service.mjs';
import {recordingTranscriber} from './modules/import-review/transcription.mjs';
import {mediaTranscripts} from "./modules/artifacts/media-transcript.mjs";
import {imageExtractor,glossaryCorrector,audioTranscriber,combinedTextCleaner,importTitleGenerator} from './modules/import-review/extraction.mjs';
import {importReviewRoutes} from './modules/import-review/routes.mjs';
import {saveReviewedImport} from './modules/artifacts/reviewed-import.mjs';
import {sourceContent} from './modules/artifacts/content.mjs';
import {sourceReader} from './modules/dashboard/refresh.mjs';
import {DashboardService} from './modules/dashboard/service.mjs';
import {dashboardRoutes} from './modules/dashboard/routes.mjs';
import {StudyService} from './modules/studies/service.mjs';
import {studyRoutes} from './modules/studies/routes.mjs';
import {journalTitles} from './modules/notes/titles.mjs';
import {Readable} from 'node:stream';
import {notesService} from './modules/notes/service.mjs';
import {inboxFolderName} from './modules/inbox/folder-name.mjs';
import {InboxStore} from './modules/inbox/store.mjs';
import {inboxService} from './modules/inbox/service.mjs';
import {inboxRoutes} from './modules/inbox/routes.mjs';
import {join} from 'node:path';
import {HttpError,trackHttpShutdown} from './lib/http.mjs';
import {readOnlyGuard} from './modules/library/read-only.mjs';
import {acquireWriterLock} from './modules/library/writer-lock.mjs';
import {UnderstandingStore} from './modules/understanding/store.mjs';
import {understandingRoutes} from './modules/understanding/routes.mjs';
import {understandingTools} from './modules/understanding/discussion-tools.mjs';
import {recentWorkRoutes} from './modules/recent-work/routes.mjs';
import {suggestGraphIcon} from './modules/graph/icons.mjs';
import {readingPdf,boundedBytes} from './modules/artifacts/reading-pdf.mjs';
import {artifactChatEdit} from './modules/artifacts/chat-edit.mjs';
import {artifactChatSupplement} from './modules/artifacts/chat-supplement.mjs';
import {localXToken} from './modules/artifacts/x-api.mjs';
import {captureArtifactUrl,captureUrl} from './modules/artifacts/capture.mjs';
import {artifactDateResearch} from './modules/artifacts/date-research.mjs';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {GraphStore} from './store.mjs';
import {createApplication} from './lib/application.mjs';
import {atlasPaths} from './lib/storage-paths.mjs';
import {writingDraftRoutes} from './modules/library/writing-drafts.mjs';
import {PresentationStore,presentationRoutes,validateLayout,validatePreferences} from './modules/library/state.mjs';
import {assets} from './lib/assets.mjs';
import {snapshotAssets} from './lib/asset-snapshot.mjs';
import {graphRoutes} from './modules/graph/routes.mjs';
import {codebaseAgent} from './modules/graph/codebase-agent.mjs';
import {codebaseRoutes,openCodebase} from './modules/graph/codebase.mjs';
import {ArtifactStore} from './modules/artifacts/store.mjs';
import {artifactRoutes} from './modules/artifacts/routes.mjs';
import {localLlmConfig,createLlmClient} from './modules/llm/index.mjs';
import {artifactSuggestions} from './modules/artifacts/suggestions.mjs';
import {artifactEnrichment} from './modules/artifacts/enrichment.mjs';

import {DiscussionStore} from './modules/discussions/store.mjs';
import {discussionContext} from './modules/discussions/context.mjs';
import {createConversationClient} from './modules/conversation-runtime/index.mjs';
import {discussionTitles} from './modules/discussions/titles.mjs';
import {discussionAgent} from './modules/discussions/agent.mjs';
import {discussionRoutes} from './modules/discussions/routes.mjs';
import {extractArtifact,extractSingle} from './modules/artifacts/extract.mjs';

const root=fileURLToPath(new URL('.',import.meta.url));
let runtimeAssets;
export async function startAtlas({configDirectory=process.env.ATLAS_CONFIG_DIR||root+'.local',graphId=process.env.ATLAS_GRAPH_ID,port=Number(process.env.PORT||4173),readConfig=localLlmConfig(root+'.env.local'),readTranscriptionKey=async()=>process.env.ATLAS_TRANSCRIPTION_KEY||'',readXToken=localXToken(root+'.env.local'),readSourceTokens=async()=>({github:process.env.GITHUB_TOKEN||'',slack:process.env.SLACK_TOKEN||''}),generationProviders,conversationProviders,sourceIntegrations=[],agentClients=[],memorySearch,accessToken,onDreamHealth,onStartupPhase=()=>{}}={}){
// Bind first, then acquire data-specific writer locks before initializing or recovering stores.
onStartupPhase('Local server');
let releaseWriter;
let handler=(req,res)=>{res.writeHead(503);res.end('Atlas is starting.');};
const server=createServer((req,res)=>handler(req,res));
const closeServer=trackHttpShutdown(server);
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolve);});
port=server.address().port;
try{
onStartupPhase('Interface and library');
const [readRuntimeAsset,paths]=await Promise.all([
 runtimeAssets??=snapshotAssets(assets,file=>readFile(root+'dist/'+file)),
 atlasPaths(configDirectory,{graphId})
]);
const {codevizEnabled,autoFetchXThreads,autoRecover,route:integrationHandler}=integrationSettings(configDirectory);
onStartupPhase('Writer lock');
releaseWriter=await acquireWriterLock(paths);
onStartupPhase('Graph data');
// Give the first view priority over background reads of cloud-only indexes.
const graphReady=new GraphStore(paths.graph).init({requireExisting:!!paths.libraryId});
const layoutStore=new PresentationStore(paths.layout,{validate:validateLayout}).init();
const workspaceState=new PresentationStore(paths.workspace,{validate:validatePreferences}).init();
layoutStore.catch(error=>console.error('Tile state unavailable:',error.message));
workspaceState.catch(error=>console.error('Workspace state unavailable:',error.message));
// Complete the local probes alongside the graph. A filesystem call queued
// after unrelated iCloud indexes can wait behind all their pending reads.
const [store,preferenceDirectory,multilingual]=await Promise.all([
 graphReady,preferencePath(configDirectory,paths.libraryId||'legacy'),
 memorySearch&&process.platform==='darwin'?installedE5(configDirectory):null
]);
onStartupPhase('Services');
const projectEncoders=[embeddingProvider({mode:'local'}),embeddingProvider({...memorySearch,mode:'openai'})];
if(multilingual)projectEncoders.push(multilingual);
const presentationHandler=presentationRoutes({graphId:paths.graphId,legacyBrowserImport:paths.legacyBrowserImport,layout:layoutStore,workspace:workspaceState,beforeUpdate:async(path,value)=>{if(path==='/api/presentation/workspace'&&value?.['atlas:graph-read-only']==='true'&&(await (await workspaceState).read()).value?.['atlas:graph-read-only']!=='true'&&await contentBusy())throw new HttpError('Wait for active agents and artifact processing before enabling read-only mode.',409);}});
const cancellation=jobCancellation(),tasks=agentTasks();
const projectWritable=async()=>(await (await workspaceState).read()).value?.['atlas:graph-read-only']!=='true';
const access=new AgentAccess({
 file:join(configDirectory,'agent-access',paths.libraryId||'legacy',(paths.graphId||'default')+'.json'),
 shared:()=>memories.shared(),summary:id=>memories.summary(id),canWrite:projectWritable,
 change:async(id,input)=>(await projectsReady).longTerm(id,input),
 targets:async()=> (await projectsReady).memoryScopes()
});
const llm=tasks.wrap(cancellation.wrap(access.wrap(createLlmClient({readConfig,providers:generationProviders}))));
const graphHandler=graphRoutes(store,{suggestIcon:suggestGraphIcon(llm)});
const codebaseHandler=codebaseRoutes({readGraph:()=>store.read(),readPreferences:async()=>(await (await workspaceState).read()).value||{}});
const conversationRuntime=tasks.wrap(cancellation.wrap(access.wrap(createConversationClient({readConfig,providers:conversationProviders,restrictedProviders:generationProviders}))));
const podcast=podcastSupplements({research:conversationRuntime,verifier:llm,capture:captureUrl});
const titles=artifactEnrichment(llm,{runTask:tasks.run,researchDate:artifactDateResearch(conversationRuntime)});
const suggestLinks=artifactSuggestions({llm,getNodes:async()=>(await store.read()).nodes});
const pluginSource=async url=>{const config=await readConfig(),capture=generationProviders?.[config.provider]?.capture;const matches=sourceIntegrations.filter(p=>p.capture?.supports(url));if(matches.length>1)throw new HttpError('Multiple source integrations match this URL. Enable only one for this source in Settings.',409);return matches[0]||(capture?.supports(url)?{capture,config}:null);};
const pluginFetch=async (url,signal)=>{const selected=await pluginSource(url);if(!selected)return null;const result=await selected.capture.fetch(selected.config,url,signal);return {stream:Readable.from([Buffer.from(result.text)]),mimeType:result.mimeType,filename:result.title||'Saved source',originalUrl:url,finalUrl:url,captureMethod:'provider-plugin',sourceMetadata:result.metadata,coverage:result.coverage};};
const captureSource=(url,{thread,savedThreadSize,readerOnly}={})=>captureArtifactUrl(url,{readerOnly,readXToken,readSourceTokens,pluginFetch,thread,savedThreadSize,autoFetchXThreads});
const artifactReady=Promise.resolve(paths.artifacts).then(directory=>new ArtifactStore(directory,{titles,suggestLinks,makePdf:readingPdf(),recover:captureRecovery(llm,autoRecover),capture:captureSource}).init());
artifactReady.catch(error=>console.error('Artifact storage unavailable:',error.message));
let movingDraft=()=>false;
const transcription=mediaTranscripts(recordingTranscriber({readKey:readTranscriptionKey}),{canStart:id=>!movingDraft(id)});
const draftReady=artifactReady.then(saved=>new ArtifactStore(join(paths.graphRoot,'Inbox','Drafts'),{titles,suggestLinks,makePdf:readingPdf(),recover:captureRecovery(llm,autoRecover),capture:captureSource}).init().then(drafts=>{
 const manager=inboxDrafts({drafts,saved,beforeMove:id=>{if(transcription.busy(id))throw new HttpError('Wait for transcription to finish before moving this Inbox item.',409);}});
 movingDraft=manager.isLocked;
 return {drafts,manager};
}));
draftReady.catch(error=>console.error('Inbox drafts unavailable:',error.message));
const resolveArtifactStore=async(id,saved)=>{const {drafts,manager}=await draftReady;if(manager.isLocked(id))throw new HttpError('Inbox item is being saved.',409);return drafts.has(id)?drafts:saved;};
const artifactHandler=artifactRoutes({transcription,openCodeviz:openCodebase,ready:artifactReady,podcast,resolveStore:resolveArtifactStore,pluginSupports:async url=>!!await pluginSource(url),getNodes:async()=>(await store.read()).nodes,titleStatus:()=>titles.status(),suggestLinks});
const discussionReady=new DiscussionStore(paths.discussions).init();
discussionReady.catch(error=>console.error('Discussions unavailable:',error.message));
const discussionStore=new Proxy({}, {get:(_,name)=>(...args)=>discussionReady.then(s=>s[name](...args))});
const discussionArtifactStore=async id=>{const {drafts}=await draftReady;return drafts.has(id)?drafts:await artifactReady;};
const context=discussionContext({store:discussionStore,getArtifact:async id=>(await discussionArtifactStore(id)).get(id),readArtifactFile:async(id,key,options)=>{const s=await discussionArtifactStore(id),item=await s.get(id);if(key==='original')return extractSingle(item,s.objectPath(id),options);if(key==='reading-pdf'&&item.pdf?.status==='ready')return extractSingle({...item,mimeType:'application/pdf',size:item.pdf.size||0},objectFile(s.directory,item.pdf.key,'application/pdf'),options);const attachment=item.source?.attachments?.find(f=>f.key===key);if(!attachment)throw new HttpError('Associated file not found.',404);return extractSingle({...attachment,source:{type:'upload'}},objectFile(s.directory,attachment.key,attachment.mimeType),options);},getNodes:async()=>(await store.read()).nodes,listArtifacts:async()=>(await artifactReady).all(),readArtifact:async(id,options)=>{const s=await discussionArtifactStore(id),item=await s.get(id);return extractSingle(item,s.objectPath(id),options);}});
const notes=notesService({generateTitle:journalTitles(llm),ready:artifactReady,getNodes:async()=>(await store.read()).nodes});
const codebases=codebaseAgent({enabled:codevizEnabled,readGraph:()=>store.read(),readPreferences:async()=>(await (await workspaceState).read()).value||{}});
const agent=discussionAgent({codebases,supplementArtifact:artifactChatSupplement({getStore:async id=>resolveArtifactStore(id,await artifactReady),canWrite:async()=>(await (await workspaceState).read()).value?.['atlas:graph-read-only']!=='true'}),captureArtifact:artifactCaptureTool({ready:artifactReady}),notes:notes.tool,store:discussionStore,context,understanding:(thread,args)=>understandingTools({store:understandingStore,getNodes:async()=>(await store.read()).nodes})(thread,args),editArtifact:artifactChatEdit({ready:artifactReady,getNodes:async()=>(await store.read()).nodes}),generateTitle:discussionTitles(llm),llm:conversationRuntime,saveNote:async(t,input)=>(await artifactReady).text({...input,autoSummary:false,nodeIds:t.owner.type==='node'?[t.owner.id]:[],text:input.text+'\n\nDiscussion: '+t.id+'\nOwner: '+t.owner.type+':'+t.owner.id})});
const discussionHandler=discussionRoutes({ready:discussionReady,context,agent,beforeRead:()=>studyReady.catch(()=>{})});
const understandingReady=new UnderstandingStore(paths.understanding).init();
understandingReady.catch(error=>console.error('Understanding unavailable:',error.message));
const understandingStore=new Proxy({}, {get:(_,name)=>(...args)=>understandingReady.then(s=>s[name](...args))});
const knowledgeServices={getNodes:async()=>(await store.read()).nodes,listArtifacts:async()=>(await artifactReady).all(),listThreads:async()=>{await studyReady.catch(()=>{});return (await discussionStore.all()).threads;},readArtifact:async id=>{const s=await artifactReady;return extractArtifact(await s.get(id),s.objectPath(id));}};
const understandingHandler=understandingRoutes({ready:understandingReady,getNodes:knowledgeServices.getNodes});
const recentHandler=recentWorkRoutes({...knowledgeServices,listUnderstandings:()=>understandingStore.all()});
const inboxReady=new InboxStore(join(paths.graphRoot,'Inbox','state.json')).init().then(inboxStore=>inboxService({store:inboxStore,automatic:true,configFile:join(configDirectory,'inbox-'+(paths.libraryId||'legacy')+'-'+paths.graphId+'.json'),defaultFolder:join(paths.root,'Inbox',inboxFolderName(paths.name,paths.graphId)),legacyFolder:join(paths.root,'Inbox',paths.graphId),isReadOnly:async()=>(await (await workspaceState).read()).value?.['atlas:graph-read-only']==='true',ingest:async input=>(await draftReady).manager.ingest(input),ingestApp:async input=>(await draftReady).manager.ingestApp(input),keepArtifact:async id=>(await draftReady).manager.keep(id),getProcessing:async id=>(await (await draftReady).manager.get(id)).processing||[],migratePending:async items=>(await draftReady).manager.migrate(items),removeArtifact:async id=>(await draftReady).manager.discard(id)}).init());
inboxReady.catch(error=>console.error('Inbox unavailable:',error.message));
const inboxHandler=inboxRoutes({ready:inboxReady});
const calibre=calibreLibrary({configDirectory,ready:artifactReady,getNodes:knowledgeServices.getNodes});
const studyReady=new StudyService({file:join(paths.graphRoot,'Studies','studies.json'),structureModel:llm,conversation:conversationRuntime,threadStore:discussionStore,
 ...artifactStudySources({ready:artifactReady}),
 saveArtifact:async input=>(await artifactReady).text({...input,autoSummary:false})}).init();
studyReady.catch(error=>console.error('Study unavailable:',error.message));
const studyHandler=studyRoutes({ready:studyReady});
const dashboardReady=new DashboardService({generation:llm,readFredSource:fredCsvReader(),readStructuredSource:sourceReader(captureUrl,text=>text,{maxText:256*1024}),readSource:sourceReader(captureUrl,(text,mime)=>sourceContent(text,mime).text),directory:join(paths.graphRoot,'Dashboard'),conversation:conversationRuntime,canWrite:async()=>(await (await workspaceState).read()).value?.['atlas:graph-read-only']!=='true'}).init();
dashboardReady.catch(error=>console.error('Dashboard unavailable:',error.message));
const dashboardHandler=dashboardRoutes({ready:dashboardReady});
const importReviewReady=new ImportReview({directory:join(paths.graphRoot,'Imports'),extractImage:imageExtractor(llm),correct:glossaryCorrector(llm),clean:combinedTextCleaner(llm),generateTitle:importTitleGenerator(llm),transcribe:audioTranscriber({readKey:readTranscriptionKey}),saveArtifact:async input=>saveReviewedImport(await artifactReady,input),canWrite:async()=>(await (await workspaceState).read()).value?.['atlas:graph-read-only']!=='true'}).init();
importReviewReady.catch(error=>console.error('Import review unavailable:',error.message));
const importReviewHandler=importReviewRoutes({ready:importReviewReady});
async function rankingModel(provider){
 const config=await readConfig();
 if(config.provider!==provider)return;
 if(config.economyModel)return config.economyModel;
 if(provider==='claude-code')return 'haiku';
 const catalog=await llm.models();
 if(catalog.provider===provider)return catalog.models.find(m=>m.costTier==='economy')?.id;
}
const memories=new Memory({searchPublic:publicSearch(captureUrl),readPublic:publicReader(captureUrl,sourceContent),runTask:tasks.run,rankingModel,embedding:embeddingProvider(memorySearch),embeddingProviders:projectEncoders,preferenceDirectory,directory:join(paths.graphRoot,'Memory'),defaultsDirectory:join(configDirectory,'dream-defaults'),scheduleDirectory:join(configDirectory,'dreaming',paths.libraryId||'legacy',paths.graphId),graphId:paths.graphId,generation:llm,provider:async()=>(await readConfig()).provider,canWrite:projectWritable});
const projects=new Projects({memories,onDreamHealth,directory:paths.projects,graphId:paths.graphId,automatic:true,generation:llm,sessions:agentSessions({readConfig,clients:agentClients}),knowledge:projectKnowledge({getGraph:()=>store.read(),getArtifacts:()=>artifactReady,getUnderstandings:()=>understandingStore.all()}),canWrite:async()=>(await (await workspaceState).read()).value?.['atlas:graph-read-only']!=='true'});
const projectsReady=projects.init();
projectsReady.catch(error=>{onDreamHealth?.('unavailable');console.error('Projects unavailable:',error.message);});
// Read the project list as soon as its index is valid. Reconnecting
// external agents can still be waiting for the artifact catalog.
const projectIndex=async()=>{await projects.indexReady;return projects;};
const agentsHandler=agentsRoutes({access,tasks,graphName:paths.name,
 scopes:async()=>(await projectIndex()).memoryScopes(),summary:id=>memories.summary(id),
 shared:()=>memories.shared(),unshare:input=>memories.unshare(input),canWrite:projectWritable,
 change:async(id,input)=>(await projectsReady).longTerm(id,input)
});
const projectsHandler=projectRoutes({ready:projectsReady,readIndex:projectIndex});
const planningReady=new PlanningService({directory:paths.planning,graphId:paths.graphId,conversation:conversationRuntime,readSource:planningContext({paths}),searchSources:planningSources({paths}),projects:{search:async(...args)=>(await projectsReady).planning.search(...args),read:async ref=>(await projectsReady).planning.read(ref)},canWrite:async()=>(await (await workspaceState).read()).value?.['atlas:graph-read-only']!=='true',readUrl:async (url,{signal}={})=>{const r=await pluginFetch(url,signal)||await captureUrl(url,{signal,exact:!!signal});if(signal?.aborted||!(/^(?:text\/|application\/json$)/.test(r.mimeType))){r.stream.destroy();throw Error('Unreadable source');}const bytes=await boundedBytes(r.stream,2*1024*1024),body=sourceContent(bytes.toString('utf8'),r.mimeType);return {title:r.filename||url,text:body.text.slice(0,24000),partial:!!body.partial||body.text.length>24000,capturedAt:new Date().toISOString(),provenance:r.captureMethod||'public-capture'};}}).init();
planningReady.catch(error=>console.error('Planning unavailable:',error.message));
const planningHandler=planningRoutes({ready:planningReady,graphId:paths.graphId});
const maintenance=summaryMaintenance({ready:artifactReady,llm,projectIds:items=>projects.scopedArtifactIds(items),canWrite:async()=>(await (await workspaceState).read()).value?.['atlas:graph-read-only']!=='true'});
const contentBusy=async()=>maintenance.busy()||calibre.busy()||podcast.busy()||transcription.busy()||await projectsReady.then(s=>s.busy()).catch(()=>false)||await draftReady.then(s=>s.manager.busy()).catch(()=>false)||await planningReady.then(s=>s.busy()).catch(()=>false)||await importReviewReady.then(s=>s.busy()).catch(()=>false)||await dashboardReady.then(s=>s.busy()).catch(()=>false)||await studyReady.then(s=>s.busy()).catch(()=>false)||notes.isBusy()||agent.isBusy()||(await artifactReady).isBusy()||await inboxReady.then(s=>s.busy()).catch(()=>false);
handler=createApplication({port,accessToken,handlers:[integrationHandler,readOnlyGuard({workspace:workspaceState,listThreads:()=>discussionStore.all()}),...(accessToken?[maintenance.route]:[]),agentsHandler,projectsHandler,planningHandler,writingDraftRoutes(paths),presentationHandler,graphHandler,codebaseHandler,notes.route,calibre.route,artifactHandler,discussionHandler,understandingHandler,recentHandler,inboxHandler,studyHandler,dashboardHandler,importReviewHandler],assets,readAsset:readRuntimeAsset});
// Detailed task names stay on the native IPC channel. Normal busy checks
// never wait for project titles or transfer task details.
async function busy(describe=false){
 const active=tasks.list();
 if(!describe&&(active.length||memories.busy()))return true;
 const work=[];
 if(active.length){
  const projects=active.some(t=>t.role==='consolidation')?
   await projectIndex().then(s=>s.memoryScopes()).catch(()=>[]):[];
  const names=new Map(projects.map(p=>[p.id,p.name]));
  for(const {label,subject,role,steps,progress,stopping} of active){
   work.push({label,subject:role==='consolidation'?names.get(subject):subject,
    steps,running:progress?.running,provider:progress?.provider,stopping});
  }
 }
 if(maintenance.busy())work.push({label:'Library maintenance'});
 if(calibre.busy())work.push({label:'Book import'});
 if(podcast.busy())work.push({label:'Podcast processing'});
 if(transcription.busy())work.push({label:'Transcription'});
 if(work.length)return describe?work:true;
 const found=label=>describe?[{label}]:true;
 if(memories.busy()||await projectsReady.then(s=>s.busy()).catch(()=>false))return found('Project update');
 if(await draftReady.then(s=>s.manager.busy()).catch(()=>false))return found('Draft processing');
 if(await planningReady.then(s=>s.busy()).catch(()=>false))return found('Planning');
 const [d,u,a]=await Promise.allSettled([discussionStore.hasActiveRun(),understandingStore.hasActiveRun(),artifactReady]);
 if(await importReviewReady.then(s=>s.busy()).catch(()=>false))return found('Import review');
 if(await dashboardReady.then(s=>s.busy()).catch(()=>false))return found('Dashboard refresh');
 if(await studyReady.then(s=>s.busy()).catch(()=>false))return found('Study update');
 if(await inboxReady.then(s=>s.busy()).catch(()=>false))return found('Inbox processing');
 if(notes.isBusy())return found('Note update');
 if(agent.isBusy())return found('Agent request');
 if(d.status==='fulfilled'&&d.value)return found('Discussion');
 if(u.status==='fulfilled'&&u.value)return found('Understanding');
 if(a.status==='fulfilled'&&a.value.isBusy())return found('Artifact processing');
 return describe?[]:false;
}
return {agentActive:()=>tasks.list().length>0||memories.busy(),interrupt:()=>{memories.stop();maintenance.stop();transcription.stop();return cancellation.cancel();},port,url:`http://127.0.0.1:${port}`,paths,busy,close:async()=>{maintenance.stop();await maintenance.settled();await projectsReady.then(s=>s.close()).catch(()=>{});await calibre.settled();await podcast.settled();await transcription.settled();await planningReady.then(s=>s.close()).catch(()=>{});await importReviewReady.then(s=>s.close()).catch(()=>{});await dashboardReady.then(s=>s.close()).catch(()=>{});await inboxReady.then(s=>s.close()).catch(()=>{});await draftReady.then(s=>s.manager.settled()).catch(()=>{});await Promise.allSettled([agent.settled(),notes.settled(),studyReady.then(s=>s.settled()),artifactReady.then(s=>s.settled())]);await Promise.allSettled([discussionStore.settled(),understandingStore.settled()]);await closeServer();await releaseWriter?.();}};
}catch(error){await closeServer().catch(()=>{});await releaseWriter?.();throw error;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){const instance=await startAtlas();console.log(`Local graph: ${instance.url}\nSaved data: ${instance.paths.graph}`);}
