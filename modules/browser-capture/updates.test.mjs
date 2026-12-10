import test from 'node:test';import assert from 'node:assert/strict';import {extensionRelease,checkExtensionUpdate} from './extension/updates.js';
const release=v=>({tag_name:'chrome-v'+v,html_url:'https://github.com/ethanyanjiali/frontier-atlas-downloads/releases/tag/chrome-v'+v});
test('extension updates exclude app releases, drafts, previews, downgrades and foreign URLs',()=>{const data=[release('0.4.1'),release('0.10.0'),{...release('9.0.0'),draft:true},{...release('8.0.0'),prerelease:true},{...release('7.0.0'),html_url:'https://evil.example'},{tag_name:'v9.0.0'}];assert.equal(extensionRelease(data,'0.4.1').version,'0.10.0');assert.equal(extensionRelease(data,'1.0.0'),null);});
test('update check sends no credentials and handles HTTP failures',async()=>{await assert.rejects(checkExtensionUpdate('0.4.1',async(u,o)=>{assert.equal(o.credentials,'omit');return {ok:false};}),/Could not check/);});

test('rate-limited extension checks use public metadata without credentials',async()=>{
 const calls=[];const result=await checkExtensionUpdate('0.5.0',async(url,options)=>{calls.push(url);assert.equal(options.credentials,'omit');return calls.length===1?{ok:false,status:403}:{ok:true,json:async()=>[release('0.5.1')]};});
 assert.equal(result.version,'0.5.1');assert.equal(calls[1],'https://raw.githubusercontent.com/ethanyanjiali/frontier-atlas-downloads/main/releases.json');
});
