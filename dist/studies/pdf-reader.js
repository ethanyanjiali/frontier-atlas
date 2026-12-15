export const isPdfPageUrl=url=>typeof url==='string'&&/^\/api\/artifacts\/[0-9a-f-]{36}(?:\/attachment\/[0-9a-f-]{36})?\/page\/\d+\?source=[a-f0-9]{64}$/.test(url);
// One axis per wheel/trackpad gesture, reset after momentum has stopped.
export function scrollAxisLock(){let axis=null,last=-Infinity;return ({x,y,time,shift=false})=>{if(shift&&!x){x=y;y=0;}if(!x&&!y)return {x:0,y:0};if(time-last>180)axis=Math.abs(x)>Math.abs(y)?'x':'y';last=time;return axis==='x'?{x,y:0}:{x:0,y};};}
export function pdfPixelWidth(cssWidth,dpr=1){return Math.min(5600,Math.max(1400,Math.ceil(cssWidth*dpr/200)*200));}
export function normalizePdfZoom(value){return Number.isFinite(value)?Math.min(3,Math.max(.5,Math.round(value*100)/100)):1;}
// PDF presentation is replaceable; annotations remain exact Study source offsets.
export function verifiedPageItems(page, layer, source) {
 if(!Number.isFinite(layer.width)||layer.width<=0||!Number.isFinite(layer.height)||layer.height<=0||layer.text!==source.slice(page.start,page.end))throw Error('PDF text does not match this saved Study. Text selection is disabled to protect annotation anchors.');
 return layer.items.filter(i=>i.text&&[i.start,i.end,i.x,i.y,i.width,i.height,i.angle].every(Number.isFinite)&&i.start>=0&&i.end<=layer.text.length&&i.end-i.start===i.text.length&&layer.text.slice(i.start,i.end)===i.text).map(i=>({...i,start:page.start+i.start,end:page.start+i.end}));
}
export function mountPdfReader({host,pages,source,markup,onLoaded=()=>{},zoom=1}){
 let disposed=false,currentZoom=normalizePdfZoom(zoom);const loaded=[];const near=new Set();let qualityTimer;const lock=scrollAxisLock();
 const wheel=e=>{if(e.ctrlKey)return;const unit=e.deltaMode===1?16:e.deltaMode===2?host.clientHeight:1;const delta=lock({x:e.deltaX*unit,y:e.deltaY*unit,time:performance.now(),shift:e.shiftKey});e.preventDefault();host.scrollBy({left:delta.x,top:delta.y,behavior:'instant'});};host.addEventListener('wheel',wheel,{passive:false});
 host.replaceChildren();
 function sharpen(el){const image=el.querySelector('img'),width=pdfPixelWidth(el.clientWidth,devicePixelRatio||1);if(width<=Number(image.dataset.resolution||1400)||width===Number(image.dataset.pending))return;image.dataset.pending=width;const next=new Image();next.onload=()=>{if(disposed||Number(image.dataset.pending)!==width)return;image.src=next.src;image.dataset.resolution=width;delete image.dataset.pending;};next.onerror=()=>{if(Number(image.dataset.pending)===width)delete image.dataset.pending;};next.src=pages.find(p=>p.page===Number(el.dataset.page)).url+'&width='+width;}
 const qualityObserver=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting){near.add(entry.target);sharpen(entry.target);}else near.delete(entry.target);}}, {root:host,rootMargin:'300px'});
 function scheduleQuality(){clearTimeout(qualityTimer);qualityTimer=setTimeout(()=>{for(const el of near)sharpen(el);},180);}

 const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);load(entry.target);}}, {root:host,rootMargin:'600px'});
 function layout(){const style=getComputedStyle(host),width=Math.min(1100,host.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight))*currentZoom;for(const el of host.querySelectorAll('.pdf-reader-page'))el.style.width=Math.max(1,width)+'px';for(const row of loaded)size(row);scheduleQuality();}
 const resize=new ResizeObserver(layout);resize.observe(host);
 function size(row){const scale=row.el.clientWidth/row.layer.width;row.el.style.height=row.layer.height*scale+'px';for(const [i,span] of row.spans.entries()){const item=row.items[i];Object.assign(span.style,{left:item.x*scale+'px',top:item.y*scale+'px',fontSize:item.height*scale+'px',fontFamily:item.fontFamily||'sans-serif',fontWeight:item.fontWeight||'400',fontStyle:item.fontStyle||'normal',transform:'none'});const measured=span.getBoundingClientRect().width;span.style.transform=`rotate(${item.angle}rad) scaleX(${measured>0&&item.width>0?item.width*scale/measured:1})`;}}
 async function load(el){const page=pages.find(p=>p.page===Number(el.dataset.page));
  try{const response=await fetch(page.url+'&layer=text&textVersion=3',{signal:AbortSignal.timeout(35000)});if(!response.ok)throw Error('Could not load selectable PDF text.');const layer=await response.json();if(disposed)return;const items=verifiedPageItems(page,layer,source);const text=document.createElement('div');text.className='pdf-text-layer';const spans=items.map(item=>{const span=document.createElement('span');span.className='source-block';span.dataset.start=item.start;span.innerHTML=markup(item);text.append(span);return span;});el.append(text);const row={el,layer,items,spans};loaded.push(row);size(row);resize.observe(el);if(items.length)el.querySelector('.pdf-loading')?.remove();else el.querySelector('.pdf-loading').textContent='No selectable text on this page.';onLoaded();
  }catch(error){if(!disposed){const status=el.querySelector('.pdf-loading');if(status)status.textContent=error.message;}}
 }
 for(const page of pages){
  if(!isPdfPageUrl(page.url))continue;
  const figure=document.createElement('figure');
  figure.className='pdf-reader-page';figure.id='pdf-page-'+page.page;figure.dataset.page=page.page;
  const image=document.createElement('img');
  image.loading='lazy';image.draggable=false;image.alt='Original PDF page '+page.page;
  const label=document.createElement('span');label.className='pdf-page-number';label.textContent='Page '+page.page;
  const status=document.createElement('p');status.className='pdf-loading';status.textContent='Loading selectable page…';
  // Image and selectable text finish independently. Text success must not clear an image error.
  const failure=document.createElement('p');failure.className='pdf-image-error';failure.setAttribute('role','status');
  const retry=document.createElement('button');retry.type='button';retry.textContent='Retry';
  failure.append('Could not display PDF page '+page.page+'. You can also read it in Structured view. ',retry);
  retry.onclick=()=>{retry.disabled=true;image.src=page.url;};
  image.onerror=()=>{if(disposed)return;retry.disabled=false;figure.append(failure);};
  image.onload=()=>{
   failure.remove();
   if(!figure.style.height)figure.style.aspectRatio=image.naturalWidth+'/'+image.naturalHeight;
  };
  image.src=page.url;
  figure.append(image,label,status);host.append(figure);observer.observe(figure);qualityObserver.observe(figure);
 }
 layout();
 return {setZoom(value){const top=host.getBoundingClientRect().top,anchor=[...host.children].find(el=>el.getBoundingClientRect().bottom>top),before=anchor?.getBoundingClientRect(),fraction=before?(top-before.top)/before.height:0;currentZoom=normalizePdfZoom(value);layout();if(anchor){const after=anchor.getBoundingClientRect();host.scrollTo({top:host.scrollTop+after.top-top+fraction*after.height,behavior:'instant'});}return currentZoom;},update(){for(const row of loaded)row.spans.forEach((span,i)=>{const html=markup(row.items[i]);if(span.innerHTML!==html)span.innerHTML=html;});},destroy(){disposed=true;clearTimeout(qualityTimer);host.removeEventListener('wheel',wheel);observer.disconnect();qualityObserver.disconnect();resize.disconnect();}};
}
