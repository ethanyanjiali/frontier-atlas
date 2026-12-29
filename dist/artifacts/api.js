// This is the UI's entire server dependency. A different storage host can replace it.
export function createArtifactApi({fetcher=fetch}={}){
async function request(path,options={}){
  const response=await fetcher(path,{cache:'no-store',...options});
  const data=await response.json();
  if(!response.ok)throw Object.assign(new Error(data.error||'The artifact request failed.'),{duplicate:data.duplicate,artifactId:data.artifactId});
  return data;
}
return {
  transcriptionJobs:async()=>(await request('/api/artifacts/media-transcripts')).jobs,
  mediaTranscript:(id,key,input)=>request('/api/artifacts/'+encodeURIComponent(id)+'/media-transcript/'+encodeURIComponent(key),input?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)}:{}),
  openCodeviz:id=>request('/api/artifacts/'+encodeURIComponent(id)+'/codeviz',{method:'POST'}),
  removeSupplement:async(id,key)=>(await request('/api/artifacts/'+encodeURIComponent(id)+'/supplements/'+encodeURIComponent(key),{method:'DELETE'})).artifact,
  podcastSupplements:(id,token)=>request('/api/artifacts/'+encodeURIComponent(id)+'/podcast-supplements',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(token?{token}:{})}),
  trash:async()=>(await request('/api/artifacts/trash')).artifacts,
  remove:async id=>(await request('/api/artifacts/'+encodeURIComponent(id),{method:'DELETE'})).artifact,
  restore:async id=>(await request('/api/artifacts/'+encodeURIComponent(id)+'/restore',{method:'POST'})).artifact,
  get:async id=>(await request('/api/artifacts/'+encodeURIComponent(id))).artifact,
  estimateDate:async id=>(await request('/api/artifacts/'+encodeURIComponent(id)+'/estimate-date',{method:'POST'})).artifact,
  repairCapture:async id=>(await request('/api/artifacts/'+encodeURIComponent(id)+'/repair-capture',{method:'POST'})).artifact,
  refetch:async(id,thread=false)=>(await request('/api/artifacts/'+encodeURIComponent(id)+(thread?'/x-thread':'/refetch'),{method:'POST'})).artifact,
  analyze:async id=>(await request('/api/artifacts/'+encodeURIComponent(id)+'/analyze',{method:'POST'})).artifact,
  suggestLinks:async(id,excludeNodeIds=[],initial=false)=>request('/api/artifacts/'+encodeURIComponent(id)+'/suggestions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({excludeNodeIds,initial})}),
  titleStatus:async()=>request('/api/artifacts/title-status'),
  list:async()=>(await request('/api/artifacts')).artifacts,
  nodes:async()=>(await request('/api/graph')).nodes,
  create:async value=>(await request('/api/artifacts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)})).artifact,
  upload:async(file,value)=>(await request('/api/artifacts/upload',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Artifact-Metadata':encodeURIComponent(JSON.stringify({...value,filename:file.name,mimeType:file.type}))},body:file})).artifact,
  supplement:async(id,file,editor)=>(await request('/api/artifacts/'+encodeURIComponent(id)+'/supplements',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Artifact-Metadata':encodeURIComponent(JSON.stringify({filename:file.name,mimeType:file.type||'application/octet-stream',...(editor?{editableText:true,replaceKey:editor.replaceKey}:{})}))},body:file})).artifact,
  reviseText:async(item,value)=>(await request('/api/artifacts/'+encodeURIComponent(item.id)+'/text',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({...value,baseVersion:item.contentKey||item.id,baseTitle:item.title})})).artifact,
  update:async(id,value)=>(await request('/api/artifacts/'+encodeURIComponent(id),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(value)})).artifact,
  createPdf:async id=>(await request('/api/artifacts/'+encodeURIComponent(id)+'/pdf',{method:'POST'})).artifact,
  pdf:id=>'/api/artifacts/'+encodeURIComponent(id)+'/pdf',
  preview:async id=>request('/api/artifacts/'+encodeURIComponent(id)+'/preview'),
  content:id=>'/api/artifacts/'+encodeURIComponent(id)+'/content',
  download:id=>'/api/artifacts/'+encodeURIComponent(id)+'/download'
};

}
export const artifactApi=createArtifactApi();
