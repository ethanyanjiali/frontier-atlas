// Export approved source bytes, never the private repository's .git history.
import {execFileSync} from 'node:child_process';import {readFile,writeFile,mkdir,access} from 'node:fs/promises';import {resolve,join} from 'node:path';
import {publicSourceManifest,exportPublicSource} from '../modules/desktop-release/public-source.mjs';
const [policyFile,destination='.release/public-source']=process.argv.slice(2);
if(!policyFile)throw Error('Usage: node scripts/prepare-public-source.mjs <private-audit-policy.json> [fresh .release destination]');
const policy=JSON.parse(await readFile(policyFile,'utf8'));if(!Array.isArray(policy.forbiddenTerms)||policy.forbiddenTerms.length===0)throw Error('An explicit private audit policy is required. Keep that policy outside public source.');
const root=resolve('.'),target=resolve(destination);try{await access(target);throw Error('Destination already exists. Use a fresh export directory.');}catch(e){if(e.code!=='ENOENT')throw e;}
const files=execFileSync('git',['ls-files','--cached','--others','--exclude-standard','-z'],{encoding:'utf8'}).split('\0').filter(name=>name&&name!=='.openai/hosting.json');
const manifest=await publicSourceManifest(root,files,policy);console.log(await exportPublicSource(root,target,manifest));
await mkdir(join(root,'.release/privacy'),{recursive:true});await writeFile(join(root,'.release/privacy/public-source-manifest.json'),JSON.stringify({destination:target,files:manifest},null,2)+'\n');
console.log('Clean source prepared; no Git history copied and nothing published. Review manifest and binary assets before copying into the public downloads checkout.');
