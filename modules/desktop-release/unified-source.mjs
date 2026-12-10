import {readFile} from 'node:fs/promises';import {join} from 'node:path';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';
export const PUBLIC_REPOSITORY='https://github.com/ethanyanjiali/frontier-atlas-downloads.git';
// Validate a public-only checkout without ever importing the private .git directory.
export async function validateUnifiedSource(directory,manifest,{git=args=>execFileSync('git',args,{cwd:directory,encoding:'utf8'}).trim()}={}){
 const origin=git(['remote','get-url','origin']);if(origin!==PUBLIC_REPOSITORY)throw Error('Unified source must use the existing public downloads repository.');
 if(git(['status','--porcelain']))throw Error('Commit the audited public snapshot before publishing.');
 git(['merge-base','--is-ancestor','origin/main','HEAD']);
 const commits=git(['rev-list','--parents','origin/main..HEAD']).split('\n').filter(Boolean);
 if(commits.length>5||commits.some(line=>line.split(' ').length!==2))throw Error('Public source must be a short linear change from public main, with no merged private history.');
 const allowed=new Set(manifest.map(f=>f.path));for(const name of git(['diff','--name-only','origin/main..HEAD']).split('\n').filter(Boolean))if(!allowed.has(name))throw Error('Unaudited public change: '+name);
 for(const item of manifest){const bytes=await readFile(join(directory,item.path));if(createHash('sha256').update(bytes).digest('hex')!==item.sha256)throw Error('Public source differs from audited source: '+item.path);}
 return {files:manifest.length,commits:commits.length};
}
