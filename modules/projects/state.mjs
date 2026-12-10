// Status reflects the lifecycle; only terminal outcomes are manually chosen.
export const isClosed=p=>['completed','abandoned'].includes(p.status);
export function projectStatus(p){
 if(isClosed(p))return p.status;
 const started=p.startedAt||p.sessions?.some(s=>s.launchState!=='prepared'&&(s.reference?.trim()||s.url?.trim()))||p.progress?.some(e=>e.actor==='agent');
 return started?'active':'planned';
}
export const projectView=p=>({...p,status:projectStatus(p)});
