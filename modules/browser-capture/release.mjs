import {readFile,mkdir,copyFile} from 'node:fs/promises';
import {dirname,resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
const root=dirname(fileURLToPath(import.meta.url));
export async function release(output){
 if(!output){output=process.env.ATLAS_CAPTURE_RELEASE_DIR;
  if(!output)try{output=JSON.parse(await readFile(join(root,'.release-output.json'),'utf8')).directory;}catch(error){if(error.code!=='ENOENT')throw error;}
  output=output||resolve(root,'../../.release/browser-capture');
 }
 output=resolve(output);
 const pkg=JSON.parse(await readFile(join(root,'package.json'))),manifest=JSON.parse(await readFile(join(root,'extension/manifest.json')));
 if(pkg.version!==manifest.version||!/^\d+\.\d+\.\d+$/.test(pkg.version))throw Error('Package and manifest versions must match.');
 const directory=join(output,'atlas-chrome-capture-'+pkg.version);await mkdir(directory,{recursive:true});
 const files=['icon.svg','icon-16.png','icon-32.png','icon-48.png','icon-128.png','theme.css','controls.css','manifest.json','media-download.js','x-media.js','bilibili-media.js','background.js','modes.js','scroll-capture.js','voyager.js','space-page.js','updates.js','updates.html','updates-page.js','custom.html','custom.js','custom.css','capture.js','desktop.js','progress.js','google-export.js','gmail.js','source-pages.js','print.html','print.js','print.css','purify.min.js','DOMPurify-LICENSE','error.html','error.js','error.css'];
 for(const file of files)await copyFile(join(root,'extension',file),join(directory,file));
 for(const file of ['README.md','PROTOCOL.md','CHANGELOG.md'])await copyFile(join(root,file),join(directory,file));
 await copyFile(resolve(root,'../../LICENSE'),join(directory,'LICENSE'));
 const archive=directory+'.zip';
 execFileSync('zip',['-q','-j',archive,...files.map(file=>join(directory,file)),...['README.md','PROTOCOL.md','CHANGELOG.md','LICENSE'].map(file=>join(directory,file))]);
 return {version:pkg.version,directory,archive};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))console.log(JSON.stringify(await release(),null,2));
