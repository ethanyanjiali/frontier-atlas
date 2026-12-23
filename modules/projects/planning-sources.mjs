import {HttpError} from '../../lib/http.mjs';

const normalize=value=>value.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase();
function matchProject(p,q){
 const title=normalize(p.name),terms=q.split(/\s+/).filter(Boolean);
 if(terms.every(term=>normalize([p.name,p.objective,p.currentState?.summary||''].join(' ')).includes(term)))return 'literal';
 // Like graph find: abbreviated names may skip letters, but never search private session data.
 if(!/^[a-z0-9]{4,32}$/.test(q))return null;
 for(const start of title.matchAll(/(?:^|[^a-z0-9])([a-z0-9])/g)){
  if(start[1]!==q[0])continue;let index=0;
  for(const char of title.slice(start.index+start[0].length-1))if(char===q[index])index++;
  if(index===q.length)return 'short-name';
 }
 return null;
}

// The owning feature supplies saved evidence, never native sessions or capabilities.
export function planningProjectSources({store,graphId}){
 const metadata=p=>({type:'project',id:p.id,graphId,title:p.name,status:p.status,summary:p.currentState?.summary||'',objective:p.objective.slice(0,1000),createdAt:p.createdAt,updatedAt:p.updatedAt});
 return {
  async search(query='',{sort='relevance'}={}){
   if(typeof query!=='string'||query.length>160||!['recent','relevance'].includes(sort))throw new HttpError('Invalid project search.');
   const q=normalize(query.trim()),matches=new Map();
   const found=(await store.all()).filter(p=>{const match=matchProject(p,q);if(match)matches.set(p.id,match);return !!match;});
   return found.sort((a,b)=>Number(matches.get(a.id)==='short-name')-Number(matches.get(b.id)==='short-name')||
     (sort==='recent'?Date.parse(b.createdAt)-Date.parse(a.createdAt):Number(!normalize(a.name).startsWith(q))-Number(!normalize(b.name).startsWith(q))||a.name.localeCompare(b.name)))
    .slice(0,30).map(p=>({...metadata(p),match:matches.get(p.id)}));
  },
  async read({id,graphId:requestedGraph,offset=0,limit=5}){
   if(requestedGraph!==graphId)throw new HttpError('Planning sources belong to the current graph.',403);
   if(typeof id!=='string'||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>20)throw new HttpError('Invalid project timeline page.');
   const p=await store.get(id),session=p.sessions.find(s=>s.id===p.currentSessionId),current=p.currentState,check=p.progressCheck;
   const entries=[];let size=0;
   for(const entry of [...p.progress].reverse().slice(offset,offset+limit)){
    const value={id:entry.id,at:entry.at,text:entry.text,actor:entry.actor,kind:entry.kind||'progress',...(entry.analysis?{finalAnalysis:{outcome:entry.analysis.outcome,decisions:entry.analysis.decisions,followUp:entry.analysis.followUp,outputsChanged:entry.analysis.outputCount!==entry.artifacts.length}}:{}),...(entry.outcome?{outcome:entry.outcome}:{}),...(entry.artifacts?{artifacts:entry.artifacts.map(a=>({id:a.id,title:a.title}))}:{})};
    const length=JSON.stringify(value).length;if(entries.length&&size+length>24000)break;entries.push(value);size+=length;
   }
   const nextOffset=offset+entries.length<p.progress.length?offset+entries.length:null;
   const evidence={objective:p.objective,status:p.status,currentState:current?{summary:current.summary,blockers:current.blockers,nextStep:current.nextStep,checkedAt:current.checkedAt,fromCurrentSession:current.sessionId===p.currentSessionId}:null,progressCheck:check?{status:check.status,startedAt:check.startedAt,finishedAt:check.finishedAt}:null,agent:session?{client:session.client,label:session.label}:null,timeline:{order:'newest-first',entries,total:p.progress.length,offset,nextOffset}};
   return {...metadata(p),version:p.version,capturedAt:new Date().toISOString(),provenance:'saved-project',text:JSON.stringify(evidence),partial:offset>0||nextOffset!==null};
  }
 };
}
