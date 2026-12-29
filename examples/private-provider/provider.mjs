// Runnable OpenAI-Responses-compatible example. Replace only the transport for private APIs.
// host.fetch is a test injection; Atlas passes {apiVersion:1}, so production uses native fetch.
export function createProvider(host){
 if(host.apiVersion!==1)throw Error('Unsupported Atlas provider API');
 const fetcher=host.fetch||globalThis.fetch;
 const models=config=>[...new Set([config.model,config.economyModel].filter(Boolean))].map(id=>({id,label:id,efforts:['default']}));
 const available=config=>Boolean(config.settings.endpoint&&config.credentials.token);
 const adapter=role=>({models,available,defaultEffort:'default',async generateText(config,request){
  const base=new URL(config.settings.endpoint);if(base.username||base.password||base.search||base.hash||base.protocol!=='https:'&&!(base.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(base.hostname)))throw Error('Invalid endpoint');
  const deadline=AbortSignal.timeout(180000),signal=request.signal?AbortSignal.any([request.signal,deadline]):deadline;
  let response;try{signal.throwIfAborted();response=await fetcher(base.href.replace(/\/$/,'')+'/responses',{method:'POST',headers:{Authorization:'Bearer '+config.credentials.token,'Content-Type':'application/json'},signal,body:JSON.stringify({model:config.model,store:false,...(role==='conversation'&&request.agentPolicy?.webSearch?{tools:[{type:'web_search'}],include:['web_search_call.action.sources']}:{}),instructions:request.instructions,input:[{role:'user',content:[{type:'input_text',text:request.input},...(request.images||[]).map(image_url=>({type:'input_image',image_url}))]}],max_output_tokens:request.maxOutputTokens||700,...(request.jsonSchema?{text:{format:{type:'json_schema',name:'atlas_result',strict:true,schema:request.jsonSchema}}}:{})})});signal.throwIfAborted();}catch{throw Error('Private provider unavailable');}
  if(!response.ok){
   let tooLarge=response.status===413;
   if(response.status===400)try{tooLarge=(await response.json())?.error?.code==='context_length_exceeded';}catch{}
   if(tooLarge&&!signal.aborted)throw Object.assign(Error('Input exceeds context window'),{code:'context-length'});
   throw Error('Private provider request failed');
  }
  let data;try{data=await response.json();signal.throwIfAborted();}catch{throw Error('Private provider response unavailable');}
  if(data?.status==='incomplete'&&data.incomplete_details?.reason==='max_output_tokens')throw Object.assign(Error('Output truncated'),{code:'output-limit'});
  if(data?.status==='incomplete'||data?.status==='failed')throw Error('Private provider response incomplete');
  const text=(data.output||[]).flatMap(x=>x.content||[]).filter(x=>x.type==='output_text').map(x=>x.text).join('');if(!text.trim())throw Error('Private provider returned no text');
  if(role==='conversation'&&request.agentPolicy?.webSearch)for(const item of data.output||[])if(item.type==='web_search_call'){const action=item.action||{};await request.onActivity?.({id:item.id||'web',tool:action.type==='open_page'?'open_page':'web_search',status:'complete',query:action.query||(action.queries||[]).join('; '),url:action.url,sources:(action.sources||[]).filter(s=>typeof s.url==='string').map(s=>({title:s.title||s.url,url:s.url}))});}
  return {text,model:data.model||config.model,provider:config.provider,reasoningEffort:'default',usage:data.usage||null};
 }});
 return {generation:adapter('generation'),conversation:adapter('conversation')};
}
