// Fixed API adapter. The extension never receives session secrets or arbitrary URLs.
export function captureActions({getRuntime,openArtifact,confirmDuplicate=async()=>false,onOpenError=()=>console.error('Saved artifact, but could not open its view.'),fetcher=fetch}){return async message=>{
 const runtime=await getRuntime(message.graphId),headers={'X-Atlas-Session':runtime.token};
 const request=async(path,options={})=>{const response=await fetcher(runtime.origin+path,{...options,headers:{...headers,...options.headers}});const data=await response.json();if(!response.ok&&!data.duplicate)throw Error(data.error||'Atlas capture failed.');return data;};
 const state=await request('/api/presentation/workspace');if(state.value?.['atlas:graph-read-only']==='true')throw Error('The destination graph is read-only. Unlock it in Atlas before saving.');
 if(message.action==='capabilities')return {version:2,graphId:runtime.graphId,graphName:runtime.name,maxBytes:32*1024*1024,customCapture:true,bodyReader:true};
 let data;
 if(message.action==='custom-capture')data=await request('/api/artifacts/browser-capture/custom',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:message.title,text:message.text,url:message.url,mode:message.mode,files:message.files})});
 else if(message.action==='import-url')data=await request('/api/artifacts/browser-capture/url',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:message.url,...(message.readerOnly===true?{readerOnly:true}:{})})});
 else data=await request('/api/artifacts/upload',{method:'POST',headers:{'Content-Type':'application/pdf','X-Artifact-Metadata':encodeURIComponent(JSON.stringify({...message.metadata,nodeIds:[],autoTitle:true,autoSummary:true}))},body:Buffer.from(message.data,'base64')});
 if(data.duplicate){if(await confirmDuplicate(runtime,data.artifactId))await openArtifact(runtime,data.artifactId);return {id:data.artifactId,duplicate:true};}
 if(data.supported===false)return {unsupported:true};
 if(!/^[0-9a-f-]{36}$/.test(data.artifact?.id||''))throw Error('Invalid saved artifact response.');
 // Saving is complete once the backend commits the source; window/model loading
 // must not delay Chrome's acknowledgement or turn a saved capture into a failure.
 void Promise.resolve().then(()=>openArtifact(runtime,data.artifact.id)).catch(onOpenError);return {id:data.artifact.id};
};}
