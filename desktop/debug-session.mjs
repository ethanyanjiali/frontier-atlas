// A separate process/profile, never a second writer to the user's library.
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createLibrary} from '../modules/library/location.mjs';
export async function initializeDebugProfile(root,sourceRoot=''){
 const fixture=join(root,'fixture');await mkdir(fixture,{recursive:true});
 const {location}=await createLibrary(fixture,'Atlas Debug');
 const settings={schema:1,library:location,provider:'codex',model:'',plugins:[],fields:{},developer:{enabled:true,sourceRoot}};
 await writeFile(join(root,'settings.json'),JSON.stringify(settings));
 await writeFile(join(root,'storage.json'),JSON.stringify({dataRoot:location.path}));
 return settings;
}
