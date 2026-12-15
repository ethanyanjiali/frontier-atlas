import {readFile,lstat,mkdir,copyFile} from 'node:fs/promises';
import {resolve,join,dirname,relative} from 'node:path';
import {createHash} from 'node:crypto';
const roots=new Set(['.github','desktop','dist','docs','examples','lib','mobile','modules','scripts','test']);
const rootFile=/^(?:AGENTS\.md|README\.md|LICENSE(?:\.md)?|\.env\.example|\.gitignore|\.npmrc|package(?:-lock)?\.json|[^/]+\.(?:mjs|js))$/;
const forbiddenPath=/(?:^|\/)(?:\.git|\.local|\.release|node_modules|\.env(?:\.[^/]*)?|credentials[^/]*|projects\.json|graph\.json|discussions\.json)(?:\/|$)|^(?:dist\/server|mobile\/(?:WebResources|build|release))(?:\/|$)/i;
const secret=/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|\b(?:sk-proj-|ghp_|github_pat_)[A-Za-z0-9_-]{20,}|\bAKIA[A-Z0-9]{16}\b/;
const image=/^(?:desktop\/assets\/icon\.png|dist\/graph-codeviz-icon\.png|dist\/artifacts\/calibre-icon\.png|modules\/browser-capture\/extension\/icon-(?:16|32|48|128)\.png|mobile\/Assets\.xcassets\/AppIcon\.appiconset\/Atlas\.png)$/;
export async function publicSourceManifest(root,files,{forbiddenTerms=[]}={}){
 const result=[],errors=[];
 for(const name of [...new Set(files)].sort()){
  if(!name||name.includes('\\')||name.split('/').includes('..')||name.startsWith('/')||(name!=='.env.example'&&forbiddenPath.test(name))||!(roots.has(name.split('/')[0])||rootFile.test(name))){errors.push({path:name,reason:'Unapproved source path'});continue;}
  const file=join(root,name),info=await lstat(file);if(!info.isFile()||info.isSymbolicLink()){errors.push({path:name,reason:'Source must be a regular file'});continue;}
  const bytes=await readFile(file),text=bytes.toString('utf8'),binary=text.includes('\0')||!Buffer.from(text).equals(bytes);
  if(binary&&!image.test(name)){errors.push({path:name,reason:'Unreviewed binary asset'});continue;}
  if(!binary){
   if(secret.test(text))errors.push({path:name,reason:'Credential-shaped value'});
   if(forbiddenTerms.some(term=>term&&text.toLowerCase().includes(term.toLowerCase())))errors.push({path:name,reason:'Private audit term'});
  }
  result.push({path:name,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
 }
 if(errors.length){const error=Error('Public source audit failed: '+errors.map(e=>e.path+' ('+e.reason+')').join(', '));error.findings=errors;throw error;}
 return result;
}
export async function exportPublicSource(source,destination,manifest){
 const root=resolve(source),target=resolve(destination);if(target===root||!relative(root,target).startsWith('.release/'))throw Error('Prepare public source only under the ignored .release directory.');
 await mkdir(dirname(target),{recursive:true});await mkdir(target);
 for(const item of manifest){if(item.path.startsWith('/')||item.path.split('/').includes('..')||item.path.includes('\\'))throw Error('Invalid audited path');const file=join(root,item.path),bytes=await readFile(file);if(createHash('sha256').update(bytes).digest('hex')!==item.sha256)throw Error('Source changed after audit: '+item.path);await mkdir(dirname(join(target,item.path)),{recursive:true});await copyFile(file,join(target,item.path));}
 return {files:manifest.length,bytes:manifest.reduce((n,f)=>n+f.size,0)};
}
