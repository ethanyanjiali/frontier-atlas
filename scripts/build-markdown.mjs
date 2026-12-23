import {build} from 'esbuild';
import {readFile,writeFile,copyFile} from 'node:fs/promises';
const out='dist/discussions/vendor',src='node_modules/katex/dist';
await build({entryPoints:['modules/discussions/markdown-vendor.js'],bundle:true,format:'esm',platform:'browser',minify:true,outfile:out+'/markdown.js',logLevel:'warning'});
let css=await readFile(src+'/katex.min.css','utf8');
for(const [original,font] of css.matchAll(/src:url\((fonts\/[\w-]+\.woff2)\)[^}]+/g)){
 const bytes=await readFile(src+'/'+font);
 css=css.replace(original,'src:url(data:font/woff2;base64,'+bytes.toString('base64')+') format("woff2")');
}
if(css.includes('url(fonts/'))throw Error('Unbundled math font');
await writeFile(out+'/math.css',css+'\n.chat-equation{display:inline-block;max-width:100%;overflow-x:auto;vertical-align:middle}.chat-equation.display{display:block;margin:.65em 0}.chat-equation .katex-display{margin:0;width:max-content;min-width:100%}\n');
await copyFile(src+'/../LICENSE',out+'/KaTeX-LICENSE');
