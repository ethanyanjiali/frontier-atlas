const supported=/\.(jpe?g|png|webp|heic|heif|mp3|m4a|wav|ogg|webm)$/i;
export function dropInput(transfer){return {files:Array.from(transfer?.files||[]),entries:Array.from(transfer?.items||[]).filter(i=>i.kind==='file').map(i=>i.webkitGetAsEntry?.()).filter(Boolean)};}
export async function collectDropFiles({files=[],entries=[]},limit=20){
 if(!entries.some(e=>e.isDirectory))return [...files].sort((a,b)=>(a.webkitRelativePath||a.name||'').localeCompare(b.webkitRelativePath||b.name||'',undefined,{numeric:true}));
 const found=[];let visited=0;
 async function walk(entry,path=''){
  if(++visited>1000)throw Error('This folder has too many entries. Drop a smaller folder.');
  if(entry.name.startsWith('.'))return;
  if(entry.isFile){if(!supported.test(entry.name))return;if(found.length>=limit)throw Error('Use up to 20 images per import. Select a smaller folder or fewer files.');const file=await new Promise((resolve,reject)=>entry.file(resolve,reject));found.push({path:path+entry.name,file});return;}
  if(entry.isDirectory){const reader=entry.createReader();for(;;){const batch=await new Promise((resolve,reject)=>reader.readEntries(resolve,reject));if(!batch.length)break;for(const child of batch)await walk(child,path+entry.name+'/');}}
 }
 for(const entry of entries)await walk(entry);
 if(!found.length)throw Error('No supported images or audio files were found in this folder.');
 return found.sort((a,b)=>a.path.localeCompare(b.path,undefined,{numeric:true})).map(x=>x.file);
}
