import {resolveContext} from './context.mjs';
import {threadGroup} from './dream-threads.mjs';
import {dreamWorkspace} from './dream-files.mjs';
import {workingNotes,linkedThreads,archivedPrefixes} from './memory.mjs';

// The scheduler receives capabilities for one scope. Native session metadata,
// lifecycle rules and checks for concurrent work stay inside Projects.
export function dreamSource(projects,p,{preview=false}={}){
 const session=p.sessions.find(s=>s.id===p.currentSessionId);
 const active=p.formatVersion===2&&p.status==='active'&&!p.contextRevoked&&!!session?.reference;
 const threads=active?linkedThreads(projects.sessions,p):[];
 // One display request can ask for a watch token and a readiness report.
 // Share the activity probe only within that request, never across dispatches.
 if(preview)for(const t of threads){
  const read=t.activity;
  let pending;
  t.activity=()=>pending??=Promise.resolve().then(read);
 }
 const primary=threads.find(t=>t.session.id===session?.id);
 const group=threads.length>1||threads.length&&!primary?threadGroup(threads,session.id):null;
 const available=!!(primary||group);
 const busy=()=>projects.lifecycle?.tasks.has(p.id)||projects.launches.has(p.id);
 let projectedVersion=p.version;
 const validate=async()=>{
  if(!available||busy()||(await projects.store.get(p.id)).version!==p.version)throw Error('Source changed');
 };
 return {
  id:p.id,available,projectPaused:p.status==='paused',busy,validate,staged:true,
  // Earlier Relink versions retained the session list but had no linkOnly flag.
  linked:!!(group||available&&(session.imported||session.linkOnly||p.sessions.length>1)&&['codex','antigravity','claude-code'].includes(session.client)),
  async validateProjection(){
   if(!available||busy()||(await projects.store.get(p.id)).version!==projectedVersion)throw Error('Source changed');
  },
  publisherContext:available?{name:p.name,objective:p.objective}:undefined,
  publicLinks:available&&projects.knowledge?.catalog?async()=>{
   await validate();
   const {sources}=resolveContext(p,await projects.knowledge.catalog());
   return sources.filter(s=>s.type==='artifact'&&s.originalUrl).map(({title,originalUrl})=>({title,url:originalUrl}));
  }:undefined,
  consult:available&&projects.sessions.canConsult?.(session)?async(question,signal)=>{
   await validate();
   return projects.sessions.consult(session,question,signal);
  }:undefined,workspace:available?dreamWorkspace(session,p.sessions):undefined,
  identity:group?{session:session.id,reference:session.reference,client:session.client,group:group.group}:primary?.identity||null,
  threads:group?threads.map(t=>t.identity):undefined,threadState:group?.state,
  start:group?.start,verify:group?.verify,
  recent:group&&primary?async()=>({...primary.identity,recent:true,to:await primary.boundary()}):undefined,
  archived:p.memory?.key||p.sessions[0]?.imported?cursor=>archivedPrefixes(projects.store.directory,p,cursor):undefined,
  notes:!!session?.memoryFolder,noteFiles:session?.memoryFolder?workingNotes:[],
  // Display only. A projected report is never another independent source.
  overview:available&&p.currentState?.origin==='dream'&&p.currentState.sessionId===session.id?p.currentState:undefined,
  includeStatus:true,
  async onSaved(overview){
   // The memory commit and cursor have succeeded. Never publish an old
   // snapshot over a newer check or a concurrent switch, edit or closure.
   if(overview){
    const previous=p.currentState;
    const newer=previous?.sessionId===session.id&&Date.parse(previous.asOf||previous.checkedAt)>Date.parse(overview.asOf);
    if(!newer){
     try{
      await validate();
      await projects.writable();
      await projects.store.change(p.id,p.version,d=>{
       d.currentState={...overview,origin:'dream',sessionId:session.id,checkedAt:new Date().toISOString()};
      });
      projectedVersion=p.version+1;
     }catch{return 'blocked';}
    }
   }
   return projects.lifecycle?.sync(p.id);
  },
  activity:group?.activity||primary?.activity,
  boundary:group?.boundary||primary?.boundary,
  boundaryAt:group?.boundaryAt||primary?.boundaryAt,
  evidence:options=>projects.evidence(p.id,options,options.range?.to?.parts?threads:primary?.reader)
 };
}
