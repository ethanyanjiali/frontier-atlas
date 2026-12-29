import {icon} from './presentation/icons.js';
import {mountAppearance} from './presentation/theme.js';
// Shell presentation only: existing feature buttons retain their original handlers.
const navigation=document.querySelector('.graph-library-actions');
if(navigation){
 const expand=document.createElement('button');expand.className='artifact-float nav-expand';expand.type='button';expand.innerHTML=icon('panel')+'Collapse';expand.setAttribute('aria-label','Expand navigation');expand.title='Expand navigation';expand.style.order='-2';
 const setExpanded=value=>{navigation.dataset.expanded=String(value);expand.setAttribute('aria-expanded',String(value));expand.setAttribute('aria-label',value?'Collapse navigation':'Expand navigation');expand.title=expand.getAttribute('aria-label');};
 try{setExpanded(localStorage.getItem('atlas.navigation-expanded')==='true');}catch{setExpanded(false);}
 expand.onclick=()=>{const next=navigation.dataset.expanded!=='true';setExpanded(next);try{localStorage.setItem('atlas.navigation-expanded',String(next));}catch{}};navigation.prepend(expand);
 // Reveal the rail only after its styles and saved layout are ready.
 navigation.closest('.graph-shell-rail').hidden=false;
 navigation.addEventListener('pointerdown',()=>{navigation.dataset.input='pointer';});
 document.addEventListener('keydown',()=>{navigation.dataset.input='keyboard';},true);
 const theme=document.createElement('button');theme.type='button';theme.className='artifact-float nav-appearance';theme.style.order='7';theme.innerHTML=icon('sun')+'Appearance';theme.title='Appearance';theme.setAttribute('aria-label','Appearance');navigation.append(theme);
 let picker;
 theme.onclick=()=>{if(!picker){picker=document.createElement('dialog');picker.className='ui-theme-menu';picker.innerHTML='<h2>Appearance</h2><div data-appearance-picker></div><button class="ui-theme-close" type="button">Done</button>';document.body.append(picker);mountAppearance(picker.querySelector('[data-appearance-picker]'));picker.querySelector('.ui-theme-close').onclick=()=>picker.close();picker.addEventListener('close',()=>theme.focus());}picker.showModal();};
 for(const [id,name] of [['zoom-out','minus'],['zoom-in','plus'],['fit','fit'],['close','close']]){const control=document.getElementById(id);if(control){control.innerHTML=icon(name);if(!control.getAttribute('aria-label'))control.setAttribute('aria-label',control.title||id.replaceAll('-',' '));}}
}
