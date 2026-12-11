// Coalesce quit requests, including a requested wait for active work.
export function createQuitCoordinator({isBusy,onBusy,stop,quit,onError,relaunch=()=>{},prepareInstall=()=>{},wait=()=>new Promise(resolve=>setTimeout(resolve,500)),canInterrupt=()=>true}){
 let pending=null;
 return ({restart=false,install=false}={})=>{if(pending)return pending;pending=Promise.resolve().then(async()=>{try{
 let interrupt=false;
 if(await isBusy()){
  const choice=await onBusy({restart,install,canInterrupt:await canInterrupt()});
  if(choice==='wait'){while(await isBusy())await wait();}
  else if(choice==='stop'&&await canInterrupt())interrupt=true;
  else return false;
 }
 if(install)await prepareInstall();await stop({interrupt});if(restart&&!install)await relaunch();quit({install});return true;
 }catch(error){await onError(error);return false;}}).finally(()=>{pending=null;});return pending;};
}
