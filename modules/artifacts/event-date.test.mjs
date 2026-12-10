import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {eventDate} from './event-date.mjs';
import {ArtifactStore} from './store.mjs';
test('event dates preserve precision, unknown values, provenance and validate calendar dates',()=>{
 for(const [value,precision] of [['2026','year'],['2026-11','month'],['2026-11-15','day'],['2026-11-15T10:00:00-08:00','time']])assert.equal(eventDate({value,basis:'publication',evidence:'Published date'}).precision,precision);
 assert.equal(eventDate(null),null);assert.equal(eventDate(''),null);
 for(const v of ['tomorrow','2026-02-30','2026-13','2026-11-15T10:00','2026-02-30T10:00Z'])assert.throws(()=>eventDate(v));
 assert.equal(eventDate('2026-11-15',{manual:true}).method,'manual');
});
test('event date edits persist separately from capture dates and manual clear wins over model enrichment',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-dates-'));try{
 let finish;const store=await new ArtifactStore(dir,{titles:{generate:()=>new Promise(r=>finish=r)}}).init();const item=await store.text({text:'Source text',title:'Manual title'});
 while(!finish)await new Promise(setImmediate);
 await store.update(item.id,{eventDate:'2020-01-02'});let updated=await store.get(item.id);assert.equal(updated.eventDate.value,'2020-01-02');assert.equal(updated.createdAt,item.createdAt);
 await store.update(item.id,{eventDate:''});finish({eventDate:eventDate('2024-01-01'),summary:'Summary',summaryGeneration:{status:'ready'}});await store.settled();
 assert.equal((await store.get(item.id)).eventDate,null);const reopened=await new ArtifactStore(dir).init();assert.equal((await reopened.get(item.id)).eventDateManual,true);assert.equal((await reopened.get(item.id)).title,'Manual title');
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('one-time backfill uses saved content without replacing completed title or summary',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'atlas-date-backfill-'));try{
 const original=await new ArtifactStore(dir).init();const item=await original.text({text:'Published November 2026',title:'Keep title',autoSummary:false});await original.commit(items=>{items[item.id].summary='Keep summary';items[item.id].summaryGeneration={status:'ready'};});
 let calls=0;const titles={status:async()=>({configured:true}),generate:async()=>{calls++;return {title:'Different',summary:'Different',eventDate:eventDate({value:'2026-11',basis:'publication',evidence:'November 2026'}),summaryGeneration:{status:'ready'}};}};
 const store=await new ArtifactStore(dir,{titles}).init();await store.settled();const saved=await store.get(item.id);assert.equal(saved.title,'Keep title');assert.equal(saved.summary,'Keep summary');assert.equal(saved.eventDate.value,'2026-11');assert.equal(saved.createdAt,item.createdAt);
 const reopened=await new ArtifactStore(dir,{titles}).init();await reopened.settled();assert.equal(calls,1);
 }finally{await rm(dir,{recursive:true,force:true});}
});
