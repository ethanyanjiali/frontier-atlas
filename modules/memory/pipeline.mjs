// A run owns its tasks and cancellation scope. Validate the entire graph
// before starting any work, including branches disconnected from the sink.
export async function execute(nodes,handlers,{signal,onState=()=>{},onComplete=()=>{},previous,invalidated=[]}={}){
 const plan=new Map(),visiting=new Set();
 function visit(id){
  if(plan.has(id))return;
  if(visiting.has(id))throw Error('Dependency cycle at '+id);
  if(!Object.hasOwn(nodes,id))throw Error('Unknown input '+id);
  if(!Object.hasOwn(handlers,id)||typeof handlers[id]!=='function')throw Error('Missing operation '+id);
  visiting.add(id);
  for(const input of nodes[id])visit(input);
  visiting.delete(id);
  plan.set(id,nodes[id]);
 }
 for(const id of Object.keys(nodes))visit(id);
 const controller=new AbortController();
 const scope=signal?AbortSignal.any([signal,controller.signal]):controller.signal;
 scope.throwIfAborted();
 const tasks=new Map(),dirty=new Set(invalidated);
 for(const [id,inputs] of plan){
  // Reuse only completed outputs outside the changed dependency chain.
  if(previous&&Object.hasOwn(previous,id)&&!dirty.has(id)&&!inputs.some(k=>dirty.has(k))){
   tasks.set(id,Promise.resolve(previous[id]));
   continue;
  }
  dirty.add(id);
  if(previous)onState(id,'waiting');
  const ready=Promise.all(inputs.map(k=>tasks.get(k)));
  tasks.set(id,ready.then(async values=>{
   scope.throwIfAborted();
   const args=Object.fromEntries(inputs.map((k,i)=>[k,values[i]]));
   onState(id,'running');
   try{
    const output=await handlers[id](args,scope);
    scope.throwIfAborted();
    onComplete(id,output);
    onState(id,'done');
    return output;
   }catch(error){
    if(scope.aborted)onState(id,'canceled');
    else{
     onState(id,'failed');
     controller.abort(error);
    }
    throw error;
   }
  }));
 }
 const results=await Promise.allSettled(tasks.values());
 scope.throwIfAborted();
 return Object.fromEntries([...tasks.keys()].map((id,i)=>[id,results[i].value]));
}
