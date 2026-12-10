import {build} from 'esbuild';
for(const name of ['tiles','reader'])await build({entryPoints:[new URL(`Web/${name}.js`,import.meta.url).pathname],outfile:new URL(`Web/${name}.bundle.js`,import.meta.url).pathname,bundle:true,format:'iife',target:'safari17',minify:true});

// Ship only runtime assets, never the synthetic library or source modules.
import {mkdir, copyFile, rm, cp} from 'node:fs/promises';
const destination=new URL('Resources/Web/',import.meta.url);
await rm(destination,{recursive:true,force:true});
await mkdir(destination,{recursive:true});
for(const name of ['tiles.html','reader.html','tiles.bundle.js','reader.bundle.js'])
 await copyFile(new URL('Web/'+name,import.meta.url),new URL(name,destination));
await copyFile(new URL('../dist/presentation/tokens.css',import.meta.url),new URL('theme.css',destination));
if(process.env.ATLAS_MOBILE_FIXTURE==='1') await cp(new URL('Web/Fixture/',import.meta.url),new URL('Fixture/',destination),{recursive:true});
