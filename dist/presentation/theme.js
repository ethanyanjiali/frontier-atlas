import {createAppearance,appearanceKey,appearanceModes} from './appearance.js';
import {icon} from './icons.js';
let bridge;
try{bridge=window.atlasDesktop||window.parent?.atlasDesktop;}catch{}
export const appearance=createAppearance({
 read:()=>{try{return localStorage.getItem(appearanceKey);}catch{return null;}},
 write:value=>localStorage.setItem(appearanceKey,value),
 apply:value=>{if(document.documentElement)document.documentElement.dataset.appearance=value;},
 subscribe:callback=>{const change=e=>{if(e.key===appearanceKey)callback(e.newValue);};window.addEventListener('storage',change);return ()=>window.removeEventListener('storage',change);},
 native:bridge?.getAppearance?{read:()=>bridge.getAppearance(),write:value=>bridge.setAppearance(value),subscribe:callback=>bridge.onAppearance(callback)}:undefined
});
// Embedded feature documents can be removed while the native host stays open.
window.addEventListener('pagehide',event=>{if(!event.persisted)appearance.dispose();});
export function mountAppearance(host){
 host.classList.add('ui-appearance');host.setAttribute('role','group');host.setAttribute('aria-label','Appearance');
 host.innerHTML=appearanceModes.map(mode=>`<button type="button" data-appearance-choice="${mode}">${icon({light:'sun',dark:'moon',system:'system'}[mode])}<span>${mode[0].toUpperCase()+mode.slice(1)}</span></button>`).join('');
 const off=appearance.onChange(value=>{for(const button of host.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.appearanceChoice===value));});
 host.addEventListener('click',async event=>{const button=event.target.closest('[data-appearance-choice]');if(!button)return;try{await appearance.set(button.dataset.appearanceChoice);host.parentElement.querySelector('.ui-appearance-error')?.remove();}catch{let error=host.parentElement.querySelector('.ui-appearance-error');if(!error){error=document.createElement('p');error.className='ui-appearance-error';error.setAttribute('role','alert');host.after(error);}error.textContent='Could not save appearance. Please retry.';}});
 return off;
}
for(const host of document.querySelectorAll('[data-appearance-picker]'))mountAppearance(host);
