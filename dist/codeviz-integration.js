import {integrations} from './integration-settings.js';
let enabled=true;
export const codevizEnabled=()=>enabled;
export const codevizReady=integrations.then(value=>{
 enabled=value.codeviz!==false;
 document.documentElement.classList.toggle('codeviz-disabled',!enabled);
 if(!enabled){const style=document.createElement('style');style.textContent='.codeviz-disabled .codebase-actions,.codeviz-disabled .codebase-badge,.codeviz-disabled [data-codeviz-mention]{display:none!important}';document.head.append(style);}
 return enabled;
}).catch(()=>enabled);
