import {replayMessages} from './message-replay.mjs';

const changed=()=>Error('Antigravity conversation changed. Check the selected session.');
const normalize=value=>typeof value==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value.trim())?value.trim().toLowerCase():null;

export function antigravityMemory(list,load,namespace='antigravity'){
 const activity=new Map();
 let cache;
 async function metadata(){
  if(!cache||Date.now()>=cache.until){
   const pending=list();
   cache={until:Date.now()+15000,pending};
   pending.catch(()=>{if(cache?.pending===pending)cache=null;});
  }
  return cache.pending;
 }
 const importer={
  normalize,
  async search(query){
   const term=query.trim().toLowerCase();
   return (await list()).filter(s=>[s.id,s.title,s.updated].some(v=>v.toLowerCase().includes(term)))
    .sort((a,b)=>b.updated.localeCompare(a.updated)).slice(0,60).map(({id,title,updated})=>({id,title,updated}));
  },
  async inspect(id){
   const matches=(await list()).filter(s=>s.id===normalize(id));
   if(matches.length!==1)throw changed();
   const {cwd,updated}=matches[0];
   return {cwd,updated};
  }
 };
 function reader(session){
  const id=normalize(session.reference);
  if(!id||session.client!=='antigravity')return null;
  // A reader lives for one request. Polling caches only a cursor and
  // modification time. Always reopen to verify the prefix before commit.
  let current;
  const read=()=>load(session,id).then(result=>replayMessages(namespace+':'+id,result,changed));
  const snapshot=()=>current??=read();
  return {
   async activity(){
    const item=(await metadata()).find(s=>s.id===id);
    const cached=activity.get(id);
    if(item?.updated&&cached?.stamp===item.updated&&Date.now()<cached.until)return cached.point;
    const end=(await snapshot()).boundary(),now=Date.now();
    const stamp=Date.parse(item?.updated);
    const modifiedAt=Number.isFinite(stamp)?stamp:cached?.point.hash===end.hash?cached.point.modifiedAt:now;
    const point={...end,modifiedAt};
    activity.set(id,{point,stamp:item?.updated,until:now+60000});
    return point;
   },
   async boundary(){return (await snapshot()).boundary();},
   async boundaryAt(bytes){
    // An empty prefix has no content to revalidate. Reuse this request's
    // conversation instead of launching another history export.
    return (await (bytes===0?snapshot():read())).boundary(bytes);
   },
   async range(range){return (await snapshot()).range(range);}
  };
 }
 return {importer,reader};
}
