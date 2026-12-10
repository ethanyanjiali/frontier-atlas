import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('node manager follows visible conversation, not selected topic; hidden controls win over grid styles',async()=>{
 const js=await readFile(new URL('../../dist/discussions/index.js',import.meta.url),'utf8'),css=await readFile(new URL('../../dist/style.css',import.meta.url),'utf8');
 const condition=js.match(/manageButton.hidden=([^;]+);/)[1];
 const evaluate=new Function('root','externalHost','owner','capabilities','return '+condition);
 for(const [hidden,host,type,want] of [[true,null,'node',true],[false,null,'node',false],[false,{},'node',true],[false,null,'artifact',true]])assert.equal(evaluate({hidden},host,{type},{threads:true}),want);
 for(const id of ['plan-node','project-node','manage-node-conversations'])assert.ok([...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)].some(([,selectors,body])=>selectors.split(',').map(s=>s.trim()).includes('#'+id+'[hidden]')&&/display:\s*none\s*!important/.test(body)),id+' respects hidden');
 for(const id of ['plan-node','project-node'])assert.ok([...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)].some(([,selectors,body])=>selectors.split(',').map(s=>s.trim()).includes('#'+id+' svg')&&/width:24px/.test(body)&&/stroke:currentColor/.test(body)),id+' uses the shared icon size');
});
