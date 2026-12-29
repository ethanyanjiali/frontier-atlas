import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';

// Model metadata only. Never reads authentication or sends credentials anywhere.
export function codexModelCatalog({file=join(process.env.CODEX_HOME||join(homedir(),'.codex'),'models_cache.json'),reader=readFile}={}){
  return async()=>{
    try{
      const cache=JSON.parse(await reader(file,'utf8'));
      return (cache.models||[]).filter(m=>m.visibility==='list'&&typeof m.slug==='string').sort((a,b)=>(a.priority??999)-(b.priority??999)).map(m=>({id:m.slug,...(Number.isSafeInteger(m.context_window)&&m.context_window>0?{contextWindow:m.context_window}:{}),...(/luna|nano|mini/i.test(m.slug)?{costTier:'economy'}:{}),label:m.display_name||m.slug,...(m.supported_reasoning_levels?{efforts:m.supported_reasoning_levels.map(e=>e.effort).filter(e=>['none','low','medium','high','xhigh','max','ultra'].includes(e))}:{})}));
    }catch{return [];}
  };
}
