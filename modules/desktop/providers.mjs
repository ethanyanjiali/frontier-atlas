const apiFields=(label,endpoint)=>[{key:'apiKey',label,type:'secret',required:true},{key:'baseUrl',label:'API endpoint (optional override)',type:'text',placeholder:endpoint}];
export const builtinProviders=[
 {id:'codex',label:'Codex · ChatGPT sign-in',description:'Uses the Codex executable and its existing sign-in on this computer. No API key is copied.',fields:[{key:'codexBinary',label:'Codex executable',type:'text',placeholder:'codex'}]},
 ...[['claude-code','Claude Code','claude','sonnet'],['antigravity','Antigravity','agy',''],['grok-build','Grok Build','grok','']].map(([id,name,command,defaultModel])=>({
  id,label:name+' · Subscription',subscription:true,defaultModel,fields:[],
  description:'Sign in with '+command+' in Terminal. Uses your CLI account and its usage limits. Text only, without native web search. The CLI may retain conversation history.'
 })),
 {id:'openrouter',label:'OpenRouter',description:'One API credential for models from different vendors. Enter a model ID from OpenRouter; structured outputs must be supported. Web research can incur search charges.',fields:apiFields('OpenRouter API key','https://openrouter.ai/api/v1'),modelPlaceholder:'provider/model-id'},
 {id:'muse',label:'Muse · Muse API',description:'Direct Muse API access. Standard models; no Contributor variant is selected automatically.',fields:apiFields('Muse API key','https://api.meta.ai/v1'),defaultModel:'muse-spark-1.3',defaultEconomyModel:'muse-ember-1.0'},
 {id:'claude',label:'Claude · Anthropic API',description:'Direct Anthropic API access. Use a model supporting structured outputs and web search. Separate from a Claude app subscription.',fields:apiFields('Anthropic API key','https://api.anthropic.com/v1'),modelPlaceholder:'Claude model ID'},
 {id:'gemini',label:'Gemini · Google API',description:'Direct Gemini API access. Use a model supporting structured outputs and Google Search grounding.',fields:apiFields('Gemini API key','https://generativelanguage.googleapis.com/v1beta'),modelPlaceholder:'Gemini model ID'},
 {id:'openai',label:'OpenAI API',description:'API billing is separate from ChatGPT/Codex sign-in.',fields:apiFields('OpenAI API key','https://api.openai.com/v1'),modelPlaceholder:'OpenAI model ID'}
];
export function providerDefinitions(plugins=[]){return [...builtinProviders,...plugins.filter(p=>p.manifest.kind!=='integration'&&p.manifest.capabilities.models!==false).map(p=>({id:p.id,label:p.manifest.label,fields:p.manifest.fields,sidecar:p.manifest.sidecar,description:p.manifest.capabilities.webSearch?'Trusted local plugin with web research.':'Trusted local plugin; live web research is unavailable.'}))];}
export function prepareProviderSettings(input,old,secrets,plugins){
 const definitions=providerDefinitions(plugins),allDefinitions=[...definitions,...plugins.filter(p=>(p.manifest.kind==='integration'||p.manifest.capabilities.models===false)).map(p=>({id:p.id,...p.manifest}))],definition=definitions.find(d=>d.id===input.provider);if(!definition)throw Error('Choose an installed provider.');
 const changes=input.secrets||{};if(!changes||Array.isArray(changes)||typeof changes!=='object')throw Error('Invalid credentials.');
 for(const [key,value] of Object.entries(changes)){if(!/^[-a-z0-9]{2,64}:\w{1,60}$/.test(key)||typeof value!=='string'||value.length>32768||!allDefinitions.some(d=>key.startsWith(d.id+':'))&&!['capture:xToken','capture:githubToken','capture:slackToken','capture:transcriptionToken','capture:embeddingToken'].includes(key))throw Error('Invalid credential field.');}
 const merged={...secrets,...changes};for(const field of definition.fields.filter(f=>f.type==='secret'&&f.required))if(!merged[definition.id+':'+field.key]&&!(definition.sidecar?.credentialField===field.key&&definition.sidecar?.tokenFile))throw Error('Enter '+field.label+'.');
 const fields={};for(const d of allDefinitions){fields[d.id]={};for(const f of d.fields.filter(f=>f.type==='text')){const value=input.fields?.[d.id]?.[f.key]??old.fields?.[d.id]?.[f.key]??'';if(typeof value!=='string'||value.length>4096)throw Error('Invalid provider setting.');fields[d.id][f.key]=value.trim();}}
 const baseUrl=fields[definition.id].baseUrl||'';if(baseUrl){const url=new URL(baseUrl);if(url.username||url.password||url.search||url.hash||url.protocol!=='https:'&&!(url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname)))throw Error('Use HTTPS or a local HTTP endpoint without credentials in the URL.');}
 const model=String(input.model||'').trim(),economyModel=String(input.economyModel||'').trim();if(model.length>180||economyModel.length>180||definition.id!=='codex'&&!model)throw Error('Enter the provider model ID.');
 const profiles={...old.profiles,[definition.id]:{model,economyModel}};
 const sidecarEnabled={...old.sidecarEnabled};for(const p of plugins)if(p.manifest.sidecar){const value=input.sidecarEnabled?.[p.id]??sidecarEnabled[p.id]??true;if(typeof value!=='boolean')throw Error('Invalid bridge launch setting.');sidecarEnabled[p.id]=value;}
 const autoRecover=input.autoRecover??old.autoRecover??true;
 if(typeof autoRecover!=='boolean')throw Error('Invalid automatic capture recovery setting.');
 const autoFetchXThreads=input.autoFetchXThreads??old.autoFetchXThreads??false;
 if(typeof autoFetchXThreads!=='boolean')throw Error('Invalid automatic X thread setting.');
 const calibreEnabled=input.calibreEnabled??old.calibreEnabled??true;if(typeof calibreEnabled!=='boolean')throw Error('Invalid Calibre enabled setting.');
 const memoryEmbedding=input.memoryEmbedding??old.memoryEmbedding??'local';
 if(!['keywords','local','openai'].includes(memoryEmbedding))throw Error('Choose a memory search method.');
 if(memoryEmbedding==='openai'&&!merged['capture:embeddingToken']?.trim())throw Error('Enter an OpenAI API key for memory search or choose local search.');
 const codevizEnabled=input.codevizEnabled??old.codevizEnabled??true;if(typeof codevizEnabled!=='boolean')throw Error('Invalid Codeviz enabled setting.');
 const integrationEnabled={};for(const p of plugins.filter(p=>p.manifest.capture||p.manifest.agent)){const value=input.integrationEnabled?.[p.id]??old.integrationEnabled?.[p.id]??true;if(typeof value!=='boolean')throw Error('Invalid integration enabled setting.');integrationEnabled[p.id]=value;}
 return {schema:1,memoryEmbedding,autoRecover,autoFetchXThreads,calibreEnabled,codevizEnabled,integrationEnabled,sidecarEnabled,graphId:input.library?.path===old.library?.path?old.graphId:undefined,developer:old.developer||{enabled:false,sourceRoot:''},library:input.library,provider:definition.id,model,economyModel,profiles,fields,plugins,baseUrl,codexBinary:fields.codex?.codexBinary||input.codexBinary||old.codexBinary||''};
}
