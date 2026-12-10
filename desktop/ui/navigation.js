// Settings dismissal uses the same return action as the visible Back button.
export function mountSettingsEscape({target,canReturn,returnToApp,hasDialog=()=>false}){
 const keydown=event=>{
  if(event.key!=='Escape'||event.defaultPrevented||event.isComposing||event.repeat||hasDialog()||!canReturn())return;
  event.preventDefault();
  returnToApp();
 };
 target.addEventListener('keydown',keydown);
 return ()=>target.removeEventListener('keydown',keydown);
}
