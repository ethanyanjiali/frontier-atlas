import {readFile} from 'node:fs/promises';import {join} from 'node:path';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';
export const PUBLIC_REPOSITORY='https://github.com/ethanyanjiali/frontier-atlas.git';
// A retired path has no bytes in the export. Only accept a deletion of the
// exact previously reviewed public file. A modification still needs a manifest.
const retired=new Map([
 ['modules/projects/progress.mjs','688b66e2ea5322a4534aa7e717eeff3c9144cb095feda639f46a6f5bf0331740']
]);
export function verifiedRemoval(name,git){
 if(!retired.has(name))return false;
 const removed=git(['diff','--no-renames','--diff-filter=D','--name-only','origin/main..HEAD','--',name]);
 if(removed!==name)return false;
 const previous=git(['show','origin/main:'+name],true);
 return createHash('sha256').update(previous).digest('hex')===retired.get(name);
}
// Validate a public-only checkout without ever importing the private .git directory.
export async function validateUnifiedSource(directory,manifest,{git=(args,raw=false)=>{const bytes=execFileSync('git',args,{cwd:directory});return raw?bytes:bytes.toString('utf8').trim();}}={}){
 const origin=git(['remote','get-url','origin']);if(origin!==PUBLIC_REPOSITORY)throw Error('Unified source must use the existing public downloads repository.');
 if(git(['status','--porcelain']))throw Error('Commit the audited public snapshot before publishing.');
 git(['merge-base','--is-ancestor','origin/main','HEAD']);
 const commits=git(['rev-list','--parents','origin/main..HEAD']).split('\n').filter(Boolean);
 if(commits.length>5||commits.some(line=>line.split(' ').length!==2))throw Error('Public source must be a short linear change from public main, with no merged private history.');
 const allowed=new Set(manifest.map(f=>f.path));for(const name of git(['diff','--no-renames','--name-only','origin/main..HEAD']).split('\n').filter(Boolean))if(!allowed.has(name)&&!verifiedRemoval(name,git))throw Error('Unaudited public change: '+name);
 for(const item of manifest){const bytes=await readFile(join(directory,item.path));if(createHash('sha256').update(bytes).digest('hex')!==item.sha256)throw Error('Public source differs from audited source: '+item.path);}
 return {files:manifest.length,commits:commits.length};
}
