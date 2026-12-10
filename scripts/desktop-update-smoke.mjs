// Explicit signed macOS acceptance: two disposable applications, no real Atlas profile.
import {mkdtemp,mkdir,writeFile,readFile,cp,open} from 'node:fs/promises';
import {resolve,join} from 'node:path';import {spawn,execFileSync} from 'node:child_process';import {createHash} from 'node:crypto';
import {signingOptions,verifyPublicSignature} from '../modules/desktop-release/signing.mjs';
if(process.platform!=='darwin'||process.arch!=='arm64')throw Error('This fixture requires macOS arm64.');
const signing=signingOptions(process.env,{requireNotary:false});if(!signing)throw Error('Provide ATLAS_SIGNING_IDENTITY for this explicit signed acceptance.');
const repo=resolve('.'),root=await mkdtemp(join(repo,'.release/signed-updater-fixture-')),source=join(root,'source');await mkdir(source);
for(const name of ['installer.mjs','updater.mjs'])await cp(join(repo,'modules/desktop-updates',name),join(source,name));
const program=`import {app,autoUpdater} from 'electron';import {readFile,writeFile,appendFile} from 'node:fs/promises';import {join} from 'node:path';import {nativeInstaller} from './installer.mjs';import {DesktopUpdater} from './updater.mjs';
const root=${JSON.stringify(root)};app.setPath('userData',join(root,'profile'));app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{app.dock?.hide();try{if(app.getVersion()==='1.0.1'){await writeFile(join(root,'success.json'),JSON.stringify({version:app.getVersion(),executable:process.execPath}));app.quit();return;}const {release,manifest}=JSON.parse(await readFile(join(root,'feed.json'),'utf8')),native=nativeInstaller({autoUpdater}),updater=new DesktopUpdater({currentVersion:'1.0.0',platform:'darwin',arch:'arm64',systemVersion:process.getSystemVersion(),cacheDirectory:join(root,'cache'),enabled:async()=>true,onChange:s=>{void appendFile(join(root,'states.log'),s.phase+'\\n');},fetcher:async url=>new Response(url.includes('api.github')?JSON.stringify([release]):url.endsWith('.json')?JSON.stringify(manifest):await readFile(join(root,'target.zip')))});const result=await updater.install({prepare:(file,release)=>native.prepare(file,release),restart:async()=>{native.quitAndInstall();return true;}});if(result.phase==='error')throw Error(result.error);}catch(e){await writeFile(join(root,'failure.txt'),e.stack);app.exit(1);}});`;
await writeFile(join(source,'main.mjs'),program);
for(const version of ['1.0.0','1.0.1']){
 await writeFile(join(source,'package.json'),JSON.stringify({name:'atlas-update-fixture',productName:'Atlas Update Fixture',version,main:'main.mjs',type:'module',description:'Isolated signed updater acceptance',author:'Atlas'}));
 const config={appId:'local.atlas.update-fixture',productName:'Atlas Update Fixture',asar:true,npmRebuild:false,electronVersion:JSON.parse(await readFile(join(repo,'node_modules/electron/package.json'),'utf8')).version,directories:{app:source,output:join(root,version)},files:['*.mjs','package.json'],mac:{identity:signing.identity.replace(/^Developer ID Application: /,''),hardenedRuntime:true,entitlements:join(repo,'desktop/entitlements.mac.plist'),entitlementsInherit:join(repo,'desktop/entitlements.mac.plist'),extendInfo:{LSUIElement:true},target:['dir']}};
 const configPath=join(root,version+'.json');await writeFile(configPath,JSON.stringify(config));
 const log=await open(join(root,version+'.build.log'),'w');try{await new Promise((resolve,reject)=>{const child=spawn(join(repo,'node_modules/.bin/electron-builder'),['--dir','--config',configPath],{cwd:repo,stdio:['ignore',log.fd,log.fd]});child.on('error',reject);child.on('exit',code=>code===0?resolve():reject(Error('Fixture build failed: '+join(root,version+'.build.log'))));});}finally{await log.close();}
 verifyPublicSignature(join(root,version,'mac-arm64/Atlas Update Fixture.app'));
}
const target=join(root,'1.0.1/mac-arm64/Atlas Update Fixture.app');execFileSync('ditto',['-c','-k','--sequesterRsrc','--keepParent',target,join(root,'target.zip')]);
const bytes=await readFile(join(root,'target.zip')),name='Atlas-1.0.1-mac-arm64.zip',base='https://github.com/ethanyanjiali/frontier-atlas-downloads/releases/download/v1.0.1/';
const release={tag_name:'v1.0.1',body:'Fixture',assets:[{name:'atlas-update.json',browser_download_url:base+'atlas-update.json'},{name,size:bytes.length,browser_download_url:base+name}]},manifest={schema:1,version:'1.0.1',librarySchema:1,assets:[{platform:'darwin',arch:'arm64',minimumOS:'12.0.0',name,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}]};await writeFile(join(root,'feed.json'),JSON.stringify({release,manifest}));
const installed=join(root,'1.0.0/mac-arm64/Atlas Update Fixture.app');const log=await open(join(root,'runtime.log'),'w');const child=spawn(join(installed,'Contents/MacOS/Atlas Update Fixture'),[],{stdio:['ignore',log.fd,log.fd]});child.on('error',e=>{void writeFile(join(root,'failure.txt'),e.message);});
let passed=false;
try{for(let i=0;i<180;i++){
 try{const failure=await readFile(join(root,'failure.txt'),'utf8');throw Error(failure);}catch(e){if(e.code!=='ENOENT')throw e;}
 try{const result=JSON.parse(await readFile(join(root,'success.json'),'utf8'));if(result.version!=='1.0.1'||result.executable!==join(installed,'Contents/MacOS/Atlas Update Fixture'))throw Error('Updated app did not relaunch at the original fixture location.');verifyPublicSignature(installed);passed=true;console.log('Signed updater acceptance passed: checksum, native signature, replacement and relaunch. Evidence: '+root);break;}catch(e){if(e.code!=='ENOENT')throw e;}
 await new Promise(r=>setTimeout(r,1000));
}if(!passed)throw Error('Signed updater timed out. Evidence: '+root);}finally{if(!passed)child.kill('SIGTERM');await log.close();}
