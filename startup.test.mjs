import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {stallIndexes} from './test/stalled-indexes.mjs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {startAtlas} from './server.mjs';

// Simulate four unmaterialized files consuming the default filesystem worker
// pool. Release the reads only AFTER the graph, layout and preferences respond.
// A deadline releases every pipe even if a regression blocks startup.
test('first graph response is independent of four stalled feature indexes',{skip:process.platform==='win32'},async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-stalled-indexes-'));
 let instance;
 const gate=await stallIndexes({graphRoot:dir,discussions:join(dir,'discussions.json'),understanding:join(dir,'understanding.json')},4000);
 try{
  instance=await startAtlas({port:0,configDirectory:dir,readConfig:async()=>({provider:'debug-disabled'}),memorySearch:{mode:'keywords'}});
  for(const endpoint of ['/api/graph','/api/presentation/tiles','/api/presentation/workspace']){
   const res=await fetch(instance.url+endpoint);
   assert.equal(res.status,200,endpoint);
   await res.json();
   assert.equal(gate.expired,false,endpoint+' waited on an unrelated index');
  }
 }finally{
  gate.release();
  try{await instance?.close();}finally{gate.stop();}
  await rm(dir,{recursive:true,force:true});
 }
});
