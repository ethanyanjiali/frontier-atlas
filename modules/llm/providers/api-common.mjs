// Transport primitives only. No feature prompts, stores or provider fallback.
export function configuredModels(config){return [...new Set([config.model,config.economyModel].filter(Boolean))].map(id=>({id,label:id,efforts:['default'],...(id===config.economyModel?{costTier:'economy'}:{})}));}
export function endpoint(config,fallback){const value=(config.baseUrl||fallback).replace(/\/$/,'');const u=new URL(value);if(u.username||u.password||u.search||u.hash||u.protocol!=='https:'&&!(u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)))throw Error('Invalid provider endpoint. Use HTTPS or a local HTTP endpoint.');return value;}
// Only inspect provider diagnostics. Never expose or interpolate their text.
export function checkContextLimit(diagnostic,status){
 if(status===413||/context_length_exceeded|prompt (?:is )?too long|maximum context length|exceeds? (?:the )?(?:maximum )?(?:context window|context length|input token limit)|input token count.{0,60}exceeds|request_too_large/i.test(diagnostic||'')){
  throw Object.assign(Error('The request exceeds the model context.'),{code:'context-length',status});
 }
}
export async function jsonRequest(fetcher,url,headers,body,signal){let response;try{response=await fetcher(url,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body),signal:signal?AbortSignal.any([signal,AbortSignal.timeout(180000)]):AbortSignal.timeout(180000)});}catch{throw Object.assign(Error('Model provider could not be reached.'),{code:'provider-unavailable'});}if(!response.ok&&[400,413,422].includes(response.status)){
 let body;
 try{body=await response.json();}catch{/* Some proxies send plain HTTP errors. */}
 checkContextLimit([body?.error?.code,body?.error?.type,body?.error?.message].join(' '),response.status);
}
if(!response.ok)throw Object.assign(Error(`Model request failed (HTTP ${response.status}).`),{code:response.status===401||response.status===403?'provider-authentication':'provider-unavailable',status:response.status});try{return await response.json();}catch{throw Error('Model provider returned an invalid response.');}}
export function imageData(url){const match=/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/.exec(url);if(!match)throw Object.assign(Error('Provider images must be supported base64 data URLs.'),{code:'unsupported-input'});return {mimeType:match[1],data:match[2]};}
export function sources(items){const unique=new Map();for(const item of items||[]){try{const u=new URL(item.url);if(!['https:','http:'].includes(u.protocol)||u.username||u.password)continue;unique.set(u.href,{url:u.href,title:String(item.title||u.hostname).slice(0,500)});}catch{}}return [...unique.values()];}
export function result(text,config,provider,usage){if(typeof text!=='string'||!text.trim())throw Object.assign(Error('Model provider returned no answer.'),{code:'empty-response'});return {text:text.trim(),model:config.model,provider,reasoningEffort:'default',usage:usage||null};}
