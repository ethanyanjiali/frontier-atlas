// Small visual assertion reused by existing isolated workflows; never source media/iframes.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
export async function checkDarkAppearance(window,name,documentExpression='document'){
 const run=code=>window.webContents.executeJavaScript(code),old=await run(`${documentExpression}.documentElement.dataset.appearance||''`);
 // Hidden Linux windows may pause compositor transitions. This checks the final
 // theme colors, so remove animation timing from the fixture without changing app CSS.
 await run(`(()=>{const d=${documentExpression},style=d.createElement('style');style.dataset.appearanceFixture='';style.textContent='*,*::before,*::after{transition:none!important;animation:none!important}';d.head.append(style);d.documentElement.dataset.appearance='dark';void d.documentElement.offsetWidth;})()`);
 try{
  await new Promise(r=>setTimeout(r,240));
  const leaks=await run(`(()=>{const d=${documentExpression};return [...d.querySelectorAll('body,header,main,aside,section,dialog,h1,h2,h3,button,a[role=button],input,select,textarea')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden').flatMap(e=>{const c=getComputedStyle(e).backgroundColor.match(/[\\d.]+/g)?.map(Number)||[];return c.length>=3&&(c.length===3||c[3]>.9)&&Math.min(...c.slice(0,3))>175?[{element:e.id||e.className||e.tagName,color:getComputedStyle(e).backgroundColor}]:[];});})()`);
  assert.deepEqual(leaks,[],name+': app chrome must not retain light backgrounds in dark mode');
  if(process.env.ATLAS_SMOKE_SCREENSHOTS==='1')await writeFile('/private/tmp/atlas-refresh-'+name+'-dark.png',(await window.webContents.capturePage()).toPNG());
 }finally{await run(`(()=>{const d=${documentExpression};d.documentElement.dataset.appearance=${JSON.stringify(old)};void d.documentElement.offsetWidth;d.querySelector('style[data-appearance-fixture]')?.remove();})()`);await new Promise(r=>setTimeout(r,240));}
}
