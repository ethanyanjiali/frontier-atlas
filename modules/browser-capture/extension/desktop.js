import {inspectMedia,mediaCandidate} from './media-download.js';
import {sourceProgress} from './progress.js';
import {gmailSnapshot,gmailHtml} from './gmail.js';
import {browserSource} from './source-pages.js';
import {googlePdfUrl,googlePdf} from './google-export.js';
import {captureMetadata,printTab,printableCopy,originalPdf,MAX_PDF} from './capture.js';
export async function nativeRequest(chrome,message){
 let result;try{result=await chrome.runtime.sendNativeMessage('local.atlas.capture',{version:2,...message});}catch{throw Error('Cannot connect to Atlas desktop. Open the updated Atlas app once to install its Chrome connection, then retry.');}
 if(result?.duplicate)throw Object.assign(Error('Already saved in Atlas.'),{code:'ALREADY_SAVED'});
 if(result?.error)throw Error(result.error);if(!result)throw Error('Atlas returned no response.');return result;
}
export async function saveDesktopPage(chrome,tab,{request=message=>nativeRequest(chrome,message),pdfFetcher=fetch}={}){
 const metadata=captureMetadata(tab),capabilities=await request({action:'capabilities'});
 if(capabilities.version!==2||!Number.isInteger(capabilities.maxBytes)||capabilities.maxBytes<1||!/^[0-9a-f-]{36}$/.test(capabilities.graphId||''))throw Error('Update Atlas and Save to Atlas to compatible versions.');
 const graphId=capabilities.graphId,limit=Math.min(MAX_PDF,capabilities.maxBytes);
 if((await chrome.tabs.get(tab.id)).url!==tab.url)throw Error('The page changed. Try again.');
 const source=new URL(tab.url);
 if(/(^|\.)(rednote\.com|xiaohongshu\.com)$/.test(source.hostname)){
  const found=(await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',func:inspectMedia}))[0]?.result;
  if(found?.hasMedia){
   const media=mediaCandidate(found.candidates);
   if((await chrome.tabs.get(tab.id)).url!==tab.url)throw Error('The page changed. Retry capture.');
   const saved=await sourceProgress(chrome,tab,()=>request({action:'custom-capture',graphId,url:tab.url,title:String(found.title||tab.title||'').slice(0,300),text:String(found.text||found.title||tab.title||'Media post').slice(0,100000),mode:'rednote-media',files:[{url:media.url,kind:media.kind}]}));
   if(!/^[0-9a-f-]{36}$/.test(saved.id||''))throw Error('Atlas did not confirm the media save.');return saved.id;
  }
 }
 const pdf=/\.pdf$/i.test(new URL(tab.url).pathname),google=googlePdfUrl(tab.url),browser=browserSource(tab.url);let result;
 if(!pdf&&!browser){const imported=await sourceProgress(chrome,tab,()=>request({action:'import-url',graphId,url:tab.url}));if(imported.id)return imported.id;if(!imported.unsupported)throw Error('Dedicated source import failed.');}
 if(google){result=await googlePdf(chrome,tab,google,limit,originalPdf);metadata.capture.method='chrome-pdf';}
 else if(browser==='gmail'){const snapshot=(await chrome.scripting.executeScript({target:{tabId:tab.id},func:gmailSnapshot}))[0]?.result;result=await printableCopy(chrome,tab,{html:gmailHtml(snapshot)});metadata.capture.title=snapshot.title;metadata.filename=snapshot.title.replace(/[^\p{L}\p{N} ._-]/gu,'_').slice(0,100)+'.pdf';}
 else if(browser){result=await printableCopy(chrome,tab);}
 else if(pdf){result=await originalPdf(tab.url,limit,{fetcher:pdfFetcher});metadata.capture.method='chrome-pdf';}
 else try{result=await printTab(chrome,tab.id);}catch(e){if(!/different extension/i.test(e.message))throw e;result=await printableCopy(chrome,tab);}
 if((await chrome.tabs.get(tab.id)).url!==tab.url)throw Error('The page navigated during capture. Please retry.');
 if(!result?.data||result.data.length>Math.ceil(limit/3)*4)throw Error('PDF is empty or too large.');
 const saved=await request({action:'upload',graphId,data:result.data,metadata});if(!/^[0-9a-f-]{36}$/.test(saved.id||''))throw Error('Atlas did not confirm the save.');return saved.id;
}
