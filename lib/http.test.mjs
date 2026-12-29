import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createServer} from 'node:http';
import {connect} from 'node:net';
import {once} from 'node:events';
import {readJson,sendJson,HttpError,trackHttpShutdown} from './http.mjs';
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

test('graph shutdown closes a browser preconnect but waits for an active response', {timeout:4000}, async t=>{
  const server=createServer();
  const close=trackHttpShutdown(server);
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.close();server.closeAllConnections();});
  const open=async()=>{
    const accepted=once(server,'connection');
    const client=connect(server.address().port,'127.0.0.1');
    t.after(()=>client.destroy());
    await accepted;
    return client;
  };
  const idle=await open(),active=await open();
  const request=once(server,'request');
  active.write('GET / HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n');
  const [,res]=await request;
  const dropped=once(idle,'close');
  let ended=false;
  const closing=close().then(()=>{ended=true;});
  await dropped;
  assert.equal(ended,false);
  const response=once(active,'data');
  res.end('saved');
  assert.match(String((await response)[0]),/saved/);
  await closing;
});
