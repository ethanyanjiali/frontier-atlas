// Only expose fixed messages. Raw provider errors can contain private source data.
export function suggestionFailure(error){
 switch(error?.code){
  case 'unsupported-input':case 'unsupported_image':case 'invalid_image':
   return 'The selected model or CLI cannot process these images. Choose a vision model or update the CLI, then retry.';
  case 'provider-authentication':return 'Check the selected provider’s sign-in or API key, then retry suggestions.';
  case 'model-unavailable':return 'Select an available model in Settings, then retry suggestions.';
  case 'subscription-limit':return 'Subscription usage limit reached. Retry suggestions after it resets.';
  case 'provider-timeout':return 'The provider timed out. Retry suggestions.';
  case 'invalid-response':return 'The model returned invalid topic data. Retry suggestions.';
  default:return 'Could not generate topic suggestions. Check your provider or link topics manually.';
 }
}
// Bounded parallel, restartable enrichment. Suggestions never modify chosen node links.
export function suggestionJobs({suggest,get,commit,objectPath,jobs}) {
 let running=0;const waiting=[],pending=new Map(),manual=new Map();
 const acquire=async()=>{if(running>=2)await new Promise(resolve=>waiting.push(resolve));else running++;};
 const release=()=>{const next=waiting.shift();if(next)next();else running--;};
 async function remember(item,result){
  return commit(items=>{const record=items[item.id];if(record&&!record.deletedAt&&record.sha256===item.sha256){const previous=record.topicSuggestions?.status==='ready'?record.topicSuggestions.suggestions:[];record.topicSuggestions={...result,suggestions:[...new Map([...previous,...result.suggestions].map(s=>[s.id,s])).values()],status:'ready'};}return record;});
 }
 function schedule(item){
  if(!suggest||item.deletedAt||pending.has(item.id))return pending.get(item.id);
  const job=Promise.resolve().then(async()=>{
   await acquire();
   try {
    const current=await get(item.id);
    const result=await suggest(current,objectPath(item.id),{excludeNodeIds:current.nodeIds});
    await commit(items=>{const record=items[item.id];if(record&&!record.deletedAt&&record.sha256===current.sha256)record.topicSuggestions={...result,status:'ready'};return record;});
   }catch(error){
    await commit(items=>{const record=items[item.id];if(record&&!record.deletedAt)record.topicSuggestions={status:'error',reason:suggestionFailure(error)};return record;});
   }finally{release();}
  }).catch(()=>{}).finally(()=>{pending.delete(item.id);jobs.delete(job);});
  pending.set(item.id,job);jobs.add(job);return job;
 }
 return {schedule,remember,isPending:id=>pending.has(id)||manual.has(id),async run(item,input,operation=suggest){manual.set(item.id,(manual.get(item.id)||0)+1);try{return await operation(item,objectPath(item.id),input);}finally{const count=manual.get(item.id)-1;if(count)manual.set(item.id,count);else manual.delete(item.id);}},async result(id){await pending.get(id);return (await get(id)).topicSuggestions;}};
}
