import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
const root=new URL('./',import.meta.url);
test('mobile release ships only runtime web assets and the shared theme, never fixtures or source',async()=>{
 const files=await readdir(new URL('Resources/Web/',root));
 assert.deepEqual(files.sort(),['reader.bundle.js','reader.html','theme.css','tiles.bundle.js','tiles.html']);
 assert.equal(await readFile(new URL('Resources/Web/theme.css',root),'utf8'),await readFile(new URL('../dist/presentation/tokens.css',root),'utf8'));
 for(const page of ['reader','tiles']){
  const html=await readFile(new URL(`Resources/Web/${page}.html`,root),'utf8');
  assert.ok(html.includes(`${page}.bundle.js`));
  assert.ok(html.includes('href="theme.css"'));
  assert.ok((await readFile(new URL(`Resources/Web/${page}.bundle.js`,root))).length>1000);
 }
});
test('TestFlight scheme archives Release and package declares local preference privacy',async()=>{
 const scheme=await readFile(new URL('AtlasReader.xcodeproj/xcshareddata/xcschemes/AtlasReader.xcscheme',root),'utf8');
 assert.match(scheme,/<ArchiveAction buildConfiguration="Release"/);
 assert.match(scheme,/buildForArchiving="YES"/);
 const privacy=await readFile(new URL('PrivacyInfo.xcprivacy',root),'utf8');
 assert.match(privacy,/NSPrivacyAccessedAPICategoryUserDefaults/);
 assert.match(privacy,/CA92\.1/);
});
