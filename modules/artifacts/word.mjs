import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const run=promisify(execFile);
export function wordFormat(item){
  const extension=item.filename?.match(/\.(docx|doc|rtf)$/i)?.[1]?.toLowerCase();
  return extension||({'application/msword':'doc','application/vnd.openxmlformats-officedocument.wordprocessingml.document':'docx','application/rtf':'rtf'}[item.mimeType]);
}
// macOS local adapter; replace this converter for a future remote host.
export async function extractWord(item,path,{convert=run}={}){
  if(item.size>20*1024*1024)return {text:'',basis:'none',reason:'document-too-large'};
  const format=wordFormat(item);if(!format)return {text:'',basis:'none',reason:'unsupported-format'};
  try{
    const {stdout}=await convert('/usr/bin/textutil',['-convert','txt','-stdout','-format',format,path],{timeout:15000,maxBuffer:2*1024*1024,encoding:'utf8'});
    const partial=stdout.length>250000,text=stdout.slice(0,250000);
    return {text,basis:'document',partial,reason:text.trim()?'':'no-readable-text'};
  }catch(error){return {text:'',basis:'none',reason:error.code==='ENOENT'?'word-converter-unavailable':'document-unreadable'};}
}
