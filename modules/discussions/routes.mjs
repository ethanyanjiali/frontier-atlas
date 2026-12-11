import {mentionRefs} from './mentions.mjs';
import {MESSAGE_MAX_CHARS} from '../../lib/conversation-input.mjs';
import {HttpError,readJson,sendJson} from '../../lib/http.mjs';
import {entity,text} from './store.mjs';

export function discussionRoutes({ready,context,agent,beforeRead=async()=>{}}){return async(req,res,path)=>{
  if(!path.startsWith('/api/discussions'))return false;
  let store;try{await beforeRead();store=await ready;}catch{throw new HttpError('Discussions are unavailable. Graph and artifacts still work.',503);}
  const input=()=>readJson(req,path.endsWith('/messages')?24*1024*1024:300000),reply=(data,status=200)=>{sendJson(res,status,data);return true;};
  if(path==='/api/discussions'&&req.method==='GET')return reply(await store.all());
  if(path==='/api/discussions/codebases'&&req.method==='GET')return reply({sources:(await agent.codebaseCatalog()).map(r=>({type:'codebase',id:r.codebaseId,title:r.name||r.codebaseId,machine:r.machine}))});
  if(path==='/api/discussions/models'&&req.method==='GET')return reply(await agent.models());
  if(path==='/api/discussions/open'&&req.method==='POST'){const b=await input();const source=await context.read(b.owner);if(source.missing)throw new HttpError('Entity no longer exists.',404);return reply(await store.open(b.owner,b.threadId));}
  if(path==='/api/discussions/catalog'&&req.method==='GET'){const c=await context.catalog();return reply({sources:[...c.nodes.filter(n=>n.active).map(n=>({type:'node',id:n.id,title:n.title})),...c.artifacts.map(a=>({type:'artifact',id:a.id,title:a.title})),...c.threads.map(t=>({type:'thread',id:t.id,title:t.title}))]});}
  if(path==='/api/discussions'&&req.method==='POST'){const body=await input();entity(body.owner);const source=await context.read(body.owner);if(source.missing)throw new HttpError('Entity no longer exists.',404);return reply(await store.create(body.owner,body.title,body.fork),201);}
  if(path==='/api/discussions/questions'&&req.method==='POST'){const b=await input();const source=await context.read(b.owner);if(source.missing)throw new HttpError('Entity no longer exists.',404);return reply(await store.question(b.owner,b));}
  const questionMatch=path.match(/^\/api\/discussions\/questions\/([0-9a-f-]{36})\/thread$/);
  if(questionMatch&&req.method==='POST'){const b=await input();return reply(await store.questionThread(b.owner,questionMatch[1]));}
  const match=path.match(/^\/api\/discussions\/([0-9a-f-]{36})(?:\/(messages|context|note|restore))?$/);if(!match)return false;
  const [,id,action]=match;
  if(req.method==='GET'&&!action)return reply(await store.get(id));
  if(req.method==='DELETE'&&!action){await store.archive(id);return reply({id});}
  if(req.method==='POST'&&action==='restore')return reply(await store.restore(id));
  if(req.method==='PATCH'&&!action){const b=await input();
    const current=await store.get(id);
    if(b.effort!==undefined&&b.effort!==null){const c=await agent.models(),m=c.models.find(m=>m.id===(b.model||current.model||c.defaultModel));if(!(m?.efforts||[c.defaultEffort]).includes(b.effort))throw new HttpError('Choose a supported effort level.');}
    if(b.model!==undefined&&b.model!==null){const catalog=await agent.models();if(!catalog.models.some(m=>m.id===b.model))throw new HttpError('Choose an available model.');}
    return reply(await store.update(id,t=>{
    if(b.effort!==undefined){if(t.run?.status==='running')throw new HttpError('Wait for the current reply before changing effort.',409);t.effort=b.effort;}
    if(b.model!==undefined){t.effort=b.effort??null;if(t.run?.status==='running')throw new HttpError('Wait for the current reply before changing models.',409);t.model=b.model;}
    if(b.title!==undefined){t.title=text(b.title,160);t.titleManual=true;}
    if(b.composerMentions!==undefined)t.composerMentions=mentionRefs(b.composerMentions);
    if(b.composer!==undefined)t.composer=text(b.composer,MESSAGE_MAX_CHARS);
    if(b.draft!==undefined){if(b.draftVersion!==t.draftVersion)throw new HttpError('Draft changed. Reload before saving.',409);t.draft=text(b.draft);t.draftVersion++;}
    if(b.removeContext!==undefined)t.contexts=t.contexts.filter(c=>c.id!==b.removeContext);
  }));}
  if(req.method==='POST'&&action==='messages'){const body=await input();return reply(await agent.send(id,body.text,body.images,body.mentions),202);}
  if(req.method==='POST'&&action==='context'){const b=await input();return reply(await context.attach(id,b.ref));}
  if(req.method==='POST'&&action==='note'){const b=await input(),t=await store.get(id);return reply(await agent.tool(t,'note',b),201);}
  return false;
};}
