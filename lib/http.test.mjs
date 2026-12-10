import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {readJson,sendJson,HttpError} from './http.mjs';
import {response} from '../test/http-fixture.mjs';

test('JSON parser rejects malformed/non-object input consistently',async()=>{
  for(const input of ['{bad','[]','null','123','"text"'])await assert.rejects(readJson(Readable.from([input])),e=>e instanceof HttpError&&e.status===400);
  assert.deepEqual(await readJson(Readable.from([])),{});
});
test('request limits count bytes rather than characters, with exact boundary support',async()=>{
  const bytes=Buffer.from('{"note":"中文"}');
  assert.equal((await readJson(Readable.from([bytes]),bytes.length)).note,'中文');
  await assert.rejects(readJson(Readable.from([bytes.subarray(0,8),bytes.subarray(8)]),bytes.length-1),e=>e.status===413);
});
test('JSON responses preserve status/content and disable caching',()=>{
  const res=response();sendJson(res,202,{id:'stable-id',text:'中文'});
  assert.equal(res.status,202);assert.equal(res.headers['Cache-Control'],'no-store');assert.match(res.headers['Content-Type'],/^application\/json/);assert.equal(res.json().text,'中文');
});
