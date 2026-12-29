import {signingOptions} from '../modules/desktop-release/signing.mjs';
import {shellSignature} from '../modules/desktop/development.mjs';
// Build an isolated production tree; never transform the development source in place.
import {cp,mkdir,readFile,writeFile,readdir,rm,constants} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {transform} from 'esbuild';
const signing=signingOptions(process.env,{requireNotary:false});
const root=resolve('.'), stage=join(root,'.release/desktop-app');
const output=resolve(process.env.ATLAS_DESKTOP_OUTPUT||join(root,'desktop-release'));
await rm(stage,{recursive:true,force:true});await mkdir(stage,{recursive:true});
for(const name of ['desktop','modules','lib','server.mjs','store.mjs','seed.mjs','dist','examples'])await cp(join(root,name),join(stage,name),{recursive:true,filter:source=>{
 const relative=source.slice(root.length+1);
 return !relative.endsWith('.test.mjs')&&!/^(dist\/server|modules\/(release|desktop-release|browser-capture))(\/|$)/.test(relative);
}});
await writeFile(join(stage,'desktop/shell-version.json'),JSON.stringify({signature:await shellSignature(root)}));
let transformed=0;
async function minify(dir){for(const item of await readdir(dir,{withFileTypes:true})){const path=join(dir,item.name);if(item.isDirectory()){if(item.name!=='vendor')await minify(path);}else if(/\.(mjs|cjs|js)$/.test(item.name)){const result=await transform(await readFile(path,'utf8'),{minify:true,keepNames:true,legalComments:'eof',target:'es2022',loader:'js'});await writeFile(path,result.code);transformed++;}else if(item.name.endsWith('.map')||item.name.endsWith('.md'))await rm(path);}}
for(const name of ['desktop','modules','lib','dist'])await minify(join(stage,name));
for(const name of ['server.mjs','store.mjs','seed.mjs']){const result=await transform(await readFile(join(stage,name),'utf8'),{minify:true,keepNames:true,legalComments:'eof',target:'es2022'});await writeFile(join(stage,name),result.code);}
const pkg=JSON.parse(await readFile(join(root,'package.json'),'utf8'));delete pkg.build;await writeFile(join(stage,'package.json'),JSON.stringify(pkg,null,2));
// A symlink here can make npm report transitive dependencies as extraneous
// and electron-builder will silently omit them. Stage a real tree, using
// copy-on-write where available. Keep package-relative links intact.
await cp(join(root,'node_modules'),join(stage,'node_modules'),{
 recursive:true,verbatimSymlinks:true,mode:constants.COPYFILE_FICLONE
});
const result=spawnSync(join(root,'node_modules/.bin/electron-builder'),['--dir','--config.directories.app='+stage,'--config.directories.output='+output,...(signing?['--config.mac.identity='+signing.identity.replace(/^Developer ID Application: /,''),'--config.mac.hardenedRuntime=true','--config.mac.entitlements='+join(root,'desktop/entitlements.mac.plist'),'--config.mac.entitlementsInherit='+join(root,'desktop/entitlements.mac.plist')]:[])],{cwd:root,stdio:'inherit'});
if(result.status!==0)process.exit(result.status||1);
console.log(`Production package: ${transformed} runtime modules minified; developer kit remains readable.`);
