import {join} from 'node:path';
import {ProjectStore} from './store.mjs';
import {archive} from './memory.mjs';
import {projectFormat,currentFormat} from './state.mjs';

export async function transferProjects(paths){
 const store=await new ProjectStore(paths.projects).init({create:false});
 return store.data.projects;
}
export async function planProjectMove(from,to,project,tx){
 const source=await transferProjects(from),target=await transferProjects(to);
 if(!source.some(p=>p.id===project.id&&p.version===project.version))throw Error('The project changed. Preview again.');
 if(target.length>=1000||target.some(p=>p.id===project.id))throw Error('The destination already has this project or is full.');
 if(projectFormat(project)>currentFormat)throw Error('This project requires a newer Atlas.');
 const references=new Set(project.sessions.map(s=>s.client+'\n'+s.reference).filter(s=>!s.endsWith('\n')));
 if(target.some(p=>p.sessions.some(s=>references.has(s.client+'\n'+s.reference))))throw Error('This agent conversation is already linked in the destination.');
 if(project.memory?.key){
  await archive(from.projects,project);
  const file='conversation-'+project.id+'-'+project.memory.key+'.json';
  await tx.move(join(from.projects,file),join(to.projects,file));
 }
 // Preserve completion history as text without granting access to old outputs.
 const progress=project.progress.map(entry=>entry.kind==='closure'&&entry.artifacts.length?
  {...entry,previousOutputs:[...(entry.previousOutputs||[]),...entry.artifacts.map(a=>a.title)],artifacts:[]}:entry);
 const moved={...project,scope:[],excluded:[],progress,version:project.version+1,updatedAt:new Date().toISOString(),sharedContext:null};
 if(moved.memory?.mentions){moved.memory={...moved.memory};delete moved.memory.mentions;}
 tx.set(join(to.projects,'projects.json'),{schema:1,projects:[...target,moved]});
 tx.retire(join(from.projects,'projects.json'),{schema:1,projects:source.filter(p=>p.id!==project.id)});
}
