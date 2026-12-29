// Read-only check independent of the app's list of running workers.
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {runningGraph} from '../modules/desktop/runtime-health.mjs';
import {registeredGraphs} from '../modules/library/catalog.mjs';
import {startScheduledGraphs} from '../modules/memory/scheduled-graphs.mjs';

export async function verifyStartup(app){
 const directory=join(homedir(),'Library','Application Support','frontier-atlas');
 const saved=JSON.parse(await readFile(join(directory,'settings.json'),'utf8'));
 if(!saved.library){console.log('No configured library. Graph startup unverified.');return;}
 const catalog=await registeredGraphs(saved.library,saved.graphId);
 const required=new Set([catalog.currentGraphId]);
 const errors=await startScheduledGraphs(directory,catalog,id=>required.add(id));
 if(errors)throw Error('Could not determine which scheduled graphs need to be running.');
 const deadline=Date.now()+180000;
 while(Date.now()<deadline){
  const line=execFileSync('ps',['-axo','pid,comm'],{encoding:'utf8'}).split('\n').find(s=>s.trim().endsWith(app+'/Contents/MacOS/Atlas'));
  const pid=Number(line?.trim().split(/\s+/)[0]);
  if(pid&&(await Promise.all([...required].map(id=>runningGraph(directory,pid,catalog.libraryId+':'+id).catch(()=>false)))).every(Boolean)){
   console.log('Dock app reopened. Verified graph processes and Dream clocks for '+required.size+' graph(s). Previous bundle retained.');
   return;
  }
  await new Promise(resolve=>setTimeout(resolve,1000));
 }
 throw Error('Local app installed but graph or Dream health is unconfirmed. Check runtime-health.json before reporting success.');
}
