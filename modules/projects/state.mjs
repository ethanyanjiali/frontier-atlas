// Status reflects the lifecycle; only terminal outcomes are manually chosen.
export const isClosed=p=>['completed','abandoned'].includes(p.status);
export function projectStatus(p){
 if(isClosed(p))return p.status;
 const started=p.startedAt||p.sessions?.some(s=>s.launchState!=='prepared'&&(s.reference?.trim()||s.url?.trim()))||p.progress?.some(e=>e.actor==='agent');
 return started?'active':'planned';
}
// Independent of the optimistic edit counter and the projects.json envelope.
// The initial memory implementation wrote markers before formats were numbered.
export const currentFormat=2;
export function projectFormat(p){
 if(p.formatVersion!==undefined)return p.formatVersion;
 return p.memory?.key||p.sessions?.some(s=>s.memoryFolder===true)?2:1;
}
export const projectView=p=>({...p,formatVersion:projectFormat(p),status:projectStatus(p)});
