// Tests the packaged backend in Electron's actual utility process, without UI or personal data.
import {app,utilityProcess} from 'electron';
import {resolve} from 'node:path';
app.whenReady().then(()=>{
app.dock?.hide();
const entry=resolve(process.env.ATLAS_DESKTOP_OUTPUT||'desktop-release','mac-arm64/Atlas.app/Contents/Resources/app.asar/desktop/smoke.mjs');
const child=utilityProcess.fork(entry,[],{stdio:'pipe'});let output='';
child.stdout.on('data',chunk=>{output+=chunk;process.stdout.write(chunk);});
child.stderr.on('data',chunk=>process.stderr.write(chunk));
const timer=setTimeout(()=>{child.kill();app.exit(1);},20000);
child.on('exit',code=>{clearTimeout(timer);app.exit(code===0&&output.includes('smoke passed')?0:1);});

});
