import test from 'node:test';import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('standalone extension packages the shared theme without main-app imports',async()=>{
 const release=await readFile(new URL('./release.mjs',import.meta.url),'utf8');
 for(const [local,shared] of [['theme.css','tokens.css'],['controls.css','controls.css']]){
  assert.ok(release.includes("'"+local+"'"),'Theme asset must ship in the ZIP');
  assert.equal(await readFile(new URL('./extension/'+local,import.meta.url),'utf8'),await readFile(new URL('../../dist/presentation/'+shared,import.meta.url),'utf8'),'Shared theme mirror must not drift');
 }
});
test('independent extension release has matching versions and no main-app runtime imports',async()=>{
 const pkg=JSON.parse(await readFile(new URL('./package.json',import.meta.url))),manifest=JSON.parse(await readFile(new URL('./extension/manifest.json',import.meta.url)));
 assert.equal(pkg.version,manifest.version);assert.equal(manifest.manifest_version,3);assert.deepEqual(manifest.host_permissions,["https://*.hf.space/*","https://cdn.syndication.twimg.com/*"]);assert.ok(manifest.permissions.includes('nativeMessaging'));assert.ok(manifest.key);
 assert.match(await readFile(new URL('./extension/print.html',import.meta.url),'utf8'),/print.css/);
 assert.match(await readFile(new URL('./release.mjs',import.meta.url),'utf8'),/'print.css'/);
 for(const file of ['background.js','capture.js']){const source=await readFile(new URL('./extension/'+file,import.meta.url),'utf8');assert.ok(!source.includes('../'));assert.ok(!source.includes('node:'));}
});

test('release includes the progress module imported by native capture',async()=>{
 const script=await readFile(new URL('./release.mjs',import.meta.url),'utf8');assert.match(script,/'progress.js'/);
 const desktop=await readFile(new URL('./extension/desktop.js',import.meta.url),'utf8');assert.match(desktop,/from '.\/progress.js'/);
});

test("Space capture module ships in extension package",async()=>{assert.match(await readFile(new URL("./release.mjs",import.meta.url),"utf8"),/'space-page.js'/);});

test('public X media resolver ships with the standalone extension',async()=>{
 assert.match(await readFile(new URL('./release.mjs',import.meta.url),'utf8'),/'x-media.js'/);
 const source=await readFile(new URL('./extension/x-media.js',import.meta.url),'utf8');
 assert.ok(!source.includes('node:'));assert.ok(!source.includes('../'));
 assert.match(await readFile(new URL('./extension/media-download.js',import.meta.url),'utf8'),/from '.\/x-media.js'/);
});

test('desktop and Chrome share a vector mark, with correctly sized packaged action icons',async()=>{
 const manifest=JSON.parse(await readFile(new URL('./extension/manifest.json',import.meta.url))),release=await readFile(new URL('./release.mjs',import.meta.url),'utf8');
 assert.equal(await readFile(new URL('./extension/icon.svg',import.meta.url),'utf8'),await readFile(new URL('../../desktop/assets/icon.svg',import.meta.url),'utf8'));
 for(const [size,path] of Object.entries(manifest.icons)){
  const png=await readFile(new URL('./extension/'+path,import.meta.url));assert.equal(png.subarray(1,4).toString(),'PNG');assert.equal(png.readUInt32BE(16),Number(size));assert.equal(png.readUInt32BE(20),Number(size));assert.ok(release.includes("'"+path+"'"));
 }
 assert.equal(manifest.action.default_icon['16'],manifest.icons['16']);assert.equal(manifest.action.default_icon['32'],manifest.icons['32']);
 for(const page of ['custom.html','error.html','updates.html'])assert.match(await readFile(new URL('./extension/'+page,import.meta.url),'utf8'),/src="icon.svg"/);
 assert.ok(release.includes("'icon.svg'"));
});
