import {mkdir,writeFile,rename,unlink,lstat,readFile} from 'node:fs/promises';import {join,isAbsolute,resolve} from 'node:path';import {randomUUID} from 'node:crypto';import {pathToFileURL} from 'node:url';
export async function enqueueUrl(folder,url,{id=randomUUID(),sharedAt=new Date().toISOString()}={}){
 if(!isAbsolute(folder))throw Error('Choose the absolute Atlas graph Inbox folder once.');
 const parsed=new URL(url);if(!['http:','https:'].includes(parsed.protocol)||parsed.username||parsed.password||url.length>8192)throw Error('Provide one public http(s) URL without embedded credentials.');
 if(!/^[A-Za-z0-9-]{16,80}$/.test(id))throw Error('Use a stable UUID for the intake ID.');
 const envelope={version:1,id,url,sharedAt},text=JSON.stringify(envelope);if(Buffer.byteLength(text)>16384)throw Error('Envelope exceeds 16 KB.');
 await mkdir(folder,{recursive:true});const stat=await lstat(folder);if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Inbox must be a real local directory.');
 const target=join(folder,id+'.atlas.json');try{const previous=JSON.parse(await readFile(target,'utf8'));if(previous.id===id&&previous.url===url)return target;throw Error('Intake ID is already used for another URL.');}catch(e){if(e.code!=='ENOENT')throw e;}
 const temp=join(folder,'.'+id+'-'+randomUUID()+'.pending');try{await writeFile(temp,text,{flag:'wx',mode:0o600});await rename(temp,target);}finally{await unlink(temp).catch(()=>{});}return target;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){const [folder,url]=process.argv.slice(2);try{console.log(await enqueueUrl(folder||'',url||''));}catch(e){console.error(e.message);process.exitCode=1;}}
