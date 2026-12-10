import {readFile,writeFile,unlink} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {HttpError} from '../../lib/http.mjs';
import {captureUrl} from './capture.mjs';
import {articleContent} from './article.mjs';
import {linkedPages,evidencePanels,publicLink} from './page-structure.mjs';
import {readingPdf,boundedBytes} from './reading-pdf.mjs';
const escape=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export async function inspectLinkedPages(store,id){
 const item=await store.get(id);if(item.mimeType!=='text/html'||item.size>5*1024*1024||!item.source.originalUrl)throw new HttpError('Choose a saved HTML webpage.');
 const html=await readFile(store.objectPath(id),'utf8'),url=item.source.finalUrl||item.source.originalUrl;
 const pages=linkedPages(html,url);return {id,title:item.title,sourceUrl:url,pages:pages.slice(0,40),total:pages.length,limit:40,coverage:articleContent(html).partial?'partial':'single page'};
}
export function linkedCapture({capture=captureUrl,makePdf=readingPdf({capture,imageByteLimit:64*1024*1024,imageMaxEdge:3000})}={}){return async(store,id,{urls}={})=>{
 if(store.pdfJobs.has(id)||store.activeJobs.has(id))throw new HttpError('Wait for current analysis or PDF capture to finish.',409);
 store.pdfJobs.add(id);const paths=[];let committed=false;
 try{
 const item=await store.get(id),info=await inspectLinkedPages(store,id);
 const requested=urls??info.pages.map(p=>p.url);
 if(!Array.isArray(requested)||!requested.length||requested.length>40||(!urls&&info.total>40))throw new HttpError('Choose between 1 and 40 linked pages.');
 const allowed=new Set(info.pages.map(p=>p.url));allowed.add(publicLink(info.sourceUrl));
 const selected=[...new Set(requested.map(u=>publicLink(u,info.sourceUrl)))];
 if(selected.some(u=>!u||!allowed.has(u)))throw new HttpError('Choose URLs returned by inspect. Only the saved contents list can be collected.');
 if((item.source.attachments||[]).length>20)throw new HttpError('Not enough attachment slots to preserve this collection.');
 const start=Date.now(),pages=new Array(selected.length);let next=0,total=0;
 const downloads=await Promise.allSettled(Array.from({length:Math.min(3,selected.length)},async()=>{while(next<selected.length){const i=next++,url=selected[i];if(Date.now()-start>180000)throw new HttpError('Collection timed out. Previous capture was kept.',504);
 // The original is already saved; other pages use the DNS-pinned public transport.
 let html,finalUrl=url;if(url===publicLink(info.sourceUrl)){html=await readFile(store.objectPath(id),'utf8');}else{const response=await capture(url);finalUrl=response.finalUrl||url;if(response.mimeType!=='text/html'){response.stream.destroy?.();throw new HttpError('A linked page did not return HTML. Previous capture was kept.',422);}html=(await boundedBytes(response.stream,2*1024*1024)).toString('utf8');}
 total+=Buffer.byteLength(html);if(total>32*1024*1024)throw new HttpError('Collection exceeds 32 MB. Choose fewer pages.',413);
 pages[i]={url,finalUrl,html};
 }}));
 const failure=downloads.find(r=>r.status==='rejected');if(failure)throw failure.reason;
 let textSize=0,blockCount=0,evidenceTruncated=false;const sections=[],manifest=[],appendices=[];
 for(let i=0;i<pages.length;i++){
 const page=pages[i],article=articleContent(page.html),panels=evidencePanels(page.html),title=info.pages.find(p=>p.url===page.url)?.title||article.title||page.url;
 const blocks=[];for(const b of article.blocks){
 if(blockCount>=1500||textSize+(b.text?.length||0)>1000000){evidenceTruncated=true;break;}blockCount++;textSize+=b.text?.length||0;
 if(b.type==='image'){if(b.svg)blocks.push(b.svg);else if(b.src&&!b.chart){const src=publicLink(b.src,page.finalUrl);if(src)blocks.push('<img src="'+escape(src)+'" alt="'+escape(b.alt)+'">');}else blocks.push('<p>Chart could not be included. Open the original page.</p>');}
 else if(b.text)blocks.push('<'+(b.type==='heading'?'h2':'p')+'>'+escape(b.text)+'</'+(b.type==='heading'?'h2':'p')+'>');
 }
 if(panels.recognized)appendices.push({title,blocks:panels.blocks});
 evidenceTruncated ||= panels.truncated;
 manifest.push({url:page.url,finalUrl:page.finalUrl,title,sha256:digest(page.html),evidencePanels:panels.recognized,partial:panels.truncated||article.interactive&&!panels.recognized});
 sections.push('<section><h1 id="atlas-page-'+i+'">'+escape((i+1)+'. '+title)+'</h1><p>'+escape(page.finalUrl)+'</p>'+blocks.join('\n')+'</section>');
 }
 const appendix=[];
 for(const entry of appendices){if(blockCount>=1450||textSize>=950000){evidenceTruncated=true;break;}appendix.push('<h2>'+escape(entry.title)+'</h2>');blockCount++;
 for(const b of entry.blocks){if(blockCount>=1450||textSize+(b.text?.length||0)>950000){evidenceTruncated=true;break;}blockCount++;textSize+=b.text?.length||0;appendix.push('<p>'+escape(b.text)+'</p>');}}
 const partial=evidenceTruncated||manifest.some(p=>p.partial);
 const html='<html><head><meta charset="utf-8"><title>'+escape(item.title)+' · collected pages</title></head><body><main><h1>'+escape(item.title)+'</h1><p>Collected '+pages.length+' selected pages in contents order. Static reading copy; source documents behind citations are linked, not downloaded. Interactive controls are not reproduced.'+(partial?' Some content is omitted; see capture coverage.':'')+'</p><h2>Contents</h2>'+manifest.map((p,i)=>'<p><a href="#atlas-page-'+i+'">'+escape((i+1)+'. '+p.title)+'</a></p>').join('')+sections.join('\n')+'<h1>Evidence appendix</h1><p>Source references below are not downloaded source documents.'+(evidenceTruncated?' The appendix is abbreviated to fit capture limits. Exact downloaded HTML is preserved in collected-sources.json.':'')+'</p>'+appendix.join('\n')+'</main></body></html>';
 async function object(bytes,filename,mimeType,extra={}){const key=randomUUID(),path=join(store.directory,'objects',key);paths.push(path);await writeFile(path,bytes,{flag:'wx',mode:0o600});return {key,filename,mimeType,size:Buffer.byteLength(bytes),sha256:digest(bytes),createdAt:new Date().toISOString(),...extra};}
 const text=await object(html,'collected-pages.html','text/html',{supplemental:true});
 const archive=await object(JSON.stringify({schema:'atlas.linked-pages.v1',pages}),'collected-sources.json','application/json',{supplemental:true,reviewEvidence:true});
 const result=await makePdf({...item,size:Buffer.byteLength(html)},join(store.directory,'objects',text.key));
 if(!Buffer.isBuffer(result.bytes)||result.bytes.length>40*1024*1024||result.bytes.subarray(0,5).toString()!=='%PDF-')throw new HttpError('Invalid collection PDF.',422);
 const pdf=await object(result.bytes,'collected-pages.pdf','application/pdf');const {bytes,...renderInfo}=result;
 const saved=await store.commit(items=>{const current=items[id];if(!current||current.deletedAt||current.sha256!==item.sha256||JSON.stringify(current.pdf)!==JSON.stringify(item.pdf))throw new HttpError('Capture changed during collection. Retry.',409);
 if((current.source.attachments||[]).length>20)throw new HttpError('Attachment limit reached.',409);
 current.source.attachments=[...(current.source.attachments||[]),...(current.pdf?.status==='ready'?[{...current.pdf,filename:'previous-reading-copy.pdf',mimeType:'application/pdf',supplemental:true,reviewEvidence:true}]:[]),text,archive];
 current.pdf={...renderInfo,...pdf,status:'ready',method:'linked-pages-reading-copy',pages:manifest,partial:partial||!!result.missingImages||!!result.unsupportedEmbeds||!!result.truncated,selectedPages:pages.length,evidenceTruncated};
 current.updatedAt=new Date().toISOString();if(current.summaryGeneration?.method!=='manual')current.summaryGeneration={status:'pending'};return current;});
 committed=true;if(saved.summaryGeneration?.status==='pending')store.scheduleTitle(saved);
 return {id,title:saved.title,pdfUrl:'/api/artifacts/'+id+'/pdf',pages:manifest.length,partial:saved.pdf.partial,missingImages:result.missingImages||0,evidenceTruncated,sourceDocumentsDownloaded:false};
 }finally{store.pdfJobs.delete(id);if(!committed)await Promise.all(paths.map(p=>unlink(p).catch(()=>{})));}
};}
export function artifactCaptureTool({ready,collect=linkedCapture()}){return async(owner,args)=>{
 const id=owner.type==='artifact'?owner.id:args.artifactId;if(!id||owner.type==='artifact'&&args.artifactId&&args.artifactId!==id)throw new HttpError('Choose the artifact owning this discussion.');
 const store=await ready;if(args.action==='inspect')return inspectLinkedPages(store,id);
 if(args.action!=='collect')throw new HttpError('Choose inspect or collect.');
 const job=collect(store,id,args);store.jobs.add(job);try{return await job;}finally{store.jobs.delete(job);}
};}
