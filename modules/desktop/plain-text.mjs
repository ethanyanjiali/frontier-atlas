// Read the actual focused frame, including the project and writing editors.
// Never copy a password field or replace the clipboard on empty selection.
export function selectedText(doc){
 const el=doc.activeElement;
 if(el?.tagName==='INPUT'||el?.tagName==='TEXTAREA'){
  if(el.type==='password'||el.selectionStart==null)return '';
  return el.value.slice(el.selectionStart,el.selectionEnd);
 }
 return doc.getSelection()?.toString()||'';
}
export async function copyPlainText(frame,clipboard){
 if(!frame)return;
 const text=await frame.executeJavaScript('('+selectedText.toString()+')(document)');
 if(typeof text==='string'&&text)clipboard.writeText(text);
}
