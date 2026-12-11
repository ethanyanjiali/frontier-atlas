import {parentPort,workerData} from 'node:worker_threads';
import {readFile,stat} from 'node:fs/promises';
import {getDocumentProxy} from 'unpdf';

let pdf;
try{
  if((await stat(workerData.path)).size>workerData.maxBytes)throw Error('pdf-too-large');
  const bytes=await readFile(workerData.path);
  pdf=await getDocumentProxy(new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength),{isEvalSupported:false,maxImageSize:1000000});
  const first=workerData.pageStart||1,pages=Math.min(pdf.numPages,first+199),parts=[];let chars=0;
  for(let i=first;i<=pages;i++){
    const page=await pdf.getPage(i),content=await page.getTextContent();
    parts.push(content.items.map(item=>item.str||'').join(' '));chars+=parts[parts.length-1].length;page.cleanup();
    if(chars>=250000)break;
  }
  let offset=0;const pageRanges=parts.map((part,i)=>{const range={page:first+i,start:offset,end:offset+part.length};offset=range.end+2;return range;});
  const metadata=await pdf.getMetadata().catch(()=>({info:{}}));
  parentPort.postMessage({title:metadata.info?.Title||'',text:parts.join('\n\n'),pageRanges,pages:pdf.numPages,pagesRead:parts.length,pageStart:first,nextPage:first+parts.length<=pdf.numPages?first+parts.length:null,partial:first>1||first+parts.length<=pdf.numPages});
}catch(error){parentPort.postMessage({error:error.message==='pdf-too-large'?'pdf-too-large':'pdf-unreadable'});}
finally{await pdf?.loadingTask.destroy();}
