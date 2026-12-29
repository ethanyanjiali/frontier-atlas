import {isAbsolute} from 'node:path';

// Declarative launchers inherit a native session protocol. No shell templates,
// source context, credentials or feature-specific code enter the manifest.
export function validateAgent(agent){
 if(agent===undefined)return;
 if(agent?.protocol==='custom'&&Object.keys(agent).length===1)return;
 if(!agent||typeof agent!=='object'||Array.isArray(agent)||Object.keys(agent).some(k=>!['protocol','executable','args','auth','modelProvider'].includes(k))||!['codex','claude-code','grok','antigravity'].includes(agent.protocol))throw Error('Choose a supported agent protocol.');
 const command=agent.executable;
 if(typeof command!=='string'||!command||command.length>4096||/[\0\r\n]/.test(command)||(!isAbsolute(command)&&!/^[-\w.]+$/.test(command)))throw Error('Agent executable must be an absolute path or command name, not a shell command.');
 if(agent.args!==undefined&&(!Array.isArray(agent.args)||agent.args.length>32||agent.args.some(a=>typeof a!=='string'||a.length>4096||/[\0\r\n]/.test(a))))throw Error('Agent arguments must be a bounded array of strings.');
 if(agent.auth!==undefined&&(!['chatgpt','native'].includes(agent.auth)||agent.protocol!=='codex'))throw Error('Agent auth overrides are supported only for Codex.');
 if(agent.modelProvider!==undefined&&(agent.protocol!=='codex'||!/^[-\w]{1,80}$/.test(agent.modelProvider)))throw Error('Invalid native Codex model provider.');
}
export function pluginAgent(manifest,adapter){
 validateAgent(manifest.agent);
 if(!manifest.agent)return null;
 const profile={id:'plugin:'+manifest.id,label:manifest.label,...manifest.agent};
 if(profile.protocol!=='custom')return profile;
 for(const method of ['createSession','terminalSession','terminalStatus','inspectSession','searchSessions','openSession','checkProgress','isRunning','focusSession','exportHistory','importHistory','readMemory','consultMemory']){
  if(adapter?.[method]===undefined&&method!=='createSession')continue;
  if(typeof adapter?.[method]!=='function')throw Error('Custom project agent requires agent.'+method+'().');
 }
 if(!!adapter.terminalSession!==!!adapter.terminalStatus)throw Error('Interactive resume requires terminalSession and terminalStatus.');
 if(adapter.searchSessions&&!adapter.inspectSession)throw Error('Session search requires inspectSession.');
 if(adapter.consultMemory&&!adapter.readMemory)throw Error('Isolated consultation requires agent.readMemory().');
 return {...profile,driver:adapter};
}
