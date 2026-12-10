// Shared pure URL contract; server and browser use the same allowlist.
export const PAGE_PATH_PATTERN='^/(?:workspace|artifacts|(?:node|artifact)/[-\\w]{1,150}(?:/chat(?:/[-\\w]{1,150})?)?)$';
export function parsePageRoute(path){
  if(path==='/'||path==='/index.html')return {view:'home'};
  if(!new RegExp(PAGE_PATH_PATTERN).test(path))return null;
  if(path==='/workspace')return {view:'workspace'};
  if(path==='/artifacts')return {view:'artifacts'};
  const [,type,id,chat,threadId]=path.split('/');
  return {owner:{type,id},view:chat?'chat':'details',...(threadId?{threadId}:{})};
}
export function pageUrl(route){
  if(route.view==='workspace')return '/workspace';
  if(route.view==='home')return '/';if(route.view==='artifacts')return '/artifacts';
  const path=`/${route.owner.type}/${route.owner.id}${route.view==='chat'?'/chat'+(route.threadId?'/'+route.threadId:''):''}`;
  if(!parsePageRoute(path))throw Error('Invalid page route.');return path;
}
