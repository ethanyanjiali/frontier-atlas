import test from 'node:test';import assert from 'node:assert/strict';
import {collectDropFiles} from '../../dist/import-review/drop-files.js';
const file=name=>({name,isFile:true,file:cb=>cb({name})});
const folder=(name,batches)=>({name,isDirectory:true,createReader:()=>{let index=0;return {readEntries:cb=>cb(batches[index++]||[])};}});
test('folder drop reads all batches and nested folders, skips hidden/unsupported files, sorts naturally',async()=>{
 const entries=[folder('Photos',[[file('page10.jpg'),file('.private.jpg')],[file('page2.jpg'),file('readme.txt'),folder('extra',[[file('scan.png')]])]])];
 assert.deepEqual((await collectDropFiles({entries})).map(f=>f.name),['scan.png','page2.jpg','page10.jpg']);
});
test('oversized folders fail before uploading any files; empty and unreadable folders explain failure',async()=>{
 await assert.rejects(collectDropFiles({entries:[folder('Photos',[Array.from({length:21},(_,i)=>file(i+'.jpg'))])]}),/20 images/);
 await assert.rejects(collectDropFiles({entries:[folder('Empty',[])]}),/No supported/);
 await assert.rejects(collectDropFiles({entries:[{name:'Denied',isDirectory:true,createReader:()=>({readEntries:(_ok,fail)=>fail(Error('Cannot read folder'))})}]}),/Cannot read/);
});
test('ordinary multiple-file batches sort naturally without mutating the browser selection',async()=>{const files=[{name:'page10.jpg'},{name:'page2.jpg'},{name:'page1.jpg'}];assert.deepEqual((await collectDropFiles({files})).map(f=>f.name),['page1.jpg','page2.jpg','page10.jpg']);assert.equal(files[0].name,'page10.jpg');});
