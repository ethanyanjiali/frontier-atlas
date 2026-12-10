// Clients share the portable context protocol; no private session formats are assumed.
export const agentAdapters=[
 {id:'codex',label:'Codex'},
 {id:'claude-code',label:'Claude Code'},
 {id:'grok',label:'Grok Build'},
 {id:'antigravity',label:'Antigravity'},
 {id:'other',label:'Other agent'}
].map(a=>({...a,capabilities:{markdownHandoff:true,sessionLink:true,progressReports:true,progressCheck:['codex','claude-code','grok','antigravity'].includes(a.id),terminalLaunch:['codex','claude-code','grok','antigravity'].includes(a.id),automaticSessionInspection:false}}));
