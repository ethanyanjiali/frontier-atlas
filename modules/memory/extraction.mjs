import {HttpError} from '../../lib/http.mjs';

export function validateExtractionTokens(value){
 if(value!=null&&(!Number.isSafeInteger(value)||value<1024))
  throw new HttpError('Enter at least 1,024 tokens or leave the batch size blank for Auto.');
 return value??null;
}

// Token estimates for evidence only. Leave most of the window for system
// instructions, schema, recalled memories, generation and tokenizer variance.
// A model that reports no window gets a conservative, overridable default.
export function extractionPolicy(window){
 const contextWindow=Number.isSafeInteger(window)&&window>0?window:undefined;
 const auto=contextWindow?Math.max(1,Math.floor(contextWindow/4)):32000;
 return {auto,...(contextWindow?{contextWindow,max:Math.floor(contextWindow/2)}:{})};
}

export function extractionSize(policy,requested){
 return requested==null?policy.auto:Math.min(requested,policy.max??Infinity);
}

// Include escaping, citation handles, timestamps and the per-row schema enum.
// Count non-ASCII bytes more conservatively than Latin text.
export function evidenceTokens(text){
 const json=JSON.stringify(text);
 const latin=json.replace(/[^\x00-\x7f]+/g,'').length;
 return 48+Math.ceil(latin/3+(Buffer.byteLength(json)-latin)/2);
}

// Re-slice only individual fragments too large for one request. Keys refer
// to offsets in the same redacted message, even across surrogate pairs.
export function fitEvidence(rows,target){
 if(!target)return rows;
 if(target<128)throw Object.assign(Error('Model context too small for extraction.'),{code:'context-length'});
 const result=[];
 for(const row of rows){
  if(evidenceTokens(row.text)<=target){result.push(row);continue;}
  const offset=Number(row.key.slice(row.key.lastIndexOf('@')+1));
  let start=0;
  while(start<row.text.length){
   let lo=start+1,hi=Math.min(row.text.length,start+target*3);
   while(lo<hi){
    const mid=Math.ceil((lo+hi)/2);
    if(evidenceTokens(row.text.slice(start,mid))>target)hi=mid-1;
    else lo=mid;
   }
   if(lo<row.text.length&&/[\uDC00-\uDFFF]/.test(row.text[lo]))lo--;
   result.push({...row,key:row.source+'@'+(offset+start),text:row.text.slice(start,lo),length:lo-start});
   start=lo;
  }
 }
 return result;
}

function pack(rows,target){
 const parts=[];
 let part=[],size=0;
 for(const row of rows){
  const tokens=evidenceTokens(row.text);
  if(part.length&&size+tokens>target){
   parts.push(part);part=[];size=0;
  }
  part.push(row);
  size+=tokens;
 }
 if(part.length)parts.push(part);
 return parts;
}

// A range is a unit of publication. A request is only a way to read it.
// Never turn a timeout, a refusal, malformed JSON, or quota into a retry.
export function capacityError(error){
 return error?.status===413||['context-length','context_length_exceeded','output-limit'].includes(error?.code);
}

// Preserve citation keys and chronology. Balance by actual content rather
// than the length of private ledger IDs, timestamps and revision hashes.
export function splitEvidence(rows){
 let left=0,cut=1;
 const half=rows.reduce((sum,row)=>sum+row.text.length,0)/2;
 for(let i=0;i<rows.length-1;i++){
  left+=rows[i].text.length;
  cut=i+1;
  if(left>=half)break;
 }
 return [rows.slice(0,cut),rows.slice(cut)];
}

// A downstream node can exceed context even when extraction fit. Keep the
// node's identity and return validated partial answers in source order.
export async function readParts(rows,signal,read){
 const pending=[rows],answers=[];
 while(pending.length){
  signal.throwIfAborted();
  const part=pending.pop();
  try{answers.push(await read(part));}
  catch(error){
   signal.throwIfAborted();
   if(!capacityError(error)||part.length<2)throw error;
   const [left,right]=splitEvidence(part);
   pending.push(right,left);
  }
 }
 return answers;
}

// Count positions in the ordered, redacted evidence, never in provider tokens.
// A completed request can end inside a message. Preserve its citation offset
// when the next provider needs smaller fragments or groups them differently.
export function unreadEvidence(rows,consumed){
 if(!Number.isSafeInteger(consumed)||consumed<0)throw Error('Invalid extraction position');
 let i=0;
 while(i<rows.length&&consumed>=rows[i].text.length)consumed-=rows[i++].text.length;
 const rest=rows.slice(i);
 if(consumed){
  if(!rest.length)throw Error('Invalid extraction position');
  const row=rest[0],start=Number(row.key.slice(row.key.lastIndexOf('@')+1))+consumed;
  const text=row.text.slice(consumed);
  rest[0]={...row,key:row.source+'@'+start,text,length:text.length};
 }
 return rest;
}

// Only for replaying a checkpoint created by Atlas's former page planner.
// New plans never use this boundary.
export function legacyPages(rows){
 const pages=[];
 let batch=[],size=0;
 for(const item of rows){
  const width=JSON.stringify(item).length;
  if(batch.length&&size+width>32000){pages.push(batch);batch=[];size=0;}
  batch.push(item);size+=width;
 }
 if(batch.length)pages.push(batch);
 return pages;
}

export function extractionPlan(rows,stage,target){
 if(!rows.length)return [];
 if(!stage)return target?pack(rows,target):[rows];
 if(!stage.parts)return legacyPages(rows);
 let at=0;
 const batches=stage.parts.map(length=>{
  if(!Number.isSafeInteger(length)||length<1)throw Error('Invalid extraction checkpoint');
  const next=rows.slice(at,at+length);
  at+=length;
  return next;
 });
 if(at!==rows.length||stage.done>batches.length)throw Error('Invalid extraction checkpoint');
 return batches;
}
