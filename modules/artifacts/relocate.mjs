import {readFile,mkdir,copyFile,writeFile,rename,access} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {constants} from 'node:fs';
import {validateArtifactIndex} from './records.mjs';
// Run with the writer stopped. Copy, verify, then activate separately; source remains a backup.
export async function relocateArtifacts(source,destination){
  if(resolve(source)===resolve(destination))throw Error('Source and destination must differ.');
  const original=await readFile(join(source,'index.json')),index=validateArtifactIndex(JSON.parse(original));
  try{await access(join(destination,'index.json'));throw Error('Destination already has an artifact index; refusing to replace it.');}catch(e){if(e.code!=='ENOENT')throw e;}
  await mkdir(join(destination,'objects'),{recursive:true});
  for(const artifact of Object.values(index.artifacts))for(const item of [{...artifact,key:artifact.contentKey||artifact.id},...(artifact.contentHistory||[]),...(artifact.pdf?.status==='ready'?[artifact.pdf]:[])]){
    const bytes=await readFile(join(source,'objects',item.key));
    if(bytes.length!==item.size||createHash('sha256').update(bytes).digest('hex')!==item.sha256)throw Error('Source artifact integrity check failed.');
    const target=join(destination,'objects',item.key);
    try{await copyFile(join(source,'objects',item.key),target,constants.COPYFILE_EXCL);}catch(e){if(e.code!=='EEXIST')throw e;}
    if(!(await readFile(target)).equals(bytes))throw Error('Destination artifact differs; refusing to overwrite it.');
  }
  if(!(await readFile(join(source,'index.json'))).equals(original))throw Error('Source changed during relocation; stop the server before retrying.');
  const temp=join(destination,randomUUID()+'.tmp');await writeFile(temp,original,{mode:0o600,flag:'wx'});await rename(temp,join(destination,'index.json'));
  if(!(await readFile(join(destination,'index.json'))).equals(original))throw Error('Destination index verification failed.');
  return {artifacts:Object.keys(index.artifacts).length,directory:destination};
}
