import {voyagerSnapshot} from './voyager.js';
import {browserSource} from './source-pages.js';
export const ATLAS='http://127.0.0.1:4173';
export const MAX_PDF=32*1024*1024;
export function captureMetadata(tab){
 const url=new URL(tab.url);
 if(url.protocol==='file:'){
  if(url.hostname||url.pathname.startsWith('//')||!/\.html?$/i.test(url.pathname))throw Error('Local capture supports HTML reports only. Drop other files into Atlas directly.');
  // Chrome sometimes uses the entire local path as the tab title.
  const name=url.pathname.split('/').pop().replace(/\.html?$/i,'');
  let title=name;try{title=decodeURIComponent(name);}catch{}
  title=title.replace(/[\\/:*?"<>|\x00-\x1f]/g,' ').trim().slice(0,150)||'Local report';
  return {filename:title+'.pdf',mimeType:'application/pdf',autoTitle:true,autoSummary:true,nodeIds:[],capture:{protocolVersion:1,method:'chrome-print',local:true,title}};
 }
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('Open a website or local HTML report. Chrome settings cannot be captured.');
 if(['localhost','127.0.0.1'].includes(url.hostname))throw Error('Open the source article rather than Atlas itself.');
 const title=(tab.title||url.hostname).slice(0,180),filename=(title.replace(/[\\/:*?"<>|\x00-\x1f]/g,' ').trim()||'Web page')+'.pdf';
 return {filename,mimeType:'application/pdf',autoTitle:true,autoSummary:true,nodeIds:[],capture:{protocolVersion:1,method:'chrome-print',url:url.href,title}};
}
// Runs in the active page's isolated world. Read structured article metadata only.
export function pagePublicationDate(){
 const valid=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(value)&&Number.isFinite(Date.parse(value));
 const meta=document.querySelector('meta[property="article:published_time"]')?.content;
 if(valid(meta))return meta;
 const canonical=document.querySelector('link[rel=canonical]')?.href;
 const key=value=>{if(!value)return '';try{const u=new URL(value,location.href);return u.origin+u.pathname.replace(/\/$/,'');}catch{return '';}};
 const dates=new Set();
 for(const script of document.querySelectorAll('script[type="application/ld+json"]')){
  if(script.textContent.length>200000)continue;
  let data;try{data=JSON.parse(script.textContent);}catch{continue;}
  for(const node of [...(Array.isArray(data)?data:[data]),...(Array.isArray(data?.['@graph'])?data['@graph']:[])]){
   if(!node||![node['@type']].flat().some(t=>['Article','BlogPosting','NewsArticle'].includes(t)))continue;
   const url=node.url||node.mainEntityOfPage?.['@id']||node.mainEntityOfPage||node['@id'];
   if(typeof url==='string'&&![key(location.href),key(canonical)].includes(key(url)))continue;
   if(valid(node.datePublished))dates.add(node.datePublished);
  }
 }
 return dates.size===1?[...dates][0]:null;
}
export async function recordPublicationDate(chrome,tab,capture){
 try{
  const [{result}={}]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:pagePublicationDate});
  if(typeof result==='string'&&result.length<=40)capture.publishedAt=result;
 }catch{/* Metadata is optional. PDF capture can still proceed. */}
}
// Runs only inside the extension-created Atlas tab, in Chrome's isolated world.
// Same-origin upload keeps Atlas's existing Host/Origin protection unchanged.
export async function uploadInAtlas(base64,metadata){
 if(location.origin!=='http://127.0.0.1:4173')return {error:'Atlas tab navigated away; upload cancelled.'};
 try{
  const bytes=Uint8Array.from(atob(base64),c=>c.charCodeAt(0));
  if(bytes.length>32*1024*1024||new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')throw Error('The browser did not return a valid PDF within the 32 MB limit.');
  const response=await fetch('/api/artifacts/upload',{method:'POST',headers:{'Content-Type':'application/pdf','X-Artifact-Metadata':encodeURIComponent(JSON.stringify(metadata))},body:bytes});
  const data=await response.json();if(!response.ok)throw Error(data.error||'Upload failed.');
  if(!/^[0-9a-f-]{36}$/.test(data.artifact?.id))throw Error('Atlas returned an invalid artifact ID.');
  return {id:data.artifact.id};
 }catch(error){return {error:error.message};}
}
export function waitForTab(chrome,tabId,timeout=20000){return new Promise((resolve,reject)=>{
 let timer;const finish=error=>{clearTimeout(timer);chrome.tabs.onUpdated.removeListener(listener);error?reject(error):resolve();};
 const listener=(id,change)=>{if(id===tabId&&change.status==='complete')finish();};
 chrome.tabs.onUpdated.addListener(listener);timer=setTimeout(()=>finish(Error('Atlas did not load. Start the local server, then try again.')),timeout);
 chrome.tabs.get(tabId).then(tab=>{if(tab.status==='complete')finish();},finish);
});}
export function checkCompatibility(capabilities){
 if(capabilities?.application!=='frontier-atlas'||!Array.isArray(capabilities.protocolVersions))throw Error('Update Atlas on your Mac to use browser capture.');
 if(!capabilities.protocolVersions.includes(1))throw Error('Capture protocol mismatch. Update Save to Atlas and Atlas to compatible versions.');
 if(capabilities.uploadPath!=='/api/artifacts/upload'||!Number.isSafeInteger(capabilities.maxBytes)||capabilities.maxBytes<1)throw Error('Invalid Atlas capture capabilities. Update Atlas.');
 return Math.min(MAX_PDF,capabilities.maxBytes);
}
export async function captureCapabilities(fetcher=fetch){
 let response;try{response=await fetcher(ATLAS+'/api/artifacts/browser-capture',{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(5000)});}catch{throw Error('Cannot reach Atlas. Start the local server at 127.0.0.1:4173.');}
 if(response.status===404)throw Error('Atlas needs an update to support this extension.');
 if(!response.ok)throw Error('Atlas capture is unavailable. Check the local server.');
 const capabilities=await response.json();checkCompatibility(capabilities);return capabilities;
}
export async function captureLimit(fetcher=fetch){return checkCompatibility(await captureCapabilities(fetcher));}
// Serialize the user's loaded main document without touching the original DOM.
export function printableSnapshot(artifactFrame,figures){
 // With allFrames Chrome can invoke this in other accessible frames too.
 if(artifactFrame&&(window===window.top||location.href!==artifactFrame))return null;
 if(artifactFrame&&(!document.body||document.readyState==='loading'||(!document.body.innerText.trim()&&!document.querySelector('svg,img,canvas'))))return null;
 // Prefer semantic article content; link-heavy navigation must not win.
 const candidates=[...document.querySelectorAll('article,[itemprop="articleBody"],main,[role="main"],.article-body,.article-content,.news-release')];
 const scored=candidates.map(node=>{const text=node.textContent?.trim()||'',links=[...node.querySelectorAll('a')].reduce((n,a)=>n+(a.textContent?.length||0),0);return {node,length:text.length,ratio:links/Math.max(1,text.length),paragraphs:node.querySelectorAll('p').length};}).filter(c=>c.length>=500&&c.paragraphs>=3&&c.ratio<.45);
 // Prefer a focused article over a whole main container containing related stories.
 scored.sort((a,b)=>Number(b.node.matches('article,[itemprop="articleBody"],.article-body,.article-content,.news-release'))-Number(a.node.matches('article,[itemprop="articleBody"],.article-body,.article-content,.news-release'))||b.length-a.length);
 let root=scored[0]?.node||document.documentElement,coverage='';
 // A single article often has its title/cover as siblings inside main.
 const main=root.closest('main,[role="main"]');
 if(main&&main!==root&&main.querySelectorAll('article').length===1&&main.textContent.length<=root.textContent.length*2&&[...main.querySelectorAll('img,svg,canvas')].some(media=>!root.contains(media)&&!!(media.compareDocumentPosition(root)&Node.DOCUMENT_POSITION_FOLLOWING)))root=main;
 const host=location.hostname||new URL(location.href).hostname;
 const hostedApp=host.endsWith('.chatgpt.site');
 if(artifactFrame){
  // Preserve the artifact's own styles and rendered layout, without its viewer.
  root=document.documentElement;
 }else if(hostedApp){
  root=document.querySelector('main,[role="main"]')||document.body;
  coverage='Loaded page snapshot: only the currently displayed records and filters are included. Hidden profiles and other application states are not captured.';
 }else if(host==='slack.com'||host.endsWith('.slack.com')){
  const raw=location.pathname.match(/\/p(\d{10})(\d{6})/),stamp=raw?raw[1]+'.'+raw[2]:null;
  const message=stamp?[...document.querySelectorAll('[data-ts],[data-message-id],[data-item-key]')].find(n=>[n.getAttribute('data-ts'),n.getAttribute('data-message-id'),n.getAttribute('data-item-key')].includes(stamp)):null;
  const thread=document.querySelector('.p-thread_view,[data-qa="thread_view"]');
  if(stamp&&!message)throw Error('The linked Slack message is not loaded. Open the permalink and load that message before saving.');
  root=(message?(thread?.contains(message)?thread:message):thread)||document.querySelector('[data-qa="message_pane"],.p-message_pane,[role="main"]');
  if(!root)throw Error('Open the Slack message or thread before saving.');
  coverage='Slack: linked message or currently open thread/conversation, loaded messages only. Expand replies and load older messages before saving if needed. Attachments are linked; their files are not downloaded.';
 }else if(host==='github.com'){
  root=document.querySelector('.repository-content,#repo-content-pjax-container,[data-testid="issue-viewer-container"],main');
  if(!root)throw Error('Open the GitHub repository, pull request or commit before saving.');
  coverage='GitHub: loaded page content only. Collapsed comments, unloaded diffs, and repository files not displayed on this page are not included. Original source links are preserved.';
 }else if(host==='chat.google.com'||host==='mail.google.com'&&location.pathname.startsWith('/chat')){
  root=document.querySelector('[role="main"]');if(!root)throw Error('Open the Google Chat conversation before saving.');
  coverage='Google Chat: loaded conversation only. Unloaded history and attachment files are not included.';
 }
 const voyager=figures&&globalThis.__atlasVoyagerFigures?.figures;
 if(voyager){
  root=document.querySelector('main')||root;
  coverage='Charts and videos are static views. Open the original article for playback and interactive controls.';
 }
 const copy=root.cloneNode(true),reader=root!==document.documentElement;

 const originalNodes=[root,...root.querySelectorAll('*')],copiedNodes=[copy,...copy.querySelectorAll('*')];
 for(let i=0;i<originalNodes.length;i++){
  const original=originalNodes[i];let cloned=copiedNodes[i];
  if(voyager&&original.matches('[data-figure-content]')){
   const index=voyager.indexOf(original);
   if(index<0){cloned.remove();continue;}
   const image=figures[index];
   if(image){
    const img=document.createElement('img');img.src=image;img.alt='Voyager figure '+(index+1);
    img.setAttribute('data-atlas-original-image','');cloned.replaceWith(img);
   }else{
    const note=document.createElement('p');
    note.textContent='Figure '+(index+1)+' was unavailable. View it in the original article.';
    cloned.replaceWith(note);
   }
   continue;
  }
  if(voyager&&original.closest('[data-figure-content]'))continue;
  if(artifactFrame&&document.body.contains(original)){
   const css=getComputedStyle(original);
   if(original.hidden||css.display==='none'){cloned.remove();continue;}
   if(original.tagName==='BUTTON'){
    const label=document.createElement('span');label.append(...cloned.childNodes);
    label.className=original.className;
    label.style.cssText=original.style.cssText;
    // Buttons can be plotted data points. Keep their geometry and paint.
    for(const key of ['display','position','height','width','background-color','color','border','border-radius','padding','box-sizing'])label.style.setProperty(key,css.getPropertyValue(key));
    cloned.replaceWith(label);cloned=label;
   }
   // Some charts use CSS backgrounds as data, including empty elements.
   // Preserve the resolved screen colors even under print-specific resets.
   if(css.backgroundColor&&css.backgroundColor!=='rgba(0, 0, 0, 0)'){
    cloned.style.setProperty('background-color',css.backgroundColor,'important');
    cloned.style.setProperty('color',css.color,'important');
   }
   if(css.display==='grid'&&original.querySelector(':scope > [role="group"] button')){
    cloned.style.setProperty('break-inside','avoid');
    cloned.style.setProperty('break-after','avoid');
   }
  }
  if(hostedApp){
   const css=getComputedStyle(original);
   if(original.hidden||css.display==='none'||css.visibility==='hidden'){cloned.remove();continue;}
   // Directory entries may be buttons: retain their visible labels as static content.
   if(original.tagName==='BUTTON'){const label=document.createElement('p');label.append(...cloned.querySelectorAll('img'));const text=document.createElement('span');text.textContent=(original.innerText||original.textContent).trim().replace(/\s+/g,' ');label.append(text);cloned.replaceWith(label);cloned=label;}
  }
  const figure=original.closest?.('figure');
  const staticFigure=!voyager&&figure&&!!figure.querySelector('input,button,canvas,[role="group"]');
  if(staticFigure){
   if(['INPUT','TEXTAREA','SELECT','BUTTON'].includes(original.tagName)){
    const text=document.createElement('span');
    if(original.tagName==='BUTTON')text.append(...cloned.childNodes);else text.textContent=original.tagName==='SELECT'?original.selectedOptions?.[0]?.textContent||original.value:original.value;
    cloned.replaceWith(text);cloned=text;
   }
   const css=getComputedStyle(original);
   for(const property of ['display','position','top','right','bottom','left','box-sizing','width','height','min-width','max-width','min-height','max-height','padding','margin','border','border-radius','background-color','color','font-family','font-size','font-weight','font-style','line-height','letter-spacing','text-align','text-decoration','vertical-align','white-space','flex-direction','flex-wrap','flex-grow','flex-shrink','flex-basis','align-items','align-self','justify-content','justify-items','justify-self','gap','grid-template-columns','grid-template-rows','grid-column','grid-row','overflow','opacity','visibility','transform','transform-origin'])cloned.style.setProperty(property,css.getPropertyValue(property));
   // Web fonts may be unavailable in the isolated copy. Let compact labels fit fallback glyphs.
   if(!original.children.length&&!['INPUT','TEXTAREA','SELECT','BUTTON'].includes(original.tagName)&&original.textContent.trim()&&original.parentElement&&original.getBoundingClientRect().width<original.parentElement.getBoundingClientRect().width*.8){cloned.style.width='max-content';cloned.style.maxWidth='100%';}
   cloned.setAttribute('data-atlas-graphic','');
   if(original===figure)cloned.setAttribute('data-atlas-static-figure',String(original.getBoundingClientRect().width));
  }
  if(original.tagName==='IMG'){
   // A linked full-size figure can still work when the resize proxy does not.
   const target=original.closest('a[href]')?.href;
   if(target&&original.closest('figure')){
    try{
     const src=new URL(original.src),full=new URL(target);
     if(full.origin===location.origin&&src.origin===full.origin&&src.pathname==='/_next/image'&&src.searchParams.get('url')===full.pathname&&/\.(png|jpe?g|webp|avif)$/i.test(full.pathname)){
      cloned.src=full.href;cloned.setAttribute('data-atlas-original-image','');
     }
    }catch{}
   }
   const width=original.getBoundingClientRect().width;
   if(width>0){cloned.style.cssText+=';width:'+width+'px;max-width:100%;height:auto';cloned.setAttribute('data-atlas-graphic','');}
  }
  if(original.tagName==='CANVAS'&&!original.hidden&&getComputedStyle(original).display!=='none'){
   try{
    if(!original.width||!original.height||original.width*original.height>25000000)throw Error('Canvas exceeds capture limit');
    const data=original.toDataURL('image/png');if(data.length>4*1024*1024)throw Error('Canvas exceeds capture limit');
    const image=document.createElement('img');image.src=data;image.alt=original.getAttribute('aria-label')||'Captured chart';image.width=original.width;image.height=original.height;image.style.cssText='width:'+original.getBoundingClientRect().width+'px;max-width:100%;height:auto;image-rendering:'+getComputedStyle(original).imageRendering;image.setAttribute('data-atlas-graphic','');cloned.replaceWith(image);
   }catch{const note=document.createElement('p');note.textContent='[Interactive graphic could not be captured. Use screenshot capture for this figure.]';cloned.replaceWith(note);}
   continue;
  }
  // Freeze SVG presentation before reader cleanup removes page styles/classes.
  if(original.namespaceURI==='http://www.w3.org/2000/svg'){
   const paint=getComputedStyle(original);
   for(const property of ['fill','fill-opacity','stroke','stroke-width','stroke-opacity','stroke-dasharray','stroke-linecap','stroke-linejoin','opacity','color','font-family','font-size','font-weight','font-style','text-anchor','dominant-baseline','visibility','display','clip-path','mask','filter','marker-start','marker-mid','marker-end']){
    let value=paint.getPropertyValue(property);value=value.replace(/url\(["']?[^)"']*#([^)"']+)["']?\)/g,'url(#$1)');
    if(value)cloned.style.setProperty(property,value);
   }
  }
  if(!(original.scrollHeight>original.clientHeight+4||original.scrollWidth>original.clientWidth+4))continue;
  const css=getComputedStyle(original);
  if(/(auto|scroll|hidden|clip)/.test(css.overflow+' '+css.overflowX+' '+css.overflowY)&&(original.scrollHeight>original.clientHeight+4||original.scrollWidth>original.clientWidth+4)){
   for(const [key,value] of Object.entries({overflow:'visible',height:'auto','max-height':'none','max-width':'none',contain:'none'}))cloned.style.setProperty(key,value,'important');
  }
 }

 if(reader){
  copy.querySelectorAll('style,link,nav,[role="navigation"],[hidden],[aria-hidden="true"],.share-tools,.social-share,.cookie-banner,.headerlink'+(hostedApp?'':',aside,[role="complementary"]')).forEach(n=>{if(n.getAttribute('aria-hidden')==='true'&&n.hasAttribute('data-atlas-graphic')){n.removeAttribute('aria-hidden');return;}n.remove();});
  // Preserve groups of sibling linked cards, without importing site CSS.
  for(const card of copy.querySelectorAll('a[href]:has(> :is(h2,h3,h4)):has(> p)')){
   const group=card.parentElement;
   if(group?.children.length>1&&[...group.children].every(n=>n.matches('a[href]')))group.setAttribute('data-atlas-cards','');
  }
  // Keep semantic content, tables and graphics, but discard site layout constraints.
  for(const node of [copy,...copy.querySelectorAll('*')]){
   if(!node.closest('svg')&&!node.hasAttribute('data-atlas-graphic'))node.removeAttribute('style');node.removeAttribute('class');
   if(!node.closest('svg')){node.removeAttribute('width');node.removeAttribute('height');}
  }
 }
 // Preserve lightbox images while discarding their interactive button wrappers.
 copy.querySelectorAll('button').forEach(button=>{const images=[...button.querySelectorAll('img')];if(images.length)button.replaceWith(...images);});
 copy.querySelectorAll('video,audio,source,track,script,iframe,frame,frameset,object,embed,form,input,textarea,select,button,meta,base').forEach(n=>n.remove());
 copy.querySelectorAll('link').forEach(n=>{if(n.rel!=='stylesheet')n.remove();});
 for(const node of copy.querySelectorAll('*')){
  for(const attr of [...node.attributes])if(/^on/i.test(attr.name)||attr.name==='srcdoc')node.removeAttribute(attr.name);
  for(const attr of ['src','href','poster'])if(node.hasAttribute(attr)){try{const url=new URL(node.getAttribute(attr),document.baseURI);if(['http:','https:','data:'].includes(url.protocol))node.setAttribute(attr,url.href);else node.removeAttribute(attr);}catch{node.removeAttribute(attr);}}
  node.removeAttribute('srcset');
  // The detached copy pins currentSrc and loads eagerly. Leaving sizes=auto
  // enables Chromium's 300x150 intrinsic-size placeholder after width/height
  // cleanup, vertically squeezing otherwise valid landscape/portrait images.
  node.removeAttribute('sizes');
 }
 // currentSrc preserves responsive image choice; lazy images get a normal src.
 const originals=[...document.images];for(const img of copy.querySelectorAll('img')){const original=originals.find(i=>i.getAttribute('src')===img.getAttribute('src')||i.src===img.src);if(!img.hasAttribute('data-atlas-original-image')&&original?.currentSrc&&/^(https?:|data:)/i.test(original.currentSrc))img.src=original.currentSrc;img.loading='eager';}
 if(artifactFrame){
  // Never load the frame's scripts, private viewer URLs or nested frames in the print tab.
  copy.querySelectorAll('link').forEach(el=>el.remove());
  for(const link of copy.querySelectorAll('a[href]'))if(link.href.startsWith(location.origin+'/'))link.removeAttribute('href');
 }
 let html='<!doctype html>'+copy.outerHTML;
 if(reader){
  const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const heading=copy.querySelector('h1')?'':'<h1>'+escape(document.title)+'</h1>';
  html='<!doctype html><html data-atlas-reader="true"><head><meta charset="utf-8"><title>'+escape(document.title)+'</title></head><body><header class="atlas-source"><p>'+escape(location.href)+'</p>'+(coverage?'<p>'+escape(coverage)+'</p>':'')+'</header><main>'+heading+copy.outerHTML+'</main></body></html>';
 }
if(html.length>8*1024*1024)throw Error('Printable page exceeds 8 MB. Use Print → Save as PDF.');return html;
}
// Print-only overrides expand loaded nested scroll panes; the live screen is unchanged.
export function preparePrint(token,restore=false){
 const key='data-atlas-print-'+token;
 if(restore){document.getElementById(key)?.remove();for(const node of document.querySelectorAll('['+key+']'))node.removeAttribute(key);return;}
 let width=Math.max(816,document.documentElement.clientWidth),rules=[];
 for(const node of document.querySelectorAll('body *')){
  const box=node.getBoundingClientRect();if(box.width<100||box.height<40)continue;
  const css=getComputedStyle(node);
  if(!/(auto|scroll|hidden|clip)/.test(css.overflow+' '+css.overflowX+' '+css.overflowY)||node.scrollWidth<=node.clientWidth+4&&node.scrollHeight<=node.clientHeight+4)continue;
  width=Math.max(width,Math.min(3000,node.scrollWidth));
  node.setAttribute(key,String(rules.length));
  if(node.scrollWidth>node.clientWidth+4)rules.push('['+key+'="'+rules.length+'"]{min-width:'+Math.min(3000,node.scrollWidth)+'px!important;}');
 }
 rules.push('['+key+']{overflow:visible!important;max-height:none!important;height:auto!important;max-width:none!important;contain:none!important;}');
 // Chromium can suppress background graphics even on a fully loaded page.
 rules.push('*,*::before,*::after{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important}');
 rules.push('li,tr,figure{break-inside:avoid}h1,h2,h3,h4{break-after:avoid}');
 rules.push('article :is(figure,a:has(>figure),a:has(>h3):has(>p),dl>div){break-inside:avoid!important}article figure>img:only-of-type{max-height:9in!important;object-fit:contain!important;height:auto!important;max-width:100%!important}');
 rules.push('html,body{overflow:visible!important;height:auto!important;max-height:none!important;}');
 const style=document.createElement('style');style.id=key;style.textContent='@media print{'+rules.join('')+'}';document.head.append(style);
 return width;
}
export async function printTab(chrome,tabId){
 const target={tabId},token=crypto.randomUUID();let attached=false,prepared=false;
 try{
  await chrome.debugger.attach(target,'1.3');attached=true;
  prepared=true;const measured=await chrome.debugger.sendCommand(target,'Runtime.evaluate',{expression:'('+preparePrint.toString()+')('+JSON.stringify(token)+')',returnByValue:true});
  if(measured?.exceptionDetails)throw Error('Could not expand the page for printing.');
  const width=Math.min(32,Math.max(8.5,(Number(measured?.result?.value)||816)/96+.5));
  return await chrome.debugger.sendCommand(target,'Page.printToPDF',{printBackground:true,preferCSSPageSize:false,paperWidth:width,paperHeight:11.7,displayHeaderFooter:false,transferMode:'ReturnAsBase64'});
 }finally{
  if(prepared)await chrome.debugger.sendCommand(target,'Runtime.evaluate',{expression:'('+preparePrint.toString()+')('+JSON.stringify(token)+',true)'}).catch(()=>{});
  if(attached)await chrome.debugger.detach(target).catch(()=>{});
 }
}
// A published Claude report can be many pages taller than its viewer.
export async function claudeArtifactSnapshot(chrome,tab){
 const target={tabId:tab.id};
 const observed=await chrome.scripting.executeScript({target,func:()=>{
  const frames=[...document.querySelectorAll('iframe#frame-content[src]')].filter(f=>f.offsetWidth&&f.offsetHeight);
  return frames.length===1?frames[0].src:null;
 }});
 let frame;try{frame=new URL(observed[0]?.result);}catch{}
 if(!frame||frame.protocol!=='https:'||frame.username||frame.password||frame.port||!/^[-a-z0-9]+\.frame\.claudeusercontent\.com$/.test(frame.hostname))throw Error('Open the published Claude artifact and wait for the report to appear before saving.');
 const results=await chrome.scripting.executeScript({target:{...target,allFrames:true},func:printableSnapshot,args:[frame.href]});
 const copies=results.filter(r=>r.frameId!==0&&typeof r.result==='string'&&r.result.trim());
 if(copies.length!==1)throw Error('Could not read the Claude report frame. Check extension site access, reload the artifact and retry.');
 return copies[0].result;
}
export async function printableCopy(chrome,tab,{html:providedHtml}={}){
 if(providedHtml===undefined&&browserSource(tab.url)==='voyager')providedHtml=await voyagerSnapshot(chrome,tab,printableSnapshot);
 const captured=providedHtml===undefined?await chrome.scripting.executeScript({target:{tabId:tab.id},func:printableSnapshot}):null;
 const html=providedHtml??captured[0]?.result;if(typeof html!=='string')throw Error('Could not read the loaded article.');
 const nonce=crypto.randomUUID();let temporary;
 try{
  temporary=await chrome.tabs.create({url:chrome.runtime.getURL('print.html')+'#'+nonce,active:false});await waitForTab(chrome,temporary.id);
  const ready=await chrome.runtime.sendMessage({type:'atlas:prepare-print',nonce,html});if(!ready?.ready)throw Error(ready?.error||'Printable copy did not become ready.');
  return await printTab(chrome,temporary.id);
 }finally{if(temporary)await chrome.tabs.remove(temporary.id).catch(()=>{});}
}
// Fixed same-origin URL import. Provider credentials remain exclusively in Atlas.
export async function importUrlInAtlas(url,readerOnly=false){
 if(location.origin!=='http://127.0.0.1:4173')return {error:'Atlas tab navigated away; import cancelled.'};
 try{
  const response=await fetch('/api/artifacts/browser-capture/url',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url,readerOnly})});
  const data=await response.json();if(!response.ok)throw Error(data.error||'Dedicated source import failed.');
  if(data.supported===false)return {unsupported:true};
  if(!/^[0-9a-f-]{36}$/.test(data.artifact?.id))throw Error('Atlas returned an invalid artifact ID.');
  return {id:data.artifact.id};
 }catch(error){return {error:error.message};}
}
// activeTab grants temporary access to the clicked source origin; no cookie export.
export async function originalPdf(url,limit,{fetcher=fetch}={}){
 let response;try{response=await fetcher(url,{credentials:'include',signal:AbortSignal.timeout(45000)});}catch{throw Error('Could not download this PDF through Chrome. Download it from the PDF viewer and drop the saved file into Atlas.');}
 if(!response.ok){await response.body?.cancel();throw Error(`PDF download returned HTTP ${response.status}. Download it from Chrome’s PDF viewer and drop the file into Atlas.`);}
 const reader=response.body?.getReader();if(!reader)throw Error('PDF download was empty.');
 const chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit)throw Error('PDF exceeds the browser capture size limit. Download it and upload the saved file.');chunks.push(value);}}
 catch(error){await reader.cancel().catch(()=>{});throw error;}finally{reader.releaseLock();}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length;}
 if(new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')throw Error('The source returned a web page instead of a PDF. Download the PDF from Chrome’s viewer and drop the file into Atlas.');
 let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
 return {data:btoa(binary)};
}
export async function savePage(chrome,tab,{fetcher=fetch,pdfFetcher=fetch}={}){
 const metadata=captureMetadata(tab);if(metadata.capture.local)throw Error('Use Save to Atlas with the desktop app for local reports.');
 const capabilities=await captureCapabilities(fetcher),limit=checkCompatibility(capabilities);let result,destination;
 const before=await chrome.tabs.get(tab.id);if(before.url!==tab.url)throw Error('The page changed. Wait for it to finish loading, then try again.');
 const pdf=/\.pdf$/i.test(new URL(tab.url).pathname);
 if(pdf){
  if(!capabilities.originalPdfUpload)throw Error('Update Atlas to support original PDF capture.');
  result=await originalPdf(tab.url,limit,{fetcher:pdfFetcher});metadata.capture.method='chrome-pdf';
 }
 const kind=browserSource(tab.url),browser=kind==='voyager'||kind==='chatgpt-site'||kind==='claude-artifact';
 if(!pdf&&(!browser||capabilities.bodyReader)&&capabilities.urlImportPath==='/api/artifacts/browser-capture/url'){
  destination=await chrome.tabs.create({url:ATLAS+'/artifacts',active:false});await waitForTab(chrome,destination.id);
  const outcomes=await chrome.scripting.executeScript({target:{tabId:destination.id},func:importUrlInAtlas,args:browser?[tab.url,true]:[tab.url]});
  const imported=outcomes[0]?.result;
  if(imported?.id){await chrome.tabs.update(destination.id,{url:ATLAS+'/artifact/'+imported.id,active:true});return imported.id;}
  if(!imported?.unsupported)throw Error(imported?.error||'Dedicated source import failed.');
 }
 if(!pdf&&(!browser||kind==='voyager'))await recordPublicationDate(chrome,tab,metadata.capture);
 if(kind==='claude-artifact')result=await printableCopy(chrome,tab,{html:await claudeArtifactSnapshot(chrome,tab)});
 else if(!pdf&&browser)result=await printableCopy(chrome,tab);
 else if(!pdf)try{result=await printTab(chrome,tab.id);}
 catch(error){if(!/different extension/i.test(error.message))throw Error('Printing failed: '+error.message);result=await printableCopy(chrome,tab);}
 const after=await chrome.tabs.get(tab.id);if(after.url!==tab.url)throw Error('The page navigated during capture. Please try again.');
 if(!result?.data||result.data.length>Math.ceil(limit/3)*4)throw Error('Page PDF is empty or exceeds 32 MB. Use Chrome Print → Save as PDF and upload it manually.');
 destination??=await chrome.tabs.create({url:ATLAS+'/artifacts',active:false});
 await waitForTab(chrome,destination.id);
 const outcomes=await chrome.scripting.executeScript({target:{tabId:destination.id},func:uploadInAtlas,args:[result.data,metadata]});
 const uploaded=outcomes[0]?.result;if(!uploaded?.id)throw Error(uploaded?.error||'Could not upload. Make sure Atlas is running locally.');
 await chrome.tabs.update(destination.id,{url:ATLAS+'/artifact/'+uploaded.id,active:true});
 return uploaded.id;
}
