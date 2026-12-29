import {AsyncLocalStorage} from 'node:async_hooks';
import {randomUUID} from 'node:crypto';

const purposes={
 'artifact.enrich':['summary','Summarize artifact'],
 'artifact.read-images':['summary','Read images'],
 'artifact.capture-recovery':['extract','Recover capture'],
 'artifact.short-summaries':['maintenance','Backfill short summaries'],
 'artifact.research-date':['dates','Research source date'],
 'artifact.find-podcast-transcript':['dates','Find transcript'],
 'artifact.verify-podcast-transcript':['dates','Verify transcript'],
 'artifact.suggest-topics':['labels','Suggest topics'],
 'planning.turn':['planning','Planning conversation'],
 'planning.closure':['closure','Review completed task'],
 'planning.priorityLinks':['closure','Link priorities'],
 'discussion.turn':['node','Discussion reply'],
 'study.turn':['study','Study reply'],
 'dashboard.routine':['dashboard','Update dashboard tile'],
 'dashboard.icon':['labels','Choose tile icon'],
 'projects.final-analysis':['analysis','Analyze project'],
 'graph.icon':['labels','Choose topic icon'],
 'memory.consolidate':['consolidation','Consolidate memory'],
 'memory.rank':['consolidation','Rank memories'],
 'memory.investigate':['consolidation','Investigate evidence'],
 'memory.reconcile':['consolidation','Reconcile memory']
};
function describe(request){
 const key=request.purpose||'';
 const [role,label]=purposes[key]||[key.endsWith('.title')?'labels':key.startsWith('dashboard.')?'research':
  key.startsWith('study.')?'organize':key.startsWith('import.')?'extract':'node',key.replace(/[.-]/g,' ')||'Model request'];
 return {role:request.memoryInstance?.role||role,label};
}

// Per graph and process. Never retain model inputs, session references or provider configs.
export function agentTasks(){
 const active=new Map(),context=new AsyncLocalStorage();
 function list(){
  return [...active.values()].map(({id,role,label,subject,group,started,controller,canStop,calls,progress})=>({
   id,role,label,subject,group,started,stopping:controller.signal.aborted,canStop:canStop(),
   steps:[...new Set(calls.values())],...(progress?{progress:progress()}:{})
  }));
 }
 function stop(id){
  const task=active.get(id);
  if(!task||!task.canStop()||task.controller.signal.aborted)return false;
  task.controller.abort(Object.assign(Error('Stopped from Agents.'),{code:'agent-stopped'}));
  return true;
 }
 async function run({role,label,subject,group,progress,controller=new AbortController(),canStop=()=>true},execute){
  const task={id:randomUUID(),role,label,subject,group,progress,controller,canStop,started:Date.now(),calls:new Map()};
  active.set(task.id,task);
  try{
   const result=await context.run(task,execute,controller.signal);
   if(controller.signal.aborted)throw controller.signal.reason;
   return result;
  }
  finally{active.delete(task.id);}
 }
 function wrap(client){
  return {...client,generateText(request){
   const {role,label}=describe(request);
   const invoke=async signal=>{
    const task=context.getStore(),key=Symbol();
    task.calls.set(key,label);
    try{
     if(request.signal&&signal!==request.signal)signal=AbortSignal.any([request.signal,signal]);
     signal.throwIfAborted();
     return await client.generateText({...request,signal});
    }finally{task.calls.delete(key);}
   };
   const owner=context.getStore();
   return owner&&active.has(owner.id)?invoke(owner.controller.signal):run({role,label},invoke);
  }};
 }
 return {list,stop,run,wrap};
}
