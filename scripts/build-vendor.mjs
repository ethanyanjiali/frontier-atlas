import {build} from 'esbuild';
import {copyFile,mkdir} from 'node:fs/promises';
const pdfOut='dist/artifacts/vendor',pdfSource='node_modules/atlas-pdf-viewer';
await mkdir(pdfOut,{recursive:true});
for(const [src,dest] of [['build/pdf.min.mjs','pdf.mjs'],['build/pdf.worker.min.mjs','worker.mjs'],['LICENSE','LICENSE']]){
 await copyFile(pdfSource+'/'+src,pdfOut+'/'+dest);
}
await build({entryPoints:['modules/artifacts/text-editor.js'],bundle:true,format:'esm',platform:'browser',minify:true,outfile:pdfOut+'/editor.mjs'});
await build({entryPoints:[pdfSource+'/web/pdf_viewer.mjs'],format:'esm',platform:'browser',minify:true,outfile:pdfOut+'/viewer.mjs'});
await build({entryPoints:[pdfSource+'/web/pdf_viewer.css'],bundle:true,loader:{'.svg':'dataurl','.gif':'dataurl'},minify:true,outfile:pdfOut+'/viewer.css'});
await build({entryPoints:['modules/discussions/diagram-vendor.js'],bundle:true,format:'esm',platform:'browser',minify:true,outfile:'dist/discussions/vendor/diagrams.js',logLevel:'warning'});
await build({entryPoints:['modules/discussions/markdown-vendor.js'],bundle:true,format:'esm',platform:'browser',minify:true,outfile:'dist/discussions/vendor/markdown.js',logLevel:'warning'});
console.log('Built local text editor, PDF, diagram and Markdown renderers');
