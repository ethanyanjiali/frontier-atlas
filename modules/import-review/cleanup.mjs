// Conservative, local cleanup. No paraphrasing or inferred corrections.
export function cleanupText(text){
 const seen=new Set();let duplicates=0;
 const paragraphs=String(text).replace(/\r\n?/g,'\n').split(/\n\s*\n/).map(p=>p.split('\n').map(line=>line.trimEnd()).join('\n').trim()).filter(Boolean);
 const kept=paragraphs.filter(p=>{const key=p.replace(/\s+/g,' ');if(key.length<40)return true;if(seen.has(key)){duplicates++;return false;}seen.add(key);return true;});
 return {text:kept.join('\n\n'),duplicates};
}
export const importText=d=>d.files.map(f=>f.text).join('\n\n');
