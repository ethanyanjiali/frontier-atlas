// Opt-in macOS smoke. Uses a disposable interactive CLI and no model provider.
import {agentSessions} from './index.mjs';
import {mkdtemp,realpath,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import assert from 'node:assert/strict';

const directory=await realpath(await mkdtemp(join(tmpdir(),'atlas-terminal-')));
const sessionId=randomUUID(),client='plugin:terminal-test';
const script=join(directory,'fixture.mjs'),record=join(directory,'interactive.json');
await writeFile(script,`
import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
const [action,sessionId]=process.argv.slice(2);
if(!process.stdin.isTTY)process.exit(1);
const tty=execFileSync('/usr/bin/tty',[],{stdio:[0,'pipe',2],encoding:'utf8'}).trim();
fs.writeFileSync('interactive.json',JSON.stringify({sessionId,tty,directory:process.cwd(),running:true}));
fs.appendFileSync('actions',action+' '+sessionId+'\\n');
console.log('Atlas terminal smoke',action,sessionId);
setInterval(()=>{if(fs.existsSync('finish-'+action))process.exit(0);},100);
setTimeout(()=>process.exit(0),30000);
process.on('exit',()=>fs.rmSync('interactive.json',{force:true}));
`);
let count=0;
const driver={
 createSession:async()=>{count++;return {sessionId};},
 terminalSession:async(_,r)=>({sessionId,directory,interactive:true,executable:process.execPath,args:[script,r.fresh?'start':'resume',r.sessionId]}),
 terminalStatus:async()=>JSON.parse(await readFile(record,'utf8').catch(()=>JSON.stringify({sessionId,directory,running:false})))
};
const {terminal}=agentSessions({clients:[{id:client,protocol:'custom',label:'Fixture',driver}],contextRoot:join(directory,'context')});
async function close(action){
 await writeFile(join(directory,'finish-'+action),'');
 for(let i=0;i<50;i++){
  if(!(await driver.terminalStatus()).running)return;
  await wait(100);
 }
 throw Error('CLI still running');
}
try{
 const prepared=await terminal.prepare({client,directory});
 const session={client,directory,reference:await terminal.create(prepared,'Smoke')};
 const first=await terminal.open(prepared,session,{markdown:'fixture',fresh:true});
 session.contextFile=first.contextFile;
 await close('start');
 assert.equal(await terminal.focus(session),false);
 await terminal.open(await terminal.prepare({client,session}),session,{markdown:'fixture'});
 assert.equal(await terminal.focus(session),true);
 assert.equal(count,1);
 assert.equal(await readFile(join(directory,'actions'),'utf8'),'start '+sessionId+'\nresume '+sessionId+'\n');
 console.log('Created, closed, resumed and focused the same interactive CLI.');
}finally{
 await writeFile(join(directory,'finish-resume'),'');await close('start');
 await terminal.close();
 await rm(directory,{recursive:true,force:true});
}
