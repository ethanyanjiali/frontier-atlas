import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Projects} from '../projects/service.mjs';
import {PlanningService} from './service.mjs';
import {applyAction} from './store.mjs';
const reply=(tool,args)=>({model:'custom-provider',text:JSON.stringify(tool?{kind:'tool',text:'',tool,arguments:JSON.stringify(args)}:{kind:'answer',text:'Recorded project progress.',tool:'',arguments:''})});
test('Planning finds Codeviz without a pill, reads actual project history, and records a permanent source through the custom-provider loop',async t=>{
 const root=await mkdtemp(join(tmpdir(),'planning-project-'));
 const projects=await new Projects({directory:join(root,'Projects'),graphId:'g'}).init();
 let project=await projects.create({name:'Codeviz',objective:'Build a software architecture visualizer for Atlas. SGLang and vLLM first.'});
 await projects.progress(project.id,{text:'SGLang architecture view created; vLLM is next.'});
 let step=0,task;const requests=[];
 const planning=await new PlanningService({directory:join(root,'Planning'),graphId:'g',projects:projects.planning,searchSources:async()=>[],conversation:{generateText:async r=>{
  requests.push(r);const input=JSON.parse(r.input);step++;
  if(step===1)return reply('search',{type:'project',query:'codeviz'});
  if(step===2){assert.equal(input.steps.at(-1).result[0].id,project.id);return reply('source',{type:'project',id:project.id});}
  if(step===3){assert.match(input.sources[0].text,/SGLang architecture view created/);return reply('read',{id:task.id});}
  if(step===4)return reply('context',{id:task.id,note:'Started Codeviz; saved timeline reports SGLang view created and vLLM next.',sourceKeys:['source0']});
  return reply();
 }}}).init();
 t.after(async()=>{await planning.close();await projects.close();await rm(root,{recursive:true,force:true});});
 task=await planning.store.change(s=>applyAction(s,{action:'create',kind:'task',section:'C',title:'Build a software architecture visualizer for Atlas'}));
 const before=await readFile(projects.store.file,'utf8');
 await planning.ask({text:'started a project called codeviz for this',items:[task.id],revision:(await planning.state()).revision,model:'custom-model',effort:'low'});await Promise.all([...planning.jobs]);
 const state=await planning.state(),source=state.items[0].timeline.at(-1).sources[0];
 assert.equal(state.run.status,'complete');assert.equal(source.type,'project');assert.equal(source.id,project.id);assert.equal(source.graphId,'g');assert.match(source.text,/vLLM is next/);assert.equal(state.items[0].status,'active');assert.equal(await readFile(projects.store.file,'utf8'),before);
 assert.equal(requests[0].purpose,'planning.turn');assert.equal(requests[0].model,'custom-model');assert.equal(requests[0].reasoningEffort,'low');assert.match(requests[0].instructions,/Re-read linked projects/);
 await projects.progress(project.id,{text:'vLLM view is now implemented.'});
 const latest=await planning.source({type:'project',id:project.id,graphId:'g'});assert.match(latest.text,/vLLM view is now implemented/);assert.doesNotMatch(source.text,/vLLM view is now implemented/);
 assert.equal((await planning.sources('Codeviz'))[0].type,'project');
 await assert.rejects(planning.source({type:'project',id:project.id,graphId:'other'}),e=>e.status===403);
});
test('project lookup failures are errors, not empty results; unrelated source search still works',async t=>{
 const directory=await mkdtemp(join(tmpdir(),'planning-project-error-'));
 const planning=await new PlanningService({directory,graphId:'g',projects:{search:async()=>{throw Error('Project store unavailable');},read:async()=>{throw Error('Project store unavailable');}},searchSources:async()=>[{type:'artifact',id:'a',title:'Artifact'}]}).init();
 t.after(async()=>{await planning.close();await rm(directory,{recursive:true,force:true});});
 await assert.rejects(planning.sources('Codeviz',{type:'project'}),/unavailable/);await assert.rejects(planning.source({type:'project',graphId:'g',id:'missing'}),/unavailable/);
 assert.equal((await planning.sources('',{type:'artifact'}))[0].id,'a');
 planning.projects=undefined;await assert.rejects(planning.sources('',{type:'project'}),e=>e.status===503);
 await assert.rejects(planning.source({type:'project',graphId:'g',id:'missing'}),e=>e.status===503);
});
