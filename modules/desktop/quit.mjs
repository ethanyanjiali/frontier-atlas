// Coalesce macOS quit events while async job checks and child shutdown run.
export function createQuitCoordinator({isBusy,onBusy,stop,quit,onError,relaunch=()=>{},prepareInstall=()=>{}}){
 let pending=null;
 return ({restart=false,install=false}={})=>{if(pending)return pending;pending=Promise.resolve().then(async()=>{try{if(await isBusy()){await onBusy();return false;}if(install)await prepareInstall();await stop();if(restart&&!install)await relaunch();quit({install});return true;}catch(error){await onError(error);return false;}}).finally(()=>{pending=null;});return pending;};
}
