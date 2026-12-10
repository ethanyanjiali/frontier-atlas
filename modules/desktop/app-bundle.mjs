import {cp,lstat,readdir,readlink,realpath} from 'node:fs/promises';
import {join,resolve,relative,isAbsolute} from 'node:path';
// macOS framework links must remain relative when moving an Electron bundle.
export async function validateBundleLinks(root){
 const base=await realpath(root);
 async function walk(path){for(const entry of await readdir(path,{withFileTypes:true})){const full=join(path,entry.name);if(entry.isSymbolicLink()){const link=await readlink(full);if(isAbsolute(link))throw Error('App bundle contains an absolute symlink: '+relative(base,full));const target=await realpath(full),rel=relative(base,target);if(rel==='..'||rel.startsWith('../')||isAbsolute(rel))throw Error('App bundle link escapes its installation: '+relative(base,full));}else if(entry.isDirectory())await walk(full);}}
 await walk(base);
}
export async function copyAppBundle(source,destination){
 try{await lstat(destination);throw Error('App bundle destination already exists.');}catch(e){if(e.code!=='ENOENT')throw e;}
 await validateBundleLinks(source);
 await cp(source,destination,{recursive:true,force:false,errorOnExist:true,verbatimSymlinks:true});
 await validateBundleLinks(destination);
}
