import {lstatSync} from 'node:fs';
import {join} from 'node:path';
// Some imported PDF blobs retain their extension. Never search by display filename
// or fall back from a current contentKey to an older artifact revision.
export function objectFile(directory,key,mimeType){
 if(!/^[0-9a-f-]{36}$/.test(key))throw Error('Invalid artifact object key.');
 const canonical=join(directory,'objects',key);
 if(mimeType!=='application/pdf')return canonical;
 try{lstatSync(canonical);return canonical;}catch(error){if(error.code!=='ENOENT')return canonical;}
 const legacy=canonical+'.pdf';try{const info=lstatSync(legacy);if(info.isFile()&&!info.isSymbolicLink())return legacy;}catch{}
 return canonical;
}
