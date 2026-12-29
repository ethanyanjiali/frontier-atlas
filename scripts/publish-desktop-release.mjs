// One scoped operator command. Run only after the user explicitly requests publication.
// Source changes/version/notes must already be committed. No credentials or library data are uploaded.
import {publicSourceManifest} from '../modules/desktop-release/public-source.mjs';
import {validateUnifiedSource} from '../modules/desktop-release/unified-source.mjs';
import {verifyPublicSignature} from '../modules/desktop-release/signing.mjs';
import {verifyStartup} from './verify-local-startup.mjs';
import {copyAppContents} from '../modules/desktop-release/install.mjs';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir,rename,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {homedir} from 'node:os';
import {resolve,join} from 'node:path';
const rawArgs=process.argv.slice(2),unifiedArgument=rawArgs.find(a=>a.startsWith('--unified-source=')),unifiedRoot=unifiedArgument?resolve(unifiedArgument.slice('--unified-source='.length)):null,args=new Set(rawArgs.filter(a=>a!==unifiedArgument));
if((!args.has('--publish')&&!args.has('--finish-local'))||[...args].some(a=>!['--publish','--prepared','--install-local','--finish-local','--chrome'].includes(a)))throw Error('Usage: node scripts/publish-desktop-release.mjs --publish [--prepared] [--install-local]');
const run=(command,argv,options={})=>execFileSync(command,argv,{encoding:'utf8',maxBuffer:30*1024*1024,...options});
const gh=argv=>run('gh',argv),repo='ethanyanjiali/frontier-atlas';
const root=resolve('.'),{version}=JSON.parse(await readFile('package.json','utf8'));
if(!/^\d+\.\d+\.\d+$/.test(version))throw Error('Invalid release version');
if(Number(version.split('.')[0])>=1&&!unifiedRoot&&!args.has('--finish-local'))throw Error('1.0 requires --unified-source=<audited public checkout>.');
if(unifiedRoot&&!args.has('--finish-local')){
 const policy=JSON.parse(await readFile(process.env.ATLAS_PUBLIC_AUDIT_POLICY||'.release/privacy/policy.json','utf8'));if(!policy.forbiddenTerms?.length)throw Error('An explicit private audit policy is required.');
 const files=run('git',['ls-files','-z']).split('\0').filter(name=>name&&name!=='.openai/hosting.json');const manifest=await publicSourceManifest(root,files,policy);
 run('git',['fetch','origin','main'],{cwd:unifiedRoot});await validateUnifiedSource(unifiedRoot,manifest);
}
if(!args.has('--finish-local')&&run('git',['status','--porcelain']).trim())throw Error('Commit source changes before publication.');
const releaseTitle=(await readFile(`docs/releases/${version}.md`,'utf8')).split('\n')[0].replace(/^#\s*/, '');
if(args.has('--finish-local')){await installLocal();process.exit(0);}
const chromeVersion=args.has('--chrome')?JSON.parse(await readFile('modules/browser-capture/package.json','utf8')).version:null;
const tag='v'+version,out=resolve('.release/public-downloads'),archive=`Atlas-${version}-mac-arm64.zip`;
const cloud=join(homedir(),'Library/Mobile Documents/com~apple~CloudDocs/Agents/Atlas/Releases','Desktop-'+version);
const logDir=resolve('.release/publish-'+version);await mkdir(logDir,{recursive:true});
async function step(name,command,argv,env){console.log(name+'…');try{const output=run(command,argv,env?{env:{...process.env,...env}}:{});await writeFile(join(logDir,name+'.log'),output);}catch(error){await writeFile(join(logDir,name+'.log'),String(error.stdout||'')+'\n'+String(error.stderr||''));throw error;}}
if(!args.has('--prepared')){
 await step('tests','npm',['test']);await step('provider-kit','npm',['run','test:provider-kit']);
 await step('dashboard-ui',resolve('node_modules/.bin/electron'),['scripts/desktop-dashboard-host-smoke.mjs']);
 await step('import-review-ui',resolve('node_modules/.bin/electron'),['scripts/desktop-import-review-smoke.mjs']);
 await step('build','npm',['run','desktop:release']);
}
if(Number(version.split('.')[0])>=1){const bundle=resolve('desktop-builds/release/mac-arm64/Atlas.app');verifyPublicSignature(bundle);run('xcrun',['stapler','validate',bundle]);run('/usr/sbin/spctl',['--assess','--type','execute',bundle]);}
await step('runtime-smoke',resolve('node_modules/.bin/electron'),['desktop/runtime-smoke.mjs'],{ATLAS_DESKTOP_OUTPUT:resolve('desktop-builds/release')});
await step('recovery-smoke',resolve('node_modules/.bin/electron'),['scripts/desktop-recovery-smoke.mjs','--packaged-fixture'],{ATLAS_DESKTOP_OUTPUT:resolve('desktop-builds/release')});
await step('installed-smoke',process.execPath,['scripts/installed-app-smoke.mjs',resolve('desktop-builds/release/mac-arm64/Atlas.app/Contents/MacOS/Atlas')]);
function hash(bytes){return createHash('sha256').update(bytes).digest('hex');}
const manifest=JSON.parse(await readFile(join(out,'atlas-update.json'),'utf8'));
if(manifest.version!==version)throw Error('Build version mismatch');
const bytes=await readFile(join(out,archive)),asset=manifest.assets.find(a=>a.name===archive);
if(!asset||asset.size!==bytes.length||asset.sha256!==hash(bytes))throw Error('Local archive mismatch');
const names=[archive,'SHA256SUMS','atlas-update.json','RELEASE.md'];
if(await readFile(join(out,'RELEASE.md'),'utf8')!==await readFile(`docs/releases/${version}.md`,'utf8'))throw Error('Release notes do not match committed source.');
for(const name of names)if(hash(await readFile(join(out,name)))!==hash(await readFile(join(cloud,name))))throw Error('iCloud copy mismatch: '+name);
let release;
try{release=JSON.parse(gh(['release','view',tag,'--repo',repo,'--json','isDraft,assets']));}catch{}
if(release&&!release.isDraft)throw Error('Release is already public; never overwrite published versions.');
if(!release){console.log('Uploading draft…');gh(['release','create',tag,...names.map(n=>join(out,n)),'--repo',repo,'--draft','--title',releaseTitle,'--notes-file',`docs/releases/${version}.md`]);}
let all=JSON.parse(gh(['api',`repos/${repo}/releases?per_page=100`]));release=all.find(r=>r.tag_name===tag);
if(!release?.draft)throw Error('Expected draft release');
for(const name of names){const remote=release.assets.find(a=>a.name===name),local=await readFile(join(out,name));if(!remote||remote.size!==local.length||remote.digest!=='sha256:'+hash(local))throw Error('Uploaded asset mismatch: '+name);}
console.log('Uploaded assets and iCloud bytes verified.');
if(chromeVersion){
 const chromeTag='chrome-v'+chromeVersion,chromeRoot=join(homedir(),'Library/Mobile Documents/com~apple~CloudDocs/Agents/Atlas/Releases/Chrome Extension');
 await step('chrome-tests','npm',['--prefix','modules/browser-capture','test']);
 await step('chrome-package',process.execPath,['modules/browser-capture/release.mjs'],{ATLAS_CAPTURE_RELEASE_DIR:chromeRoot});
 const chromeZip=join(chromeRoot,'atlas-chrome-capture-'+chromeVersion+'.zip'),checksum=chromeZip+'.sha256';
 await writeFile(checksum,hash(await readFile(chromeZip))+'  '+chromeZip.split('/').at(-1)+'\n');
 let existing;try{existing=JSON.parse(gh(['release','view',chromeTag,'--repo',repo,'--json','isDraft']));}catch{}
 if(existing&&!existing.isDraft)throw Error('Chrome release already public; never overwrite it.');
 if(!existing)gh(['release','create',chromeTag,chromeZip,checksum,'--repo',repo,'--draft','--title','Save to Atlas '+chromeVersion,'--notes-file','docs/releases/chrome-'+chromeVersion+'.md']);
 const releases=JSON.parse(gh(['api',`repos/${repo}/releases?per_page=100`])),draft=releases.find(r=>r.tag_name===chromeTag);
 for(const file of [chromeZip,checksum]){const remote=draft?.assets.find(a=>a.name===file.split('/').at(-1)),local=await readFile(file);if(!remote||remote.size!==local.length||remote.digest!=='sha256:'+hash(local))throw Error('Chrome uploaded bytes mismatch');}
}

const sourceGit=argv=>run('git',argv,{cwd:unifiedRoot||root});
let tagged=false;try{sourceGit(['rev-parse','--verify','refs/tags/'+tag]);tagged=true;}catch{}
if(tagged){if(sourceGit(['rev-parse',tag]).trim()!==sourceGit(['rev-parse','HEAD']).trim())throw Error('Existing tag does not match current source');}else sourceGit(['tag',tag]);
sourceGit(['push','origin','HEAD:main',tag]);
if(chromeVersion){const chromeTag='chrome-v'+chromeVersion;let existingTag;try{existingTag=sourceGit(['rev-parse','--verify','refs/tags/'+chromeTag]).trim();}catch{}if(existingTag&&existingTag!==sourceGit(['rev-parse','HEAD']).trim())throw Error('Chrome tag does not match source');if(!existingTag)sourceGit(['tag',chromeTag]);sourceGit(['push','origin',chromeTag]);gh(['release','edit',chromeTag,'--repo',repo,'--draft=false','--latest=false']);}
gh(['release','edit',tag,'--repo',repo,'--draft=false','--latest']);
async function publishFile(path,content,message){let current;try{current=JSON.parse(gh(['api',`repos/${repo}/contents/${path}`]));}catch{}
 const file=join(logDir,path.replaceAll('/','-')+'.request.json');await writeFile(file,JSON.stringify({message,content:Buffer.from(content).toString('base64'),...(current?{sha:current.sha}:{})}));gh(['api','--method','PUT',`repos/${repo}/contents/${path}`,'--input',file]);}
if(!unifiedRoot)await publishFile('README.md',await readFile('docs/DESKTOP-DOWNLOADS.md','utf8'),`Update Atlas downloads to ${version}`);
all=JSON.parse(gh(['api',`repos/${repo}/releases?per_page=100`]));
const feed=all.filter(r=>!r.draft&&!r.prerelease).map(r=>({tag_name:r.tag_name,html_url:r.html_url,body:r.body,draft:false,prerelease:false,assets:r.assets.map(a=>({name:a.name,size:a.size,browser_download_url:a.browser_download_url}))}));
await publishFile('releases.json',JSON.stringify(feed,null,2)+'\n',`Refresh public update feed for Atlas ${version}`);
const published=JSON.parse(gh(['release','view',tag,'--repo',repo,'--json','url,isDraft,isPrerelease']));if(published.isDraft||published.isPrerelease)throw Error('Release not public');console.log('Published '+published.url);
if(args.has('--install-local'))await installLocal();
async function installLocal(){
 const app=join(root,'desktop-release/mac-arm64/Atlas.app'),source=join(root,'desktop-builds/release/mac-arm64/Atlas.app/Contents');
 if(run('ps',['-axo','pid,comm']).split('\n').some(line=>line.trim().endsWith(app+'/Contents/MacOS/Atlas')))run('osascript',['-e',`tell application "${app}" to quit`]);
 for(let attempt=0;attempt<30;attempt++){if(!run('ps',['-axo','pid,comm']).split('\n').some(line=>line.trim().endsWith(app+'/Contents/MacOS/Atlas')))break;await new Promise(resolve=>setTimeout(resolve,1000));}
 if(run('ps',['-axo','pid,comm']).split('\n').some(line=>line.trim().endsWith(app+'/Contents/MacOS/Atlas')))throw Error('Atlas is still running. Public release is complete; local replacement deferred.');
 const backup=join(root,'desktop-builds',`Atlas-before-${version}-${Date.now()}.app`);await mkdir(backup);await rename(join(app,'Contents'),join(backup,'Contents'));
 try{await copyAppContents(source,join(app,'Contents'));if(hash(await readFile(join(source,'Resources/app.asar')))!==hash(await readFile(join(app,'Contents/Resources/app.asar'))))throw Error('Installed bundle mismatch');}
 catch(error){await rm(join(app,'Contents'),{recursive:true,force:true});await rename(join(backup,'Contents'),join(app,'Contents'));throw error;}
 run('open',[app]);
 await verifyStartup(app);
}
