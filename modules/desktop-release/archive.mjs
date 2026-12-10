import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join,basename} from 'node:path';
import {createHash} from 'node:crypto';
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
// Immutable release mirror: copy the already-built public bytes, never rebuild for iCloud.
export async function archiveDesktopRelease(source,destination){
 const checksum=await readFile(join(source,'SHA256SUMS'),'utf8');
 const match=/^([a-f0-9]{64})  (Atlas-[\w.-]+\.zip)\s*$/.exec(checksum);
 if(!match||basename(match[2])!==match[2])throw Error('Invalid desktop release checksum manifest.');
 const bytes=await readFile(join(source,match[2]));if(digest(bytes)!==match[1])throw Error('Release archive checksum mismatch.');
 const files=new Map([[match[2],bytes],['SHA256SUMS',Buffer.from(checksum)]]);
 for(const name of ['README.md','RELEASE.md','atlas-update.json']){try{files.set(name,await readFile(join(source,name)));}catch(e){if(e.code!=='ENOENT')throw e;}}
 await mkdir(destination,{recursive:true});
 for(const [name,content] of files){const path=join(destination,name);try{await writeFile(path,content,{flag:'wx'});}catch(e){if(e.code!=='EEXIST')throw e;if(!(await readFile(path)).equals(content))throw Error('Release mirror already contains different bytes: '+name);}}
 for(const [name,content] of files)if(!(await readFile(join(destination,name))).equals(content))throw Error('Release mirror verification failed: '+name);
 return {destination,archive:match[2],sha256:match[1],files:files.size};
}
