import {execFile} from 'node:child_process';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir,homedir} from 'node:os';
import {join} from 'node:path';
import {result} from './api-common.mjs';

const binaries={'claude-code':'claude',antigravity:'agy','grok-build':'grok'};
const fail=(message,code='provider-unavailable')=>Object.assign(Error(message),{code});
function execute(binary,args,{cwd,env,input='',timeout=15000}){
 return new Promise((resolve,reject)=>{
  const child=execFile(binary,args,{cwd,env,timeout,killSignal:'SIGKILL',maxBuffer:16*1024*1024},(err,stdout,stderr)=>{
   if(!err)return resolve(stdout);
   if(err.killed)return reject(fail('Subscription CLI timed out.','provider-timeout'));
   if(/rate.limit|usage.limit|quota exceeded|limit reached/i.test(stderr+stdout))return reject(fail('Subscription limit reached.','subscription-limit'));
   reject(fail('Check the installed '+binary+' CLI, its sign-in and the selected model.'));
  });
  child.stdin.on('error',()=>{});child.stdin.end(input);
 });
}

const agent='---\nname: atlas-text\ndescription: Text transformation only\nexcludeDefaultComponents: true\ntools: []\n---\nReturn the requested text without actions or tools.\n';
const agySettings=JSON.stringify({toolPermission:'strict',permissions:{deny:['*']}});
const claudeFlags=['--safe-mode','--setting-sources','','--settings','{"disableAllHooks":true}'];
const aliases=['sonnet','opus','haiku'].map(id=>({id,label:'Claude '+id[0].toUpperCase()+id.slice(1),efforts:['default','low','medium','high']}));
export function subscriptionProvider(id,{runner=execute,home=homedir(),environment=process.env}={}){
 const binary=binaries[id],claude=id==='claude-code',agy=id==='antigravity';
 if(!Object.hasOwn(binaries,id))throw Error('Unknown subscription CLI.');
 const env={HOME:home,PATH:[join(home,'.local/bin'),'/opt/homebrew/bin','/usr/local/bin','/usr/bin','/bin','/usr/sbin','/sbin'].join(':'),LANG:'en_US.UTF-8',CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1',GROK_WORKFLOWS:'0'};
 for(const key of ['TMPDIR','USER','LOGNAME','__CF_USER_TEXT_ENCODING'])if(environment[key])env[key]=environment[key];
 async function run(args,input){
  const cwd=await mkdtemp(join(tmpdir(),'atlas-provider-'));
  try{
   if(id==='grok-build'){
    const config=await readFile(join(home,'.grok/config.toml'),'utf8').catch(e=>{if(e.code!=='ENOENT')throw e;return '';});
    if(/api_key|env_key|auth_provider_command|\bhooks\b|mcp_servers|base_url/i.test(config))throw fail('Grok Build requires a subscription-only configuration without custom routing, hooks or MCP.');
   }
   if(agy&&input){
    await mkdir(join(cwd,'.agents/agents'),{recursive:true});
    await writeFile(join(cwd,'.agents/agents/atlas-text.md'),agent,{mode:0o600});
   }
   return await runner(binary,args,{cwd,env,input,timeout:input?600000:20000});
  }finally{await rm(cwd,{recursive:true,force:true});}
 }
 let catalog,expires=0;
 async function models(){
  if(claude)return aliases;
  if(Date.now()<expires)return catalog;
  try{
   const raw=await run(['models']);
   const items=raw.split(/\r?\n/).flatMap(line=>{
    const m=agy?/^([\w.-]+)\t(.+)$/.exec(line):/^\s*\*?\s*(grok-[\w.-]+)(?:\s|$)/.exec(line);
    return m?[{id:m[1],label:m[2]||m[1]}]:[];
   });
   if(items.length){catalog=items;expires=Date.now()+300000;return items;}
  }catch{}
  return [];
 }
 async function available(){
  try{
   if(agy)return /limit remaining/i.test(await run(['usage']));
   const auth=JSON.parse(await run(claude?['auth','status','--json']:['whoami','--format','json']));
   return claude?auth.loggedIn===true&&auth.authMethod==='claude.ai'&&auth.apiProvider==='firstParty'&&['pro','max','team','enterprise'].includes(auth.subscriptionType):auth.isAuthenticated===true&&auth.hasAccessToken===true&&auth.hasRefreshToken===true;
  }catch{return false;}
 }
 return {requiresKey:false,defaultEffort:'default',models,available,capabilities:{webSearch:false},
  async generateText(config,{instructions='',input='',images=[],jsonSchema,reasoningEffort='default'}){
   if(images.length)throw fail('This subscription adapter supports text only. Choose an image-capable provider for this request.','unsupported-input');
   const model=config.model;
   if(!model||!/^[a-z0-9][a-z0-9._:/[\]-]*$/i.test(model))throw Error('Choose a valid CLI model.');
   const prompt=['Act as a text service. Never execute commands, browse, access files or use native tools.',instructions,'Source data:',input,jsonSchema?'Return only JSON matching this schema: '+JSON.stringify(jsonSchema):'Return only the requested answer.'].join('\n');
   const args=claude?['-p',...claudeFlags,'--tools','','--strict-mcp-config','--mcp-config','{"mcpServers":{}}','--no-session-persistence','--disable-slash-commands','--output-format','json']:
    agy?['--agent','atlas-text','--settings',agySettings,'--sandbox','--disable-slash-commands','--input-format','stream-json','--output-format','stream-json','--print-timeout','590s']:
    ['--tools','read_file','--disallowed-tools','read_file,run_terminal_cmd','--deny','*','--disable-web-search','--no-memory','--no-subagents','--permission-mode','dontAsk','--max-turns','1','--output-format','json','-p'];
   args.push('--model',model);
   if(claude&&['low','medium','high'].includes(reasoningEffort))args.push('--effort',reasoningEffort);
   const raw=await run(args,agy?JSON.stringify({event:'user',message:{content:prompt}})+'\n':prompt);
   let data;
   try{
    if(agy){
     const events=raw.trim().split('\n').map(line=>JSON.parse(line));
     if(events[0]?.init?.agent!=='atlas-text'||events.some(e=>e.step_update?.step_type==='tool'))throw Error();
     data=events.find(e=>e.event==='result')?.result;
    }else data=JSON.parse(raw);
   }catch{throw fail('Unexpected subscription CLI response.');}
   if(!data||data.is_error||data.error||agy&&data.status!=='SUCCESS'||data.stopReason==='max_turns')throw fail('Subscription CLI did not complete the request.');
   let text=agy?data.response:data.result??data.text;
   if(jsonSchema){
    try{text=JSON.stringify(JSON.parse(text.trim().replace(/^\x60{3}(?:json)?\s*|\s*\x60{3}$/gi,'')));}
    catch{throw fail('The subscription model returned invalid structured text.','invalid-response');}
   }
   return {...result(text,config,id),reasoningEffort:claude?reasoningEffort:'default'};
  }
 };
}
export const subscriptionProviders=()=>Object.fromEntries(Object.keys(binaries).map(id=>[id,subscriptionProvider(id)]));
