import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {ArtifactStore} from './store.mjs';
import {saveReviewedImport} from './reviewed-import.mjs';
import {extractArtifact} from './extract.mjs';
test('approved import keeps original audio and raw evidence but enrichment reads reviewed text only; retries are idempotent',async t=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-reviewed-'));t.after(()=>rm(dir,{recursive:true,force:true}));const store=await new ArtifactStore(dir).init();const input={importId:randomUUID(),title:'Reviewed recording',text:'Correct NVLink transcription.',attachments:[{filename:'source.wav',mimeType:'audio/wav',bytes:Buffer.from('original audio')},{filename:'extraction-record.json',mimeType:'application/json',bytes:Buffer.from('{"rawText":"wrong text"}')}]};const a=await saveReviewedImport(store,input);const b=await saveReviewedImport(store,input);assert.equal(a.id,b.id);assert.equal((await store.all()).length,1);assert.equal((await extractArtifact(a,store.objectPath(a.id))).text,input.text);assert.equal((await readFile(join(dir,'objects',a.source.attachments[0].key))).toString(),'original audio');const reopened=await new ArtifactStore(dir).init();assert.equal((await reopened.get(a.id)).source.importReviewId,input.importId);
});
