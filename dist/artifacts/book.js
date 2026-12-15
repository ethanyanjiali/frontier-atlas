// Keep the PDF and rendering queue inside this frame. Only a saved original
// belonging to the current Atlas origin can be opened here.
const $=selector=>document.querySelector(selector);
const id=new URLSearchParams(location.search).get('id');
const source=/^[a-f0-9-]{36}$/.test(id||'')?'/api/artifacts/'+id+'/content':null;
const container=$('#scroll'),page=$('#page'),status=$('#status');
let viewer,task;
function original(){
 if(source)location.replace(source+'#navpanes=0&page='+(viewer?.currentPageNumber||1));
}
$('#original').onclick=original;
const controls=document.querySelectorAll('header :is(input,button):not(#original)');
for(const control of controls)control.disabled=true;
async function open(){
 if(!source){status.textContent='Invalid PDF reference.';return;}
 // The vendor viewer imports the matching PDF.js API from globalThis.
 const pdf=await import('./vendor/pdf.mjs');
 const {PDFViewer,EventBus,PDFLinkService,PDFFindController}=await import('./vendor/viewer.mjs');
 pdf.GlobalWorkerOptions.workerSrc='/artifacts/vendor/worker.mjs';
 const eventBus=new EventBus(),linkService=new PDFLinkService({eventBus});
 linkService.externalLinkEnabled=false;
 const findController=new PDFFindController({eventBus,linkService});
 viewer=new PDFViewer({container,eventBus,linkService,findController,enableAutoLinking:false,
  annotationMode:pdf.AnnotationMode.ENABLE,annotationEditorMode:pdf.AnnotationEditorType.DISABLE,
  maxCanvasPixels:4000000,enableDetailCanvas:false});
 linkService.setViewer(viewer);
 const update=()=>{
  const current=viewer.currentPageNumber;
  if(document.activeElement!==page)page.value=current;
  $('#prev').disabled=current<=1;$('#next').disabled=current>=viewer.pagesCount;
  $('#fit').textContent=Math.round(viewer.currentScale*100)+'%';
 };
 eventBus.on('pagesinit',()=>{
  for(const control of controls)control.disabled=false;
  viewer.currentScaleValue='page-width';update();
 });
 eventBus.on('pagechanging',update);
 eventBus.on('scalechanging',update);
 eventBus.on('pagerendered',e=>{status.hidden=!e.error;if(e.error)status.textContent='Page unavailable. Try Original.';});
 const go=number=>{viewer.currentPageNumber=Math.max(1,Math.min(viewer.pagesCount,number));container.focus({preventScroll:true});update();};
 page.onchange=()=>go(Number.isInteger(page.valueAsNumber)?page.valueAsNumber:viewer.currentPageNumber);
 page.onblur=update;
 page.onkeydown=e=>{if(e.key==='Enter')page.blur();};
 $('#prev').onclick=()=>go(viewer.currentPageNumber-1);
 $('#next').onclick=()=>go(viewer.currentPageNumber+1);
 $('#fit').onclick=()=>{viewer.currentScaleValue='page-width';};
 $('#out').onclick=()=>viewer.decreaseScale();
 $('#in').onclick=()=>viewer.increaseScale();
 let width=container.clientWidth;
 new ResizeObserver(()=>{
  if(width===container.clientWidth)return;
  width=container.clientWidth;
  if(viewer.currentScaleValue==='page-width')viewer.currentScaleValue='page-width';
 }).observe(container);
 const form=$('form'),query=$('#query');
 function find(previous=false,type='again'){
  eventBus.dispatch('find',{source:form,type,query:query.value,highlightAll:true,findPrevious:previous,phraseSearch:true});
 }
 function toggle(show){
  form.hidden=!show;
  if(show){query.focus();query.select();}
  else{eventBus.dispatch('findbarclose',{source:form});container.focus();}
 }
 $('#find').onclick=()=>toggle(form.hidden);
 $('#close').onclick=()=>toggle(false);
 query.oninput=()=>find(false,'');
 form.onsubmit=e=>{e.preventDefault();find();};
 $('#earlier').onclick=()=>find(true);
 for(const name of ['updatefindmatchescount','updatefindcontrolstate'])eventBus.on(name,({matchesCount:c})=>{
  $('output').textContent=query.value&&c?c.current+' / '+c.total:'';
 });
 document.onkeydown=e=>{
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='f'){e.preventDefault();toggle(true);}
  if(e.key==='Escape'&&!form.hidden){e.preventDefault();toggle(false);}
 };
 // Request byte ranges on demand. Avoid fetching every page object after
 // first paint or starting a fresh parser for each jump.
 task=pdf.getDocument({url:source,disableAutoFetch:true,disableStream:true,rangeChunkSize:512*1024,
  isEvalSupported:false,useWasm:false,enableXfa:false,useSystemFonts:true});
 const doc=await task.promise;
 page.max=doc.numPages;$('#total').textContent='/ '+doc.numPages;
 linkService.setDocument(doc);
 viewer.setDocument(doc);
 await viewer.pagesPromise;
}
window.addEventListener('pagehide',()=>{void task?.destroy();},{once:true});
open().catch(original);
