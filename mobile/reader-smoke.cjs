// Isolated renderer integration test: no app backend, library, credentials or network.
const {app,BrowserWindow}=require('electron');
const {mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const path=require('node:path');
const assert=require('node:assert/strict');
const profile=mkdtempSync(path.join(tmpdir(),'atlas-mobile-reader-test-'));
app.setPath('userData',profile);
app.whenReady().then(async()=>{
 const win=new BrowserWindow({show:false,webPreferences:{contextIsolation:true,sandbox:true,nodeIntegration:false}});
 win.webContents.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_details,callback)=>callback({cancel:true}));
 try {
  await win.loadFile(path.join(__dirname,'Resources/Web/reader.html'));
  const samples=[
   ['atlas-html',"<svg viewBox='0 0 100 60'><rect width='30' height='20' fill='red'/></svg>"],
   ['atlas-html',"<style>.nv{color:red}</style><section class='nv'>Inside one value</section>"],
   ['svg',"<svg viewBox='0 0 100 60'><text y='20'>Bits</text></svg>"],
   ['xml',"<svg viewBox='0 0 100 60'><circle r='5'/></svg>"],
   ['',"<svg viewBox='0 0 100 60'></svg>"],
   ['atlas-diagram',JSON.stringify({format:'html',title:'Career',height:400,html:'<section>Career timeline</section>'})]
  ];
  for(const [language,body] of samples){
   const markdown='```'+language+'\n'+body+'\n```';
   const state=await win.webContents.executeJavaScript(`window.renderDocument(${JSON.stringify(markdown)});(()=>{const f=document.querySelector('main iframe');return {frames:document.querySelectorAll('main iframe').length,code:document.querySelectorAll('main pre').length,sandbox:f?.getAttribute('sandbox'),source:f?.srcdoc}})()`);
   assert.equal(state.frames,1,language+' should render a figure');assert.equal(state.code,0);assert.equal(state.sandbox,'');assert.match(state.source,/default-src 'none'/);
  }
  for(const language of ['javascript','html-source']){
   const state=await win.webContents.executeJavaScript(`window.renderDocument(${JSON.stringify('```'+language+'\n<section>Source example</section>\n```')});({code:document.querySelectorAll('main pre').length,frames:document.querySelectorAll('main iframe').length})`);
   assert.equal(state.frames,0);assert.equal(state.code,1);
  }
  const unsafe='```atlas-html\n<section onclick="alert(1)"><script>alert(1)</script><img src="https://example.com/private"><iframe src="https://example.com"></iframe>Safe</section>\n```';
  const html=await win.webContents.executeJavaScript(`window.renderDocument(${JSON.stringify(unsafe)});document.querySelector('main iframe').srcdoc`);
  assert.doesNotMatch(html,/<script|onclick=|<iframe|src="https:/i);
  console.log('Mobile bundled reader: 9 integration cases passed.');
  win.destroy();app.exit(0);
 }catch(error){console.error(error);win.destroy();app.exit(1);}
}).catch(error=>{console.error(error);app.exit(1);});
process.on('exit',()=>rmSync(profile,{recursive:true,force:true}));
