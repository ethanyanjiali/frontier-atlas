import test from 'node:test';import assert from 'node:assert/strict';import {Readable} from 'node:stream';import {readOnlyGuard} from './read-only.mjs';
const response=()=>({writeHead(){},end(value){this.value=JSON.parse(value);}});
test('locked graph denies every content writer including extension capture, while allowing reads and unlock preferences',async()=>{
 let locked=true;const guard=readOnlyGuard({workspace:{read:async()=>({value:{'atlas:graph-read-only':String(locked)}})},listThreads:async()=>({threads:{}})});
 for(const path of ['/api/nodes','/api/planning/messages','/api/planning/action','/api/planning/enrich','/api/artifacts/upload','/api/artifacts/browser-capture/url','/api/discussions','/api/understanding/node/revise'])for(const method of ['POST','PATCH','DELETE'])await assert.rejects(guard({method},response(),path),e=>e.status===423);
 assert.equal(await guard({method:'GET'},response(),'/api/artifacts'),false);assert.equal(await guard({method:'PUT'},response(),'/api/presentation/workspace'),false);
 assert.equal(await guard({method:'POST'},response(),'/api/nodes/topic/codebase/open'),false);
 await assert.rejects(guard({method:'PATCH'},response(),'/api/nodes/topic/codebase/open'),e=>e.status===423);
 locked=false;assert.equal(await guard({method:'POST'},response(),'/api/artifacts/upload'),false);
});
test('read-only discussion opening returns an existing thread without creating or updating anything',async()=>{
 const thread={id:'saved',owner:{type:'node',id:'topic'},updatedAt:'2026',messages:[{text:'hello'}]},guard=readOnlyGuard({workspace:{read:async()=>({value:{'atlas:graph-read-only':'true'}})},listThreads:async()=>({threads:{saved:thread}})});
 const req=Readable.from([Buffer.from(JSON.stringify({owner:thread.owner}))]);req.method='POST';const res=response();assert.equal(await guard(req,res,'/api/discussions/open'),true);assert.deepEqual(res.value,thread);
 const empty=Readable.from([Buffer.from(JSON.stringify({owner:{type:'node',id:'missing'}}))]);empty.method='POST';await assert.rejects(guard(empty,response(),'/api/discussions/open'),e=>e.status===423);
});
