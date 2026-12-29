import {constants} from 'node:fs';
import {lstat,open,opendir,realpath} from 'node:fs/promises';
import {join,isAbsolute,dirname,sep} from 'node:path';
import {homedir} from 'node:os';
import {createHash} from 'node:crypto';
import {redact} from '../../lib/redact-memory.mjs';
import {HttpError} from '../../lib/http.mjs';

const digest=input=>createHash('sha256').update(JSON.stringify(input)).digest('hex');
const changed=()=>new HttpError('Project file access or evidence changed. Check Workspace.',409);
const guide='AGENTS.md';
const extension=/\.(?:[cm]?[jt]sx?|py|rs|go|java|kt|swift|m|mm|cpp|cc|c|h|hpp|cs|gd|lua|rb|php|scala|dart|vue|svelte|css|sql|sh)$/i;
const exclude=/^(?:vendor|third[-_]?party|node_modules|coverage|deriveddata|out|dist|build|target|packages-cache|generated|library|obj|bin|cache|venv|env|temp|logs|backup|private|pods|__pycache__)$/i;
const sensitive=/(?:secret|credentials?|password|private[-_]?key|token|keychain|api[-_]?key|\.min\.|\.generated\.|^config\.|^settings\.|^env\.)/i;
const maxBytes=4*1024*1024;
const safe=name=>name.length<=120&&!name.startsWith('.')&&!exclude.test(name)&&!/\.(?:app|framework|bundle|xcarchive)$/i.test(name)&&!sensitive.test(name)&&
 !/[\\/\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(name)&&redact(name)===name;
const documentation=/(?:\.(?:md|mdx|rst|txt)|(?:^|\/)(?:package\.json|Cargo\.toml|pyproject\.toml|VERSION))$/i;
const historical=/(?:^|\/)(?:archive|history|old|legacy|snapshots?|work\/v\d+|v?\d+\.\d+)(?:\/|[-_.])/i;
function allowed(path,docs=false){
 if(typeof path!=='string'||path.length>280||!path||isAbsolute(path))return false;
 const parts=path.split('/');
 return parts.length<=8&&parts.every(p=>p&&safe(p))&&(path===guide||extension.test(path)||docs&&documentation.test(path));
}
const owned=stat=>stat.uid===process.getuid();
async function directory(path){
 const st=await lstat(path);
 return st.isDirectory()&&owned(st)&&await realpath(path)===path?st:null;
}
// Check every reopen. A citation cannot supply an absolute path or expand the
// search to hidden files, symlinks or linked copies of a different file.
async function read(root,path,budget,docs=false,capture=false){
 if(!allowed(path,docs))return;
 const full=join(root,path);
 if(await realpath(full)!==full)return;
 const st=await lstat(full);
 if(!st.isFile()||!owned(st)||st.nlink!==1||st.size>maxBytes)return;
 // If the file was modified while we were walking the tree, its starting
 // contents are no longer available. Leave it for the next run.
 if(capture&&st.ctimeMs>=budget.cutoff){budget.limited=true;return;}
 if(budget&&budget.left<st.size){budget.limited=true;return;}
 const file=await open(full,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const info=await file.stat();
  if(info.dev!==st.dev||info.ino!==st.ino||info.nlink!==1||info.size!==st.size||await realpath(full)!==full)return;
  const buffer=Buffer.alloc(st.size+1);
  if(budget){budget.left-=st.size;budget.scanned++;}
  if((await file.read(buffer,0,buffer.length,0)).bytesRead!==st.size)return;
  const text=buffer.toString('utf8',0,st.size);
  if(/[\0\ufffd]|-----BEGIN [^\n]*PRIVATE KEY-----/i.test(text))return;
  const clean=documentation.test(path)?text.replace(/<!-- atlas-project [^>]+-->[\s\S]*?(?:<!-- end-atlas-project -->|$)/g,m=>m.replace(/[^\n]/g,'')):text;
  if(capture){
   const after=await file.stat();
   if(after.size!==info.size||after.mtimeMs!==info.mtimeMs||after.ctimeMs!==info.ctimeMs||info.ctimeMs!==st.ctimeMs||after.nlink!==1){
    budget.limited=true;
    return;
   }
   return {text:clean,size:info.size};
  }
  return clean.split(/\r?\n/);
 }finally{await file.close();}
}
function excerpt(lines,start,end){
 if(!lines||!Number.isInteger(start)||!Number.isInteger(end)||start<1||end<start||end>lines.length||end-start>12)return;
 const text=lines.slice(start-1,end).join('\n');
 if(text.length>1400||!text.trim()||redact(text)!==text||/[\x00-\x08\x0b-\x1f]|(?:password|secret|api[_-]?key|access[_-]?token|authorization)\b\s*["']?\s*[:=]/i.test(text))return;
 return text;
}

const stop=new Set('this that should will when from into must code with project user assistant reported only using before after have been there then their does where about needs check function const return false true 用户 项目 助手 要求 已经 必须 需要 这里 使用 代码 可以 应该'.split(' '));
function words(text){
 const tokens=text.replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().match(/[a-z][a-z0-9]{2,}|[\p{Script=Han}]{2,}/gu)||[];
 const out=new Set();
 for(const token of tokens){
  if(stop.has(token))continue;
  if(/^[a-z]/.test(token))out.add(token);
  else for(let i=1;i<token.length;i++)if(!stop.has(token.slice(i-1,i+1)))out.add(token.slice(i-1,i+1));
  if(out.size>=60)break;
 }
 return out;
}
function hits(terms,text){
 const found=typeof text==='string'?words(text):text;
 let n=0;
 for(const word of terms)if(found.has(word))n++;
 return n;
}
const implementation=/\b(?:implementation|source|function|class|method|module|runtime|algorithm|renderer|build|compile|schema|fixture|codebase|logic|tests?|api|config|database|migration|pipeline|simulation|routing|radius|storage|layout|component|handler|interface|code)\b|源码|实现|代码|函数|策略|机制|组件|模拟|算法|调用|逻辑|配置|接口|路径|仓库|参数|脚本|模块|加成|消耗|产出|执行|系统|运算|流程|版本|测试|编译|构建|运行|设计规则|渲染|功能|计算/i;
function query({id,kind,text},batch){
 const terms=words(text);
 if(!terms.size)return;
 const anchors=new Set();
 let technical=implementation.test(text);
 const symbols=line=>{
  for(const m of line.matchAll(/\b[a-zA-Z][a-zA-Z0-9]*(?:_[a-zA-Z0-9]+)+\b|\b[a-z]+[A-Z]\w{2,}\b|\b[\w-]+\.[a-z]{1,6}\b/g)){
   if(anchors.size>=12)break;
   if(!m[0].includes('.')||extension.test(m[0]))anchors.add(m[0].toLowerCase());
  }
 };
 symbols(text);
 // A related chat line can name a symbol in a different language from the
 // memory. Use it as a local search cue, never as a file path or command.
 for(const row of batch)for(const line of row.text.split('\n')){
  if(line.length>600||row.target&&row.target!==id)continue;
  if(row.role==='hint'&&row.target===id){
   symbols(line);
   for(const token of line.match(/\b[a-zA-Z][\w-]{4,}\b/g)||[])if(anchors.size<12&&!stop.has(token.toLowerCase()))anchors.add(token.toLowerCase());
   continue;
  }
  const overlap=hits(terms,line);
  if(overlap<2)continue;
  // A matching note or message can guide a file check, never replace it.
  technical||=implementation.test(line);
  symbols(line);
 }
 return {id,kind,terms,anchors,technical,symbols};
}

function match(path,lines,queries){
 if(!lines)return;
 const candidates=[];
 const terms=lines.map(line=>line&&line.length<=420?words(line):null);
 const authority=/^(?:work|scratch)\//i.test(path)?-2:/(?:^|\/)(?:src|app|docs|lib)\//.test(path)?2:0;
 for(const q of queries){
  const anchors=[...q.anchors];
  const exact=str=>{const s=str.toLowerCase();return anchors.some(anchor=>s.includes(anchor));};
  const fileScore=exact(path)?3:Math.min(1,hits(q.terms,path));
  let best;
  for(let i=0;i<lines.length;i++){
   const line=lines[i];
   if(!line||line.length>420||path!==guide&&/^\s*(?:\/\/|\/\*|\*|#|--)/.test(line))continue;
   const score=hits(q.terms,terms[i])+(anchors.length&&exact(line)?4:0);
   if(!score||score+fileScore<2||best?.score>=score+fileScore+authority)continue;
   const start=Math.max(1,i-5),end=Math.min(lines.length,i+7);
   const text=excerpt(lines,start,end);
   if(text)best={path,start,end,hash:digest(text),score:score+fileScore+authority,target:q.id};
  }
  if(best)candidates.push(best);
 }
 return candidates;
}

async function paths(root,budget,signal){
 const queue=[''],found=[];
 let count=0;
 while(queue.length){
  signal.throwIfAborted();
  const relative=queue.shift(),path=join(root,relative);
  if(!await directory(path).catch(()=>null))continue;
  const dir=await opendir(path).catch(()=>null);
  if(!dir)continue;
  for await(const entry of dir){
   if(++count>16000||Date.now()>budget.until){budget.limited=true;return found;}
   if(!safe(entry.name))continue;
   const name=relative?relative+'/'+entry.name:entry.name;
   if(historical.test(name+'/'))continue;
   if(entry.isDirectory()&&name.split('/').length<8)queue.push(name);
   if(entry.isFile()&&name!==guide&&allowed(name,budget.docs))found.push(name);
  }
 }
 return found;
}

export function dreamWorkspace(session,linked=[]){
 return workspaceView(session,undefined,linked);
}
function workspaceView(session,pinned,linked=[]){
 const root=session?.directory;
 if(!root||!isAbsolute(root)||!(session.imported||session.memoryFolder)||root===dirname(root)||root===homedir()||homedir().startsWith(root+sep))return;
 async function describe(grant){
  const st=await directory(root).catch(()=>null);
  if(!st)return;
  // Keep citations session-specific. A prior linked chat can prove access only
  // against this exact directory, including its device and inode.
  const keyFor=s=>digest([root,st.dev,st.ino,s.id,s.reference]);
  const key=keyFor(session);
  const sameFolder=grant&&grant!==key&&linked.some(s=>!s.detached&&s.directory===root&&s.reference&&keyFor(s)===grant);
  return {folder:root,key,...(sameFolder?{sameFolder:true}:{})};
 }
 async function verify(key){
  if(!key||pinned&&key!==pinned.key||key!==(await describe())?.key)throw changed();
 }
 // Capture once before generation. The private view has no live file fallback.
 // Bind it to this folder and grant, even if callers pass different options.
 async function snapshot(key,signal,docs=false){
  const cutoff=Date.now()+1;
  await verify(key);
  const budget={docs,left:32*1024*1024,scanned:0,limited:false,cutoff,until:Date.now()+8000};
  const files=new Map();
  const names=await paths(root,budget,signal);
  const priority=p=>/^(work|scratch)\//i.test(p)?2:/(^|\/)(src|app|docs|lib)\/|^(README|CHANGELOG|VERSION|package\.json)/i.test(p)?0:1;
  names.sort((a,b)=>priority(a)-priority(b)||a.localeCompare(b));
  for(const path of [guide,...names]){
   signal.throwIfAborted();
   if(Date.now()>budget.until||!budget.left){budget.limited=true;break;}
   const file=await read(root,path,budget,docs,true).catch(()=>null);
   if(file)files.set(path,file);
  }
  signal.throwIfAborted();
  await verify(key);
  return workspaceView(session,{key,files,limited:budget.limited,names:names.filter(p=>files.has(p))});
 }
 async function inventory(budget,signal){
  if(!pinned)return paths(root,budget,signal);
  budget.limited||=pinned.limited;
  return pinned.names;
 }
 async function linesFor(path,budget,docs=false){
  if(!pinned)return read(root,path,budget,docs).catch(()=>null);
  const file=pinned.files.get(path);
  if(!file||!allowed(path,docs))return;
  if(budget){
   if(budget.left<file.size){budget.limited=true;return;}
   budget.left-=file.size;budget.scanned++;
  }
  return file.text.split(/\r?\n/);
 }
 async function investigate(checks,batch,key,signal,docs=false){
  await verify(key);
  const queries=checks.map(c=>query(c,batch)).filter(Boolean);
  const budget={docs,left:32*1024*1024,scanned:0,limited:false,until:Date.now()+8000};
  const selected=new Map();
  const offer=entries=>{
   for(const hit of entries||[])if((selected.get(hit.target)?.score||0)<hit.score)selected.set(hit.target,hit);
  };
  const report={files:[],status:'unneeded',guide:false,scanned:0};
  if(!queries.length)return report;
  signal.throwIfAborted();
  const rules=await linesFor(guide);
  report.guide=!!rules;
  // Preserve the documented rule and its implementation as distinct evidence.
  const guideHits=match(guide,rules,queries.filter(q=>q.kind==='procedure'))||[];
  // A guide can document a procedure or point to code, but cannot prove
  // runtime behavior. Only search implementations for a technical lead.
  for(const line of rules||[]){
   if(line.length>420)continue;
   for(const q of queries)if(hits(q.terms,line)>=2)q.symbols(line);
  }
  const remaining=queries.filter(q=>docs||q.technical||q.anchors.size||q.kind==='fact'||q.kind==='procedure');
  if(!remaining.length)return report;
  const names=await inventory(budget,signal);
  const ranked=names.map(path=>({path,score:(/^(work|scratch)\//i.test(path)?-5:/(^|\/)(src|app|docs|lib)\//.test(path)?3:/^(README|CHANGELOG|VERSION|package\.json)/i.test(path)?3:0)+Math.max(...remaining.map(q=>hits(q.terms,path)+
   ([...q.anchors].some(a=>path.toLowerCase().includes(a))?5:0)))}));
  for(const {path} of ranked.sort((a,b)=>b.score-a.score||a.path.localeCompare(b.path))){
   signal.throwIfAborted();
   if(budget.scanned>=600||Date.now()>budget.until||!budget.left){budget.limited=true;break;}
   const lines=await linesFor(path,budget,docs);
   offer(match(path,lines,remaining));
   if(remaining.every(q=>selected.get(q.id)?.score>=6))break;
  }
  for(const {path,start,end,hash,target} of [...guideHits,...selected.values()].sort((a,b)=>b.score-a.score)){
   const existing=report.files.find(v=>v.path===path&&v.start===start&&v.end===end);
   if(existing)existing.targets.push(target);
   else report.files.push({path,start,end,hash,targets:[target],root:key,kind:path===guide?'guide':documentation.test(path)?'document':'code'});
  }
  await verify(key);
  return {...report,status:report.files.length?'matched':'none',scanned:budget.scanned,limited:budget.limited};
 }
 async function reopen(ref,docs=false){
  await verify(ref.root);
  const {path,start,end,hash}=ref;
  const text=excerpt(await linesFor(path,null,docs),start,end);
  if(!text)throw changed();
  // Only a successfully reopened, permitted range can signal content drift.
  if(digest(text)!==hash)throw Object.assign(changed(),{code:'excerpt-changed'});
  return {id:'file-'+digest([path,start,end]),role:'repository',text:path+' L'+start+(end>start?'–'+end:'')+'\n'+text};
 }
 // All three tools share the same grant and active-tree filters. An agent
 // may request a relative path, but cannot expand the set of readable files.
 async function search(requests,key,signal,docs=false,remaining=24000){
  await verify(key);
  const budget={docs,left:32*1024*1024,scanned:0,limited:false,until:Date.now()+8000};
  const terms=new Map(),listings=[],hits=[];
  const names=[...(pinned&&!pinned.files.has(guide)?[]:[guide]),...await inventory(budget,signal)];
  for(const {id,term,tool='search',start} of requests){
   signal.throwIfAborted();
   if(Date.now()>budget.until){budget.limited=true;break;}
   if(tool==='find'&&typeof term==='string'&&term.length>=2){
    const matches=names.filter(name=>name.toLowerCase().includes(term.toLowerCase()));
    listings.push({id,term,names:matches.slice(0,100),more:matches.length>100});
    continue;
   }
   if(tool==='read'){
    if(!Number.isInteger(start)||start<1||!names.includes(term)||historical.test(term))continue;
    const lines=await linesFor(term,budget,docs);
    if(!lines)continue;
    for(let line=start;line<start+52&&line<=lines.length;line+=13){
     const end=Math.min(lines.length,line+12),value=excerpt(lines,line,end);
     if(value)hits.push({path:term,start:line,end,targets:[id],hash:digest(value),root:key,score:Infinity,size:value.length+term.length+32,
      kind:term===guide?'guide':documentation.test(term)?'document':'code'});
    }
    continue;
   }
   if(tool!=='search')continue;
   if(!term||term.length>100||redact(term)!==term||!(/[\p{L}\p{N}]{2}/u.test(term)))continue;
   const k=term.toLowerCase();
   if(!terms.has(k))terms.set(k,new Set());
   terms.get(k).add(id);
  }
  if(terms.size)for(const path of names){
   signal.throwIfAborted();
   if(Date.now()>budget.until||!budget.left){budget.limited=true;break;}
   const lines=await linesFor(path,budget,docs);
   if(!lines)continue;
   const text=lines.join('\n').toLowerCase();
   const needles=[...terms.keys()].filter(t=>text.includes(t));
   if(!needles.length)continue;
   for(let i=0;i<lines.length;i++){
    if(!lines[i]||lines[i].length>1400)continue;
    const line=lines[i].toLowerCase(),found=needles.filter(t=>line.includes(t));
    if(!found.length)continue;
    const targets=[...new Set(found.flatMap(t=>[...terms.get(t)]))];
    for(const span of [6,3,1,0]){
     const start=Math.max(1,i+1-span),end=Math.min(lines.length,i+1+span);
     const value=excerpt(lines,start,end);
     if(!value)continue;
     const score=found.length*3+Number(/\b(function|class|assert|def|return|test)\b/.test(line));
     hits.push({path,start,end,targets,hash:digest(value),root:key,score,size:value.length+path.length+32,
      kind:path===guide?'guide':documentation.test(path)?'document':'code'});
     break;
    }
    if(hits.length>4096||Date.now()>budget.until){budget.limited=true;break;}
   }
   if(hits.length>4096)break;
  }
  const files=[],seen=new Map();
  for(const {score,size,...hit} of hits.sort((a,b)=>b.score-a.score)){
   const at=seen.get(hit.path)||[];
   const same=at.find(v=>v.start<=hit.start&&v.end>=hit.end);
   if(same){same.targets=[...new Set([...same.targets,...hit.targets])];continue;}
   if(at.some(v=>Math.abs(v.start-hit.start)<5&&hit.targets.every(k=>v.targets.includes(k))))continue;
   if(size>remaining){budget.limited=true;continue;}
   remaining-=size;
   files.push(hit);at.push(hit);seen.set(hit.path,at);
  }
  await verify(key);
  return {files,listings,limited:budget.limited,scanned:budget.scanned};
 }
 return pinned?{investigate,search,reopen}:{describe,investigate,search,reopen,snapshot};
}
