import {createHash} from 'node:crypto';
export const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export const acceptedName=name=>/^[^/\\\x00]{1,180}\.atlas\.(json|txt)$/.test(name)&&!name.startsWith('.');
export function envelope(bytes,name){
 if(bytes.length>16384)throw Error('Shared link exceeds 16 KB.');
 const text=bytes.toString('utf8').trim();let item;
 if(name.endsWith('.json')){item=JSON.parse(text);if(item.version!==1||typeof item.id!=='string'||!/^[a-zA-Z0-9-]{16,80}$/.test(item.id))throw Error('Invalid intake envelope.');}
 else item={id:hash(name+'\0'+text),url:text};
 if(typeof item.url!=='string'||item.url.length>8192)throw Error('Share one web URL per item.');
 const url=new URL(item.url);if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw Error('Share an http or https URL without credentials.');
 return {intakeId:item.id,url:item.url,sharedAt:typeof item.sharedAt==='string'&&Number.isFinite(Date.parse(item.sharedAt))?item.sharedAt:null};
}
