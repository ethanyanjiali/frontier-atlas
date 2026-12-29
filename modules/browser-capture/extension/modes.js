import {browserSource} from './source-pages.js';
import {withSpacePage} from './space-page.js';
import {scrollingScreenshot} from './scroll-capture.js';
import {saveDesktopPage,nativeRequest} from './desktop.js';
import {captureMetadata,recordPublicationDate,printTab,printableCopy} from './capture.js';
export async function saveCustom(chrome,input,{request=m=>nativeRequest(chrome,m)}={}){
 if(input.url?.startsWith('file:'))throw Error('Use Print to PDF for local HTML reports.');
 const cap=await request({action:'capabilities'});if(!cap.customCapture)throw Error('Update Atlas desktop to use screenshots and custom capture. Automatic and PDF capture still work.');
 const result=await request({action:'custom-capture',graphId:cap.graphId,url:input.url,title:input.title||'',text:input.text||'',files:input.files||[],mode:input.mode||'custom'});if(!/^[0-9a-f-]{36}$/.test(result.id||''))throw Error('Atlas did not confirm the save.');return result.id;
}
export async function saveMode(chrome,tab,mode='auto',options={}){
 if(!tab.url)throw Error('Chrome did not share this tab. For a local report, enable Allow access to file URLs in Save to Atlas → Details.');
 const sourceUrl=new URL(tab.url);
 if(sourceUrl.protocol==='file:'){
  if(!['auto','print'].includes(mode))throw Error('Use Save automatically or Print to PDF for a local HTML report.');
  return saveDesktopPage(chrome,tab,options);
 }
 if(mode==='print'&&['claude-artifact','voyager'].includes(browserSource(tab.url)))return saveDesktopPage(chrome,tab,options);
 if(mode==='print'&&sourceUrl.protocol==='https:'&&sourceUrl.hostname==='huggingface.co'&&/^\/spaces\/[^/]+\/[^/]+\/?$/.test(sourceUrl.pathname))return saveDesktopPage(chrome,tab,options);
 if(mode==='auto'){
  // A fallback is still the same capture. Keep the user's destination.
  const send=options.request||((m)=>nativeRequest(chrome,m));
  let destination;
  const request=m=>m.action==='capabilities'?(destination??=send(m)):send(m);
  try{return await saveDesktopPage(chrome,tab,{...options,request});}
  catch(error){
   if(error.code!=='GOOGLE_EXPORT_UNAVAILABLE')throw error;
   return saveMode(chrome,tab,'scroll-screenshot',{...options,request,googleFallback:true});
  }
 }
 const metadata=captureMetadata(tab),request=options.request||((m)=>nativeRequest(chrome,m));
 if(mode==='scroll-screenshot'){
  const cap=await request({action:'capabilities'});if(!cap.customCapture)throw Error('Update Atlas desktop to use scrolling screenshots.');
  const result=await withSpacePage(chrome,tab,(source,scoped)=>scrollingScreenshot(scoped,source,options.scrollOptions));
  const filename=(options.googleFallback?'google-export-unavailable-':'')+'scrolling-screenshot'+(result.partial?'-partial':'')+'.png';
  const saved=await request({action:'custom-capture',graphId:cap.graphId,url:tab.url,title:tab.title||'',text:'',mode:'scrolling-screenshot',files:[{name:filename,mimeType:'image/png',data:result.data}]});
  if(!/^[0-9a-f-]{36}$/.test(saved.id||''))throw Error('Atlas did not confirm the save.');return saved.id;
 }
 if(mode==='screenshot'){
  const current=await chrome.tabs.get(tab.id);if(!current.active||current.url!==tab.url)throw Error('Keep the source tab selected while capturing.');
  const data=await chrome.tabs.captureVisibleTab(tab.windowId,{format:'png'}),after=await chrome.tabs.get(tab.id);
  if(!after.active||after.url!==tab.url)throw Error('The selected page changed during capture.');
  if(!data.startsWith('data:image/png;base64,'))throw Error('Chrome did not return a screenshot.');
  return saveCustom(chrome,{url:tab.url,title:tab.title||'',text:'',mode:'screenshot',files:[{name:'screenshot.png',mimeType:'image/png',data:data.split(',')[1]}]},{request});
 }
 if(mode!=='print')throw Error('Unsupported capture mode.');
 const cap=await request({action:'capabilities'});if(cap.version!==2||!cap.graphId)throw Error('Update Atlas desktop.');
 await recordPublicationDate(chrome,tab,metadata.capture);
 let result;try{result=await printTab(chrome,tab.id);}catch(error){if(!/different extension/i.test(error.message))throw error;result=await printableCopy(chrome,tab);}if((await chrome.tabs.get(tab.id)).url!==tab.url)throw Error('Page changed during capture.');
 if(!result?.data||result.data.length>Math.ceil(Math.min(cap.maxBytes,32*1024*1024)/3)*4)throw Error('PDF exceeds the capture limit.');
 const saved=await request({action:'upload',graphId:cap.graphId,data:result.data,metadata});if(!saved.id)throw Error('Atlas did not confirm the save.');return saved.id;
}
