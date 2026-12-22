import {signingOptions,verifyPublicSignature} from '../modules/desktop-release/signing.mjs';
import {homedir} from 'node:os';
import {archiveDesktopRelease} from '../modules/desktop-release/archive.mjs';
// macOS Apple Silicon public binary pipeline, separate from personal website snapshots.
import {spawnSync,execFileSync} from 'node:child_process';import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';import {resolve,join} from 'node:path';import {createHash} from 'node:crypto';import {auditDesktopArchive} from '../modules/desktop-release/audit.mjs';
if(process.platform!=='darwin'||process.arch!=='arm64')throw Error('This release pipeline is verified only for macOS Apple Silicon.');
function run(command,args){const result=spawnSync(command,args,{stdio:'inherit'});if(result.status!==0)throw Error('Release step failed: '+command);}
const signing=signingOptions(),releaseVersion=JSON.parse(await readFile('package.json','utf8')).version;
if(Number(releaseVersion.split('.')[0])>=1&&!signing)throw Error('Atlas 1.0+ public releases require Developer ID signing and notarization.');
process.env.ATLAS_DESKTOP_OUTPUT=resolve('desktop-builds/release');
run(process.execPath,['scripts/build-desktop.mjs']);const app=resolve('desktop-builds/release/mac-arm64/Atlas.app');console.log(auditDesktopArchive(join(app,'Contents/Resources/app.asar')));
if(!(await readFile(join(app,'Contents/Resources/LICENSE'))).equals(await readFile('LICENSE')))throw Error('Packaged license does not match the repository.');
if(signing){
 verifyPublicSignature(app);
 const submit=resolve('.release/notarize.zip');run('ditto',['-c','-k','--sequesterRsrc','--keepParent',app,submit]);
 run('xcrun',['notarytool','submit',submit,'--keychain-profile',signing.profile,'--wait']);
 run('xcrun',['stapler','staple',app]);run('xcrun',['stapler','validate',app]);
 run('/usr/sbin/spctl',['--assess','--type','execute','--verbose=2',app]);verifyPublicSignature(app);
}
const {version}=JSON.parse(await readFile('package.json','utf8')),out=resolve('.release/public-downloads');await mkdir(out,{recursive:true});await copyFile('docs/releases/'+version+'.md',join(out,'RELEASE.md'));await copyFile('docs/DESKTOP-DOWNLOADS.md',join(out,'README.md'));const name=`Atlas-${version}-mac-arm64.zip`;run('ditto',['-c','-k','--sequesterRsrc','--keepParent',app,join(out,name)]);await writeFile(join(out,'SHA256SUMS'),createHash('sha256').update(await readFile(join(out,name))).digest('hex')+'  '+name+'\n');const archiveBytes=await readFile(join(out,name));const minimumOS=execFileSync('plutil',['-extract','LSMinimumSystemVersion','raw',join(app,'Contents/Info.plist')],{encoding:'utf8'}).trim().split('.').concat(['0','0']).slice(0,3).join('.');await writeFile(join(out,'atlas-update.json'),JSON.stringify({schema:1,version,librarySchema:1,assets:[{platform:'darwin',arch:'arm64',minimumOS,name,size:archiveBytes.length,sha256:createHash('sha256').update(archiveBytes).digest('hex')}]},null,2)+'\n');console.log('Audited public assets prepared in '+out+'. No upload was performed.');

const archiveRoot=process.env.ATLAS_RELEASE_ARCHIVE||join(homedir(),'Library/Mobile Documents/com~apple~CloudDocs/Agents/Atlas/Releases');console.log(await archiveDesktopRelease(out,join(archiveRoot,'Desktop-'+version)));
