import {createHash} from 'node:crypto';
import {HttpError} from '../../lib/http.mjs';
export const refreshIntervals=[0,300,900,3600,21600,86400,604800];
export function refreshSettings(input,tile={}){
 const refreshSeconds=input.refreshSeconds===undefined?(tile.refreshSeconds||0):Number(input.refreshSeconds);
 if(!refreshIntervals.includes(refreshSeconds))throw new HttpError('Choose a supported refresh interval.');
 const sourceUrl=input.sourceUrl===undefined?(tile.sourceUrl||''):String(input.sourceUrl).trim();
 if(sourceUrl){let u;try{u=new URL(sourceUrl);}catch{throw new HttpError('Enter a valid source URL.');}if(!['http:','https:'].includes(u.protocol)||u.username||u.password||sourceUrl.length>2000)throw new HttpError('Use an http or https source URL without credentials.');}
 return {refreshSeconds,sourceUrl};
}
export const sourceFingerprint=text=>createHash('sha256').update(text.replace(/\r\n/g,'\n').trim()).digest('hex');
// Transport is injected: the composition layer supplies public-address validation,
// DNS-pinned requests and redirect validation. Never evaluate fetched markup.
export function sourceReader(capture,extract=(text)=>text,{maxText=48000}={}){return async url=>{
 const result=await capture(url);let size=0,chunks=[];
 try{if(!/^(text\/|application\/(json|[^;]+\+json|xml))/.test(result.mimeType))throw Error('Refresh source must return text, HTML, JSON or XML.');
 for await(const chunk of result.stream){size+=chunk.length;if(size>256*1024)throw Error('Refresh source exceeds 256 KB. Use a smaller data endpoint.');chunks.push(Buffer.from(chunk));}
 }finally{result.stream.destroy?.();}
 const text=extract(Buffer.concat(chunks).toString('utf8'),result.mimeType);if(text.length>maxText)throw Error('Refresh source exceeds 48,000 text characters. Use a focused data endpoint.');if(!text.trim())throw Error('Refresh source is empty.');return {text,url:result.finalUrl||url};
};}

export const fetchPlanSchema={type:'object',properties:{mode:{type:'string',enum:['public','research']},urls:{type:'array',items:{type:'string'},maxItems:4},instructions:{type:'string'}},required:['mode','urls','instructions'],additionalProperties:false};
export function fetchPlan(value){
 if(!value||!['public','research'].includes(value.mode)||!Array.isArray(value.urls)||value.urls.length>4||typeof value.instructions!=='string'||!value.instructions.trim()||value.instructions.length>4000)throw Error('Invalid tile fetch plan.');
 const urls=[...new Set(value.urls.map(sourceUrl=>refreshSettings({sourceUrl}).sourceUrl))];
 if(urls.some(u=>!u)||value.mode==='public'&&!urls.length||value.mode==='research'&&urls.length)throw Error('Invalid tile fetch plan sources.');
 return {mode:value.mode,urls,instructions:value.instructions.trim()};
}
export function effectivePlan(tile,data){return data.fetchPlan|| (tile.sourceUrl?{mode:'public',urls:[tile.sourceUrl],instructions:'Refresh from the saved source.'}:{mode:'research',urls:[],instructions:'Repeat the research needed for this tile.'});}
export const planKey=plan=>JSON.stringify(plan);
