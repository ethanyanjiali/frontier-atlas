import {reflectionFigures} from './reflection-figures.mjs';
import {renderCardGrid} from './reading-cards.mjs';
import {renderArticleTable} from './reading-table.mjs';
import {chartSvg} from './charts.mjs';
import {safeSvg} from './svg.mjs';
import {articleStylesheets} from './article-svg.mjs';
import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import {readFile,access} from 'node:fs/promises';
import {articleContent,arxivPdfUrl} from './article.mjs';
import {captureUrl} from './capture.mjs';
export async function boundedBytes(stream,limit){const chunks=[];let size=0;for await(const chunk of stream){size+=chunk.length;if(size>limit){stream.destroy?.();throw Error('Source exceeds PDF capture limit.');}chunks.push(Buffer.from(chunk));}return Buffer.concat(chunks);}
// Only use a full-size figure when the same-origin optimizer names that exact file.
export function figureUrl(block,base){
 const src=new URL(block.src,base);
 if(block.full&&src.pathname==='/_next/image'&&src.origin===new URL(base).origin){
  try{
   const full=new URL(block.full,base);
   if(full.origin===src.origin&&!full.username&&!full.password&&!full.search&&!full.hash&&src.searchParams.get('url')===full.pathname&&/\.(png|webp|jpe?g|avif)$/i.test(full.pathname))return full;
  }catch{}
 }
 return src;
}
function readingLink(href,base){
 if(!href)return {};
 if(/^#atlas-page-\d+$/.test(href))return {goTo:href.slice(1)};
 try{const url=new URL(href,base);if(/^https?:$/.test(url.protocol)&&!url.username&&!url.password)return {link:url.href};}catch{}
 return {};
}
export function readingPdf({capture=captureUrl,fontPath='/Library/Fonts/Arial Unicode.ttf',imageByteLimit=32*1024*1024,imageMaxEdge=2200,pdfByteLimit=40*1024*1024}={}){return async(item,path)=>{
 const publisher=item.source.captureMethod==='huggingface-space'&&item.source.documentMetadata?.publisherPdfUrl;
 if(publisher){const url=new URL(publisher),base=new URL(item.source.finalUrl);if(url.origin!==base.origin||url.protocol!=='https:'||!url.hostname.endsWith('.hf.space')||url.username||url.password)throw Error('Invalid publisher PDF source.');const response=await capture(url.href),bytes=await boundedBytes(response.stream,pdfByteLimit);if(bytes.subarray(0,5).toString()!=='%PDF-')throw Error('Publisher did not return a PDF.');return {bytes,method:'publisher-original',sourceUrl:response.finalUrl||url.href,images:null,missingImages:0};}
 const arxiv=arxivPdfUrl(item.source.originalUrl);
 if(arxiv){const response=await capture(arxiv),bytes=await boundedBytes(response.stream,40*1024*1024);if(bytes.subarray(0,5).toString()!=='%PDF-')throw Error('arXiv did not return a PDF.');return {bytes,method:'arxiv-original',sourceUrl:response.finalUrl||arxiv,images:null,missingImages:0};}
 if(item.mimeType!=='text/html'||item.size>5*1024*1024)throw Error('Reading PDF supports saved HTML pages up to 5 MB.');
 const html=await readFile(path,'utf8'),styleCapture=await articleStylesheets(html,item.source.finalUrl||item.source.originalUrl,{capture,readBytes:boundedBytes});
 const article=articleContent(html,{stylesheets:styleCapture.stylesheets,plan:item.source.readingPlan});if(article.text.length<80)throw Error('Not enough article text to create a reading PDF.');
 const images=new Map(),missing=[],base=item.source.finalUrl||item.source.originalUrl;
 const imageBlocks=article.blocks.filter(b=>b.type==='image');let total=0;
 // Bounded per-page work; every image/redirect uses the existing pinned public-address capture.
 const figures=await reflectionFigures(imageBlocks.slice(0,40),base,capture,boundedBytes).catch(()=>new Map());
 for(const block of imageBlocks.slice(0,40)){if(images.has(block.src))continue;try{let raw;if(block.frame){raw=figures.get(block.src);if(!raw)throw Error('Interactive chart unavailable');}else if(block.chart){raw=await chartSvg(block.chart);}else if(block.svg){raw=safeSvg(block.svg);}else{const url=figureUrl(block,base);if(!['https:','http:'].includes(url.protocol))throw Error('Unsupported image URL');const response=await capture(url.href);if(!/^image\/(png|jpeg|webp|gif|avif|svg\+xml)/.test(response.mimeType)){response.stream.destroy?.();throw Error('Unsupported image');}raw=await boundedBytes(response.stream,8*1024*1024);if(response.mimeType.startsWith('image/svg+xml'))raw=safeSvg(raw.toString('utf8'));}total+=raw.length;if(total>imageByteLimit)throw Error('Image budget reached');const raster=sharp(raw,{limitInputPixels:25000000,animated:false}).rotate().resize({width:imageMaxEdge,height:imageMaxEdge,fit:'inside',withoutEnlargement:true});const image=await (raw[0]===255&&raw[1]===216?raster.jpeg({quality:88}):raster.png()).toBuffer();images.set(block.src,image);}catch(error){missing.push({src:block.src,reason:String(error.message).slice(0,200)});}}
 const doc=new PDFDocument({size:'A4',margin:48,info:{Title:article.title||item.title,Author:article.author,Subject:base},bufferPages:false});
 try{await access(fontPath);doc.font(fontPath);}catch{doc.font('Helvetica');}
 const chunks=[];let size=0;const complete=new Promise((resolve,reject)=>{doc.on('data',c=>{size+=c.length;if(size>pdfByteLimit){doc.destroy(Error('Generated PDF exceeds 40 MB.'));return;}chunks.push(c);});doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject);});complete.catch(()=>{}); // Rendering awaits image metadata; handle early stream rejection immediately.

 const width=doc.page.width-96;doc.fontSize(21).fillColor('#213b2e').text(article.title||item.title,{width});doc.moveDown(.5);doc.fontSize(10).fillColor('#596657').text([article.author,article.published].filter(Boolean).join(' · '));doc.text(base,{link:base,width});doc.text('Saved reading copy · Article layout reformatted; scripts and interactive embeds excluded.'+(article.partial?' Partial capture: linked pages or interactive content may be missing.':'')+(styleCapture.missing?' Some diagram styles could not be captured.':''));doc.moveDown(1);
 let count=0;while(count<article.blocks.length){
 if(article.blocks[count+1]?.card){
  const used=renderCardGrid(doc,article.blocks,count,width,href=>readingLink(href,base));
  if(used){count+=used;continue;}
 }
 const block=article.blocks[count++];if(count>1800){doc.text('Reading copy truncated at the document limit.');break;}if(block.type==='image'){const image=images.get(block.src);if(image){const meta=await sharp(image).metadata(),w=Math.min(width,meta.width),h=w*meta.height/meta.width,fitH=Math.min(h,doc.page.height-120),fitW=w*fitH/h;if(doc.y+fitH+20>doc.page.height-48)doc.addPage();const y=doc.y;doc.image(image,48+(width-fitW)/2,y,{width:fitW,height:fitH});doc.y=y+fitH+12;}else{doc.fontSize(10).fillColor('#996125').text('[Image unavailable] '+block.alt,{width});doc.moveDown();}continue;}
 if(block.type==='table'){renderArticleTable(doc,block);continue;}const text=block.text?.slice(0,80000);const link=readingLink(block.href,base);if(!text)continue;if(block.type==='heading'&&text===article.title)continue;if(block.type==='code'){doc.font('Courier').fontSize(9).fillColor('#26342a').text(text,{width,lineGap:2});try{doc.font(fontPath);}catch{doc.font('Helvetica');}doc.moveDown(.7);continue;}if(doc.y>doc.page.height-(block.card?180:110))doc.addPage();if(/^atlas-page-\d+$/.test(block.destination||'')){if(doc.y>50)doc.addPage();doc.addNamedDestination(block.destination,'XYZ',null,doc.y,null);}doc.fontSize(block.type==='heading'?16:block.type==='caption'?9:block.type==='list'&&link.link?10:11).fillColor(block.type==='unsupported'?'#996125':'#26342a').text((block.type==='list'?'• ':'')+text,{width,lineGap:4,...link});doc.moveDown(block.type==='list'&&link.link ? .35 : .7);}
 doc.end();return {bytes:await complete,method:'article-reading-copy',sourceUrl:base,images:images.size,missingImageDetails:missing,missingImages:missing.length+Math.max(0,imageBlocks.length-40),missingStylesheets:styleCapture.missing,partial:!!article.partial||styleCapture.missing>0,truncated:count>1800,unsupportedEmbeds:article.blocks.filter(b=>b.type==='unsupported').length};
};}
