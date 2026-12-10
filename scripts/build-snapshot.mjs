import {fileURLToPath} from 'node:url';
import {buildSnapshot} from '../modules/release/build.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
console.log(JSON.stringify(await buildSnapshot({root,includeFiles:!process.argv.includes('--text-only')})));
