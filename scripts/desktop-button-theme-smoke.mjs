// Isolated style fixtures load production CSS; no stores, network or models.
import {app,BrowserWindow} from 'electron';import assert from 'node:assert/strict';import {mkdtemp,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';import {pathToFileURL} from 'node:url';
const fixtures=[
 ['workspace',['dist/style.css','dist/discussions/style.css','dist/artifacts/style.css','dist/recent-work/style.css'],'<div id="recent-workspace"><header><button>Workspace</button></header><div id="discussions"><form class="discussion-composer"><textarea aria-label="Message"></textarea><button data-attach>＋</button><button data-send>↑</button></form></div><button class="artifact-button">Artifact</button></div>'],
 ['planning',['dist/planning/style.css'],'<form id="composer"><div class="compose-box"><textarea id="message"></textarea><div class="compose-actions"><button id="add-source">@</button><button id="send">↑</button></div></div></form><button>Planning</button>'],
 ['study',['dist/studies/style.css'],'<div class="compose-actions"><button id="ask">Ask</button><button>Note</button></div><div id="selection-bar"><button>Highlight</button></div>'],
 ['projects',['dist/projects/style.css'],'<button>Connect agent</button><button class="primary">Save</button><div class="project-tabs"><button aria-selected="true">Timeline</button></div>'],
 ['dashboard',['dist/dashboard/style.css','dist/discussions/style.css'],'<button>Refresh</button><div id="detail"><div id="discussions"><form class="discussion-composer"><textarea></textarea><button data-send>↑</button></form></div></div>'],
 ['settings',['desktop/ui/setup.css'],'<button>Settings</button><button class="primary">Save</button><div class="settings-tabs"><button aria-selected="true">App</button></div>']
];
app.whenReady().then(async()=>{app.dock?.hide();const dir=await mkdtemp(join(tmpdir(),'atlas-button-themes-'));let w;try{
 w=new BrowserWindow({show:false,width:800,height:600,webPreferences:{offscreen:true,sandbox:true}});
 for(const [name,styles,body] of fixtures){const file=join(dir,name+'.html');await writeFile(file,'<!doctype html><html><head>'+['dist/presentation/tokens.css','dist/presentation/controls.css',...styles].map(p=>'<link rel="stylesheet" href="'+pathToFileURL(resolve(p))+'">').join('')+'<style>*{transition:none!important;animation:none!important}body{padding:24px}button{margin:4px}</style></head><body>'+body+'</body></html>');await w.loadFile(file);
 for(const theme of ['light','dark']){await w.webContents.executeJavaScript(`document.documentElement.dataset.appearance='${theme}'`);
 const check=async()=>w.webContents.executeJavaScript(`(()=>{const rgb=s=>(s.match(/[\\d.]+/g)||[]).map(Number),lum=c=>c.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);return [...document.querySelectorAll('button')].map(b=>{const c=getComputedStyle(b);let e=b,bg;while(e){bg=rgb(getComputedStyle(e).backgroundColor);if(bg.length===3||bg[3]>.95)break;e=e.parentElement;}const a=lum(rgb(c.color)),z=lum(bg||[255,255,255]);return {label:b.textContent,ratio:(Math.max(a,z)+.05)/(Math.min(a,z)+.05),color:c.color,background:bg};});})()`);
 const normal=await check();for(const item of normal)assert.ok(item.ratio>=3,`${name}/${theme}: ${JSON.stringify(item)}`);
 const boxes=await w.webContents.executeJavaScript("[...document.querySelectorAll('button')].map(b=>{const r=b.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})");for(const bounds of boxes){w.webContents.sendInputEvent({type:'mouseMove',...bounds});await new Promise(r=>setTimeout(r,50));for(const item of await check())assert.ok(item.ratio>=3,`${name}/${theme}/hover: ${JSON.stringify(item)}`);}
 if(name==='workspace'){
 for(const width of [800,390]){w.setSize(width,600);for(const position of ['top','middle','bottom']){
 const geometry=await w.webContents.executeJavaScript(`(()=>{const t=document.querySelector('textarea');t.value=('Long message with enough text to wrap across several lines.\\n').repeat(100);t.style.height='160px';t.scrollTop=${position==='top'?'0':position==='middle'?'t.scrollHeight/2':'t.scrollHeight'};const r=t.getBoundingClientRect();return [...document.querySelectorAll('[data-attach],[data-send]')].map(b=>({bottom:r.bottom,top:b.getBoundingClientRect().top}));})()`);
 for(const g of geometry)assert.ok(g.top>=g.bottom, 'Composer action overlaps scrollable message at '+width+'/'+position);
 }}w.setSize(800,600);await writeFile(join(tmpdir(),'atlas-buttons-'+theme+'.png'),(await w.webContents.capturePage()).toPNG());
 }
 }
 }
 console.log('PASS: Workspace, Planning, Study, Projects, Dashboard and Settings buttons retain contrast in light/dark and hover states.');
 }catch(error){console.error(error);process.exitCode=1;}finally{w?.destroy();await rm(dir,{recursive:true,force:true});app.exit(process.exitCode||0);}});
