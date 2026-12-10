import test from 'node:test';import assert from 'node:assert/strict';import {archivePage,itemSources,freshness} from '../../dist/planning/view.js';
test('archive pages are bounded, searchable, category-filtered and never include deleted or active records',()=>{
 const items=Array.from({length:46},(_,n)=>({id:String(n),title:'Task '+n,kind:n%2?'task':'priority',status:'completed',section:'C',closedAt:'2026-11-26',lastReference:'C'+n}));
 items.push({id:'deleted',title:'Task deleted',status:'deleted'},{id:'active',title:'Task active',status:'active'});
 assert.equal(archivePage(items).items.length,20);assert.equal(archivePage(items,{page:2}).items.length,6);assert.equal(archivePage(items,{page:99}).page,2);
 const filtered=archivePage(items,{kind:'task',section:'C',query:'Task 1'});assert.deepEqual(filtered.items.map(i=>i.id),['1','11','13','15','17','19']);assert.equal(archivePage(items,{status:'abandoned',page:99}).page,0);assert.equal(archivePage(items,{pageSize:999}).items.length,46);
});
test('context source summary deduplicates current-graph links using the latest title',()=>{
 const a={type:'artifact',id:'one',graphId:'ai',title:'Old'},b={type:'node',id:'two',graphId:'ai',title:'Topic'};
 assert.deepEqual(itemSources({timeline:[{sources:[a,b]},{sources:[{...a,title:'New'},{...b,graphId:'life'}]}]},'ai'),[{...a,title:'New'},b]);
});

test('freshness has deterministic day boundaries, clamps future dates and handles missing timestamps',()=>{
 const now=Date.parse('2026-11-26T22:00:00Z');
 for(const [days,bars] of [[0,4],[0.999,4],[1,3],[6.999,3],[7,2],[29.999,2],[30,1],[365,1]])assert.equal(freshness(new Date(now-days*86400000).toISOString(),now).bars,bars);
 assert.deepEqual(freshness('unknown',now),{bars:0,days:null});assert.deepEqual(freshness(undefined,now),{bars:0,days:null});
 assert.deepEqual(freshness(new Date(now+86400000).toISOString(),now),{bars:4,days:0});
});

test('project sources stay visible alongside artifacts and deduplicate by graph and permanent identity',()=>{
 const p={type:'project',id:'p',graphId:'g',title:'Codeviz'};
 assert.deepEqual(itemSources({timeline:[{sources:[p]},{sources:[{...p,title:'Codeviz 2'},{...p,graphId:'other'}]}]},'g'),[{...p,title:'Codeviz 2'}]);
});
