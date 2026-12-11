const sizingInstalled=Symbol.for('atlas.htmlFigure.sizing');
export function installFigureSizing(host=globalThis.window){
 if(!host||host[sizingInstalled])return;
 host[sizingInstalled]=true;
 host.addEventListener('message',event=>{
  if(event.data?.type!=='atlas-figure-height'||!Number.isFinite(event.data.height)||event.data.height<0)return;
  const frame=[...host.document.querySelectorAll('iframe[data-auto-height="true"]')].find(f=>f.contentWindow===event.source);
  if(!frame)return;
  const height=Math.min(100000,Math.ceil(event.data.height)+2);
  if(Math.abs(frame.getBoundingClientRect().height-height)>1)frame.style.height=height+'px';
 });
}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Generated markup never enters the parent DOM. Generated scripts and network access
// remain blocked; autoHeight permits only our nonce-protected measurement script.
export function htmlFigure(d){
 if(d.autoHeight)installFigureSizing();
 if(typeof d.html!=='string'||d.html.length>40000||typeof d.title!=='string'||!Number.isInteger(d.height)||d.height<240||d.height>1200)throw Error('Invalid HTML figure');
 const nonce=d.autoHeight?crypto.randomUUID().replaceAll('-',''):'';
 const policy="default-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src 'none'; font-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
 const sizing=d.autoHeight?`<style>html,body{height:auto!important;min-height:0!important;overflow:hidden!important}body{display:flow-root}svg{height:auto;max-width:100%}</style><script nonce="${nonce}">for(const el of document.body.querySelectorAll('*')){const style=getComputedStyle(el);if(['auto','scroll'].includes(style.overflowY)||(style.overflowY==='hidden'&&el.scrollHeight>el.clientHeight+1)){el.style.setProperty('height','auto','important');el.style.setProperty('max-height','none','important');el.style.setProperty('overflow','visible','important')}}${d.externalLinks?`document.addEventListener('click',event=>{const a=event.target.closest('a[href]');if(!a)return;const raw=a.getAttribute('href');if(raw.startsWith('#'))return;try{const u=new URL(raw);if(!['https:','http:'].includes(u.protocol)||u.username||u.password){event.preventDefault();return;}a.target='_blank';a.rel='noopener noreferrer';}catch{event.preventDefault();}},true);`:''}const report=()=>{parent.postMessage({type:'atlas-figure-height',height:Math.ceil(document.body.getBoundingClientRect().height)},'*')};new ResizeObserver(report).observe(document.body);addEventListener('load',report);</script>`:'';
 const framePolicy=d.autoHeight?policy.replace("script-src 'none'","script-src 'nonce-"+nonce+"'"):policy;
 const source='<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+framePolicy+'"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html{color-scheme:light dark}body{margin:0;padding:20px;box-sizing:border-box;font:14px/1.55 system-ui,sans-serif;color:CanvasText;background:transparent}*,*::before,*::after{box-sizing:border-box}svg{max-width:100%}pre{overflow:auto}code{font-family:ui-monospace,monospace}@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}</style></head><body>'+d.html+sizing+'</body></html>';
 return `<figure class="understanding-figure understanding-html-figure"><figcaption>${esc(d.title)}</figcaption><iframe sandbox="${d.autoHeight?'allow-scripts'+(d.externalLinks?' allow-popups allow-popups-to-escape-sandbox':''):''}" data-auto-height="${!!d.autoHeight}" referrerpolicy="no-referrer" title="${esc(d.title)}" style="height:${d.height}px" srcdoc="${esc(source)}"></iframe></figure>`;
}
