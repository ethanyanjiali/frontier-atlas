import test from 'node:test';
import assert from 'node:assert/strict';
import {urlsFromText,transferInputs} from '../../dist/artifacts/intake.js';

test('paste and native URL/file drags use the same intake and never treat arbitrary text as a URL',()=>{
  assert.deepEqual(urlsFromText('https://x.com/user/status/123\nhttps://x.com/user/status/123'),['https://x.com/user/status/123']);
  assert.deepEqual(urlsFromText('plain note\njavascript:alert(1)'),[]);
  assert.deepEqual(transferInputs({files:[],getData:type=>type==='text/uri-list'?'# dragged link\nhttps://example.com/paper.pdf':''}).urls,['https://example.com/paper.pdf']);
  assert.deepEqual(transferInputs({files:[],getData:type=>type==='text/html'?'<a href="https://example.com?a=1&amp;b=2">Paper</a>':''}).urls,['https://example.com?a=1&b=2']);
  const file={name:'paper.pdf'};assert.deepEqual(transferInputs({files:[file],getData:()=>''}).files,[file]);
});
