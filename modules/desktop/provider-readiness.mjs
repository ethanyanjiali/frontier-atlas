// Only operations that use a provider wait for its bridge. Local graph and
// capture capabilities remain available while authentication/startup is slow.
export function deferProvider(adapter,prepare){
 if(!adapter)return adapter;
 const wrapped={...adapter};
 for(const method of ['models','available','generateText','fetch'])if(typeof adapter[method]==='function')wrapped[method]=async(config,...args)=>{
  const fresh=await prepare();
  return adapter[method]({...config,credentials:fresh.credentials,apiKey:fresh.apiKey},...args);
 };
 return wrapped;
}
