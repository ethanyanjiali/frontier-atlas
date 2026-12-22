import test from 'node:test';import assert from 'node:assert/strict';import {recentWork} from './feed.mjs';
test('feed tracks meaningful work, not metadata writes, groups owners while retaining all threads and omits empty/deleted/archived work',()=>{
 const nodes=[{id:'n',title:'Topic'},{id:'archived',archivedAt:'y'},{id:'child',parent:'archived'}],artifacts=[{id:'a',nodeIds:['n'],createdAt:'2026-01-01',updatedAt:'2099-01-01',title:'Source'},{id:'trash',nodeIds:[],deletedAt:'y',createdAt:'2099-01-01'}];
 const t=(id,owner,date)=>({id,owner,title:id,messages:[{role:'user',text:'Question',createdAt:date}],createdAt:date,updatedAt:'2099-01-01'});
 const threads={one:t('one',{type:'node',id:'n'},'2026-01-03'),two:t('two',{type:'node',id:'n'},'2026-01-02'),empty:{...t('empty',{type:'node',id:'n'},'2026-01-04'),messages:[]},hidden:t('hidden',{type:'node',id:'child'},'2026-01-05')};
 const before=JSON.stringify({nodes,artifacts,threads}),feed=recentWork({nodes,artifacts,threads});assert.deepEqual(feed.map(e=>e.id),['node:n','artifact:a']);assert.equal(feed[0].threads.length,2);assert.equal(feed[0].threadId,'one');assert.equal(JSON.stringify({nodes,artifacts,threads}),before);
});
test('revision and chat work update the same entity to the top; settings-only documents do not create work',()=>{
 const nodes=[{id:'n',title:'Topic'}],artifacts=[{id:'a',title:'Source',nodeIds:['n'],createdAt:'2026-01-01'}],threads={t:{id:'t',owner:{type:'node',id:'n'},title:'Thread',messages:[{role:'user',text:'Question',createdAt:'2026-01-03'}]}};
 const understandings=[{nodeId:'n',revisions:[],proposal:{summary:'Changed explanation'},activityAt:'2026-01-04'}];
 assert.equal(recentWork({nodes,artifacts,threads,understandings})[0].id,'node:n');threads.t.messages.push({role:'assistant',text:'Reply',createdAt:'2026-01-05'});assert.equal(recentWork({nodes,artifacts,threads,understandings})[0].id,'node:n');assert.equal(recentWork({nodes,artifacts,threads,understandings:[{nodeId:'n',revisions:[],settings:{model:'other'}}]}).length,2);
});
test('artifact discussions merge only with their artifact, never with its linked topic',()=>{
 const nodes=[{id:'n',title:'Topic'}],artifacts=[{id:'a',title:'Source',nodeIds:['n'],createdAt:'2026-01-01'}];
 const threads={};for(const [id,type,owner,date] of [['a1','artifact','a','2026-01-03'],['a2','artifact','a','2026-01-04'],['n1','node','n','2026-01-02']])threads[id]={id,owner:{type,id:owner},title:id,messages:[{role:'user',text:'Question',createdAt:date}]};
 const feed=recentWork({nodes,artifacts,threads});assert.deepEqual(feed.map(e=>e.id),['artifact:a','node:n']);assert.deepEqual(feed[0].threads.map(t=>t.id),['a2','a1']);assert.equal(feed[0].title,'Source');assert.equal(feed[1].threads[0].id,'n1');
 artifacts[0].deletedAt='2026-01-05';assert.deepEqual(recentWork({nodes,artifacts,threads}).map(e=>e.id),['node:n']);
});

test('read status follows the artifact even when discussion is latest, without changing ordering',()=>{
 const artifacts=[{id:'a',title:'Source',nodeIds:[],createdAt:'2026-01-01',read:false}];
 const threads={t:{id:'t',owner:{type:'artifact',id:'a'},title:'Chat',messages:[{role:'user',text:'Question',createdAt:'2026-01-03'}]}};
 const before=recentWork({nodes:[],artifacts,threads})[0];assert.equal(before.read,false);
 artifacts[0].read=true;
 const after=recentWork({nodes:[],artifacts,threads})[0];assert.equal(after.read,true);assert.equal(after.activity,'thread');assert.equal(after.at,before.at);
 artifacts[0].read=false;assert.equal(recentWork({nodes:[],artifacts,threads})[0].read,false);
});

test('discussion queue retains every thread beyond the recent entity limit, with independent run state', async()=>{
 const {recentDiscussions}=await import('./feed.mjs');
 const nodes=[{id:'n',title:'Topic'},{id:'hidden',archivedAt:'yes'}];
 const artifacts=Array.from({length:110},(_,i)=>({id:'a'+i,title:'Source '+i,nodeIds:[],createdAt:'2026-02-01',read:true}));
 const thread=(id,owner,at,extra={})=>({id,owner,title:'Discussion '+id,createdAt:at,messages:[{role:'user',text:'Private body',createdAt:at}],...extra});
 const threads={old:thread('old',{type:'node',id:'n'},'2026-01-01'),new:thread('new',{type:'node',id:'n'},'2026-01-03',{run:{status:'running'}}),artifact:thread('artifact',{type:'artifact',id:'a0'},'2026-01-02'),empty:thread('empty',{type:'node',id:'n'},'2026-01-04',{messages:[]}),archived:thread('archived',{type:'node',id:'hidden'},'2026-01-05')};
 const input={nodes,artifacts,threads},before=JSON.stringify(input);
 assert.equal(recentWork(input).some(e=>e.id==='node:n'),false);
 const queue=recentDiscussions(input);
 assert.deepEqual(queue.map(e=>e.threadId),['new','artifact','old']);
 assert.equal(queue[0].ownerTitle,'Topic');assert.equal(queue[0].running,true);assert.equal(queue[2].running,false);
 assert.equal(queue[1].owner.type,'artifact');assert.equal(queue[1].read,true);
 assert.equal(JSON.stringify(input),before);
});

test('recent queues keep newest 100 without removing stored entities or discussions',async()=>{
 const {recentDiscussions}=await import('./feed.mjs');
 const artifacts=Array.from({length:125},(_,i)=>({id:String(i),title:String(i),nodeIds:[],createdAt:new Date(1700000000000+i*1000).toISOString()}));
 const threads=Object.fromEntries(artifacts.map(a=>[a.id,{id:a.id,title:a.title,owner:{type:'artifact',id:a.id},messages:[{role:'user',text:'Question',createdAt:a.createdAt}]}]));
 const input={artifacts,threads,nodes:[]},before=JSON.stringify(input);
 assert.equal(recentWork(input).length,100);const discussions=recentDiscussions(input);assert.equal(discussions.length,100);assert.equal(discussions[0].threadId,'124');assert.equal(discussions.at(-1).threadId,'25');assert.equal(JSON.stringify(input),before);
});

test('keeping an old Inbox artifact places it ahead of newer captures, excluding unreviewed items',()=>{
 const artifacts=Array.from({length:101},(_,i)=>({id:String(i),title:'Source',nodeIds:[],createdAt:'2026-11-20T00:00:00Z'}));
 artifacts.push({id:'kept',title:'Old capture',nodeIds:[],createdAt:'2026-01-01T00:00:00Z',inboxState:'kept',keptAt:'2026-11-22T00:00:00Z'});
 artifacts.push({id:'pending',nodeIds:[],createdAt:'2026-11-23T00:00:00Z',inboxState:'pending'});
 const feed=recentWork({nodes:[],artifacts,threads:{}});assert.equal(feed.length,100);assert.equal(feed[0].id,'artifact:kept');assert.equal(feed[0].activity,'artifact');assert.equal(feed[0].at,artifacts[101].keptAt);assert.ok(!feed.some(e=>e.id==='artifact:pending'));
});

test('navigation history cannot add topics or outrank real discussion edits',()=>{
 const nodes=[{id:'opened',title:'Just opened'},{id:'edited',title:'Worked on'}];
 const threads={t:{id:'t',owner:{type:'node',id:'edited'},title:'Discussion',messages:[{role:'user',text:'A new question',createdAt:'2026-01-02'}]}};
 const feed=recentWork({nodes,artifacts:[],threads,visits:{'node:opened':'2099-01-01'}});
 assert.deepEqual(feed.map(e=>e.id),['node:edited']);assert.equal(feed[0].at,'2026-01-02');
});

test('a text revision bumps the existing artifact ahead of newer captures until the next discussion',()=>{
 const artifacts=[{id:'old',createdAt:'2026-01-01',textEditedAt:'2026-01-03',nodeIds:[]},{id:'new',createdAt:'2026-01-02',updatedAt:'2026-01-05',nodeIds:[]}];
 const input={nodes:[],artifacts,threads:{}};
 const [first]=recentWork(input);
 assert.equal(first.id,'artifact:old');
 assert.equal(first.activity,'text-edit');
 assert.equal(first.at,'2026-01-03');
 input.threads.one={id:'one',owner:{type:'artifact',id:'old'},messages:[{role:'user',createdAt:'2026-01-04',text:'Hi'}]};
 assert.equal(recentWork(input)[0].activity,'thread');
});
