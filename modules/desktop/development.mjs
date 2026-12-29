import {readFile,realpath,access} from 'node:fs/promises';
import {join,isAbsolute,resolve} from 'node:path';
export function developerSettings(value={}){
 if(typeof value.enabled!=='boolean'||typeof(value.sourceRoot??'')!=='string')throw Error('Invalid developer settings.');
 const sourceRoot=(value.sourceRoot||'').trim();if(sourceRoot&&!isAbsolute(sourceRoot))throw Error('Choose an absolute source folder.');
 return {enabled:value.enabled,sourceRoot};
}
export async function inspectSourceFolder(path){
 if(!isAbsolute(path))throw Error('Choose an absolute source folder.');
 const root=await realpath(path),pkg=JSON.parse(await readFile(join(root,'package.json'),'utf8'));
 if(pkg.name!=='frontier-atlas')throw Error('Choose the Atlas source folder containing package.json.');
 for(const file of ['desktop/backend.mjs','server.mjs','dist/index.html'])await access(join(root,file));
 return root;
}
export function runtimePlan({appRoot,developer,debug=false}){
 return {sourceRoot:developer?.enabled&&developer.sourceRoot?developer.sourceRoot:appRoot,port:0,allowModels:!debug};
}
export async function refreshWhenIdle({enabled,isBusy,restart}){
 if(!enabled)throw Error('Enable developer mode in Settings first.');
 if(await isBusy())throw Error('Wait for active agents and artifact processing before refreshing.');
 return restart();
}

export const shellFiles=['modules/provider-plugins/agent.mjs','modules/provider-plugins/capture.mjs','modules/provider-plugins/registry.mjs','modules/provider-plugins/sidecar.mjs','modules/desktop/settings.mjs','modules/desktop/providers.mjs','modules/desktop-updates/updater.mjs','desktop/main.mjs','modules/desktop/capture-destination.mjs','modules/desktop/plain-text.mjs','modules/memory/scheduled-graphs.mjs','modules/memory/triggers.mjs','modules/memory/transfer.mjs','modules/projects/transfer.mjs','modules/library/graph-move.mjs','modules/library/move-files.mjs','modules/library/transfer.mjs','modules/library/update.mjs','desktop/preload.cjs','desktop/backend-host.mjs','desktop/capture-host.mjs','modules/desktop/capture-bridge.mjs','modules/desktop/capture-actions.mjs','modules/desktop/capture-protocol.mjs','modules/desktop/capture-identity.mjs','modules/desktop/session-pool.mjs','modules/desktop/recovery.mjs','modules/desktop/runtime-health.mjs','modules/desktop/quit.mjs','modules/desktop/restart.mjs','modules/desktop/development.mjs'];
// Build-time and runtime use the same list; renderer/backend files are refreshable.
export async function shellSignature(root){
 const {createHash}=await import('node:crypto');const hash=createHash('sha256');
 for(const file of shellFiles){hash.update(file);hash.update(await readFile(join(root,file)));}
 return hash.digest('hex');
}

// Restart only helps when this process actually launches the modified shell source.
export function shellUpdateAction({changed,packaged,appRoot,sourceRoot}){
 if(!changed)return 'none';
 return !packaged&&resolve(appRoot)===resolve(sourceRoot)?'restart':'rebuild';
}
export async function settingsPage({appRoot,developer}){
 const {pathToFileURL}=await import('node:url');
 const {sourceRoot}=runtimePlan({appRoot,developer});
 if(sourceRoot!==appRoot)await inspectSourceFolder(sourceRoot);
 const path=join(sourceRoot,'desktop/ui/index.html');await access(path);
 return pathToFileURL(path).href;
}
