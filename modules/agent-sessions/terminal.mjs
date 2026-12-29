import {mkdtemp,mkdir,readFile,writeFile,chmod,rm,realpath,stat,lstat,rename,access} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join,isAbsolute,dirname,basename} from 'node:path';
import {tmpdir,homedir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {createCodexThread} from './codex-thread.mjs';
import {createAntigravitySession} from './antigravity.mjs';
import {agentFailure} from './custom.mjs';
import {setTimeout as wait} from 'node:timers/promises';
import {focusTerminalScript,focusRunningTerminal,runningAgentTerminals} from './terminal-focus.mjs';

export const shellQuote=value=>"'"+String(value).replaceAll("'","'\\''")+"'";
export function terminalCommand({binary,directory,client,reference,contextFile,fresh=false,handoff=false,memory=true,prefixArgs=[]}){
 const prompt='Read the Atlas project context at '+contextFile+'. Check its live revision before working, review the objective and sources, then help me continue this project. Keep project files in the working folder.'+(memory?' Follow the project memory instructions in CONTEXT.md. Initialize from FOCUS.md, the latest handoff and relevant GET /memory results. Verify the current workspace and update STATE.md, DECISIONS.md and PREFERENCES.md as work changes.':'');
 const args=client==='codex'?['resume',reference,'-C',directory]:client==='antigravity'?['--conversation',reference]:[fresh?'--session-id':'--resume',reference];
 if(fresh||handoff)args.push(...(client==='antigravity'?['--prompt-interactive',prompt]:[prompt]));
 return 'cd -- '+shellQuote(directory)+' && exec '+[binary,...prefixArgs,...args].map(shellQuote).join(' ');
}
const chooser=`on run argv
set initialFolder to missing value
if (count of argv) > 1 then
 try
  set initialFolder to (POSIX file (item 2 of argv)) as alias
 end try
end if
try
 if initialFolder is missing value then
  return POSIX path of (choose folder with prompt (item 1 of argv))
 end if
 return POSIX path of (choose folder with prompt (item 1 of argv) default location initialFolder)
on error number -128
 return ""
end try
end run`;
const openTerminal='on run argv\ntell application "Terminal"\nset targetTab to do script (item 1 of argv)\nactivate\nreturn tty of targetTab\nend tell\nend run';

const defaultContextRoot=()=>join(homedir(),'Library','Application Support','frontier-atlas','agent-context');
async function privateRoot(root){
 await mkdir(root,{recursive:true,mode:0o700});const info=await lstat(root);
 if(!info.isDirectory()||info.isSymbolicLink()||info.uid!==process.getuid?.()||(info.mode&0o777)!==0o700)throw Error('The agent context root is not private.');
 return realpath(root);
}
async function replaceContext(contextFile,markdown,contextRoot){
 const directory=dirname(contextFile),root=await realpath(tmpdir());
 const parent=await realpath(dirname(directory));
 if(basename(contextFile)!=='CONTEXT.md'||!/^atlas-agent-context-[a-zA-Z0-9]+$/.test(basename(directory))||parent!==root&&parent!==await privateRoot(contextRoot))throw Error('The agent context path is unavailable.');
 await mkdir(directory,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});
 const info=await lstat(directory);if(!info.isDirectory()||info.isSymbolicLink()||(info.mode&0o777)!==0o700||info.uid!==process.getuid?.())throw Error('The agent context folder is not private.');
 const existing=await lstat(contextFile).catch(e=>{if(e.code==='ENOENT')return null;throw e;});
 if(existing&&(!existing.isFile()||existing.isSymbolicLink()||existing.size>1024*1024))throw Error('The agent context file is unavailable.');
 const previous=existing?await readFile(contextFile):null;
 const write=async value=>{const temporary=join(directory,randomUUID()+'.tmp');try{await writeFile(temporary,value,{flag:'wx',mode:0o600});await rename(temporary,contextFile);}finally{await rm(temporary,{force:true});}};
 await write(markdown);
 return async()=>previous===null?rm(contextFile,{force:true}):write(previous);
}
export function terminalLauncher({custom,readConfig,runner,resolveBinary,sessionReference=s=>s.reference,env,platform=process.platform,createThread=createCodexThread,createAntigravity=createAntigravitySession,now=Date.now,profile={},contextRoot=defaultContextRoot()}){
 const starting=new Map(),contexts=new Map();
 const profileIdentity=()=>({processNames:profile.executable?[basename(profile.executable)]:[],prefixArgs:profile.args||[]});
 // A manually attached conversation may have been launched by a different project.
 const contextPaths=session=>{
  const saved=session.contextFile?[session.contextFile]:[];
  return session.pinned?saved:contexts.get(session.client+':'+sessionReference(session))||saved;
 };
 async function executable(client){const config=await readConfig();if(config.provider==='debug-disabled')throw Error('Agent launch is disabled in the debug library.');if(platform!=='darwin')throw Error('Opening an agent in Terminal currently requires macOS.');if(custom){if(!profile.driver.terminalSession)throw agentFailure('unsupported');return null;}if(!['codex','claude-code','grok','antigravity'].includes(client))throw Error('Terminal launch is available for Codex, Claude Code, Grok Build and Antigravity.');const binary=profile.executable?await resolveBinary(profile.executable):client==='codex'&&config.codexBinary&&config.codexBinary!=='codex'?config.codexBinary:await resolveBinary(client==='codex'?'codex':client==='grok'?'grok':client==='antigravity'?'agy':'claude');if(!isAbsolute(binary))throw Error('Install '+(client==='codex'?'Codex':client==='grok'?'Grok Build':client==='antigravity'?'Antigravity CLI (agy)':'Claude Code')+' on this Mac first.');try{await access(binary,constants.X_OK);}catch{throw Error('The selected agent executable is unavailable.');}return binary;}
 return {
  async isRunning(session){
   if(platform!=='darwin'||(await readConfig()).provider==='debug-disabled')return null;
   if(custom)return custom.running(session);
   const reference=sessionReference(session),opening=starting.get(session.client+':'+reference);
   const processes=await runningAgentTerminals({client:session.client,reference,...profileIdentity()},runner);
   return processes.some(p=>p.tty!==null)||!!(opening&&now()-opening.at<5000);
  },
  async focus(session){
   if((await readConfig()).provider==='debug-disabled')throw Error('Agent launch is disabled in the debug library.');
   if(platform!=='darwin')throw Error('Opening an agent in Terminal currently requires macOS.');
   if(custom){
    const tty=await custom.terminalStatus(session);
    if(!tty)return false;
    const result=await runner('/usr/bin/osascript',['-e',focusTerminalScript,tty],{timeout:15000});
    if(result.code!==0||result.stdout.trim()!=='focused')throw agentFailure('terminal');
    return true;
   }
   const reference=sessionReference(session),key=session.client+':'+reference,opening=starting.get(key);
   if(opening&&now()-opening.at>=5000)starting.delete(key);
   return focusRunningTerminal({client:session.client,reference,...profileIdentity()},runner,{startingTTY:starting.get(key)?.tty,onFound:processes=>{const paths=processes.map(p=>p.contextFile).filter(Boolean);if(paths.length&&!session.pinned)contexts.set(key,paths);}});
  },
  async refreshContext(session,markdown){
   const paths=[...new Set(contextPaths(session))];if(!paths.length)return false;
   const undo=[];
   try{for(const contextFile of paths){undo.push(await replaceContext(contextFile,markdown,contextRoot));}}
   catch(error){for(const restore of undo.reverse())await restore();throw error;}
   return {contextFile:paths[0]};
  },
  async prepare({client,session,name,directory:workingFolder,suggestedDirectory,folderOnly}){
   if(folderOnly&&(platform!=='darwin'||(await readConfig()).provider==='debug-disabled'))throw Error('Folder selection unavailable.');
   const binary=folderOnly?null:await executable(client),reference=session&&(session.reference||session.url)?sessionReference(session):null;let directory=session?.directory||workingFolder;
   if(!directory){
    const args=['-e',chooser,'Choose a working folder for '+name];
    if(suggestedDirectory)args.push(suggestedDirectory);
    const picked=await runner('/usr/bin/osascript',args,{timeout:180000});
    if(picked.code!==0)throw Error('Could not choose the project working folder.');
    directory=picked.stdout.replace(/\r?\n$/,'');
    if(!directory)return null;
   }
   if(!isAbsolute(directory))throw Error('Choose an absolute working folder.');directory=await realpath(directory);if(!(await stat(directory)).isDirectory())throw Error('The project working folder is unavailable.');return {client,binary,directory,reference};
  },
  async create(prepared,name,source){if(custom)return custom.create(prepared.directory,name,source);const options={cwd:prepared.directory,name,env,prefixArgs:profile.args||[],handoff:prepared.desktopHandoff};return prepared.client==='codex'?createThread(prepared.binary,options):prepared.client==='antigravity'?createAntigravity(prepared.binary,options):randomUUID();},
  async open(prepared,session,{markdown,fresh=false,handoff=false,memory=true}){
   const remembered=contextPaths(session)[0],directory=remembered?dirname(remembered):await mkdtemp(join(await privateRoot(contextRoot),'atlas-agent-context-'));
   if(!remembered)await chmod(directory,0o700);
   const contextFile=remembered||join(directory,'CONTEXT.md');let restore;
   try{restore=await replaceContext(contextFile,markdown,contextRoot);
    if(custom){
     const {executable,args,directory}=await custom.open(session,contextFile,fresh,handoff);
     const literal=v=>typeof v==='string'&&v.length<=4096&&!/[\x00-\x1f\x7f]/.test(v);
     if(directory!==prepared.directory||!literal(directory)||!literal(executable)||!isAbsolute(executable)||
        !Array.isArray(args)||args.length>64||!args.every(literal)||!args.includes(session.reference))throw agentFailure('executable');
     try{if(!(await stat(executable)).isFile())throw Error();await access(executable,constants.X_OK);}
     catch{throw agentFailure('executable');}
     const command='cd -- '+shellQuote(directory)+' && exec '+[executable,...args].map(shellQuote).join(' ');
     const result=await runner('/usr/bin/osascript',['-e',openTerminal,command],{timeout:15000});
     const tty=result.stdout?.trim();
     if(result.code!==0||!/^\/dev\/tty[a-zA-Z0-9]+$/.test(tty))throw agentFailure('terminal');
     for(const delay of [200,400,800,1600,3200]){
      await wait(delay);
      const active=await custom.terminalStatus(session);
      if(active===tty)return {opened:true,contextFile};
      if(active)break;
     }
     throw agentFailure('resume');
    }
    const command=terminalCommand({...prepared,reference:session.reference,contextFile,fresh,handoff,memory,prefixArgs:profile.args||[]});const result=await runner('/usr/bin/osascript',['-e',openTerminal,command],{timeout:15000});if(result.code!==0)throw Error('Could not open Terminal. Allow Atlas to control Terminal in macOS Automation settings, then retry.');const key=session.client+':'+session.reference;if(!session.pinned)contexts.set(key,[contextFile]);const tty=result.stdout?.trim();if(/^\/dev\/tty[a-zA-Z0-9]+$/.test(tty||''))starting.set(key,{tty,at:now()});return {opened:true,contextFile};}
   catch(error){if(restore)await restore();if(!remembered)await rm(directory,{recursive:true,force:true});throw error;}
  },
  // Projects replaces live credentials with an offline notice before closing.
  // Keep the original path so an external session can rediscover the next bridge.
  async close(){starting.clear();contexts.clear();}
 };
}
