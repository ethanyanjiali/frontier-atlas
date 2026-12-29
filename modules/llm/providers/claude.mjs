import {completeClaudeMessage} from './claude-response.mjs';
import {configuredModels,endpoint,jsonRequest,imageData,result} from './api-common.mjs';
export function claudeProvider({fetcher=fetch}={}){return {models:configuredModels,defaultEffort:'default',async generateText(config,{signal,instructions,input,images=[],jsonSchema,maxOutputTokens=700}){
 const send=body=>jsonRequest(fetcher,endpoint(config,'https://api.anthropic.com/v1')+'/messages',{'x-api-key':config.apiKey,'anthropic-version':'2023-06-01'},body,signal);
 const data=await completeClaudeMessage(send,{model:config.model,max_tokens:maxOutputTokens,system:instructions,messages:[{role:'user',content:[{type:'text',text:input},...images.map(url=>{const image=imageData(url);return {type:'image',source:{type:'base64',media_type:image.mimeType,data:image.data}};})]}],...(jsonSchema?{output_config:{format:{type:'json_schema',schema:jsonSchema}}}:{})});
 return result((data.content||[]).filter(x=>x.type==='text').map(x=>x.text).join(''),config,'claude',data.usage);
}};}
