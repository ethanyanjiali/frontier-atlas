import test from 'node:test';
import assert from 'node:assert/strict';
import {rankedChoices} from '../../dist/artifacts/calibre.js';
import {fixture} from '../../test/calibre-fixture.mjs';

test('Calibre ranks likely matches beyond the first page and supports accent-insensitive search',()=>{
 const books=Array.from({length:300},(_,i)=>({title:'Book '+i}));
 const result=rankedChoices([...books,{title:'Rivers & Lakes',detail:'Renée Summers'}],{title:'Reader copy',filename:'Rivers & Lakes - Renée.pdf'});
 assert.equal(result[0].title,'Rivers & Lakes');
 assert.ok(result[0].search.includes('renee summers'));
 assert.equal(result.length,301);
});
test('Show in Calibre only opens the stored book through the catalogue, ignoring caller paths',async t=>{
 const {api,opened,link}=await fixture(t);
 const {artifactId}=await link();
 await api.execute('open',{artifactId,bookId:2,url:'https://example.invalid/'});
 assert.deepEqual(opened,['calibre://show-book/_hex_-43616c69627265/1']);
 await assert.rejects(api.execute('open',{artifactId:'unknown'}),/not found/i);
 assert.equal(opened.length,1);
});
