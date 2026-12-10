// Self-contained Web Fetch handler, also serialized into the hosted Worker.
// No storage writes, local runtime, credentials, model calls, or source fetching.
export function createSnapshotHandler({assets,graph,artifacts,objects,previews,capturedAt,pagePattern,tileLayout=null,includeFiles=true}){
  const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  return async function fetchSnapshot(request){
    const path=new URL(request.url).pathname;
    if(!['GET','HEAD'].includes(request.method))return new Response(JSON.stringify({error:'This published snapshot is read-only. Edit the local app and publish a new revision.'}),{status:405,headers:{'Allow':'GET, HEAD','Content-Type':'application/json','Cache-Control':'no-store'}});
    let response;
    if(path==='/api/graph')response=json(graph);
    else if(path==='/api/presentation/tiles')response=json({graphId:'snapshot',revision:0,value:tileLayout});
    else if(path==='/api/artifacts')response=json({artifacts});
    else if(path==='/api/artifacts/title-status')response=json({configured:false,provider:'snapshot',model:null});
    else if(path==='/api/release')response=json({mode:'snapshot',includeFiles,capturedAt,graphRevision:graph.revision,nodes:graph.nodes.length,artifacts:artifacts.length});
    else if(Object.hasOwn(assets,path)||(pagePattern&&new RegExp(pagePattern).test(path))){
      const asset=assets[path]||assets['/'];response=new Response(asset.body,{headers:{'Content-Type':asset.type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
    }else if(path==='/favicon.ico')response=new Response(null,{status:204});
    else{
      const match=path.match(/^\/api\/artifacts\/([0-9a-f-]{36})(?:\/(preview|content|download|pdf))?$/),item=match&&artifacts.find(a=>a.id===match[1]);
      if(!item)return json({error:'Not found.'},404);
      const action=match[2];
      if(!action)response=json({artifact:item});
      else if(action==='preview')response=Object.hasOwn(previews,item.id)?json(previews[item.id]):json({error:'Download the saved original to view this artifact.'},415);
      else{
        if(item.filesAvailable===false)return json({error:'Original files are available only in the local library for this text-only snapshot.'},404);
        if(action==='pdf'&&item.pdf?.status!=='ready')return json({error:'Reading PDF unavailable.'},404);
        const data=Uint8Array.from(atob(objects[item.id+(action==='pdf'?':pdf':'')]),c=>c.charCodeAt(0)),size=data.length;
        let start=0,end=size-1,status=200;
        const range=request.headers.get('range');
        if(range){
          const parts=range.match(/^bytes=(\d*)-(\d*)$/);
          if(!parts||!size||!parts[1]&&!parts[2])return new Response(null,{status:416,headers:{'Content-Range':`bytes */${size}`}});
          if(!parts[1])start=Math.max(0,size-Number(parts[2]));else start=Number(parts[1]);
          if(parts[1]&&parts[2])end=Math.min(end,Number(parts[2]));
          if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=size)return new Response(null,{status:416,headers:{'Content-Range':`bytes */${size}`}});
          status=206;
        }
        const mimeType=action==='pdf'?'application/pdf':item.mimeType,filename=action==='pdf'?'reading-copy.pdf':item.filename;
        const inline=['content','pdf'].includes(action)&&/^(application\/pdf|image\/(png|jpeg|gif|webp|avif)|audio\/(mpeg|mp4|wav|ogg|webm)|video\/(mp4|webm))$/.test(mimeType);
        const headers={'Content-Type':inline?mimeType:'application/octet-stream','Content-Length':String(size?end-start+1:0),'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Disposition':`${inline?'inline':'attachment'}; filename*=UTF-8''${encodeURIComponent(filename).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16))}`};
        if(status===206)headers['Content-Range']=`bytes ${start}-${end}/${size}`;
        if(!inline)headers['Content-Security-Policy']="sandbox; default-src 'none'";
        response=new Response(data.slice(start,end+1),{status,headers});
      }
    }
    return request.method==='HEAD'?new Response(null,{status:response.status,headers:response.headers}):response;
  };
}
