import {checkContextLimit} from './api-common.mjs';
// Vendor request/response details stay here, never in feature modules.
export function openaiProvider({fetcher=fetch}={}){return {
  async generateText(config,{instructions,input,signal,images=[],maxOutputTokens=128,jsonSchema,reasoningEffort='none'}){
    const content=[{type:'input_text',text:input},...images.map(url=>({type:'input_image',image_url:url,detail:'auto'}))];
    const response=await fetcher((config.baseUrl||'https://api.openai.com/v1').replace(/\/$/,'')+'/responses',{
      method:'POST',headers:{Authorization:`Bearer ${config.apiKey}`,'Content-Type':'application/json'},
      signal:signal?AbortSignal.any([signal,AbortSignal.timeout(30000)]):AbortSignal.timeout(30000),
      body:JSON.stringify({model:config.model,store:false,instructions,input:[{role:'user',content}],reasoning:{effort:reasoningEffort},max_output_tokens:maxOutputTokens,...(jsonSchema?{text:{format:{type:'json_schema',name:'artifact_enrichment',strict:true,schema:jsonSchema}}}:{})})
    });
    if(!response.ok){const data=await response.json().catch(()=>({})),code=typeof data.error?.code==='string'&&/^[a-z_]+$/.test(data.error.code)?data.error.code:'provider-unavailable';if([400,413,422].includes(response.status))checkContextLimit([code,data.error?.message].join(' '),response.status);throw Object.assign(new Error(`LLM request failed (HTTP ${response.status}).`),{code,status:response.status});}
    const data=await response.json();
    if(data.incomplete_details?.reason==='max_output_tokens')throw Object.assign(Error('OpenAI output limit reached.'),{code:'output-limit'});
    const text=(data.output||[]).flatMap(item=>item.content||[]).filter(c=>c.type==='output_text').map(c=>c.text).join('').trim();
    if(!text)throw new Error('The model returned no text.');
    return {text,model:data.model||config.model,provider:'openai',reasoningEffort,usage:data.usage||null};
  }
};}
