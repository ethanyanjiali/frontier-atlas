// User confirmation is independent of Electron and shares the normal quit coordinator.
export function createRestartPrompt({isBusy,notifyBusy,confirm,requestQuit,allowBusy=false}){
 let pending;
 return ()=>pending||=(async()=>{
  if(!allowBusy&&await isBusy()){await notifyBusy();return {restarted:false};}
  if(!await confirm())return {restarted:false};
  return {restarted:await requestQuit({restart:true})};
 })().finally(()=>{pending=null;});
}
export function restartSession(libraryPath,windows){
 return {version:1,libraryPath,windows:windows.filter(w=>w&&/^[a-f0-9-]{36}$/i.test(w.graphId)&&typeof w.route==='string'&&w.route.startsWith('/')&&!w.route.startsWith('//')&&!/[\\\r\n]/.test(w.route)).map(({graphId,route})=>({graphId,route}))};
}
export function restoredWindows(saved,libraryPath,graphIds){
 if(saved?.version!==1||saved.libraryPath!==libraryPath||!Array.isArray(saved.windows))return [];
 return restartSession(libraryPath,saved.windows).windows.filter(w=>graphIds.includes(w.graphId)).slice(0,20);
}
