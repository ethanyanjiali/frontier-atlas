import {pdfTextFont,pdfTextAscent} from './pdf-fonts.mjs';
import {parentPort,workerData} from 'node:worker_threads';
import {readFile,stat} from 'node:fs/promises';
import {getDocumentProxy,renderPageAsImage} from 'unpdf';
let pdf,result;
try{
 if((await stat(workerData.path)).size>256*1024*1024)throw Error('PDF exceeds rendering limit.');
 const bytes=await readFile(workerData.path);
 pdf=await getDocumentProxy(new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength),{isEvalSupported:false,fontExtraProperties:workerData.mode==='text'});
 if(workerData.page>pdf.numPages)throw Error('PDF page not found.');
 const page=await pdf.getPage(workerData.page),v=page.getViewport({scale:1});
 if(workerData.mode==='text'){
 await page.getOperatorList();
 const content=await page.getTextContent(),viewport=page.getViewport({scale:1});let offset=0;
 const items=content.items.map(item=>{const str=item.str||'',start=offset;offset+=str.length+1;const t=item.transform||[1,0,0,1,0,0],angle=Math.atan2(t[1],t[0])+viewport.rotation*Math.PI/180,point=viewport.convertToViewportPoint(t[4],t[5]),height=Math.hypot(t[2],t[3]),style=content.styles[item.fontName]||{},ascent=pdfTextAscent(style)*height;let font;try{font=page.commonObjs.get(item.fontName);}catch{}return {...pdfTextFont(font?.name,style.fontFamily),text:str,start,end:start+str.length,x:point[0]+ascent*Math.sin(angle),y:point[1]-ascent*Math.cos(angle),width:item.width||0,height,angle};});
 result={bytes:Buffer.from(JSON.stringify({width:viewport.width,height:viewport.height,text:content.items.map(i=>i.str||'').join(' '),items}))};
 }else{
 const width=Math.min(workerData.width||1400,Math.sqrt(32000000*v.width/v.height));
 const image=await renderPageAsImage(pdf,workerData.page,{width,format:'png',canvasImport:()=>import('@napi-rs/canvas')});
 if(image.length>12*1024*1024)throw Error('Rendered page exceeds image limit.');
 result={bytes:image};
 }
}catch(error){result={error:error.message};}
finally{try{await pdf?.loadingTask.destroy();}catch(error){result={error:'PDF cleanup failed: '+error.message};}}
parentPort.postMessage(result);
