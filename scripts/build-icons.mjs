// One vector mark for macOS and Chrome. No download, API or private inputs.
import sharp from 'sharp';
import {readFile,writeFile} from 'node:fs/promises';
const source=await readFile(new URL('../desktop/assets/icon.svg',import.meta.url));
await sharp(source).resize(1024,1024).png().toFile(new URL('../desktop/assets/icon.png',import.meta.url).pathname);
for(const size of [16,32,48,128])await sharp(source).resize(size,size).png().toFile(new URL(`../modules/browser-capture/extension/icon-${size}.png`,import.meta.url).pathname);
await writeFile(new URL('../modules/browser-capture/extension/icon.svg',import.meta.url),source);
console.log('Generated desktop and Chrome icons from the shared Atlas mark.');
