import {entity,entityKey} from './store.mjs';
import {HttpError} from '../../lib/http.mjs';

// All cross-feature reads are injected. Never imports another feature's store.
export function discussionContext({store,getNodes,listArtifacts,readArtifact,readArtifactFile,getArtifact=async()=>null}){
  async function catalog(){
    const [nodes,artifacts,data]=await Promise.all([getNodes(),listArtifacts().catch(()=>[]),store.all()]);
    const active=n=>{const seen=new Set();while(n){if(n.archivedAt||seen.has(n.id))return false;seen.add(n.id);n=nodes.find(p=>p.id===n.parent);}return true;};
    return {nodes:nodes.map(n=>({...n,active:active(n)})),artifacts,threads:Object.values(data.threads),questions:Object.values(data.questions)};
  }
  async function read(ref){
    if(ref.type==='thread'){
      let t;try{t=await store.get(ref.id);}catch(e){if(e.status===404)return {ref,title:'Missing thread',missing:true,text:''};throw e;}return {ref,title:t.title,version:t.updatedAt,text:JSON.stringify({owner:t.owner,draft:t.draft,draftVersion:t.draftVersion,messages:t.messages.filter(m=>m.role!=='tool').slice(-30)}).slice(0,24000),partial:true};
    }
    if(ref.type==='artifact'&&(!Number.isSafeInteger(ref.offset??0)||(ref.offset??0)<0||!Number.isSafeInteger(ref.limit??24000)||(ref.limit??24000)<1||(ref.limit??24000)>48000||!Number.isSafeInteger(ref.pageStart??1)||(ref.pageStart??1)<1))throw new HttpError('Use a nonnegative character offset, a limit from 1 to 48000 and a positive PDF pageStart.');
    entity(ref);const c=await catalog();
    if(ref.type==='node'){
      const n=c.nodes.find(n=>n.id===ref.id);return n?{ref,title:n.title,version:JSON.stringify([n.parent,n.updatedAt,n.archivedAt]),text:JSON.stringify({node:n,questions:c.questions.filter(q=>entityKey(q.owner)===entityKey(ref))}),partial:false}:{ref,title:'Missing node',missing:true,text:''};
    }
    const a=c.artifacts.find(a=>a.id===ref.id)||await getArtifact(ref.id).catch(()=>null);if(!a)return {ref,title:'Missing artifact',missing:true,text:''};
    if(ref.fileKeys!==undefined){
      if(!readArtifactFile||ref.fileKey!==undefined||ref.offset!==undefined||ref.pageStart!==undefined||!Array.isArray(ref.fileKeys)||!ref.fileKeys.length||ref.fileKeys.length>4||new Set(ref.fileKeys).size!==ref.fileKeys.length)throw new HttpError('Choose one to four distinct image file keys; do not mix image batches with text or PDF pagination.');
      const inventory=[{key:'original',filename:a.filename,mimeType:a.mimeType},...(a.source?.attachments||[])];
      const selected=ref.fileKeys.map(key=>inventory.find(f=>f.key===key));
      if(selected.some(f=>!f||!/^image\/(png|jpeg|webp)$/.test(f.mimeType)))throw new HttpError('Choose image keys from this artifact’s file inventory.');
      const images=[],imageEvidence=[];
      for(const f of selected){
        let page;try{page=await readArtifactFile(a.id,f.key);}catch{page={reason:'image-unavailable'};}
        const image=page.images?.[0];imageEvidence.push({fileKey:f.key,filename:f.filename,status:image?'provided':'unavailable',...(image?{imageIndex:images.length}:{reason:page.reason||'image-unreadable'})});if(image)images.push(image);
      }
      return {ref,title:a.title,images,imageEvidence,text:'Read the supplied images directly. Their order is identified by imageEvidence. These are saved source pages, not an artifact summary.',basis:'image',partial:imageEvidence.some(p=>p.status!=='provided'),missing:!images.length};
    }
    let content;try{content=ref.fileKey&&readArtifactFile?await readArtifactFile(a.id,ref.fileKey,{pageStart:ref.pageStart}):await readArtifact(a.id,{pageStart:ref.pageStart});}catch{return {ref,title:a.title,missing:true,text:'Saved artifact content is unavailable.'};}
    const files=[{key:'original',filename:a.filename,mimeType:a.mimeType,size:a.size},...(a.source?.attachments||[]).map(f=>({key:f.key,filename:f.filename,mimeType:f.mimeType,size:f.size})),...(a.pdf?.status==='ready'?[{key:'reading-pdf',filename:'Reading copy.pdf',mimeType:'application/pdf'}]:[])];
    const offset=ref.offset??0,limit=ref.limit??24000;
    if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>48000)throw new HttpError('Use a nonnegative character offset and a limit from 1 to 48000.');
    const summaryFallback=!content.text&&!!a.summary; if(summaryFallback)content={...content,partial:true,reason:content.reason||'summary-only'};
    const full=content.text||a.summary||'',end=Math.min(full.length,offset+limit),nextOffset=end<full.length?end:null;
    return {ref,files,title:a.title,version:a.sha256+':'+a.updatedAt,text:full.slice(offset,end),images:offset?[]:content.images||[],imageEvidence:content.imageEvidence||[],offset,nextOffset,totalCharacters:full.length,nextPage:content.nextPage||null,pageStart:content.pageStart||null,partial:!!content.partial||offset>0||nextOffset!==null,basis:content.basis,reason:content.reason||undefined,coverage:{source:content.sourceCoverage||a.source?.coverage,pagesRead:content.pagesRead,totalPages:content.pages,returnedCharacters:Math.max(0,end-offset),extractionPartial:!!content.partial,extractionReason:content.partial?(content.reason||'The saved source or extraction is incomplete; this is separate from the response character limit.'):null},continuation:nextOffset!==null?{type:'artifact',id:a.id,...(ref.fileKey?{fileKey:ref.fileKey}:{}),...(ref.pageStart?{pageStart:ref.pageStart}:{}),offset:nextOffset,limit}:content.nextPage?{type:'artifact',id:a.id,...(ref.fileKey?{fileKey:ref.fileKey}:{}),pageStart:content.nextPage,offset:0,limit}:null,notice:nextOffset!==null?'Response character limit reached. Call read with continuation to read the next part.':content.partial?'Extraction is partial; check coverage and nextPage.':content.sourceCoverage?'End of saved snapshot. Original coverage unverified.':offset?'End of saved text.':'Complete saved text.'};
  }
  async function attach(id,ref){
    const source=await read(ref);if(source.missing)throw new HttpError('Source no longer exists.',404);
    return store.update(id,t=>{if(t.contexts.some(c=>c.ref.type===ref.type&&c.ref.id===ref.id))return;if(t.contexts.length>=8)throw new HttpError('Use at most eight explicit sources per thread.');t.contexts.push({id:crypto.randomUUID(),ref:{type:ref.type,id:ref.id},title:source.title});});
  }
  async function assemble(t){
    const c=await catalog(),owner=await read(t.owner),own=c.questions.filter(q=>entityKey(q.owner)===entityKey(t.owner));
    const related=new Set([t.owner.id]);
    if(t.owner.type==='node'){let changed=true;while(changed){changed=false;for(const n of c.nodes)if(n.active&&related.has(n.parent)&&!related.has(n.id)){related.add(n.id);changed=true;}}}
    const linked=new Set(c.artifacts.filter(a=>t.owner.type==='node'&&a.nodeIds.some(id=>related.has(id))).map(a=>a.id));
    const relatedThreads=c.threads.filter(x=>!x.archivedAt&&x.id!==t.id&&(t.owner.type==='node'&&x.owner.type==='node'&&related.has(x.owner.id)||x.owner.type==='artifact'&&linked.has(x.owner.id)||entityKey(x.owner)===entityKey(t.owner)));
    const sources=[];for(const a of t.contexts)sources.push(await read(a.ref));
    const journals=c.artifacts.filter(a=>a.source?.note&&t.owner.type==='node'&&a.nodeIds.some(id=>related.has(id))).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
    for(const journal of journals.filter(a=>a.nodeIds.includes(t.owner.id)).slice(0,4))if(!sources.some(s=>s.ref.type==='artifact'&&s.ref.id===journal.id)){const source=await read({type:'artifact',id:journal.id});sources.push({...source,text:source.text.slice(0,6000),partial:source.partial||source.text.length>6000,basis:'journal'});}
    return {journals:journals.slice(0,100).map(a=>({id:a.id,title:a.title,nodeIds:a.nodeIds,updatedAt:a.updatedAt})),owner,questions:own,currentQuestion:own.find(q=>q.id===t.questionId)||null,relatedDiscussions:relatedThreads.slice(0,50).map(x=>({id:x.id,owner:x.owner,title:x.title,updatedAt:x.updatedAt,takeaway:x.messages.filter(m=>m.role==='assistant').at(-1)?.text.slice(0,500)||x.draft.slice(0,500),openQuestions:c.questions.filter(q=>q.status==='open'&&entityKey(q.owner)===entityKey(x.owner)).map(q=>q.title)})),linkedArtifacts:c.artifacts.filter(a=>t.owner.type==='node'&&a.nodeIds.some(id=>related.has(id))).map(a=>({id:a.id,title:a.title,summary:a.summary?.slice(0,800)})).slice(0,60),sources};
  }
  return {catalog,read,attach,assemble};
}
