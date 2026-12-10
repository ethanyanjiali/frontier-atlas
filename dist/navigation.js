import {parsePageRoute,pageUrl} from './page-routes.js';

// Coordinates public feature events only; no feature state or private DOM access.
export function mountNavigation({events=document,location=window.location,history=window.history,windowEvents=window,fetcher=fetch,status=globalThis.document?.querySelector('#navigation-status'),readOnly=globalThis.document?.documentElement.dataset.readOnly==='true'}){
  let applying=false,ready=false,loaded=false,chat=null,node=null,token=0;const uuids=new Map();
  const emit=(name,detail)=>events.dispatchEvent(new CustomEvent(name,{detail}));
  function write(route,replace=false){if(applying||location.pathname==='/workspace')return;if(status)status.hidden=true;const publicRoute=route.owner?.type==='node'?{...route,owner:{...route.owner,id:uuids.get(route.owner.id)||route.owner.id}}:route;const url=pageUrl(publicRoute);if(url!==location.pathname)history[replace?'replaceState':'pushState']({},'',url);}
  async function apply(){
    if(!ready||!loaded)return;const version=++token,route=parsePageRoute(location.pathname);if(!route)return;
    applying=true;chat=null;if(status)status.hidden=true;
    emit('atlas:discussion-close',{});emit('atlas:artifact-close',{navigation:false});
    try{
      if(route.view==='workspace'){emit('atlas:workspace-open');return;}
      emit('atlas:workspace-close');
      if(route.view==='home'){node=null;emit('atlas:node-clear',{});return;}
      if(route.view==='artifacts'){emit('atlas:artifact-store-open',{});return;}
      const {owner}=route;let title;
      if(owner.type==='node'){
        const response=await fetcher('/api/graph');if(!response.ok)throw Error('Graph unavailable.');const graph=await response.json();for(const item of graph.nodes)if(item.uuid)uuids.set(item.id,item.uuid);const n=graph.nodes.find(n=>n.uuid===owner.id||n.id===owner.id);if(!n)throw Error('This node no longer exists.');title=n.title;
        if(version!==token)return;if(n.uuid&&owner.id!==n.uuid)history.replaceState({},'',pageUrl({...route,owner:{type:'node',id:n.uuid}}));owner.id=n.id;emit('atlas:node-open',{id:n.id});
      }else{
        const response=await fetcher('/api/artifacts/'+encodeURIComponent(owner.id));if(!response.ok)throw Error('This artifact is unavailable.');title=(await response.json()).artifact.title;
      }
      if(version!==token)return;
      if(route.view==='chat'){
        if(readOnly)throw Error('Conversations are available in the local app.');
        emit('atlas:discussion-open',{owner,title,threadId:route.threadId});
      }else if(owner.type==='artifact')emit('atlas:artifact-open',{id:owner.id});
    }catch(error){if(version===token&&status){status.textContent=error.message;status.hidden=false;}}
    finally{if(version===token)applying=false;}
  }
  events.addEventListener('atlas:graph-ready',e=>{for(const n of e.detail?.nodes||[])if(n.uuid)uuids.set(n.id,n.uuid);ready=true;apply();});
  windowEvents.addEventListener('load',()=>{loaded=true;apply();});
  windowEvents.addEventListener('popstate',apply);
  events.addEventListener('atlas:node-selected',e=>{node=e.detail;if(node?.uuid)uuids.set(node.id,node.uuid);if(!chat&&node?.id)write({view:'details',owner:{type:'node',id:node.id}});});
  events.addEventListener('atlas:discussion-shown',e=>{chat=e.detail;const current=parsePageRoute(location.pathname);write({view:'chat',owner:chat.owner,threadId:chat.threadId},current?.view==='chat'&&!current.threadId);});
  events.addEventListener('atlas:discussion-visibility',e=>{if(e.detail.open)return;const previous=chat;chat=null;if(previous?.owner.type==='artifact')write({view:'details',owner:previous.owner});else write(node?.id?{view:'details',owner:{type:'node',id:node.id}}:{view:'home'});});
  events.addEventListener('atlas:artifact-shown',e=>write({view:'details',owner:{type:'artifact',id:e.detail.id}}));
  events.addEventListener('atlas:artifact-store-shown',()=>write({view:'artifacts'}));
  events.addEventListener('atlas:artifact-closed',e=>{if(e.detail?.navigation===false)return;write(chat?{view:'chat',owner:chat.owner,threadId:chat.threadId}:node?.id?{view:'details',owner:{type:'node',id:node.id}}:{view:'home'});});
  return {apply};
}
if(globalThis.document)mountNavigation({});
