// Exercise the installed executable and its own framework/helpers, using only Atlas's temporary debug profile.
import {spawn} from 'node:child_process';import assert from 'node:assert/strict';import {resolve} from 'node:path';
const executable=resolve(process.argv[2]||'desktop-release/mac-arm64/Atlas.app/Contents/MacOS/Atlas');
const child=spawn(executable,['--atlas-debug','--remote-debugging-port=0'],{stdio:['ignore','pipe','pipe']});let output='',socket,exited=false;child.on('exit',()=>exited=true);child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);
const delay=ms=>new Promise(r=>setTimeout(r,ms));let sequence=0;const pending=new Map();
function send(method,params={}){const id=++sequence;return new Promise((resolve,reject)=>{const timeout=setTimeout(()=>{pending.delete(id);reject(Error('Debug command timed out: '+method));},10000);pending.set(id,m=>{clearTimeout(timeout);m.error?reject(Error(m.error.message)):resolve(m.result);});socket.send(JSON.stringify({id,method,params}));});}
try{
 let page;for(let i=0;i<200;i++){if(exited)throw Error('Installed app exited: '+output.slice(-2000));const url=output.match(/DevTools listening on (ws:\/\/[^\s]+)/)?.[1];if(url){const u=new URL(url);const pages=await fetch('http://'+u.host+'/json/list').then(r=>r.json());page=pages.find(p=>p.type==='page'&&p.url.startsWith('http://127.0.0.1:'));if(page)break;}await delay(100);}
 assert.ok(page,'Installed app must create a graph renderer: '+output.slice(-1500));socket=new WebSocket(page.webSocketDebuggerUrl);await new Promise((r,j)=>{socket.onopen=r;socket.onerror=j;});socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){pending.get(m.id)?.(m);pending.delete(m.id);}};
 const result=await send('Runtime.evaluate',{expression:'(async()=>({title:(await (await fetch("/api/graph")).json()).nodes[0].title,imports:(await fetch("/api/import-review")).status,planning:(await fetch("/api/planning")).status,projects:(await fetch("/api/projects")).status,projectsPage:(await fetch("/projects.html")).status,body:document.body.innerText.length,debug:(await window.atlasDesktop.developerStatus()).debug}))()',awaitPromise:true,returnByValue:true});assert.equal(result.result.value.title,'Atlas Debug');assert.equal(result.result.value.debug,true);assert.equal(result.result.value.imports,200);assert.equal(result.result.value.planning,200);assert.equal(result.result.value.projects,200);assert.equal(result.result.value.projectsPage,200);assert.ok(result.result.value.body>0);console.log('PASS: Installed Atlas executable, native helpers, graph renderer and Import Review/Planning/Projects backends start in an isolated debug profile.');
 let rendered=false;
 for(let i=0;i<60;i++){
  const nodes=await send('Runtime.evaluate',{expression:'document.querySelector("#scene #nodes")?.childElementCount',returnByValue:true});
  if(nodes.result?.value>0){rendered=true;break;}
  await delay(100);
 }
 assert.ok(rendered,'The graph should paint nodes before opening Settings');
 await send('Runtime.evaluate',{expression:'void window.atlasDesktop.openSettings()'});
 let ready=false;
 for(let i=0;i<60;i++){
  await delay(150);
  const check=await send('Runtime.evaluate',{expression:`(()=>{
   const tab=document.querySelector('#maintenance-tab');
   if(!tab)return false;
   if(tab.getAttribute('aria-selected')!=='true')tab.click();
   return document.querySelector('#summary-start').textContent==='Generate artifact short summaries'&&document.querySelector('#summary-estimate').textContent.startsWith('0 artifacts')&&document.querySelector('#summary-start').disabled;
  })()`,returnByValue:true}).catch(()=>null);
  if(check?.result?.value){ready=true;break;}
 }
 assert.ok(ready,'Settings should load current graph summary counts over the desktop bridge');
 console.log('PASS: Maintenance tab loaded the isolated graph and disabled empty runs.');
 await send('Runtime.evaluate',{expression:'window.close()'}).catch(()=>{});
}finally{socket?.close();for(let i=0;i<30&&!exited;i++)await delay(100);if(!exited){child.kill('SIGTERM');for(let i=0;i<20&&!exited;i++)await delay(100);if(!exited)child.kill('SIGKILL');}child.stdout.destroy();child.stderr.destroy();}
