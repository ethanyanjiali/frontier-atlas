// Example only. Translate these fictional subcommands and JSON responses to
// your own CLI. The CLI owns authentication and reports its interactive TTY.
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {isAbsolute} from 'node:path';
const execute=promisify(execFile);
async function call({settings},{directory,signal},args){
 if(!isAbsolute(settings.binary))throw Error('Configure the CLI path.');
 const {stdout}=await execute(settings.binary,args,{cwd:directory,signal,maxBuffer:256*1024,
  env:{HOME:process.env.HOME,PATH:process.env.PATH,LANG:process.env.LANG}});
 return JSON.parse(stdout);
}
export function createPlugin(){
 return {agent:{
  createSession(config,r){
   return call(config,r,['allocate','--title',r.name]);
  },
  async terminalSession(config,r){
   return {sessionId:r.sessionId,directory:r.directory,interactive:true,executable:config.settings.binary,
    args:[r.fresh?'start':'resume','--id',r.sessionId,'--context-file',r.contextFile]};
  },
  terminalStatus(config,r){
   return call(config,r,['status','--id',r.sessionId]);
  },
  inspectSession(config,r){
   return call(config,r,['inspect','--read-only','--id',r.sessionId]);
  },
  checkProgress(config,r){
   return call(config,r,['report','--read-only','--id',r.sessionId]);
  }
 }};
}
