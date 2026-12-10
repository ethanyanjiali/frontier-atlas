// Copy a reviewed clean export onto existing public history; never push automatically.
import {execFileSync} from 'node:child_process';import {readFile,copyFile,mkdir} from 'node:fs/promises';import {resolve,join,dirname} from 'node:path';import {createHash} from 'node:crypto';
import {PUBLIC_REPOSITORY} from '../modules/desktop-release/unified-source.mjs';
const [manifestPath,destination]=process.argv.slice(2);if(!manifestPath||!destination)throw Error('Usage: node scripts/prepare-unified-source.mjs <audited-manifest.json> <fresh .release checkout>');
const report=JSON.parse(await readFile(manifestPath,'utf8')),target=resolve(destination);if(!target.startsWith(resolve('.release')+'/'))throw Error('Use a fresh ignored release checkout.');
execFileSync('git',['clone','--single-branch','--branch','main',PUBLIC_REPOSITORY,target],{stdio:'inherit'});
for(const item of report.files){if(item.path.startsWith('/')||item.path.split('/').includes('..'))throw Error('Invalid manifest path');const file=join(report.destination,item.path),bytes=await readFile(file);if(createHash('sha256').update(bytes).digest('hex')!==item.sha256)throw Error('Export changed after audit: '+item.path);await mkdir(dirname(join(target,item.path)),{recursive:true});await copyFile(file,join(target,item.path));}
console.log('Prepared public-only checkout: '+target+'. Review and commit the diff; nothing was pushed. Existing releases/feed remain unchanged.');
