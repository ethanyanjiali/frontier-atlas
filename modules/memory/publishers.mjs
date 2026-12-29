import {HttpError} from '../../lib/http.mjs';
import {active,redact} from './claims.mjs';

export function domainOf(value){
 try{
  if(typeof value!=='string'||!value.trim()||value.length>450)return;
  const url=new URL(value.includes('://')?value.trim():'https://'+value.trim());
  const host=url.hostname.replace(/^www\./,'');
  if(url.protocol!=='https:'||url.username||url.password||url.port||
     !/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/.test(host)||/\.(?:local|internal|lan|localhost|invalid|home|onion)$/.test(host)||
     /(?:^|\.)(?:xn--|accounts?\.|auth\.|admin\.|intranet\.|localhost\.|private\.)/.test(host)||
     /(?:^|\.)(?:com|net|org|gov|edu)\.[^.]+\.[^.]+$/.test(host))return;
  return host;
 }catch{}
}

export function publisherList(data){
 if(data.publishers)return data.publishers;
 // Existing projects can use previously verified public citations immediately.
 const list={entries:[],onlyListed:false};
 for(const c of active(data))for(const e of c.evidence||[]){
  if(e.role==='web'&&e.verifiedAt)learn(list,e.web);
 }
 return list;
}

export function publisherAllowed(list,domain){
 if(!domain)return false;
 const matches=list.entries.filter(e=>domain===e.domain||domain.endsWith('.'+e.domain));
 return !matches.some(e=>e.blocked)&&(!list.onlyListed||matches.length>0);
}

export function editPublishers(data,{operation,domain,onlyListed}){
 const list=publisherList(data);
 if(operation==='restrict'&&typeof onlyListed==='boolean'){
  list.onlyListed=onlyListed;
 }else{
  const host=domainOf(domain);
  if(!host||!['add','block','remove'].includes(operation))throw new HttpError('Enter a public domain such as example.org.');
  if(operation==='remove')list.initialized=true;
  list.entries=list.entries.filter(e=>e.domain!==host);
  if(operation!=='remove'){
   if(operation==='add'&&list.entries.some(e=>e.blocked&&host.endsWith('.'+e.domain)))throw new HttpError('Unblock the parent domain first.');
   list.entries.push({domain:host,by:'user',blocked:operation==='block'});
  }
 }
 data.publishers=list;
}

// Apply once, inside the ledger transaction. Removing the last starter must
// not cause a new round of suggestions on every subsequent Dream.
export function seedPublishers(data,suggestions){
 const list=publisherList(data);
 if(list.initialized||list.onlyListed||!Array.isArray(suggestions))return [];
 const added=[];
 for(const item of suggestions){
  const domain=domainOf(item?.domain),reason=typeof item?.reason==='string'?item.reason.trim():'';
  if(!domain||domain!==item.domain.toLowerCase().replace(/^www\./,'')||
     domain.split('.').length>4||domain.split('.').some(label=>label.length>32||/^[-]|-$/.test(label))||
     !reason||reason.length>300||redact(reason)!==reason||/[\x00-\x1f]/.test(reason)||
     !publisherAllowed(list,domain)||list.entries.some(e=>e.domain===domain||domain.endsWith('.'+e.domain)))continue;
  const entry={domain,by:'selected',reason};
  list.entries.push(entry);
  added.push(entry);
  if(added.length===5)break;
 }
 if(added.length){
  list.initialized=true;
  data.publishers=list;
 }
 return added;
}

function learn(list,web){
 const domain=domainOf(web?.url);
 if(list.onlyListed||!publisherAllowed(list,domain)||list.entries.some(e=>e.domain===domain||domain.endsWith('.'+e.domain)))return;
 list.entries.push({domain,by:'agent',reason:web.reason});
 return domain;
}

export function rememberPublishers(data,flow){
 if(!flow.publishers?.enabled)return;
 seedPublishers(data,flow.publishers.selected);
 const list=publisherList(data);
 for(const outcome of flow.outcomes){
  if(outcome.result!=='supported'||outcome.support!=='web')continue;
  for(const web of outcome.web||[]){
   const domain=learn(list,web);
   if(domain)(flow.publishers.added??=[]).push(domain);
  }
 }
 data.publishers=list;
}
