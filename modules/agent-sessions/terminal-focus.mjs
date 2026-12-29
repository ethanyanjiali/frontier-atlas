import {basename} from 'node:path';

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const nativeNames={'codex':'codex','claude-code':'claude','grok':'grok','antigravity':'agy'};
const processRows=text=>String(text||'').split('\n').flatMap(line=>{const m=line.match(/^\s*(\d+)\s+(\S+)\s+(.+)$/);return m?[{pid:Number(m[1]),tty:m[2],value:m[3]}]:[];});
const ttyPath=tty=>/^(?:tty)?[a-zA-Z0-9]+$/.test(tty)?'/dev/'+(tty.startsWith('tty')?'':'tty')+tty:null;

// Match the actual CLI invocation, not a UUID mentioned in another process's prompt.
export function interactiveAgentArgs(client,reference,command,executable,{processNames=[],prefixArgs=[]}={}){
 if(!uuid.test(reference)||!nativeNames[client])return false;
 const name=basename(executable);let args;
 for(const prefix of [executable,name])if(command.startsWith(prefix+' ')){args=command.slice(prefix.length).trimStart();break;}
 if(args===undefined){const first=command.match(/^(\S+)\s+/);if(first&&basename(first[1])===name)args=command.slice(first[0].length);}
 if(args===undefined)return false;
 const prefix=prefixArgs.join(' ');let stripped=false;if(prefix&&args.startsWith(prefix+' ')){args=args.slice(prefix.length).trimStart();stripped=true;}
 if(['node','nodejs'].includes(name)&&!stripped){
  const script=client==='codex'?/^\S*\/codex(?:\.js)?\s+/:client==='claude-code'?/^\S*\/@anthropic-ai\/claude-code\/cli\.js\s+/:null;
  if(!script)return false;
  const match=args.match(script);if(!match)return false;args=args.slice(match[0].length);
 }else if(name!==nativeNames[client]&&!processNames.includes(name))return false;
 if(client==='antigravity')return new RegExp('^--conversation\\s+'+reference+'(?:\\s+--prompt-interactive\\s+.+|\\s*)$','i').test(args);
 const verb=client==='codex'?'resume':'--(?:resume|session-id)';
 return new RegExp('^'+verb+'\\s+'+reference+'(?:\\s|$)','i').test(args);
}

export async function runningAgentTerminals({client,reference,processNames=[],prefixArgs=[]},runner){
 if(!uuid.test(reference)||!nativeNames[client])throw Error('The agent session ID is invalid.');
 // First inspect only process identity/TTY. Read arguments only for native clients
 // and their Node wrappers, never terminal contents or conversation history.
 const list=await runner('/bin/ps',['-ww','-axo','pid=,tty=,comm='],{timeout:5000});
 if(list.code!==0)throw Error('Could not check whether the agent is already running. Retry before opening another Terminal.');
 const candidates=processRows(list.stdout).filter(p=>[nativeNames[client],...processNames,'node','nodejs'].includes(basename(p.value)));
 if(!candidates.length)return [];
 const detail=await runner('/bin/ps',['-ww','-p',candidates.map(p=>p.pid).join(','),'-o','pid=,tty=,args='],{timeout:5000});
 if(detail.code===1&&!detail.stdout?.trim())return []; // All candidates exited during lookup.
 if(detail.code!==0)throw Error('Could not check the running agent. Retry before opening another Terminal.');
 const known=new Map(candidates.map(p=>[p.pid,p]));
 return processRows(detail.stdout).filter(p=>known.has(p.pid)&&p.tty===known.get(p.pid).tty&&interactiveAgentArgs(client,reference,p.value,known.get(p.pid).value,{processNames,prefixArgs})).sort((a,b)=>b.pid-a.pid).map(p=>({pid:p.pid,tty:ttyPath(p.tty),contextFile:p.value.match(/Read the Atlas project context at (.+?)\. (?:Fetch its live CONTEXT\.md|Check its live revision) before working[,.]/)?.[1]}));
}

export const focusTerminalScript=`on run argv
if application "Terminal" is not running then return "missing"
tell application "Terminal"
 set windowIDs to get id of every window
 repeat with targetTTY in argv
  repeat with targetWindowID in windowIDs
   set candidateTabs to {}
   try
    set candidateTabs to get tabs of window id (targetWindowID as integer)
   on error errorMessage number errorNumber
    if errorNumber is -1743 then error errorMessage number errorNumber
   end try
   repeat with targetTab in candidateTabs
    set tabTTY to ""
    try
     set tabTTY to tty of targetTab
    on error errorMessage number errorNumber
     if errorNumber is -1743 then error errorMessage number errorNumber
    end try
    if tabTTY is (targetTTY as text) then
     set targetWindow to window id (targetWindowID as integer)
     set selected tab of targetWindow to targetTab
     set miniaturized of targetWindow to false
     set index of targetWindow to 1
     activate
     return "focused"
    end if
   end repeat
  end repeat
 end repeat
end tell
return "missing"
end run`;

export async function focusRunningTerminal(session,runner,{startingTTY,onFound=()=>{}}={}){
 const processes=await runningAgentTerminals(session,runner);if(!processes.length&&!startingTTY)return false;
 const ttys=[...new Set(processes.map(p=>p.tty).filter(Boolean))];if(!ttys.length&&startingTTY)ttys.push(startingTTY);
 if(ttys.length){const result=await runner('/usr/bin/osascript',['-e',focusTerminalScript,...ttys],{timeout:15000});if(result.code!==0){const denied=/\(-1743\)/.test(result.stderr||'');throw Error(denied?'Allow Atlas to control Terminal in macOS Automation settings, then retry.':'Could not switch to the agent’s Terminal tab. Select it in Terminal and retry.');}if(result.stdout?.trim()==='focused'){onFound(processes);return true;}}
 if(!processes.length)return false; // The just-opened tab was closed before its agent started.
 throw Error('This agent session is already running, but its Terminal tab could not be found. Switch to its terminal or close that process before resuming.');
}
