import {eventDate} from './event-date.mjs';
import {HttpError} from '../../lib/http.mjs';
export const browserCaptureCapabilities={application:'frontier-atlas',protocolVersions:[1],uploadPath:'/api/artifacts/upload',maxBytes:32*1024*1024,originalPdfUpload:true,bodyReader:true,urlImportPath:'/api/artifacts/browser-capture/url'};
// Untrusted upload metadata. It records browser provenance, never triggers a fetch.
export function browserUploadSource(input){
 if(input.capture===undefined)return {type:'upload'};
 const c=input.capture;let url;
 if(c?.local===true){
  if(c.protocolVersion!==1||c.method!=='chrome-print'||c.url!==undefined||input.mimeType!=='application/pdf'||typeof c.title!=='string'||!c.title.trim()||c.title.length>150||/[\\/\x00-\x1f]/.test(c.title))throw new HttpError('Invalid local report metadata.');
  return {type:'upload',captureMethod:'chrome-print',pageTitle:c.title,coverage:'Local HTML report printed by Chrome. The source path is omitted.'};
 }
 try{url=new URL(c.url);}catch{throw new HttpError('Invalid browser source URL.');}
 if(c.protocolVersion!==1)throw new HttpError('Unsupported browser capture protocol. Update Save to Atlas.',426);
 if(!['chrome-print','chrome-pdf'].includes(c.method)||input.mimeType!=='application/pdf'||!['http:','https:'].includes(url.protocol)||url.username||url.password||url.href.length>4096||typeof c.title!=='string'||c.title.length>300)throw new HttpError('Invalid browser PDF metadata.');
 let publication;
 if(c.method==='chrome-print'&&c.publishedAt!==undefined)try{
  const date=eventDate({value:c.publishedAt,basis:'publication',evidence:'Publisher metadata captured by Chrome'});
  if(date)publication={documentMetadata:{publishedAt:date.value}};
 }catch{/* Ignore invalid optional metadata from the page. */}
 return {type:'upload',...publication,captureMethod:c.method,originalUrl:url.href,pageTitle:c.title,coverage:c.method==='chrome-pdf'?'Original PDF downloaded through the browser session.':'Browser print output; loaded printable content only.'};
}
