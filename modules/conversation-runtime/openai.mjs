import {webActivity} from './web-activity.mjs';
// Vendor request/response details stay here, never in feature modules.
export function openaiConversationProvider({fetcher=fetch}={}){return {capabilities:{webSearch:true},
  async generateText(config,{instructions,input,images=[],maxOutputTokens=128,jsonSchema,reasoningEffort='none',onActivity}){
    const content=[{type:'input_text',text:input},...images.map(url=>({type:'input_image',image_url:url,detail:'auto'}))];
    const response=await fetcher((config.baseUrl||'https://api.openai.com/v1').replace(/\/$/,'')+'/responses',{
      method:'POST',headers:{Authorization:`Bearer ${config.apiKey}`,'Content-Type':'application/json'},
      signal:AbortSignal.timeout(180000),
      body:JSON.stringify({model:config.model,store:false,tools:[{type:'web_search'}],include:['web_search_call.action.sources'],instructions:instructions+' Use live web tools for current facts. Cite retrieved URLs as ordinary Markdown links.',input:[{role:'user',content}],reasoning:{effort:reasoningEffort},max_output_tokens:maxOutputTokens,...(jsonSchema?{text:{format:{type:'json_schema',name:'artifact_enrichment',strict:true,schema:jsonSchema}}}:{})})
    });
    if(!response.ok){const data=await response.json().catch(()=>({})),code=typeof data.error?.code==='string'&&/^[a-z_]+$/.test(data.error.code)?data.error.code:'provider-unavailable';throw Object.assign(new Error(`LLM request failed (HTTP ${response.status}).`),{code,status:response.status});}
    const data=await response.json();
    for(const item of data.output||[]){const activity=webActivity({type:'item.completed',item});if(activity&&onActivity)await onActivity(activity);}
    const text=(data.output||[]).flatMap(item=>item.content||[]).filter(c=>c.type==='output_text').map(c=>c.text).join('').trim();
    if(!text)throw new Error('The model returned no text.');
    return {text,model:data.model||config.model,provider:'openai',reasoningEffort,usage:data.usage||null};
  }
};}
