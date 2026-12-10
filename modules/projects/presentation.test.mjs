import test from 'node:test';
import assert from 'node:assert/strict';
import {contextMarkdown,projectContextPreview,preferredProject,projectApi} from '../../dist/projects/api.js';

const project={id:'project',name:'Resume',objective:'Find my next role',status:'planned',scope:[{type:'node',id:'career',descendants:true}],excluded:[],progress:[],sessions:[]};
const detail={project,revision:'r1',selectionLabels:{'node:career':'Career'},sourceCount:40};
const page={revision:'r1',total:40,sources:[{type:'artifact',id:'review',title:'Self-review',summary:'Led the migration.',files:[{name:'review.pdf'}]}]};
const missing=()=>{throw Object.assign(Error('Not found.'),{status:404});};

test('project opens explicit/current, last opened or first list item, with missing and empty fallbacks',()=>{
 const projects=[{id:'a',updatedAt:'2026-12-01'},{id:'b',updatedAt:'2026-12-05'}];
 assert.equal(preferredProject(projects,'a','b'),'a');
 assert.equal(preferredProject(projects,null,'a'),'a');
 assert.equal(preferredProject(projects,'removed','from-another-graph'),'b');
 assert.equal(preferredProject([],null,'a'),null);
 assert.deepEqual(projects.map(p=>p.id),['a','b']);
});

test('planned project preview renders selected sources with an older running backend and no session',async()=>{
 const calls=[];
 const result=await projectContextPreview(project.id,{api:async path=>{
  calls.push(path);
  if(path.endsWith('/context-preview'))return missing();
  return path.includes('/sources?')?page:detail;
 }});
 assert.equal(result.credentialsIncluded,false);assert.equal(result.filename,'CONTEXT.md');
 assert.equal(result.markdown,contextMarkdown(project,{...detail,sources:page.sources,sourceCount:page.total}));
 assert.match(result.markdown,/Include Career/);assert.match(result.markdown,/Led the migration/);assert.match(result.markdown,/review.pdf/);
 assert.match(result.markdown,/40 available/);assert.match(result.markdown,/remaining sources/);
 assert.equal(calls.length,3);assert.ok(calls.every(p=>!p.includes('handoff')));
});

test('preview uses live backend when supported and never falls back on permission/server failures',async()=>{
 const expected={markdown:'Live',revision:'r2',credentialsIncluded:false};let count=0;
 assert.equal(await projectContextPreview('project',{api:async()=>{count++;return expected;}}),expected);assert.equal(count,1);
 for(const status of [401,403,500,503]){count=0;await assert.rejects(projectContextPreview('project',{api:async()=>{count++;throw Object.assign(Error('backend failure'),{status});}}),/backend failure/);assert.equal(count,1);}
});

test('fallback retries a changed source revision and propagates genuinely missing projects',async()=>{
 let reads=0;
 const result=await projectContextPreview('project',{api:async path=>{
  if(path.endsWith('/context-preview'))return missing();
  if(!path.includes('/sources?'))return detail;
  reads++;return {...page,revision:reads===1?'r0':'r1'};
 }});
 assert.equal(reads,2);assert.equal(result.revision,'r1');
 await assert.rejects(projectContextPreview('project',{api:async path=>path.includes('/sources?')?page:missing()}),/Not found/);
 await assert.rejects(projectContextPreview('project',{api:async path=>path.endsWith('/context-preview')?missing():path.includes('/sources?')?{...page,revision:'r0'}:detail}),/Context changed/);
});

test('API transport retains HTTP status for preview compatibility without suppressing errors',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async()=>Response.json({error:'Not found.'},{status:404});
 try{await assert.rejects(projectApi('/project/context-preview'),e=>e.status===404&&e.message==='Not found.');}finally{globalThis.fetch=original;}
});
