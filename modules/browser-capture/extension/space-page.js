import {waitForTab} from './capture.js';
export async function withSpacePage(chrome,tab,capture){
 const url=new URL(tab.url);
 if(url.hostname!=='huggingface.co'||!/^\/spaces\/[^/]+\/[^/]+\/?$/.test(url.pathname))return capture(tab,chrome);
 const result=await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>[...document.querySelectorAll('iframe[src]')].map(e=>e.src)});
 const urls=[...new Set((result[0]?.result||[]).filter(raw=>{try{const u=new URL(raw);return u.protocol==='https:'&&/^[a-z0-9-]+\.hf\.space$/.test(u.hostname)&&!u.username&&!u.password&&!u.port;}catch{return false;}}))];
 if(urls.length!==1)throw Error('Could not identify the Space article. Open its direct page and retry.');
 const opened=await chrome.tabs.create({url:urls[0],windowId:tab.windowId,active:true});
 let attached=false;const target={tabId:opened.id};
 try{await waitForTab(chrome,opened.id);const source=await chrome.tabs.get(opened.id);if(source.url!==urls[0])throw Error('The embedded page redirected. Open it directly and retry.');await chrome.debugger.attach(target,"1.3");attached=true;
 const scoped={...chrome,tabs:{...chrome.tabs,captureVisibleTab:async()=>{const shot=await chrome.debugger.sendCommand(target,"Page.captureScreenshot",{format:"png",captureBeyondViewport:false,fromSurface:true});return "data:image/png;base64,"+shot.data;}}};
 return await capture(source,scoped);}
 finally{if(attached)await chrome.debugger.detach(target).catch(()=>{});const current=await chrome.tabs.get(opened.id).catch(()=>null);if(current?.url===urls[0]){await chrome.tabs.remove(opened.id);if(current.active)await chrome.tabs.update(tab.id,{active:true}).catch(()=>{});}}
}
