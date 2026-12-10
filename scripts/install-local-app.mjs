// Install a verified staged macOS build only after Atlas has exited. No data/settings access.
import {rename,mkdir,lstat} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {copyAppBundle} from '../modules/desktop/app-bundle.mjs';
const [sourceArg,destinationArg]=process.argv.slice(2);
if(!sourceArg||!destinationArg)throw Error('Usage: node scripts/install-local-app.mjs <staged Atlas.app> <installed Atlas.app>');
const source=resolve(sourceArg),destination=resolve(destinationArg);
if(!source.endsWith('/Atlas.app')||!destination.endsWith('/Atlas.app')||source===destination)throw Error('Use distinct staged and installed Atlas.app paths.');
const stamp=Date.now(),incoming=destination+'.incoming-'+stamp,backup=destination+'.backup-'+stamp;
function assertClosed(){if(execFileSync('ps',['-axo','comm'],{encoding:'utf8'}).split('\n').some(line=>line.trim()===destination+'/Contents/MacOS/Atlas'))throw Error('Quit Atlas before installing; the running bundle will not be changed.');}
assertClosed();await lstat(destination);await mkdir(dirname(destination),{recursive:true});await copyAppBundle(source,incoming);assertClosed();await rename(destination,backup);try{await rename(incoming,destination);}catch(e){await rename(backup,destination);throw e;}
console.log('Installed self-contained app bundle. Previous bundle: '+backup);
