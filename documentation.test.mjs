import test from 'node:test';
import assert from 'node:assert/strict';
import {globSync,existsSync,readFileSync} from 'node:fs';
import {dirname,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {marked} from 'marked';

const root=dirname(fileURLToPath(import.meta.url));
const read=path=>readFileSync(resolve(root,path),'utf8');
const docs=()=>globSync(['*.md','docs/**/*.md','modules/**/*.md','desktop/*.md','lib/*.md','mobile/*.md','examples/**/*.md'],{cwd:root});

test('documentation links resolve within the repository, including historical guides',()=>{
 const missing=[];
 for(const file of docs())marked.walkTokens(marked.lexer(read(file)),token=>{
  if(!['link','image'].includes(token.type)||!token.href||/^(?:[a-z][a-z0-9+.-]*:|#|\/)/i.test(token.href))return;
  const target=decodeURIComponent(token.href.split(/[?#]/)[0]);
  if(target&&!existsSync(resolve(root,dirname(file),target)))missing.push(`${file}: ${target}`);
 });
 assert.deepEqual(missing,[],'Local documentation links must not point at removed files');
});

test('every first-party Node test file belongs to a declared test command',()=>{
 const pkg=JSON.parse(read('package.json'));
 const commands=[pkg.scripts.test,...[...read('.github/workflows/mobile.yml').matchAll(/node --test ([^\n]+)/g)].map(m=>'node --test '+m[1])];
 const included=new Set(commands.flatMap(command=>globSync(command.slice(command.indexOf('--test ')+7).trim().split(/\s+/),{cwd:root})));
 const files=globSync(['*.test.mjs','lib/**/*.test.mjs','modules/**/*.test.mjs','desktop/**/*.test.mjs','mobile/**/*.test.mjs'],{cwd:root});
 assert.deepEqual(files.filter(file=>!included.has(file)),[],'New test locations need an npm or platform CI entry');
 assert.ok(pkg.scripts['test:provider-kit']);
 for(const file of pkg.scripts['test:provider-kit'].split(/\s+/).filter(arg=>arg.endsWith('.mjs')))assert.ok(existsSync(resolve(root,file)),file);
});

test('theme consumers trigger platform CI and the documented extension version matches its package',()=>{
 for(const name of ['mobile','chrome-capture']){
  const workflow=read(`.github/workflows/${name}.yml`);
  assert.ok((workflow.match(/dist\/presentation\/\*\*/g)||[]).length>=2,`${name}: push and PR filters must include shared presentation`);
 }
 const version=JSON.parse(read('modules/browser-capture/package.json')).version;
 assert.ok(read('modules/browser-capture/README.md').includes(`Packaged extension version: ${version}`));
 for(const match of read('.github/workflows/test.yml').matchAll(/scripts\/[\w-]+\.mjs/g))assert.ok(existsSync(resolve(root,match[0])),relative(root,resolve(root,match[0])));
});
