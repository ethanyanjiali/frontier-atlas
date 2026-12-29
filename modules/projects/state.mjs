// Explicit pauses and terminal outcomes take precedence over session activity.
export const isClosed=p=>['completed','abandoned'].includes(p.status);
export function projectStatus(p){
 if(isClosed(p))return p.status;
 // Older records used paused as a label without suspending automatic work.
 if(p.status==='paused'&&p.pausedAt)return 'paused';
 const started=p.startedAt||p.sessions?.some(s=>s.launchState!=='prepared'&&(s.reference?.trim()||s.url?.trim()));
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
