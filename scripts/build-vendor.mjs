import {build} from 'esbuild';
await build({entryPoints:['modules/discussions/diagram-vendor.js'],bundle:true,format:'esm',platform:'browser',minify:true,outfile:'dist/discussions/vendor/diagrams.js',logLevel:'warning'});
await build({entryPoints:['modules/discussions/markdown-vendor.js'],bundle:true,format:'esm',platform:'browser',minify:true,outfile:'dist/discussions/vendor/markdown.js',logLevel:'warning'});
console.log('Built local diagram and Markdown renderers');
