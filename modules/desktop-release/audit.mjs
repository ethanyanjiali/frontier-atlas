import {listPackage,extractFile} from '@electron/asar';
// Public binary release gate, independent from the private read-only website snapshot builder.
export function auditDesktopArchive(path){
 const files=listPackage(path),errors=[];
 const allowed=new Set(['desktop','modules','lib','server.mjs','store.mjs','seed.mjs','dist','package.json','node_modules','examples']);
 for(const file of files){const parts=file.split('/').filter(Boolean);if(!allowed.has(parts[0]))errors.push('Unexpected root: '+file);if(parts.some(p=>p==='.git'||p==='.local'||/^\.env(?:\.|$)/.test(p))||/^\/dist\/server(?:\/|$)/.test(file))errors.push('Private path: '+file);if(parts[0]==='node_modules')continue;
  if(/\.(?:mjs|cjs|js|json|html|css|md|ts)$/.test(file)){const text=extractFile(path,file.slice(1)).toString();if(/\/Users\/[a-z][^/\s]+\/|BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY/.test(text))errors.push('Local data marker in '+file);}
 }
 for(const file of ['/desktop/main.mjs','/desktop/ui/index.html','/dist/desktop-settings.js','/examples/private-provider/README.md','/examples/private-provider/contract-types.txt','/examples/private-provider/verify.mjs','/examples/INTEGRATION-KIT.md','/examples/inbox-integration/README.md','/examples/inbox-integration/enqueue.mjs','/examples/inbox-integration/verify.mjs','/modules/desktop-updates/updater.mjs','/desktop/ui/updates.js'])if(!files.includes(file))errors.push('Missing runtime/kit file: '+file);
 if(errors.length)throw Error('Desktop archive audit failed:\n'+errors.join('\n'));
 return {files:files.length,privatePaths:false,localDataMarkers:false,developerKit:true};
}
