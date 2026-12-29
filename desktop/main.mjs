import {superviseGraphs,graphStarts,failureCode} from '../modules/desktop/recovery.mjs';
import {runtimeHealth} from '../modules/desktop/runtime-health.mjs';
import {graphMove} from '../modules/library/graph-move.mjs';
import {transferProjects,planProjectMove} from '../modules/projects/transfer.mjs';
import {planMemoryMove} from '../modules/memory/transfer.mjs';
import {schedulePollMs} from '../modules/memory/triggers.mjs';
import {startScheduledGraphs,scheduleSwitch,pendingDreams} from '../modules/memory/scheduled-graphs.mjs';
import {captureDestination} from '../modules/desktop/capture-destination.mjs';
import {copyPlainText} from '../modules/desktop/plain-text.mjs';
import {subscriptionProviders} from '../modules/llm/providers/subscription.mjs';
import {startLocalIntake} from '../modules/inbox/local-intake.mjs';
import {intakeCatalog} from '../modules/library/intake-catalog.mjs';
import {focusStudyWindow} from '../modules/desktop/study-windows.mjs';
const pendingStudyUrls=new WeakMap();
import {windowTitle} from '../modules/desktop/window-title.mjs';
import {SidecarManager} from '../modules/provider-plugins/sidecar.mjs';
import {nativeInstaller} from '../modules/desktop-updates/installer.mjs';
import {DesktopUpdater} from '../modules/desktop-updates/updater.mjs';
import {planGraphImport,updateLibrary} from '../modules/library/update.mjs';
import {createRestartPrompt,restartSession,restoredWindows} from '../modules/desktop/restart.mjs';
import {exportLibrary,importLibrary,inspectArchive} from '../modules/library/transfer.mjs';
import {installCaptureHost,startCaptureBridge} from '../modules/desktop/capture-bridge.mjs';
import {captureActions} from '../modules/desktop/capture-actions.mjs';
import {createQuitCoordinator,quitDetail,dreamQuestion} from '../modules/desktop/quit.mjs';
import {SessionPool} from '../modules/desktop/session-pool.mjs';
import {launchBackend} from './backend-host.mjs';
import {credentialCrypto} from '../modules/desktop/safe-storage.mjs';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {deleteGraph} from '../modules/library/delete.mjs';
import {listGraphs,registeredGraphs,addGraph} from '../modules/library/catalog.mjs';
import {developerSettings,shellSignature,shellUpdateAction,settingsPage,inspectSourceFolder,runtimePlan,refreshWhenIdle} from '../modules/desktop/development.mjs';
import {initializeDebugProfile} from './debug-session.mjs';
import {discoverModels,modelChoices} from '../modules/desktop/model-discovery.mjs';
import {codexModelCatalog} from '../modules/llm/model-catalog.mjs';
import {providerDefinitions,prepareProviderSettings} from '../modules/desktop/providers.mjs';
import {app,clipboard,powerMonitor,autoUpdater,BrowserWindow,webContents,nativeTheme,Menu,Notification,dialog,ipcMain,shell,safeStorage,session} from 'electron';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFile,writeFile,unlink,access,mkdir,cp} from 'node:fs/promises';
import {homedir} from 'node:os';

import {providerConfig,DesktopSettings} from '../modules/desktop/settings.mjs';
import {inspectLibrary,createLibrary} from '../modules/library/location.mjs';
import {inspectPlugin,loadPlugin} from '../modules/provider-plugins/registry.mjs';
const here=dirname(fileURLToPath(import.meta.url)),setupUrl=new URL('./ui/index.html',import.meta.url).href,codeRoot=join(here,'..');
let updater,installer,bootShellSignature,stopCaptureBridge,localIntake,captureJobs=0,transferJobs=0;
let window,settingsStore,quitting=false,starting=false;
const sidecars=new SidecarManager();
let supervisor,health,closing=false;
const starts=graphStarts(),pool=new SessionPool(graphLost),windowSessions=new WeakMap(),settingsPages=new WeakMap();
const settingsUrl=owner=>settingsPages.get(owner)||setupUrl;
const approvedPlugins=new Map(),approvedSources=new Set();
const debugMode=process.argv.includes('--atlas-debug');
const sourceArgument=process.argv.find(arg=>arg.startsWith('--atlas-source='))?.slice('--atlas-source='.length)||'';
const debugRoot=debugMode?mkdtempSync(join(tmpdir(),'atlas-debug-')):'';
if(debugMode){app.setPath('userData',debugRoot);app.setPath('sessionData',join(debugRoot,'browser'));}

const windows=new Set(),lastRoutes=new WeakMap();
const currentWindow=()=>{const focused=BrowserWindow.getFocusedWindow();return windows.has(focused)?focused:[...windows].find(w=>!w.isDestroyed());};

if(!app.requestSingleInstanceLock())app.quit();
else{
 app.on('second-instance',()=>{currentWindow()?.show();currentWindow()?.focus();});
 app.on('open-url',(event,url)=>{event.preventDefault();if(url==='atlas://open'||url==='atlas://open/'){currentWindow()?.show();currentWindow()?.focus();}});
 app.whenReady().then(boot).catch(e=>dialog.showErrorBox('Atlas could not start',e.message));
}
async function boot(){
 app.setName(debugMode?'Atlas Debug':'Atlas');
 try{bootShellSignature=JSON.parse(await readFile(join(here,'shell-version.json'),'utf8')).signature;}catch{bootShellSignature=await shellSignature(codeRoot);}
 if(debugMode)await initializeDebugProfile(debugRoot,sourceArgument?await inspectSourceFolder(sourceArgument):'');
 const crypto=credentialCrypto(safeStorage);
 settingsStore=new DesktopSettings(app.getPath('userData'),crypto);
 updater=new DesktopUpdater({currentVersion:JSON.parse(await readFile(join(codeRoot,'package.json'),'utf8')).version,platform:process.platform,arch:process.arch,systemVersion:process.getSystemVersion?.()||'0.0.0',cacheDirectory:join(app.getPath('userData'),'Updates'),enabled:async()=>app.isPackaged&&!debugMode&&!(await settingsStore.read()).developer?.enabled});
 installer=nativeInstaller({autoUpdater});
 const launchedAt=Date.now();
 const initial=await settingsStore.read();nativeTheme.themeSource=['light','dark'].includes(initial.appearance)?initial.appearance:'system';if(initial.developer?.sourceRoot)approvedSources.add(initial.developer.sourceRoot);
 for(const p of initial.plugins||[])approvedPlugins.set(p.manifestFile,p.digest);
 session.defaultSession.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
 // Session secret stays outside page JavaScript and is never sent to an external site.
 session.defaultSession.webRequest.onBeforeSendHeaders((details,callback)=>{const contents=details.webContentsId&&webContents.fromId(details.webContentsId),owner=contents&&BrowserWindow.fromWebContents(contents);const runtime=owner&&windowSessions.get(owner);if(runtime?.origin&&new URL(details.url).origin===runtime.origin)details.requestHeaders['X-Atlas-Session']=runtime.token;callback({requestHeaders:details.requestHeaders});});
 window=createWindow();
 nativeTheme.on('updated',()=>{for(const target of BrowserWindow.getAllWindows())if(!target.isDestroyed())target.setBackgroundColor(nativeTheme.shouldUseDarkColors?'#101218':'#f4f5f8');});
 ipcMain.handle('atlas:on-battery',event=>{trustedApp(event);return powerMonitor.isOnBatteryPower();});
 const notifyPower=()=>{for(const w of BrowserWindow.getAllWindows())if(!w.isDestroyed())w.webContents.send('atlas:power-changed',powerMonitor.isOnBatteryPower());};
 powerMonitor.on('on-ac',notifyPower);powerMonitor.on('on-battery',notifyPower);
 ipcMain.handle('atlas:appearance',event=>{trustedApp(event);return nativeTheme.themeSource;});
 ipcMain.handle('atlas:set-appearance',async(event,value)=>{trustedApp(event);const saved=await settingsStore.updateAppearance(value);nativeTheme.themeSource=saved;for(const target of BrowserWindow.getAllWindows())if(!target.isDestroyed())target.webContents.send('atlas:appearance-changed',saved);return saved;});
 ipcMain.handle('atlas:open-settings',event=>openSettings(trustedApp(event)));
 ipcMain.handle('atlas:new-window',event=>newWindow(trustedApp(event)));
 ipcMain.handle('atlas:graph-activity',async event=>{
  const runtime=windowSessions.get(trustedApp(event));
  return runtime&&!starting&&!quitting?pool.activity(runtime.libraryPath):[];
 });
 ipcMain.handle('atlas:graphs',async event=>{const owner=trustedApp(event),saved=await settingsStore.read();const catalog=await listGraphs(saved.library,windowSessions.get(owner)?.graphId||saved.graphId);for(const window of BrowserWindow.getAllWindows()){const runtime=windowSessions.get(window);if(!runtime||runtime.libraryPath!==saved.library.path)continue;const graph=catalog.graphs.find(g=>g.id===runtime.graphId);if(graph){runtime.name=graph.name;if(!window.isDestroyed())updateWindowTitle(window);}}return catalog;});
 ipcMain.handle('atlas:switch-graph',async(event,id)=>{return changeGraph(trustedApp(event),id);});
 ipcMain.handle('atlas:create-graph',async(event,name)=>{return changeGraph(trustedApp(event),null,name);});
 ipcMain.handle('atlas:delete-graph',event=>deleteCurrentGraph(trustedApp(event)));
 ipcMain.handle('atlas:developer-status',async event=>{const owner=trustedApp(event),saved=await settingsStore.read(),runtime=windowSessions.get(owner);const root=runtimePlan({appRoot:codeRoot,developer:saved.developer}).sourceRoot;const shellAction=shellUpdateAction({changed:(root!==codeRoot||!app.isPackaged)&&await shellSignature(root)!==bootShellSignature,packaged:app.isPackaged,appRoot:codeRoot,sourceRoot:root});return {enabled:!!saved.developer?.enabled,debug:debugMode,sourceRoot:runtime?.sourceRoot||codeRoot,refreshedAt:runtime?.refreshedAt||null,shellAction,restartRequired:shellAction==='restart',rebuildRequired:shellAction==='rebuild'};});
 ipcMain.handle('atlas:refresh',async event=>{const owner=trustedApp(event),s=await settingsStore.read();return refreshWhenIdle({enabled:s.developer?.enabled,isBusy:()=>windowSessions.get(owner)?.busy()||Promise.resolve(false),restart:()=>refreshGraph(owner)});});
 const handle=(name,fn)=>ipcMain.handle(name,async(event,...args)=>{
  const owner=trustedApp(event);if(event.senderFrame.url!==settingsUrl(owner))throw Error('Settings are available only in the Atlas setup window.');
  return fn(owner,...args);
 });
 handle('atlas:summary-maintenance',async(owner,input)=>{
  const runtime=windowSessions.get(owner);
  if(!runtime?.origin)throw Error('Open a graph before running maintenance.');
  const response=await fetch(runtime.origin+'/api/maintenance/short-summaries',{method:'POST',headers:{'X-Atlas-Session':runtime.token,'Content-Type':'application/json'},body:JSON.stringify(input),signal:AbortSignal.timeout(8000)});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Could not check short summaries.');
  return {...data,graph:runtime.name,provider:runtime.provider};
 });
 handle('atlas:intake-status',async()=>localIntake?localIntake.status():{enabled:false,apps:[],unavailable:true});
 handle('atlas:intake-configure',async(_window,enabled)=>localIntake.configure(enabled));
 handle('atlas:intake-rotate',async()=>localIntake.rotate());
 handle('atlas:settings',async(window)=>{const s=await settingsStore.public();let suggestedLibrary=null;if(!app.isPackaged){try{suggestedLibrary=JSON.parse(await readFile(join(here,'../.local/storage.json'),'utf8')).dataRoot;}catch{}}
  let codexBinary=s.codexBinary;for(const path of [join(homedir(),'.local/bin/codex'),'/opt/homebrew/bin/codex','/usr/local/bin/codex']){if(codexBinary)break;try{await access(path);codexBinary=path;}catch{}}
  return {...s,sidecarStatus:sidecars.status(s.provider),integrationStatuses:Object.fromEntries((s.plugins||[]).filter(p=>p.manifest.capture).map(p=>[p.id,sidecars.status(p.id)])),debugMode,application:{location:app.isPackaged?process.execPath.split('/Contents/MacOS/')[0]:codeRoot,executable:process.execPath,appRoot:codeRoot,activeSourceRoot:windowSessions.get(window)?.sourceRoot||codeRoot,packaged:app.isPackaged,profile:settingsStore.directory},appRunning:!!windowSessions.get(window)?.origin,providerDefinitions:providerDefinitions(s.plugins),codexBinary,suggestedLibrary,platform:process.platform,graphCatalog:s.library?await registeredGraphs(s.library,windowSessions.get(window)?.graphId||s.graphId):null};
 });
 handle('atlas:update-status',()=>updater.status());
 handle('atlas:update-check',()=>updater.check());
 handle('atlas:update-download',()=>updater.download());
 handle('atlas:update-install',()=>updater.install({prepare:(file,release)=>installer.prepare(file,release),restart:()=>requestQuit({install:true})}));
 handle('atlas:update-cancel',()=>{updater.cancel();return {ok:true};});
 handle('atlas:update-reveal',async()=>{const file=await updater.verifiedFile();shell.showItemInFolder(file);return {ok:true};});
 handle('atlas:update-notes',async()=>{const state=await updater.status();if(state.phase==='disabled'||!state.release)throw Error('No update selected.');await shell.openExternal(state.release.releaseURL);});
 handle('atlas:choose-source',async(window)=>{const d=await dialog.showOpenDialog(window,{title:'Choose trusted Atlas source code',properties:['openDirectory']});if(d.canceled)return null;const root=await inspectSourceFolder(d.filePaths[0]);const answer=await dialog.showMessageBox(window,{type:'question',message:'Run local Atlas code on refresh?',detail:'This folder’s backend runs with access to this app’s library and provider credentials. Choose only your trusted Atlas checkout.\n\n'+root,buttons:['Cancel','Use this source folder'],defaultId:0,cancelId:0});if(answer.response!==1)return null;approvedSources.add(root);return root;});
 handle('atlas:save-developer',async(_window,input)=>{const value=developerSettings(input);if(value.sourceRoot&&!approvedSources.has(value.sourceRoot))throw Error('Choose and approve the source folder first.');if(value.sourceRoot)await inspectSourceFolder(value.sourceRoot);const saved=await settingsStore.updateDeveloper(value);if(saved.enabled)updater.cancel();return saved;});
 handle('atlas:reveal-app',()=>shell.showItemInFolder(app.isPackaged?process.execPath.split('/Contents/MacOS/')[0]:codeRoot));
 const subscriptions=subscriptionProviders();
 handle('atlas:models',async(_window,input)=>{
  if(!input||typeof input.provider!=='string'||input.apiKey!==undefined&&typeof input.apiKey!=='string'||input.baseUrl!==undefined&&typeof input.baseUrl!=='string')throw Error('Invalid model catalog request.');
  const saved=await settingsStore.read(),secrets=await settingsStore.secrets();
  if(Object.hasOwn(subscriptions,input.provider)){
   const adapter=subscriptions[input.provider];
   const [models,ready]=await Promise.all([adapter.models(),adapter.available()]);
   return {models,source:'local',defaultModel:models[0]?.id||'',message:ready?'CLI account connected. Model access depends on your plan.':'Check the CLI installation and subscription sign-in in Terminal.'};
  }
  const apiKey=input.apiKey??secrets[input.provider+':apiKey']??'';
  const plugin=(saved.plugins||[]).find(p=>p.id===input.provider);
  if(plugin){try{const adapter=await loadPlugin(plugin);const config={provider:plugin.id,model:saved.profiles?.[plugin.id]?.model||'',apiKey,baseUrl:input.baseUrl||saved.fields?.[plugin.id]?.baseUrl||'',settings:saved.fields?.[plugin.id]||{},credentials:Object.fromEntries(Object.entries(secrets).filter(([k])=>k.startsWith(plugin.id+':')).map(([k,v])=>[k.slice(plugin.id.length+1),v]))};return {...modelChoices(plugin.id,await adapter.generation.models(config)),source:'plugin'};}catch{return {models:[],message:'Plugin catalog unavailable. Enter a custom model.'};}}
  return discoverModels({provider:input.provider,apiKey,baseUrl:input.baseUrl||''},{codexModels:codexModelCatalog()});
 });
 handle('atlas:return-to-app',async(window)=>{const runtime=windowSessions.get(window);if(runtime?.origin)await window.loadURL(runtime.origin+routeFor(window));});
 handle('atlas:move-graph-items',async(owner,input)=>{
  const saved=await settingsStore.read();
  if(!saved.library||starting||transferJobs)throw Error('Wait for the current library operation.');
  const move=args=>graphMove({location:saved.library,config:settingsStore.directory,input:args,projects:transferProjects,planProject:planProjectMove,planMemory:planMemoryMove});
  if(input.action!=='apply')return move(input);
  const plan=await move({...input,action:'preview'});
  if(plan.key!==input.key)throw Error('Preview this selection again.');
  const detail=plan.project?'Move “'+plan.project+'” with its working folder connection, sessions, saved conversation, memory and Dream settings. Its Context will be empty. Topics and artifacts stay in the original graph.':
   plan.nodes.length+' topics and '+plan.artifacts.length+' artifacts. '+(input.archive?'Selected branches will be archived and the indicated artifacts moved to Trash.':'Original items will stay in place.');
  const answer=await dialog.showMessageBox(owner,{type:'question',message:plan.source+' → '+plan.destination,detail:detail+' A backup will be saved first.',buttons:['Cancel',plan.project||input.archive?'Move':'Copy'],cancelId:0,defaultId:0});
  if(answer.response!==1)return null;
  if(await busy()||starting||(await settingsStore.read()).library?.path!==saved.library.path)throw Error('Wait for active tasks and imports to finish, then preview again.');
  starting=true;transferJobs++;
  const ids=new Set([input.source,input.destination]);
  const targets=[...windows].filter(w=>ids.has(windowSessions.get(w)?.graphId)).map(w=>({w,id:windowSessions.get(w).graphId,settings:w.webContents.getURL()===settingsUrl(w)}));
  try{
   for(const {w,settings} of targets)if(!settings)await loadSettings(w);
   for(const runtime of await pool.all())if(ids.has(runtime.graphId))await pool.remove(runtime.key);
   return await move(input);
  }finally{
   try{
    for(const {w,id,settings} of targets)if(!w.isDestroyed()){
     const runtime=await runtimeFor(id);windowSessions.set(w,runtime);lastRoutes.set(w,'/');
     if(!settings)await w.loadURL(runtime.origin+'/');
    }
   }finally{starting=false;transferJobs--;wakeScheduled();}
  }
 });
 handle('atlas:export-library',async(window,graphIds)=>{
  const saved=await settingsStore.read();if(!saved.library)throw Error('Open a library first.');
  if(await busy())throw Error('Wait for active agents and artifact processing before exporting.');
  const d=await dialog.showSaveDialog(window,{title:'Export selected graphs',defaultPath:'Atlas-'+new Date().toISOString().slice(0,10)+'.atlas-library',filters:[{name:'Atlas library',extensions:['atlas-library']}]});if(d.canceled)return null;
  if(await busy())throw Error('Wait for active work before exporting.');
  transferJobs++;try{return await exportLibrary({location:saved.library,graphIds,destination:d.filePath});}finally{transferJobs--;}
 });
 handle('atlas:import-library',async(window)=>{
  const picked=await dialog.showOpenDialog(window,{title:'Import an Atlas library archive',properties:['openFile'],filters:[{name:'Atlas library',extensions:['atlas-library']}]});if(picked.canceled)return null;
  const file=picked.filePaths[0],info=await inspectArchive(file),saved=await settingsStore.read();
  const answer=await dialog.showMessageBox(window,{type:'question',message:'How would you like to import these graphs?',detail:info.graphs.map(g=>g.name).join('\n'),buttons:['Cancel','Restore as new library…',...(saved.library?['Update current library…']:[])],defaultId:saved.library?2:1,cancelId:0});if(answer.response===0)return null;
  if(answer.response===2&&saved.library){
   const plan=await planGraphImport(saved.library,file);
   const approval=await dialog.showMessageBox(window,{type:'warning',message:'Apply this exported version to the current library?',detail:plan.graphs.map(g=>(g.action==='update'?'Update: ':'Add: ')+g.name).join('\n')+'\n\nMatching graphs are replaced by UUID, including their artifacts, discussions and layouts. Local edits are replaced, not merged. A recoverable backup is saved first. Other graphs stay unchanged.',buttons:['Cancel','Update graphs'],defaultId:0,cancelId:0});if(approval.response!==1)return null;
   if(await busy())throw Error('Wait for active agents, imports and library transfers before updating graphs.');
   starting=true;transferJobs++;
   const ids=new Set(plan.graphs.map(g=>g.id)),targets=[...windows].filter(w=>ids.has(windowSessions.get(w)?.graphId)).map(w=>({window:w,graphId:windowSessions.get(w).graphId,route:routeFor(w),settings:w.webContents.getURL()===settingsUrl(w)}));
   try{
    for(const target of targets)if(!target.settings){lastRoutes.set(target.window,target.route);await loadSettings(target.window);}
    for(const runtime of await pool.all())if(ids.has(runtime.graphId))await pool.remove(runtime.key);
    return {mode:'update',...await updateLibrary({location:saved.library,file,expectedFingerprint:plan.fingerprint})};
   }finally{
    try{for(const target of targets){if(target.window.isDestroyed())continue;const runtime=await runtimeFor(target.graphId);windowSessions.set(target.window,runtime);if(!target.settings)await target.window.loadURL(runtime.origin+target.route);}}finally{starting=false;transferJobs--;}
   }
  }
  const target=await dialog.showOpenDialog(window,{title:'Choose a parent folder for the restored library',properties:['openDirectory','createDirectory']});if(target.canceled)return null;
  transferJobs++;try{return {mode:'restore',...await importLibrary({file,parent:target.filePaths[0]})};}finally{transferJobs--;}
 });
 handle('atlas:export-plugin-kit',async(window)=>{const picked=await dialog.showOpenDialog(window,{title:'Export the Atlas integration developer kit',properties:['openDirectory','createDirectory']});if(picked.canceled)return;const target=join(picked.filePaths[0],'Atlas Integration Kit');await mkdir(target);await cp(join(here,'../examples/private-provider'),join(target,'llm-provider'),{recursive:true});await cp(join(here,'../examples/google-drive'),join(target,'google-drive'),{recursive:true});await cp(join(here,'../examples/inbox-integration'),join(target,'inbox'),{recursive:true});await cp(join(here,'../examples/INTEGRATION-KIT.md'),join(target,'README.md'));await shell.openPath(target);});
 handle('atlas:choose-library',async(window)=>{if(debugMode)throw Error('Debug windows use an isolated temporary library.');const d=await dialog.showOpenDialog(window,{title:'Choose Atlas Data folder (contains atlas.json)',properties:['openDirectory']});return d.canceled?null:await inspectLibrary({type:'folder',path:d.filePaths[0]});});
 handle('atlas:create-library',async(window,name)=>{if(debugMode)throw Error('Debug windows use an isolated temporary library.');const d=await dialog.showOpenDialog(window,{title:'Choose where to create Atlas Library',properties:['openDirectory','createDirectory']});return d.canceled?null:await createLibrary(d.filePaths[0],name);});
 handle('atlas:choose-codex',async(window)=>{const d=await dialog.showOpenDialog(window,{title:'Choose the Codex executable',properties:['openFile']});return d.canceled?null:d.filePaths[0];});
 handle('atlas:install-plugin',async(window)=>{const d=await dialog.showOpenDialog(window,{title:'Choose plugin.json or provider.json from a trusted plugin',properties:['openFile'],filters:[{name:'Provider manifest',extensions:['json']}]});if(d.canceled)return null;const p=await inspectPlugin(d.filePaths[0]);const result=await dialog.showMessageBox(window,{type:'question',message:'Install '+p.manifest.label+'?',detail:'This local plugin runs Node code with access to your account’s files and receives the credentials and data for its declared capabilities. Install only code you trust.'+(p.manifest.sidecar?' This plugin also declares a bridge script to launch automatically with the inherited environment'+(p.manifest.sidecar.tokenFile?' and a private token file to import into encrypted credentials':'')+'.':'')+'\n\n'+p.manifestFile,buttons:['Cancel','Trust this plugin'],defaultId:0,cancelId:0});if(result.response!==1)return null;approvedPlugins.set(p.manifestFile,p.digest);return {id:p.manifest.id,manifestFile:p.manifestFile,digest:p.digest,manifest:p.manifest};});
 handle('atlas:save-settings',async(window,input)=>{
  if(debugMode)throw Error('Debug windows do not save real library or provider credentials. Use the App tab for developer controls.');
  if(await busy())throw Error('Wait for active agents and artifact processing before changing settings.');
  const old=await settingsStore.read();const library=(await inspectLibrary(input.library)).location;
  // Only manifests independently inspected/confirmed above can be persisted.
  const plugins=input.plugins||old.plugins||[];for(const plugin of plugins){if(approvedPlugins.get(plugin.manifestFile)!==plugin.digest)throw Error('Install and approve this plugin first.');const inspected=await inspectPlugin(plugin.manifestFile);if(inspected.digest!==plugin.digest||plugin.id!==inspected.manifest.id)throw Error('Provider changed; install it again.');}
  const next=prepareProviderSettings({...input,library},old,await settingsStore.secrets(),plugins);
  if(old.projectLaunchers)next.projectLaunchers=old.projectLaunchers;
  const changedLibrary=old.library?.path!==next.library.path;
  let switchDreams;
  if(!changedLibrary&&old.provider!==next.provider){
   const plan=await scheduleSwitch(settingsStore.directory,await registeredGraphs(next.library),next.provider,next.model);
   if(plan.count){
    const answer=await dialog.showMessageBox(window,{type:'question',
     message:'Use '+next.provider+' for '+plan.count+' scheduled '+(plan.count===1?'Dream':'Dreams')+'?',
     detail:plan.graphs.join(', ')+'\n\nSwitching uses '+(next.model||'the provider default')+' and default effort'+(plan.changeDefaults?' and updates Atlas Dream defaults':'')+'. The new provider can receive chat, memories and previously authorized project files. Schedules and unread positions stay in place. Keeping current settings pauses mismatched Dreams.',
     buttons:['Switch scheduled Dreams','Keep Dream settings','Cancel'],defaultId:1,cancelId:2});
    if(answer.response===2)throw Error('Provider change canceled.');
    if(answer.response===0)switchDreams=plan.apply;
    if(await busy())throw Error('Wait for active tasks before changing providers.');
   }
  }
  const progress=stage=>{
   if(!window.isDestroyed()&&!window.webContents.isDestroyed())window.webContents.send('atlas:settings-progress',stage);
  };
  await settingsStore.save(next,input.secrets||{});
  await restartAll(changedLibrary,switchDreams,progress);
  return {ok:true};
 });
 Menu.setApplicationMenu(Menu.buildFromTemplate([
  ...(process.platform==='darwin'?[{label:'Atlas',submenu:[{role:'about'},{label:'Settings…',accelerator:'CmdOrCtrl+,',click:()=>openSettings()},{type:'separator'},{role:'quit'}]}]:[]),
  {label:'File',submenu:[{label:'New window',accelerator:'CmdOrCtrl+N',click:()=>void newWindow()},{label:'Settings…',accelerator:'CmdOrCtrl+,',click:()=>openSettings()},{label:'Open library folder',click:async()=>{const s=await settingsStore.read();if(s.library)await shell.openPath(s.library.path);}},{role:'close'}]},
  {label:'Edit',submenu:[{role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},
   {label:'Copy as Plain Text',accelerator:'CmdOrCtrl+Shift+C',click:()=>void copyPlainText(webContents.getFocusedWebContents()?.focusedFrame,clipboard).catch(()=>{})},
   {role:'paste'},{role:'pasteAndMatchStyle',accelerator:'CmdOrCtrl+Shift+V'},{role:'selectAll'}]},
  {label:'View',submenu:[{role:'reload'},{role:'togglefullscreen'},...(!app.isPackaged?[{role:'toggleDevTools'}]:[])]}
 ]));
 if(app.isPackaged&&!debugMode)app.setAsDefaultProtocolClient('atlas');

 app.on('activate',()=>{const owner=currentWindow();owner?.show();owner?.focus();});
 const saveRestartWindows=async()=>{const s=await settingsStore.read();await writeFile(join(settingsStore.directory,'restart-session.json'),JSON.stringify(restartSession(s.library?.path,[...windows].map(w=>({graphId:windowSessions.get(w)?.graphId,route:routeFor(w)})))),{mode:0o600});};
 const requestQuit=createQuitCoordinator({isBusy:busy,canInterrupt:()=>!starting&&!localIntake?.busy()&&!captureJobs&&!transferJobs,onBusy:async({restart,install,canInterrupt})=>{
  const rows=await pool.quitWork();
  if(transferJobs)rows.unshift({label:'Library transfer'});
  else if(starting)rows.unshift({label:'Opening or changing libraries'});
  if(localIntake?.busy()||captureJobs)rows.unshift({label:'Saving captures'});
  const action=install?'Install update':restart?'Restart':'Quit';const result=await dialog.showMessageBox(currentWindow(),{message:'Atlas is still working.',detail:quitDetail(rows,canInterrupt),buttons:['Keep running',action+' when finished',...(canInterrupt?['Stop work and '+action.toLowerCase()]:[])],defaultId:0,cancelId:0});return result.response===1?'wait':result.response===2?'stop':'cancel';},stop:async({interrupt=false}={})=>{closing=true;try{updater.cancel();await localIntake?.close();await stopCaptureBridge?.();await pool.close({interrupt});await sidecars.close();supervisor?.stop();}catch(error){closing=false;throw error;}},prepareInstall:saveRestartWindows,relaunch:async()=>{await saveRestartWindows();app.relaunch();},quit:({install}={})=>{quitting=true;if(install)installer.quitAndInstall();else app.quit();},onError:error=>dialog.showErrorBox('Atlas could not close cleanly',error.message)});
 const requestRestart=createRestartPrompt({allowBusy:true,isBusy:busy,notifyBusy:()=>dialog.showMessageBox(currentWindow(),{message:'Atlas is still working.',detail:'Wait for active work to finish, then try Restart again.',buttons:['OK']}),confirm:async()=>{const result=await dialog.showMessageBox(currentWindow(),{type:'question',message:'Restart Atlas to load app changes?',detail:'Atlas will reopen your graph windows at their current locations. If work is active, you can wait for it or stop it before restarting.',buttons:['Not now','Restart Atlas'],defaultId:1,cancelId:0});return result.response===1;},requestQuit});
 ipcMain.handle('atlas:request-restart',event=>{trustedApp(event);return requestRestart();});
 app.on('before-quit',event=>{if(quitting)return;event.preventDefault();void requestQuit();});
 // Start independent services before opening any graph. No renderer, graph
 // catalog or slow iCloud restore is a prerequisite for the next wake.
 health=runtimeHealth(settingsStore.directory);
 void health.save();
 supervisor=superviseGraphs({scan:scanScheduled,blocked:()=>starting||closing||quitting,interval:schedulePollMs});
 supervisor.start();
 powerMonitor.on('resume',wakeScheduled);
 powerMonitor.on('on-ac',wakeScheduled);
 void restoreWindows().catch(()=>console.error('Atlas could not restore its windows.'))
  .then(()=>showStoppedDreams(launchedAt)).catch(()=>console.warn('Dream reminders unavailable.'));
 void startIntake().catch(()=>console.error('Atlas could not start local intake.'));
 void startBrowserCapture().catch(()=>console.error('Atlas could not start browser capture.'));
 void updater.start().then(showUpdate).catch(()=>{});
}
async function restoreWindows(){
 const existing=await settingsStore.read();let resume=[];
 if(existing.library){try{const saved=JSON.parse(await readFile(join(settingsStore.directory,'restart-session.json'),'utf8')),catalog=await registeredGraphs(existing.library);resume=restoredWindows(saved,existing.library.path,catalog.graphs.map(g=>g.id));}catch{} }
 await unlink(join(settingsStore.directory,'restart-session.json')).catch(()=>{});
 if(!existing.library)return loadSettings(window);
 const targets=resume.length?resume:[{route:'/',graphId:existing.graphId}];
 await Promise.allSettled(targets.map((target,i)=>restoreWindow(i?createWindow():window,target,existing.library.path)));
}
async function showStoppedDreams(before){
 const saved=await settingsStore.read();
 if(!saved.library)return;
 const catalog=await registeredGraphs(saved.library);
 for(const {graph,id,notice} of await pendingDreams(settingsStore.directory,catalog,before)){
  if(closing||quitting||starting)return;
  let chosen=false;
  try{
   const runtime=await runtimeFor(graph,catalog.libraryId);
   const request=async values=>{
    if(runtime.graphId!==graph||!runtime.origin||closing||quitting)throw Error('Graph unavailable.');
    const res=await fetch(runtime.origin+'/api/projects/'+id+'/long-term',{method:'POST',redirect:'error',
     headers:{'X-Atlas-Session':runtime.token,'Content-Type':'application/json'},
     body:JSON.stringify({action:'dream-notice',notice,...values})});
    if(!res.ok)throw Error('Dream unavailable.');
    return res.json();
   };
   const info=await request({});
   if(!info.status||closing||quitting)continue;
   const {response}=await dialog.showMessageBox(currentWindow(),dreamQuestion(runtime.name,info));
   const choice=response===1?'dismiss':response===2?info.action:null;
   if(!choice)continue;
   chosen=true;
   const result=await request({choice,version:info.version});
   if(!result.dismissed&&!result.started)throw Error('Stale Dream.');
  }catch{
   if(chosen&&!closing&&!quitting)await dialog.showMessageBox(currentWindow(),{type:'warning',message:'Atlas could not confirm your choice.',detail:'Check Dream Flow for the current run and settings before trying again.'});
   else console.warn('Could not load a Dream reminder.');
  }
 }
}
async function startIntake(){
 localIntake=await startLocalIntake({directory:debugMode?join(app.getPath('userData'),'local-intake'):join(homedir(),'Library','Application Support','Atlas'),graphs:async()=>{const saved=await settingsStore.read();return intakeCatalog(saved.library,saved.graphId);},receive:async(graphId,item)=>{
  if(starting)throw Object.assign(Error('Atlas is changing libraries. Retry shortly.'),{status:503});captureJobs++;
  try{const runtime=await runtimeFor(graphId);const response=await fetch(runtime.origin+'/api/inbox/app-items',{method:'POST',headers:{'X-Atlas-Session':runtime.token,'Content-Type':'application/json'},body:JSON.stringify(item),signal:AbortSignal.timeout(55000)});const result=await response.json();if(!response.ok)throw Object.assign(Error(result.error||'Atlas could not save the export.'),{status:response.status});return result;}finally{captureJobs--;}
 }});
}
function showUpdate(state){if(state.phase==='available'&&Notification.isSupported()){const notice=new Notification({title:'Atlas update available',body:'Atlas '+state.release.version+' is available. Open Settings → App to download.'});notice.on('click',async()=>{await openSettings();const owner=currentWindow();await owner?.webContents.executeJavaScript("document.getElementById('app-tab')?.click()");});notice.show();}}
async function startBrowserCapture(){
 if(process.platform==='darwin'&&(app.isPackaged&&!debugMode||debugMode&&process.argv.includes('--atlas-capture-smoke'))){
  const socketPath=debugMode?join(app.getPath('userData'),'capture.sock'):await installCaptureHost({directory:app.getPath('userData'),home:homedir(),executable:process.execPath,hostScript:join(here,'capture-host.mjs'),bundle:process.execPath.split('/Contents/MacOS/')[0]});
  const handle=captureActions({confirmDuplicate:async()=>{const result=await dialog.showMessageBox({type:'warning',message:'This source is already saved.',buttons:['Open saved artifact','Cancel'],defaultId:0,cancelId:1});return result.response===0;},getRuntime:async id=>{if(starting)throw Error('Atlas is updating its library. Try capture again shortly.');const owner=BrowserWindow.getFocusedWindow();return runtimeFor(id||windowSessions.get(owner)?.graphId||(await settingsStore.read()).graphId);},openArtifact:async(runtime,id)=>{let owner=[...windows].find(w=>windowSessions.get(w)?.key===runtime.key);if(owner){
   // Do not reload the writing window or take focus away from the user.
   const writing=await owner.webContents.executeJavaScript(`!!document.querySelector('.artifact-writing[open],#node-notes:not([hidden]) textarea')`).catch(()=>true);
   if(writing){
    if(Notification.isSupported())new Notification({title:'Saved to Atlas',body:'Your editor is still open. Find the new item in Artifact Store.'}).show();
    return;
   }
  }else owner=createWindow();
  await startBackend('/artifact/'+id,owner,runtime.graphId);owner.show();owner.focus();}});
  stopCaptureBridge=await startCaptureBridge({socketPath,handle:async message=>{if(starting)throw Error('Atlas is changing graphs. Retry capture shortly.');captureJobs++;try{
   if(message.action==='capabilities'){
    const saved=await settingsStore.read();
    const preferred=windowSessions.get(BrowserWindow.getFocusedWindow())?.graphId||saved.graphId;
    const graphId=await captureDestination(await intakeCatalog(saved.library,preferred),options=>dialog.showMessageBox(options));
    return await handle({...message,graphId});
   }
   return await handle(message);
  }finally{captureJobs--;}}});
 }

}
function wakeScheduled(){return supervisor?.wake();}
async function scanScheduled(){
  const saved=await settingsStore.read();
  if(!saved.library)return;
  const catalog=await registeredGraphs(saved.library);
  const unavailable=id=>starting||closing||quitting||starts.blocked(catalog.libraryId+':'+id)||pool.has(catalog.libraryId+':'+id);
  const failures=await startScheduledGraphs(settingsStore.directory,catalog,id=>runtimeFor(id,catalog.libraryId),unavailable);
  if(failures)console.warn('Some scheduled graphs are unavailable. Check runtime health.');
  return failures;
}
async function busy(){return starting||localIntake?.busy()||captureJobs>0||transferJobs>0||await pool.busy();}
async function runtimeFor(graphId,libraryId,automatic=!!libraryId){
 const saved=await settingsStore.read(),catalog=await registeredGraphs(saved.library,graphId||saved.graphId),id=catalog.currentGraphId;
 if(closing||quitting||libraryId&&(starting||catalog.libraryId!==libraryId))throw Error('Library changed.');
 const key=catalog.libraryId+':'+id;
 return pool.get(key,async()=>{
  let report,stage;
  const valid=()=>!starting&&!closing&&!quitting;
  return starts.run(key,{automatic,valid,report:(state,code)=>{
   report(state,null,{code});
   if(state==='failed'&&!debugMode&&Notification.isSupported()){
    new Notification({title:'Atlas could not open '+catalog.graphs.find(g=>g.id===id).name,
     body:stage+' · '+code+'. Automatic opening paused. Check the library and open the graph again.'}).show();
   }
  },launch:async()=>{
  report=health.opening(key);stage='Desktop setup';
  const plan=runtimePlan({appRoot:codeRoot,developer:saved.developer,debug:debugMode});
  if(saved.developer?.enabled&&saved.developer.sourceRoot)await inspectSourceFolder(plan.sourceRoot);
  const prepareProvider=async (providerId,agent=false)=>{
   const current=await settingsStore.read();
   const plugin=(current.plugins||[]).find(p=>p.id===providerId);
   if(!plugin||!saved.plugins?.some(p=>p.id===providerId&&p.digest===plugin.digest)||
      !(agent?plugin.manifest.agent&&current.integrationEnabled?.[plugin.id]!==false:plugin.id===current.provider||plugin.manifest.capture&&current.integrationEnabled?.[plugin.id]!==false))throw Error('Provider is not enabled.');
   if(agent&&plugin.manifest.sidecar&&current.sidecarEnabled?.[plugin.id]===false)throw Error('Project agent bridge disabled.');
   if(plugin.manifest.sidecar){const inspected=await inspectPlugin(plugin.manifestFile);if(inspected.digest!==plugin.digest)throw Error('Provider files changed. Approve the plugin again.');await sidecars.ensure({...inspected,id:plugin.id,config:providerConfig({...current,provider:plugin.id},await settingsStore.secrets()),enabled:current.sidecarEnabled?.[plugin.id]!==false,saveCredential:(field,value)=>settingsStore.updateCredential(plugin.id,field,value)});}
   return providerConfig({...current,provider:providerId},await settingsStore.secrets());
  };
  const onPhase=phase=>{stage=phase;report(null,null,{phase});};
  const secrets=await settingsStore.secrets();
  onPhase('Backend and plugins');
  const runtime=await launchBackend({onPhase,onHealth:state=>report(null,state),settings:{...saved,graphId:id},secrets,configDirectory:settingsStore.directory,sourceRoot:plan.sourceRoot,debug:debugMode,key,prepareProvider});runtime.libraryId=catalog.libraryId;runtime.name=catalog.graphs.find(graph=>graph.id===id).name;runtime.provider=saved.provider;
  report('ready');
  runtime.closed.then(({expected})=>report(expected?'closed':'disconnected'));
  return runtime;
  }});
 });
}
const openingPage=(failure='')=>'data:text/html;charset=utf-8,'+encodeURIComponent(`<!doctype html>
<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Opening Atlas</title><style>
:root{color-scheme:light dark}body{margin:0;display:grid;place-items:center;height:100vh;font:16px/1.5 system-ui;background:light-dark(#f4f5f8,#101218);color:light-dark(#242834,#eceef4)}
main{max-width:30em;padding:32px}h1{font-size:24px}p{opacity:.85}small{color:light-dark(#276449,#9fd5bb)}
</style><main role="status"><small>Atlas</small><h1>${failure?'Graph unavailable':'Opening your graph…'}</h1>
<p>${failure?'Automatic opening paused ('+failure+'). Check that the library is available and no other copy of Atlas is using it. Open Settings with ⌘, to try again.':'Checking the library on this Mac. Other graphs can run while this one opens.'}</p></main>`);
const waitingPage=openingPage();
async function restoreWindow(owner,{graphId,route},path){
 const valid=()=>!owner.isDestroyed()&&!closing&&!quitting&&!windowSessions.has(owner)&&
  ['', 'about:blank',waitingPage].includes(owner.webContents.getURL());
 const showWait=async()=>{if(valid()&&owner.webContents.getURL()!==waitingPage)await owner.loadURL(waitingPage);};
 const slow=setTimeout(()=>void showWait().catch(()=>{}),4000);
 try{
  if(starting)throw Error('Library changing');
  const saved=await settingsStore.read();
  if(saved.library?.path!==path||!valid())return;
  const runtime=await runtimeFor(graphId,undefined,true);
  if(!valid()||runtime.libraryPath!==path)return;
  windowSessions.set(owner,runtime);lastRoutes.set(owner,route);
  try{await owner.loadURL(runtime.origin+route);}
  catch(error){
   if(windowSessions.get(owner)===runtime)windowSessions.delete(owner);
   throw error;
  }
 }catch(error){
  if(valid())await owner.loadURL(openingPage(failureCode(error)));
 }finally{clearTimeout(slow);}
}
function graphLost(runtime){
 if(closing||quitting)return;
 if(!starts.lost(runtime.key)){
  if(!debugMode&&Notification.isSupported())new Notification({title:runtime.name+' stopped twice',body:'Automatic recovery paused. Open this graph again after checking the library.'}).show();
  return;
 }
 if(starting)return;
 supervisor?.retrySoon();
 for(const owner of windows){
  if(windowSessions.get(owner)!==runtime||owner.isDestroyed())continue;
  const route=routeFor(owner);
  const valid=()=>!owner.isDestroyed()&&!closing&&!quitting&&windowSessions.get(owner)===runtime;
  void (async()=>{
   if(starting)throw Error('Library changing');
   const next=await runtimeFor(runtime.graphId,runtime.libraryId);
   if(!valid()||next.key!==runtime.key)return;
   if(owner.webContents.getURL()===settingsUrl(owner)){windowSessions.set(owner,next);return;}
   const choice=await dialog.showMessageBox(owner,{type:'warning',message:'Atlas reconnected to your graph.',
    detail:'Scheduled Dreams can run again. Reload to reconnect this window. Copy any unsaved text first.',
    buttons:['Keep window open','Reload'],defaultId:0,cancelId:0});
   if(valid()&&choice.response===1)await startBackend(route,owner,runtime.graphId);
  })().catch(()=>console.warn('Graph reconnect failed. Open the graph again to continue.'));
 }
}
async function startBackend(route='/',owner=currentWindow(),graphId){
 try{const runtime=await runtimeFor(graphId);windowSessions.set(owner,runtime);lastRoutes.set(owner,route);await owner.loadURL(runtime.origin+route);}catch(error){await loadSettings(owner);throw error;}
}
async function refreshGraph(owner){
 if(starting)throw Error('Atlas is already refreshing.');starting=true;
 try{const previous=windowSessions.get(owner);if(!previous)return startBackend('/',owner);
 const affected=[...windows].filter(w=>windowSessions.get(w)===previous),routes=new Map(affected.map(w=>[w,routeFor(w)]));
 await pool.remove(previous.key);const fresh=await runtimeFor(previous.graphId);fresh.refreshedAt=new Date().toISOString();for(const w of affected)await startBackend(routes.get(w),w,previous.graphId);
 }finally{starting=false;wakeScheduled();}
}
async function restartAll(changedLibrary,switchDreams,progress=()=>{}){
 starting=true;
 try{const saved=await settingsStore.read(),targets=[...windows].map(w=>({w,id:changedLibrary?saved.graphId:windowSessions.get(w)?.graphId,route:changedLibrary?'/':routeFor(w)}));
  progress('closing');
  await pool.close();await sidecars.close();
  try{if(switchDreams){progress('schedules');await switchDreams();}}
  catch{throw Error('The provider changed, but some scheduled Dreams could not switch. Check their Budget settings.');}
  finally{
   progress('opening');
   const results=await Promise.allSettled(targets.map(({w,id,route})=>startBackend(route,w,id)));
   const failure=results.find(result=>result.status==='rejected');
   if(failure)throw failure.reason;
  }
 }
 finally{starting=false;wakeScheduled();}
}

function updateWindowTitle(window,pageTitle=window.webContents.getTitle()){
 window.setTitle(windowTitle({url:window.webContents.getURL(),graph:windowSessions.get(window)?.name,pageTitle,debug:debugMode}));
}
function createWindow(){
 const window=new BrowserWindow({width:1440,height:950,minWidth:800,minHeight:600,title:debugMode?'Atlas Debug — temporary library':'Atlas',backgroundColor:nativeTheme.shouldUseDarkColors?'#101218':'#f4f5f8',webPreferences:{preload:join(here,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true}});
 window.webContents.on('page-title-updated',(event,title)=>{event.preventDefault();updateWindowTitle(window,title);});
 window.webContents.on('did-finish-load',()=>updateWindowTitle(window));
 window.webContents.setWindowOpenHandler(({url})=>{const origin=windowSessions.get(window)?.origin;if(/^https?:/.test(url)){if(origin&&new URL(url).origin===origin){if(focusStudyWindow({windows,sessions:windowSessions,pending:pendingStudyUrls,url,runtime:windowSessions.get(window)}))return {action:'deny'};const standalone=['/study.html','/dashboard.html'].includes(new URL(url).pathname);const child=standalone?createWindow():new BrowserWindow({parent:window,width:1000,height:800,webPreferences:{contextIsolation:true,nodeIntegration:false,sandbox:true}});if(!standalone){child.webContents.setWindowOpenHandler(()=>({action:'deny'}));child.webContents.on('will-navigate',(e,target)=>{if(new URL(target).origin!==origin){e.preventDefault();if(/^https?:/.test(target))shell.openExternal(target);}});}windowSessions.set(child,windowSessions.get(window));pendingStudyUrls.set(child,url);child.loadURL(url).catch(()=>{}).finally(()=>pendingStudyUrls.delete(child));}else shell.openExternal(url);}return {action:'deny'};});
 window.webContents.on('will-navigate',(event,url)=>{const origin=windowSessions.get(window)?.origin;if(url===settingsUrl(window)||origin&&new URL(url).origin===origin)return;event.preventDefault();if(/^https?:/.test(url))shell.openExternal(url);});
 window.webContents.on('will-attach-webview',event=>event.preventDefault());
 windows.add(window);
 window.on('closed',()=>windows.delete(window));
 window.on('close',event=>{if(!quitting&&windows.size===1){event.preventDefault();if(debugMode)app.quit();else window.hide();}});
 return window;
}
function routeFor(owner){const url=owner.webContents.getURL(),runtime=windowSessions.get(owner),origin=runtime?.origin||runtime?.lastOrigin;return origin&&url.startsWith(origin+'/')?url.slice(origin.length)||'/':lastRoutes.get(owner)||'/';}
async function loadSettings(owner){const saved=await settingsStore.read();const url=await settingsPage({appRoot:codeRoot,developer:saved.developer});settingsPages.set(owner,url);await owner.loadURL(url);}
async function openSettings(owner=currentWindow()){lastRoutes.set(owner,routeFor(owner));await loadSettings(owner);}
async function newWindow(owner=currentWindow()){if(starting)throw Error('Wait for Atlas to finish refreshing.');const next=createWindow(),runtime=windowSessions.get(owner);if(runtime){windowSessions.set(next,runtime);await next.loadURL(runtime.origin+routeFor(owner));}else await loadSettings(next);return {ok:true};}
function trustedApp(event){const owner=BrowserWindow.fromWebContents(event.sender),origin=owner&&windowSessions.get(owner)?.origin;if(!windows.has(owner)||event.senderFrame!==owner.webContents.mainFrame||!(event.senderFrame.url===settingsUrl(owner)||origin&&new URL(event.senderFrame.url).origin===origin))throw Error('Unavailable outside Atlas.');return owner;}

const changingGraphs=new WeakSet();
async function changeGraph(owner,id,name){
 if(changingGraphs.has(owner)||starting)throw Error('Atlas is already switching graphs.');changingGraphs.add(owner);
 try{
  const saved=await settingsStore.read(),previous=windowSessions.get(owner),catalog=await listGraphs(saved.library,previous?.graphId||saved.graphId);
  if(name!==undefined)id=(await addGraph(saved.library,name)).id;
  else if(!catalog.graphs.some(graph=>graph.id===id))throw Error('Graph not found.');
  if(id===catalog.currentGraphId)return {ok:true};
  const next=await runtimeFor(id); // Fail without navigating or stopping the previous graph.
  await settingsStore.updateGraph(saved.library.path,id);windowSessions.set(owner,next);lastRoutes.set(owner,'/');await owner.loadURL(next.origin+'/');
  return {ok:true};
 }finally{changingGraphs.delete(owner);}
}

async function deleteCurrentGraph(owner){
 if(await busy())throw Error('Wait for active agents, captures and library operations before deleting a graph.');
 const saved=await settingsStore.read(),runtime=windowSessions.get(owner);
 if(!runtime)throw Error('Open the graph before deleting it.');
 const catalog=await listGraphs(saved.library,runtime.graphId),graph=catalog.graphs.find(g=>g.id===runtime.graphId);
 const {atlasPaths}=await import('../lib/storage-paths.mjs');
 const paths=await atlasPaths('',{config:{dataRoot:saved.library.path},graphId:graph.id});
 try{const state=JSON.parse(await readFile(paths.workspace,'utf8'));if(state.value?.['atlas:graph-read-only']==='true')throw Error('Unlock this graph before deleting it.');}catch(error){if(error.code!=='ENOENT')throw error;}
 const answer=await dialog.showMessageBox(owner,{type:'warning',message:'Delete “'+graph.name+'” and all its data?',detail:'This permanently removes its topics, artifacts and saved files, discussions, journals, Understanding revisions, Studies, layouts and Inbox receipts. This cannot be undone. Existing exported backups and custom external inbox folders are not removed.'+(catalog.graphs.length===1?'\n\nThis is your last graph. A new empty graph will be opened.':''),buttons:['Cancel','Delete graph and data'],defaultId:0,cancelId:0,noLink:true});
 if(answer.response!==1)return {cancelled:true};
 if(await busy()||windowSessions.get(owner)!==runtime||changingGraphs.has(owner))throw Error('Atlas is busy or the selected graph changed. Please retry.');
 starting=true;transferJobs++;
 const targets=[...windows].filter(w=>windowSessions.get(w)===runtime);let deleted=false,nextId;
 try{
  nextId=catalog.graphs.find(g=>g.id!==graph.id)?.id||(await addGraph(saved.library,'New graph')).id;
  for(const w of targets)if(!w.isDestroyed()){lastRoutes.set(w,'/');await loadSettings(w);}
  await pool.remove(runtime.key);
  const result=await deleteGraph(saved.library,graph.id);deleted=true;
  await settingsStore.updateGraph(saved.library.path,nextId);
  if(result.cleanupPending.length)await dialog.showMessageBox(owner,{type:'warning',message:'Graph removed; some files could not be deleted.',detail:result.cleanupPending.join('\n'),buttons:['OK']});
  return {ok:true};
 }finally{
  try{const next=await runtimeFor(deleted?nextId:graph.id);for(const w of targets)if(!w.isDestroyed()){windowSessions.set(w,next);await w.loadURL(next.origin+'/');}}finally{starting=false;transferJobs--;}
 }
}
