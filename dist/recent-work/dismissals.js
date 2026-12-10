// Queue-only state; source entities and conversations are never changed.
export function queueKey(entry,discussion=false){return discussion?'thread:'+entry.threadId:entry.id;}
export function createQueueDismissals(storage){
 const key='atlas.workspace.queue-dismissals';let state;try{state=JSON.parse(storage.getItem(key)||'{}');}catch{}if(!state||typeof state!=='object'||Array.isArray(state))state={};
 const save=()=>storage.setItem(key,JSON.stringify(state));
 return {
  dismiss(entry,discussion=false){state[queueKey(entry,discussion)]=entry.at||'';save();},
  visible(entry,discussion=false){const id=queueKey(entry,discussion);if(!Object.hasOwn(state,id))return true;if((entry.at||'')>state[id]){delete state[id];save();return true;}return false;},
 };
}
