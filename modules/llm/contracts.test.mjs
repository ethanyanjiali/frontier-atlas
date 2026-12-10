import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {featureContracts} from './contracts.mjs';
test('developer kit and canonical provider interfaces remain identical and cover every purpose',async()=>{
 const canonical=await readFile(new URL('./contract.d.ts',import.meta.url),'utf8'),kit=await readFile(new URL('../../examples/private-provider/contract-types.txt',import.meta.url),'utf8');assert.equal(kit,canonical);
 const purposes=[...canonical.match(/export type Purpose = ([^;]+);/)[1].matchAll(/'([^']+)'/g)].map(m=>m[1]).sort();assert.deepEqual(purposes,Object.keys(featureContracts).sort());
});

test('literal LLM purposes used by feature modules are registered',async()=>{
 const {readdir}=await import('node:fs/promises');
 async function scan(directory){for(const entry of await readdir(directory,{withFileTypes:true})){const path=new URL(entry.name+(entry.isDirectory()?'/':''),directory);if(entry.isDirectory())await scan(path);else if(entry.name.endsWith('.mjs')&&!entry.name.endsWith('.test.mjs')){const text=await readFile(path,'utf8');for(const match of text.matchAll(/purpose\s*:\s*['"]([^'"]+)['"]/g))assert.ok(featureContracts[match[1]],`${path.pathname}: unregistered purpose ${match[1]}`);}}}
 await scan(new URL('../',import.meta.url));
});

test('exported provider guide documents every registered purpose and its service role',async()=>{
 const guide=await readFile(new URL('../../examples/private-provider/README.md',import.meta.url),'utf8');
 const rows=[...guide.matchAll(/^\| `([^`]+)` \| (generation|conversation)(?:, [^|]+)? \|/gm)].map(m=>[m[1],m[2]]);
 assert.deepEqual(Object.fromEntries(rows),Object.fromEntries(Object.entries(featureContracts).map(([purpose,c])=>[purpose,c.role])));
});
