// Only public web activity is forwarded; never persist raw native logs or reasoning.
export function publicUrl(value){try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password?u.href:null;}catch{return null;}}
export function webActivity(event){
 const item=event?.item;if(!item||!['web_search','web_search_call'].includes(item.type))return null;
 const action=item.action||{},kind=action.type||'search',status=event.type==='item.completed'?'complete':event.type==='item.started'?'running':null;if(!status)return null;
 const query=String(action.query||item.query||(Array.isArray(action.queries)?action.queries:[]).join(' · ')||'').slice(0,500),url=publicUrl(action.url||item.url);
 return {id:String(item.id||'web').slice(0,100),tool:['open_page','open','find_in_page','find'].includes(kind)?'web_read':'web_search',status,query,url,sources:[...(Array.isArray(action.sources)?action.sources:[]),...(Array.isArray(item.results)?item.results:[])].filter(s=>s&&typeof s==='object').slice(0,12).map(s=>({title:String(s.title||s.url||'Source').slice(0,300),url:publicUrl(s.url)})).filter(s=>s.url)};
}
