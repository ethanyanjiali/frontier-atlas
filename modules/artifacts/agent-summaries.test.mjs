import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {ArtifactStore} from './store.mjs';
import {agentSummaries} from './agent-summaries.mjs';

test('agent excerpts preserve graphemes and prefer sentences without carrying Markdown links',()=>{
 const sentence='The study explains why smaller batches improve latency during peak traffic.';
 const value=agentSummaries('## '+sentence+'\n\n**See** [evidence](https://example.org) '+ 'more '.repeat(100));
 assert.equal(value.brief,sentence);
 assert.match(value.recommended,/See evidence/);
 assert.doesNotMatch(value.recommended,/https/);
 assert.ok(value.recommended.length<=240);
 assert.equal(agentSummaries('   '),undefined);
 const zh=agentSummaries('中文'.repeat(49)+'👩‍💻'+'继续'.repeat(100));
 assert.equal(zh.brief,'中文'.repeat(49)+'…');
 assert.ok(zh.recommended.isWellFormed());
});

test('ingest, legacy backfill and edits maintain compact text without a second generation',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-summary-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 let calls=0;
 const summary='A compact project index. '.repeat(30);
 const store=await new ArtifactStore(dir,{titles:{generate:async()=>{
  calls++;
  return {title:'Title',titleGeneration:{status:'ready'},summary,summaryGeneration:{status:'ready'}};
 }}}).init();
 const {id}=await store.put(Readable.from([Buffer.from('fixture')]),{title:'Title',autoSummary:true},{mimeType:'text/plain'});
 await store.settled();
 const path=join(dir,'index.json'),read=async()=>JSON.parse(await readFile(path));
 const before=await read();
 assert.equal(calls,1);
 assert.equal(before.artifacts[id].summary,summary);
 assert.deepEqual(before.artifacts[id].agentSummaries,agentSummaries(summary));
 const legacy=structuredClone(before);
 delete legacy.artifacts[id].agentSummaries;
 await writeFile(path,JSON.stringify(legacy));
 await new ArtifactStore(dir).init({resume:false});
 assert.deepEqual(await read(),legacy);
 const restored=await new ArtifactStore(dir).init();
 assert.deepEqual(await read(),before);
 await restored.update(id,{summary:'Updated.'});
 assert.equal((await read()).artifacts[id].agentSummaries.brief,'Updated.');
 await restored.update(id,{summary:''});
 assert.equal((await read()).artifacts[id].agentSummaries,undefined);
});
