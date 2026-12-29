import {configuredModels,endpoint,jsonRequest,result} from './api-common.mjs';
// Muse API, not the Muse Code CLI. No contributor/training variant is selected automatically.
export function museProvider({fetcher=fetch}={}){return {models:configuredModels,defaultEffort:'default',async generateText(config,{signal,instructions,input,images=[],jsonSchema,maxOutputTokens=700}){
 const data=await jsonRequest(fetcher,endpoint(config,'https://api.meta.ai/v1')+'/responses',{Authorization:`Bearer ${config.apiKey}`},{model:config.model,instructions,input:[{role:'user',content:[{type:'input_text',text:input},...images.map(image_url=>({type:'input_image',image_url}))]}],max_output_tokens:maxOutputTokens,...(jsonSchema?{text:{format:{type:'json_schema',name:'atlas_result',strict:true,schema:jsonSchema}}}:{})},signal);
 if(data.incomplete_details?.reason==='max_output_tokens')throw Object.assign(Error('Muse output limit reached.'),{code:'output-limit'});
 return result((data.output||[]).flatMap(x=>x.content||[]).filter(x=>x.type==='output_text').map(x=>x.text).join(''),config,'muse',data.usage);
}};}
