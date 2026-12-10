import test from 'node:test';import assert from 'node:assert/strict';import {workKind,workItem} from '../../dist/recent-work/presentation.js';
import {resolveSelection,findEntry} from '../../dist/recent-work/selection.js';
test('entities have distinct icons, escaped titles and compact activity labels',()=>{
 assert.equal(workKind({owner:{type:'node'}}).label,'Topic');assert.equal(workKind({owner:{type:'artifact'}}).label,'Artifact');
 const html=workItem({id:'artifact:a',owner:{type:'artifact'},title:'<Source>',at:'2026-11-17',threads:[{id:'t'}],nodeIds:[]});assert.match(html,/&lt;Source&gt;/);assert.match(html,/Artifact added/);assert.match(html,/<svg/);
});
test('artifact never inherits timeline or Understanding and thread selection stays with owner',()=>{
 const entry={id:'artifact:a',owner:{type:'artifact'},threadId:'t',threads:[{id:'t'},{id:'second'}],legacyIds:['thread:t']};
 assert.deepEqual(resolveSelection(entry,{view:'understanding',threadId:'foreign'},{view:'artifacts',threadId:'second'}),{view:'content',threadId:'second'});
 assert.deepEqual(resolveSelection(entry,{view:'discussion',threadId:'t'},{view:'content',threadId:'second'}),{view:'discussion',threadId:'t'});
 assert.equal(findEntry([entry],'thread:t'),entry);assert.equal(findEntry([entry],null,'second'),entry);
});

test('latest activity chooses initial view instead of stale browser mode; explicit routes win',()=>{
 for(const type of ['node','artifact']){
  const entry={owner:{type},activity:'thread',threadId:'last',threads:[{id:'last'}]};
  assert.equal(resolveSelection(entry,{}, {view:type==='node'?'artifacts':'content'}).view,'discussion');
  const content=type==='node'?'artifacts':'content';
  assert.equal(resolveSelection(entry,{view:content}).view,content);
  assert.equal(resolveSelection({...entry,activity:'artifact'}, {}, {view:'discussion'}).view,content);
 }
 assert.equal(resolveSelection({owner:{type:'node'},activity:'understanding'}, {}, {view:'discussion'}).view,'understanding');
});

test('recent cards omit content and metadata while identifying the latest interaction',()=>{
 for(const [activity,label] of [['thread','Discussion'],['understanding','Understanding revised'],['artifact','Artifact added']]){
  const html=workItem({id:'a',owner:{type:'artifact'},title:'Title',at:'2026-11-17',activity,excerpt:'Private summary',nodeIds:['linked-topic'],threads:[{id:'t'}]});
  assert.ok(html.includes(label));assert.doesNotMatch(html,/Private summary|linked-topic|conversation|<p>/);
 }
});

test('read checkmark belongs to artifact entity cards, never discussion cards',()=>{
 const entry={id:'a',owner:{type:'artifact'},title:'Source',at:'2026-11-17',activity:'thread',read:true};
 assert.match(workItem(entry),/aria-label="Read"/);
 assert.doesNotMatch(workItem(entry,{discussion:true}),/aria-label="Read"|recent-is-read/);
 assert.match(workItem({...entry,running:true},{discussion:true}),/aria-label="Agent working"/);
 assert.doesNotMatch(workItem({...entry,read:false}),/aria-label="Read"/);
 assert.doesNotMatch(workItem({...entry,owner:{type:'node'}}),/aria-label="Read"/);
});

test('working indicator coexists with read status and disappears when run finishes',()=>{
 const entry={id:'a',owner:{type:'artifact'},title:'Source',at:'2026-11-17',read:true,running:true};
 const html=workItem(entry);assert.match(html,/recent-is-read/);assert.match(html,/aria-label="Read"/);assert.match(html,/aria-label="Agent working"/);assert.match(html,/class="recent-spinner"/);
 assert.doesNotMatch(workItem({...entry,running:false}),/class="recent-spinner"/);
 assert.match(workItem({...entry,owner:{type:'node'}}),/aria-label="Agent working"/);
});

test('discussion queue cards identify the exact thread and its owner, preserving safe compact markup',()=>{
 const entry={id:'node:n',threadId:'t"1',threads:[{id:'t"1'}],owner:{type:'node',id:'n'},ownerTitle:'<Topic>',title:'Side question',at:'2026-11-18',activity:'thread'};
 const html=workItem(entry,{discussion:true,selected:true});
 assert.match(html,/data-discussion="t&quot;1"/);assert.match(html,/&lt;Topic&gt;/);assert.match(html,/Side question/);assert.match(html,/Topic discussion/);assert.doesNotMatch(html,/data-entry=/);
 assert.deepEqual(resolveSelection(entry,{view:'discussion',threadId:entry.threadId},{threadId:'other'}),{view:'discussion',threadId:entry.threadId});
});

test('graph shortcuts are independent sibling actions on entity and discussion cards',()=>{
 const entry={id:'artifact:a',threadId:'thread-a',owner:{type:'artifact',id:'a'},title:'Source',at:'2026-11-22'};
 assert.match(workItem(entry),/<\/button><button class="recent-jump" data-jump="artifact:a"/);
 assert.match(workItem(entry,{discussion:true}),/data-jump="thread-a"/);
 assert.match(workItem(entry),/aria-label="Show in graph"/);
});

test('graph destinations resolve topic ownership, deduplicate artifact links and exclude archived branches',async()=>{
 const {graphDestinations}=await import('../../dist/recent-work/selection.js');
 const nodes=[{id:'root',uuid:'u-root',title:'AI'},{id:'one',uuid:'u-one',parent:'root',title:'Models'},{id:'two',uuid:'u-two',parent:'root',title:'Hardware'},{id:'old',parent:'root',archivedAt:'date'},{id:'hidden',parent:'old',title:'Hidden'}];
 assert.deepEqual(graphDestinations({owner:{type:'node',id:'one'}},nodes),[{id:'one',uuid:'u-one',title:'Models',path:'AI › Models'}]);
 const artifact={owner:{type:'artifact',id:'a'},nodeIds:['one','u-one','two','missing','hidden']};
 assert.deepEqual(graphDestinations(artifact,nodes).map(n=>n.id),['one','two']);assert.equal(artifact.nodeIds.length,5);
 assert.deepEqual(graphDestinations({owner:{type:'artifact'},nodeIds:[]},nodes),[]);
});
