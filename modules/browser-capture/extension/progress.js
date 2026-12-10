// Best-effort page protection: Chrome may suppress beforeunload without prior interaction.
export function pageProgress(enabled,message){
 const key='__atlasCaptureProgress';
 if(!enabled){const state=globalThis[key];if(state){removeEventListener('beforeunload',state.warn);state.element?.remove();delete globalThis[key];}return;}
 if(!globalThis[key]){const warn=event=>{event.preventDefault();event.returnValue='';};addEventListener('beforeunload',warn);globalThis[key]={warn};}
 const state=globalThis[key];
 if(message){if(!state.element){const host=document.createElement('div');host.style.cssText='position:fixed;bottom:20px;right:20px;z-index:2147483647;';const shadow=host.attachShadow({mode:'closed'});const label=document.createElement('div');label.setAttribute('role','status');label.style.cssText='background:#264c3b;color:white;padding:14px 18px;border-radius:10px;font:14px system-ui;max-width:340px;box-shadow:0 2px 12px #0003';shadow.append(label);document.documentElement.append(host);state.element=host;state.label=label;}state.label.textContent=message;}
}
export async function sourceProgress(chrome,tab,work){
 const inject=async args=>{let timer;try{await Promise.race([chrome.scripting.executeScript({target:{tabId:tab.id},func:pageProgress,args}),new Promise(resolve=>{timer=setTimeout(resolve,500);})]);}catch{}finally{clearTimeout(timer);}};
 const update=message=>inject([true,message]);
 const start=Date.now();await update('Saving to Atlas… Retrieving document content, metadata and comments. Keep this tab open.');
 let pending=Promise.resolve();
 const timer=setInterval(()=>{pending=pending.then(()=>update('Saving to Atlas… '+Math.floor((Date.now()-start)/1000)+'s elapsed. Large documents can take longer. Keep this tab open.'));},5000);
 try{return await work();}finally{clearInterval(timer);await pending;await inject([false]);}
}
