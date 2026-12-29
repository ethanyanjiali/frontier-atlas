import {subscriptionProviders} from '../modules/llm/providers/subscription.mjs';
import {deferProvider} from '../modules/desktop/provider-readiness.mjs';
import {museProvider} from '../modules/llm/providers/muse.mjs';
import {claudeProvider} from '../modules/llm/providers/claude.mjs';
import {geminiProvider} from '../modules/llm/providers/gemini.mjs';
import {openrouterProvider} from '../modules/llm/providers/openrouter.mjs';
import {apiConversationProvider} from '../modules/conversation-runtime/api-providers.mjs';
import {startAtlas} from '../server.mjs';
import {providerConfig} from '../modules/desktop/settings.mjs';
import {loadPlugin} from '../modules/provider-plugins/registry.mjs';
import {openaiProvider} from '../modules/llm/providers/openai.mjs';
import {codexProvider} from '../modules/llm/providers/codex.mjs';
import {openaiConversationProvider} from '../modules/conversation-runtime/openai.mjs';
import {codexConversationProvider} from '../modules/conversation-runtime/codex.mjs';
let instance,providerReadiness=false;
const providerRequests=new Map();let requestSequence=0;
function prepareProvider(providerId,agent=false){return new Promise((resolve,reject)=>{const requestId=++requestSequence;providerRequests.set(requestId,{resolve,reject});process.parentPort.postMessage({type:'prepare-provider',providerId,agent,requestId});});}
function readyPlugin(plugin){if(!providerReadiness)return plugin;const prepare=()=>prepareProvider(plugin.id);return {...plugin,generation:deferProvider(plugin.generation,prepare),conversation:deferProvider(plugin.conversation,prepare),capture:deferProvider(plugin.capture,prepare)};}

process.parentPort.on('message',async({data})=>{
 try{
  if(data.type==='provider-ready'){const pending=providerRequests.get(data.requestId);providerRequests.delete(data.requestId);if(data.error)pending?.reject(Object.assign(Error(data.error),{code:'PROVIDER_BRIDGE_UNAVAILABLE'}));else pending?.resolve(data.config);return;}
  if(data.type==='start'){
   const {settings,secrets,configDirectory,token,port=0,debug=false}=data;providerReadiness=data.providerReadiness===true;
   const generation={...subscriptionProviders(),muse:museProvider(),claude:claudeProvider(),gemini:geminiProvider(),openrouter:openrouterProvider(),openai:openaiProvider(),codex:codexProvider()},conversation={...subscriptionProviders(),muse:apiConversationProvider('muse'),claude:apiConversationProvider('claude'),gemini:apiConversationProvider('gemini'),openrouter:apiConversationProvider('openrouter'),openai:openaiConversationProvider(),codex:codexConversationProvider()};
   if(!debug&&!generation[settings.provider]){const approved=settings.plugins.find(p=>p.id===settings.provider);if(!approved)throw Error('Selected provider plugin is not installed.');const plugin=readyPlugin(await loadPlugin(approved));generation[plugin.id]={...plugin.generation,...(settings.integrationEnabled?.[plugin.id]===false?{capture:null}:{})};conversation[plugin.id]=plugin.conversation;}
   const sourceIntegrations=[];if(!debug)for(const approved of settings.plugins||[]){if(!approved.manifest.capture||settings.integrationEnabled?.[approved.id]===false)continue;let capture;try{capture=readyPlugin(await loadPlugin(approved)).capture;}catch{capture={supports:url=>{try{return approved.manifest.capture.hosts.includes(new URL(url).hostname);}catch{return false;}},fetch:async()=>{throw Object.assign(Error('Source integration unavailable. Reinstall or disable it in Settings.'),{code:'SOURCE_INTEGRATION_UNAVAILABLE'});}};}sourceIntegrations.push({id:approved.id,capture,config:providerConfig({...settings,provider:approved.id},secrets)});}
   const agentClients=debug?[]:[...(settings.projectLaunchers||[])];if(!debug)for(const approved of settings.plugins||[]){if(!approved.manifest.agent||settings.integrationEnabled?.[approved.id]===false)continue;try{const plugin=await loadPlugin(approved);if(plugin.agent){
     const config=providerConfig({...settings,provider:approved.id},secrets);
     agentClients.push({...plugin.agent,prepare:providerReadiness?()=>prepareProvider(approved.id,true):undefined,config:{settings:config.settings,credentials:config.credentials}});
    }}catch{/* Unavailable launchers cannot replace an installed client or stop graph startup. */}}
   instance=await startAtlas({onStartupPhase:phase=>process.parentPort.postMessage({type:'startup-phase',phase}),onDreamHealth:state=>process.parentPort.postMessage({type:'dream-health',state}),memorySearch:debug?{mode:'keywords'}:{mode:settings.memoryEmbedding,key:secrets['capture:embeddingToken']},sourceIntegrations,agentClients,port,graphId:settings.graphId,configDirectory,accessToken:token,readConfig:async()=>debug?{provider:'debug-disabled',model:''}:providerConfig(settings,secrets),readTranscriptionKey:async()=>debug?'':secrets['capture:transcriptionToken']||'',readXToken:async()=>debug?'':secrets['capture:xToken']||'',readSourceTokens:async()=>debug?{}:{github:secrets['capture:githubToken']||'',slack:secrets['capture:slackToken']||''},generationProviders:debug?{}:generation,conversationProviders:debug?{}:conversation});
   process.parentPort.postMessage({type:'ready',url:instance.url});
  }else if(data.type==='busy')process.parentPort.postMessage({type:'busy',requestId:data.requestId,busy:data.agentsOnly?!!instance?.agentActive?.():await instance?.busy(data.describe===true)});
  else if(data.type==='stop'){if(data.interrupt)instance?.interrupt();await instance?.close();process.exit(0);}
 }catch(error){process.parentPort.postMessage({type:'error',code:error instanceof SyntaxError?'INVALID_DATA':error.code,message:error.code==='EADDRINUSE'?'Could not allocate a local backend port. Try opening Atlas again.':String(error.message).slice(0,300)});}
});
