import test from 'node:test';
import assert from 'node:assert/strict';
import {addedRecency,storeTimelineMarkup} from '../../dist/artifacts/timeline.js';
test('added sorting uses capture time, never publication or last edit time, and preserves original input',()=>{
 const items=[{id:'old',title:'Old',createdAt:'2025-01-01',updatedAt:'2027-01-01',eventDate:{value:'2027-01-01'}},{id:'new',title:'New',createdAt:'2026-01-01',eventDate:{value:'2020-01-01'}}];
 assert.deepEqual(addedRecency(items).map(a=>a.id),['new','old']);assert.equal(items[0].id,'old');
 const markup=storeTimelineMarkup(items,null,'added');assert.ok(markup.indexOf('data-artifact="new"')<markup.indexOf('data-artifact="old"'));assert.doesNotMatch(markup,/2027|2020/);
});

test('text edits rise in both store orders and topic timelines without changing source dates',async()=>{
 const {timelineMarkup}=await import('../../dist/artifacts/timeline.js');
 const items=[
  {id:'new',title:'New',createdAt:'2026-04-02',eventDate:{value:'2026-04-02'},updatedAt:'2028-01-01'},
  {id:'old',title:'Old',createdAt:'2025-01-01',textEditedAt:'2026-04-03T15:20:00Z',eventDate:{value:'2023-01-01',estimated:true}}
 ];
 for(const html of [storeTimelineMarkup(items,null,'added'),storeTimelineMarkup(items,null,'event'),timelineMarkup(items)]){
  assert.ok(html.indexOf('data-artifact="old"')<html.indexOf('data-artifact="new"'));
  assert.match(html,/Edited /);
  assert.doesNotMatch(html,/Est\.|Estimated/);
 }
 assert.equal(items[1].eventDate.value,'2023-01-01');
});
