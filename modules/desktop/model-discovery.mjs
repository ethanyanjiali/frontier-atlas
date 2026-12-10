// Provider catalog reads only; never generates text or returns credentials.
export const recommendedModels={
 codex:['codex-default'],openai:['gpt-6.2-sol','gpt-6-luna'],muse:['muse-spark-1.3','muse-ember-1.0'],claude:['claude-sonnet-5-5','claude-haiku-5-5'],gemini:['gemini-4-neon','gemini-4-hydrogen'],openrouter:[]
};
const endpoints={openai:'https://api.openai.com/v1',muse:'https://api.meta.ai/v1',claude:'https://api.anthropic.com/v1',gemini:'https://generativelanguage.googleapis.com/v1beta',openrouter:'https://openrouter.ai/api/v1'};
export function modelChoices(provider,models){
 const clean=[...new Map(models.filter(m=>typeof m.id==='string'&&m.id.length<=180).map(m=>[m.id,{id:m.id,label:typeof m.label==='string'?m.label:m.id}])).values()];
 const recommendations=recommendedModels[provider]||[],pick=id=>clean.find(m=>m.id===id)?.id;
 const main=pick(recommendations[0])||clean.find(m=>/sonnet|spark|neon|gpt.*sol/i.test(m.id))?.id||clean[0]?.id||'';
 const economy=pick(recommendations[1])||clean.find(m=>/haiku|ember|hydrogen|luna|mini|flash/i.test(m.id))?.id||main;
 return {models:clean,defaultModel:main,economyModel:economy};
}
export async function discoverModels({provider,apiKey='',baseUrl=''}, {fetcher=fetch,codexModels=async()=>[]}={}){
 const fallback=()=>({...modelChoices(provider,(recommendedModels[provider]||[]).map(id=>({id,label:id==='codex-default'?'Codex default':id}))),source:'suggested'});
 if(provider==='codex'){const models=await codexModels();return models.length?{...modelChoices(provider,models),source:'local'}:fallback();}
 if(!endpoints[provider])return {...fallback(),message:'Use a model provided by your plugin, or enter a custom model.'};
 if(!apiKey&&provider!=='openrouter')return {...fallback(),message:'Suggested models. Enter your API key to load models available to your account.'};
 const url=new URL((baseUrl||endpoints[provider]).replace(/\/$/,'')+'/models');
 if(url.username||url.password||url.search||url.hash||url.protocol!=='https:'&&!(url.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(url.hostname)))throw Error('Use an HTTPS or local endpoint without URL credentials.');
 const headers=provider==='claude'?{'x-api-key':apiKey,'anthropic-version':'2023-06-01'}:provider==='gemini'?{'x-goog-api-key':apiKey}:apiKey?{Authorization:'Bearer '+apiKey}:{};
 let models=[];
 try{for(let page=0;page<10;page++){
  const response=await fetcher(url,{headers,redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error();const data=await response.json();const rows=data.data||data.models||[];
  if(!Array.isArray(rows))throw Error();
  models.push(...rows.filter(m=>{
   const id=m.id||m.name||'';
   if(provider==='gemini')return m.supportedGenerationMethods?.includes('generateContent')&&!/image|audio|live|tts|embedding/i.test(id);
   if(provider==='muse')return /^muse-(spark|wonder|ember)-/.test(id)&&!id.includes('contributor');
   if(provider==='openai')return /^(gpt-|o[134])/.test(id)&&!/audio|image|realtime|transcribe|tts|search|moderation|embedding/i.test(id);
   if(provider==='openrouter')return m.architecture?.output_modalities?.includes('text')&&m.supported_parameters?.some(p=>['structured_outputs','response_format'].includes(p));
   return true;
  }).map(m=>({id:(m.id||m.name).replace(/^models\//,''),label:m.display_name||m.displayName||m.name||m.id})));
  if(provider==='gemini'&&data.nextPageToken)url.searchParams.set('pageToken',data.nextPageToken);
  else if(provider==='claude'&&data.has_more&&data.last_id)url.searchParams.set('after_id',data.last_id);
  else break;
 }
 if(!models.length)throw Error();return {...modelChoices(provider,models),source:'live',message:'Models loaded from the provider. Feature support can vary by model.'};
 }catch{return {...fallback(),message:'Could not load the provider catalog. Check credentials or endpoint; suggested and custom models remain available.'};}
}
