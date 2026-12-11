import {HttpError} from './http.mjs';
export const pendingMessages=state=>state.messages.filter(m=>m.role==='user'&&m.delivery==='queued');
export function enqueueMessage(state,message){
 if(pendingMessages(state).length>=20&&!['error','interrupted'].includes(state.run?.status))throw new HttpError('Up to 20 messages can wait in this conversation.',429);
 if(pendingMessages(state).reduce((size,m)=>size+m.text.length,0)+message.text.length>200000&&!['error','interrupted'].includes(state.run?.status))throw new HttpError('Waiting messages exceed 200,000 characters. Let the agent receive them before sending more.',413);
 state.messages.push({...message,delivery:'queued'});
}
export function acknowledgeMessages(state,ids){
 const selected=new Set(ids);
 for(const m of pendingMessages(state))if(selected.has(m.id)){m.delivery='delivered';m.deliveredAt=new Date().toISOString();}
}
export function deliverMessages(state){const messages=pendingMessages(state);acknowledgeMessages(state,messages.map(m=>m.id));return messages;}
// Optional native provider steering. Reading never consumes; acknowledge only
// after the provider accepts delivery. Providers without steering ignore these.
export function followUpPort(read,change){return {
 getFollowUps:async()=>pendingMessages(await read()).map(m=>({id:m.id,text:m.text,images:m.images||[],intent:m.intent,items:m.items,pills:m.pills,mentions:m.mentions,bindings:m.bindings,insert:m.insert})),
 acknowledgeFollowUps:ids=>change(state=>acknowledgeMessages(state,ids))
};}
