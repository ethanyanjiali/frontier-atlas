// Isolated DOM/print fixture: never opens a real site or library.
import {app,BrowserWindow} from 'electron';import assert from 'node:assert/strict';import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {preparePrint,printableSnapshot} from '../modules/browser-capture/extension/capture.js';
import sharp from 'sharp';
import {voyagerSnapshot} from '../modules/browser-capture/extension/voyager.js';
import {getDocumentProxy,getResolvedPDFJS,renderPageAsImage} from 'unpdf';
const profile=await mkdtemp(join(tmpdir(),'atlas-capture-layout-'));app.setPath('userData',profile);
app.on('window-all-closed',()=>{}); // Let the fixture report failures after cleanup.
app.whenReady().then(async()=>{app.dock?.hide();const w=new BrowserWindow({show:false,width:1200,height:800,webPreferences:{contextIsolation:true,sandbox:true}});
try{
 await w.loadURL('data:text/html,'+encodeURIComponent('<html><head><style>#pane{width:320px;height:120px;overflow:auto}#content{width:1600px;height:1800px}td{padding:20px}</style></head><body><main><h1>Internal report</h1><div id="pane"><div id="content"><table><tr><td>Left cell</td><td>Right cell</td></tr></table><p style="margin-top:1600px">Last loaded row</p></div></div></main></body></html>'));
 const width=await w.webContents.executeJavaScript('('+preparePrint.toString()+')("fixture")');assert.ok(width>=1600);
 await w.webContents.debugger.attach('1.3');await w.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{media:'print'});
 const layout=await w.webContents.executeJavaScript('({width:document.querySelector("#pane").getBoundingClientRect().width,height:document.querySelector("#pane").getBoundingClientRect().height,overflow:getComputedStyle(document.querySelector("#pane")).overflow})');assert.ok(layout.width>=1600);assert.ok(layout.height>=1800);assert.equal(layout.overflow,'visible');
 const pdf=await w.webContents.printToPDF({pageSize:{width:17.2,height:11.7},printBackground:true});assert.ok(pdf.length>1000);
 await w.webContents.executeJavaScript('('+preparePrint.toString()+')("fixture",true)');await w.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{media:'screen'});
 assert.equal(await w.webContents.executeJavaScript('document.querySelector("#pane").getBoundingClientRect().width'),320);
 const snapshot=await w.webContents.executeJavaScript('('+printableSnapshot.toString()+')()');assert.match(snapshot,/Last loaded row/);assert.match(snapshot,/overflow: visible/);
 const editorial='<article><h1>Funding roundup</h1>'+('<div class="text-block">A full editorial paragraph about startup funding and its investors. </div>'.repeat(12))+'<dl><div><dt>Round</dt><dd>Series F</dd></div></dl><button onclick="alert(1)"><img src="https://example.test/chart.png" alt="Funding chart"><span>Zoom</span></button></article>';
 await w.loadURL('data:text/html,'+encodeURIComponent(editorial));
 const editorialCopy=await w.webContents.executeJavaScript('('+printableSnapshot.toString()+')()');assert.match(editorialCopy,/Funding chart/);assert.match(editorialCopy,/Series F/);assert.match(editorialCopy,/full editorial paragraph/);assert.doesNotMatch(editorialCopy,/<button|onclick=/);assert.equal(await w.webContents.executeJavaScript('document.querySelectorAll("button img").length'),1);
 const article='<article><h1>Data format</h1>'+('<p>NVFP4 has one sign bit, two exponent bits and one mantissa bit. </p>'.repeat(12))+'<svg viewBox="0 0 900 220"><defs><style>.sign{fill:#9db4d0;stroke:#333}.exp{fill:#d9a066;stroke:#333}.mantissa{fill:#a8d99c;stroke:#333}.label{font:16px sans-serif;fill:black;text-anchor:middle}</style></defs><rect class="sign" x="10" y="20" width="28" height="40"/><rect class="exp" x="44" y="20" width="28" height="40"/><rect class="mantissa" x="78" y="20" width="28" height="40"/><text class="label" x="24" y="46">0</text></svg></article>';
 await w.loadURL('data:text/html,'+encodeURIComponent(article));
 const colored=await w.webContents.executeJavaScript('('+printableSnapshot.toString()+')()');
 await w.webContents.executeJavaScript(await readFile(new URL('../modules/browser-capture/extension/purify.min.js',import.meta.url),'utf8'));
 const clean=await w.webContents.executeJavaScript('DOMPurify.sanitize('+JSON.stringify(colored)+',{WHOLE_DOCUMENT:true})');
 await w.loadURL('data:text/html,'+encodeURIComponent(clean));
 const colors=await w.webContents.executeJavaScript('[...document.querySelectorAll("svg rect")].map(n=>getComputedStyle(n).fill)');assert.deepEqual(colors,['rgb(157, 180, 208)','rgb(217, 160, 102)','rgb(168, 217, 156)']);
 assert.match(await w.webContents.executeJavaScript('getComputedStyle(document.querySelector("svg text")).fontSize'),/16px/);
 await writeFile('/private/tmp/atlas-svg-extension.pdf',await w.webContents.printToPDF({printBackground:true}));
 await w.loadURL('data:text/html,'+encodeURIComponent('<main><header><h1>Training article</h1></header><figure><img hidden src="monet.svg"><canvas style="width:768px;height:492px" width="192" height="123" aria-label="Monet cover"></canvas><figcaption>Monet cover caption</figcaption></figure>'+article+'</main>'));
 await w.webContents.executeJavaScript('(()=>{const c=document.querySelector("canvas").getContext("2d");c.fillStyle="#9db4d0";c.fillRect(0,0,192,123)})()');
 const cover=await w.webContents.executeJavaScript('('+printableSnapshot.toString()+')()');assert.match(cover,/Monet cover caption/);assert.match(cover,/width: 768px/);assert.match(cover,/data:image\/png;base64/);assert.doesNotMatch(cover,/<canvas/);
 assert.equal(await w.webContents.executeJavaScript('document.querySelectorAll("canvas").length'),1);
 // Substack-style responsive images: sizes=auto supplies a 300x150 fallback
 // after the detached reader removes width/height. Loaded pixels alone do not fix it.
 const imageCases=[{name:'cover',width:400,height:400,lazy:false},{name:'landscape',width:400,height:220,lazy:true},{name:'portrait',width:400,height:600,lazy:true}];
 const pictures=[];
 for(const c of imageCases){
  const pixels=await sharp({create:{width:c.width,height:c.height,channels:3,background:c.lazy?'#3689ac':'#4d965b'}}).png().toBuffer(),src='data:image/png;base64,'+pixels.toString('base64');
  pictures.push(`<figure><picture><source srcset="${src} ${c.width}w" sizes="${c.lazy?'auto, ':''}100vw"><img alt="${c.name}" src="${src}" srcset="${src} ${c.width}w" sizes="${c.lazy?'auto, ':''}100vw" loading="${c.lazy?'lazy':'eager'}" width="${c.width}" height="${c.height}"></picture><figcaption>${c.name}</figcaption></figure>`);
 }
 await w.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('<style>article{width:728px}img{width:100%;height:auto}</style><article><h1>Responsive article images</h1>'+('<p>A synthetic article paragraph with enough source text to select the semantic reader.</p>'.repeat(12))+pictures.join('')+'</article>'));
 await w.webContents.executeJavaScript(`document.querySelector('article').insertAdjacentHTML('beforeend','<div><a href="https://example.org/a"><p>Layer</p><h3>Alpha</h3><p>First</p></a><a href="https://example.org/b"><p>Layer</p><h3>Beta</h3><p>Second</p></a></div>')`);
 const imageSourceBefore=await w.webContents.executeJavaScript('document.documentElement.outerHTML');
 const responsive=await w.webContents.executeJavaScript('('+printableSnapshot.toString()+')()');
 assert.equal(await w.webContents.executeJavaScript('document.documentElement.outerHTML'),imageSourceBefore,'capture must not alter source responsive hints');
 async function loadPrintableCopy(html){
  await w.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('<style>'+await readFile(new URL('../modules/browser-capture/extension/print.css',import.meta.url),'utf8')+'</style><body></body>'));
  await w.webContents.executeJavaScript(await readFile(new URL('../modules/browser-capture/extension/purify.min.js',import.meta.url),'utf8'));
  await w.webContents.executeJavaScript('window.chrome={runtime:{id:"fixture",onMessage:{addListener:fn=>{window.prepare=fn;}}}};void 0');
  await w.webContents.executeJavaScript(await readFile(new URL('../modules/browser-capture/extension/print.js',import.meta.url),'utf8'));
  const prepared=await w.webContents.executeJavaScript('new Promise(resolve=>window.prepare('+JSON.stringify({type:'atlas:prepare-print',nonce:'',html})+',{id:"fixture"},resolve))');
  assert.equal(prepared.ready,true,prepared.error);
 }
 await loadPrintableCopy(responsive);
 assert.equal(await w.webContents.executeJavaScript('document.querySelectorAll("[data-atlas-cards]>a").length'),2);
 assert.equal(await w.webContents.executeJavaScript('getComputedStyle(document.querySelector("[data-atlas-cards]")).display'),'grid');
 await w.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{media:'print'});
 const ratios=await w.webContents.executeJavaScript('[...document.images].map(i=>{const b=i.getBoundingClientRect();return {name:i.alt,ratio:b.width/b.height,natural:i.naturalWidth/i.naturalHeight,contain:getComputedStyle(i).contain};})');
 for(const c of imageCases){const r=ratios.find(r=>r.name===c.name);assert.ok(Math.abs(r.ratio-c.width/c.height)<.01,c.name+' must preserve its aspect ratio: '+JSON.stringify(r));}
 const responsivePdf=await w.webContents.printToPDF({printBackground:true,preferCSSPageSize:true});
 await writeFile('/private/tmp/atlas-responsive-images-fixture.pdf',responsivePdf);
 const printed=await getDocumentProxy(new Uint8Array(responsivePdf)),{OPS,Util}=await getResolvedPDFJS(),printedImages=[];
 try{
  for(let n=1;n<=printed.numPages;n++){
   const ops=await (await printed.getPage(n)).getOperatorList(),stack=[];let matrix=[1,0,0,1,0,0];
   for(let i=0;i<ops.fnArray.length;i++){
    const op=ops.fnArray[i],args=ops.argsArray[i];
    if(op===OPS.save)stack.push([...matrix]);
    else if(op===OPS.restore)matrix=stack.pop();
    else if(op===OPS.transform)matrix=Util.transform(matrix,args);
    else if(op===OPS.paintImageXObject)printedImages.push({width:args[1],height:args[2],ratio:Math.hypot(matrix[0],matrix[1])/Math.hypot(matrix[2],matrix[3])});
   }
  }
  for(const c of imageCases){const image=printedImages.find(i=>i.width===c.width&&i.height===c.height);assert.ok(image&&Math.abs(image.ratio-c.width/c.height)<.01,c.name+' must retain its proportions in the saved PDF');}
 }finally{await printed.loadingTask.destroy();}
 await w.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{media:'screen'});
 console.log('PASS: eager square and lazy landscape/portrait images preserve proportions through snapshot, sanitizer, print preparation and saved PDF.');
 // Authenticated SPA fixture reproduces the user's empty print target and button-based roster.
 const site='<html><head><style>@media print{body>:not(#print-document){display:none!important}#print-document{display:block}}#print-document{display:none}</style></head><body><main><h1>Piñata Team Directory</h1><section><h2>People directory</h2><button onclick="alert(1)">Chris Leary — Silicon design</button><button>Richard Ho — Hardware</button><aside><h3>Selected person</h3><p>Verified public evidence for selected person.</p><a href="https://example.test/evidence">Evidence source</a></aside><div hidden>Private hidden record</div></section></main><article id="print-document"></article></body></html>';
 await w.webContents.session.protocol.handle('https',()=>new Response(site,{headers:{'Content-Type':'text/html; charset=utf-8'}}));
 await w.loadURL('https://directory.example.chatgpt.site/');
 const sourceBefore=await w.webContents.executeJavaScript('document.documentElement.outerHTML');
 const directoryCopy=await w.webContents.executeJavaScript('('+printableSnapshot.toString()+')()');
 assert.match(directoryCopy,/Piñata Team Directory/);assert.match(directoryCopy,/Loaded page snapshot/);assert.match(directoryCopy,/Chris Leary/);assert.match(directoryCopy,/Verified public evidence/);assert.match(directoryCopy,/https:\/\/example.test\/evidence/);
 assert.doesNotMatch(directoryCopy,/<button|onclick=|Private hidden record|print-document|@media print/);
 assert.equal(await w.webContents.executeJavaScript('document.documentElement.outerHTML'),sourceBefore);
 await w.webContents.session.protocol.unhandle('https');
 await w.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(directoryCopy));
 await w.webContents.insertCSS(await readFile(new URL('../modules/browser-capture/extension/print.css',import.meta.url),'utf8'));
 await w.webContents.executeJavaScript('document.documentElement.classList.add("atlas-reader")');
 await w.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{media:'print'});
 assert.equal(await w.webContents.executeJavaScript('document.querySelector("main").getBoundingClientRect().height>0'),true);
 await writeFile('/private/tmp/atlas-hosted-directory-fixture.pdf',await w.webContents.printToPDF({printBackground:true}));
 await writeFile('/private/tmp/atlas-hosted-directory-fixture.png',(await w.webContents.capturePage()).toPNG());
 await w.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{media:'screen'});
 console.log('PASS: hosted directory retains loaded button labels, selected profile and evidence; empty print target and hidden records excluded.');
 console.log('PASS: sibling article cover and canvas still are captured without modifying source.');
 const interactive='<figure style="width:900px;background:#eee;padding:20px"><div style="display:flex;gap:12px"><input value="593.7" style="font:24px sans-serif;width:200px"><button style="background:#222;color:white;font:24px monospace">1</button></div><p aria-hidden="true" style="color:#1255aa">96 × 6 = 576</p><figcaption>Quantizer state</figcaption></figure>';
 await w.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('<main>'+article.replace('</article>',interactive+'</article>')+'</main>'));
 const frozen=await w.webContents.executeJavaScript('('+printableSnapshot.toString()+')()');assert.match(frozen,/593.7/);assert.match(frozen,/96 × 6 = 576/);assert.doesNotMatch(frozen,/<input|<button/);assert.match(frozen,/data-atlas-static-figure/);assert.match(frozen,/display: flex/);
 await w.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(frozen));
 assert.equal(await w.webContents.executeJavaScript('document.querySelector("[data-atlas-static-figure]").textContent.includes("593.7")'),true);
 console.log('PASS: interactive figure controls become styled static values.');
 const embedded=`<iframe id="frame-content" height="80" srcdoc='<style>.bar{height:32px;background:#158048;opacity:.5}.dot{position:absolute;top:4px;width:24px;height:24px;border:2px solid white;border-radius:50%;background:#c13428}@media print{.dot,.bar{background:transparent!important}}</style><main><div role="group" style="position:relative"><div class="bar"></div><button class="dot" style="left:75%">Point</button></div><p hidden>Hidden row</p><p style="margin-top:1800px">Final section</p><script>void 0</script></main>'></iframe>`;
 await w.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('Viewer toolbar'+embedded));
 const extract='('+printableSnapshot.toString()+')(location.href)';
 assert.equal(await w.webContents.executeJavaScript(extract),null);
 const frameHtml=await w.webContents.mainFrame.frames[0].executeJavaScript(extract);
 assert.match(frameHtml,/Final section/);assert.match(frameHtml,/Point/);assert.match(frameHtml,/left:\s*75%/);
 assert.doesNotMatch(frameHtml,/Viewer toolbar|Hidden row|<button|<script|<iframe/);
 // Verify actual painted PDF pixels even if the browser drops background graphics.
 await w.webContents.debugger.sendCommand('Emulation.setEmulatedMedia',{media:''});
 await loadPrintableCopy(frameHtml);
 await w.webContents.executeJavaScript('('+preparePrint.toString()+')("chart")');
 const chartPdf=await w.webContents.printToPDF({printBackground:false});
 const report=await getDocumentProxy(new Uint8Array(chartPdf));
 try{
  const png=await renderPageAsImage(report,1,{width:1000,format:'png',canvasImport:()=>import('@napi-rs/canvas')});
  const pixels=await sharp(png).removeAlpha().raw().toBuffer();
  let green=0,red=0;
  for(let i=0;i<pixels.length;i+=3){
   if(pixels[i+1]-pixels[i]>35&&pixels[i+1]-pixels[i+2]>15)green++;
   if(pixels[i]-pixels[i+1]>90&&pixels[i]-pixels[i+2]>90)red++;
  }
  assert.ok(green>3000&&red>50,'Printed chart lost bar or dot fill: '+JSON.stringify({green,red}));
 }finally{await report.loadingTask.destroy();}
 // A lazy chart must be captured while on screen, without replacing searchable prose.
 const story='<main><article><h1>Research</h1>'+('<p>Introductory text for a long article.</p>'.repeat(40))+
  '<figure><div data-figure-content style="height:220px;background:#008800"></div><figcaption>Benchmark caption</figcaption></figure><p>Last paragraph.</p></article></main>';
 await w.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(story));
 const js=code=>w.webContents.executeJavaScript(code);
 await js("scrollTo(0,42);new IntersectionObserver(([entry],obs)=>{if(entry.isIntersecting){entry.target.innerHTML='<canvas></canvas>';obs.disconnect()}}).observe(document.querySelector('[data-figure-content]'))");
 const tab={id:1,windowId:2,active:true,url:'https://openai.com/index/voyager/'};
 const chrome={tabs:{get:async()=>tab,captureVisibleTab:async()=>(await w.webContents.capturePage()).toDataURL()},
  scripting:{executeScript:async({func,args})=>[{result:await js('('+func.toString()+')(...'+JSON.stringify(args)+')')}]}};
 const copy=await voyagerSnapshot(chrome,tab,printableSnapshot,{cropImage:async(data,b)=>{
  const pixels=await sharp(Buffer.from(data.split(',')[1],'base64')).resize(b.vw,b.vh).extract({left:Math.round(b.x),top:Math.round(b.y),width:b.w,height:b.h}).png().toBuffer();
  assert.ok((await sharp(pixels).stats()).channels[1].mean>100);
  return 'data:image/png;base64,'+pixels.toString('base64');
 }});
 assert.match(copy,/data:image\/png;base64/);assert.match(copy,/Benchmark caption/);assert.match(copy,/Last paragraph/);
 assert.equal(await js('scrollY'),42);
 console.log('PASS: lazy chart, searchable caption and scroll restoration.');
 console.log('PASS: report frame retains offscreen text, colored bars and markers in the rendered PDF without viewer controls.');
 console.log('PASS: reader cleanup and sanitizer preserve SVG paint and label typography.');
 console.log('PASS: loaded nested panes expand in print, wide content fits, PDF produced, source restored, fallback retains loaded content.');
}catch(e){console.error(e);process.exitCode=1;}finally{w.destroy();await rm(profile,{recursive:true,force:true});app.exit(process.exitCode||0);}

});
