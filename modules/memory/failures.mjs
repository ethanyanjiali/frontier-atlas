import {capacityError} from './extraction.mjs';
// Only fixed categories cross the ledger/UI boundary. Provider errors and
// parsing exceptions can contain private messages, filenames or credentials.
const reasons={
 capacity:'The provider could not fit this request. Try a model with more capacity.',
 provider:'The memory provider could not complete the request. Check its connection and sign-in.',
 timeout:'The memory provider timed out. Try a smaller message range.',
 quota:'The memory provider reached its usage limit. Wait for it to reset or choose another provider.',
 format:'The provider returned an unreadable memory response. Try a smaller message range.',
 citation:'The provider returned a memory without valid citations for this batch.',
 replacement:'The provider tried to replace a memory outside the supplied list.',
 entry:'An entry failed the memory type, length or sensitive text checks.',
 access:'The project, provider or write access changed. Review the current sources.',
 research:'Atlas could not complete a read-only project investigation.',
 source:'Atlas could not verify the same sources before saving. Preview the current sources again.',
 save:'Atlas could not save the memory update. Check local storage and write access.'
};

export class ResponseFailure extends Error {}

// Counts only. Neither rejected suggestions nor their source text are logged.
export function skippedMessage(skipped){
 if(!skipped)return '';
 const labels={speculation:'speculative',routine:'low priority',kind:'unknown type',empty:'missing text',length:'too long',sensitive:'potentially sensitive',control:'invalid characters'};
 let total=0;
 const parts=[];
 for(const [key,label] of Object.entries(labels)){
  const count=skipped[key];
  if(!Number.isSafeInteger(count)||count<1)continue;
  total+=count;
  parts.push(count+' '+label);
 }
 return total?'Skipped '+total+' suggestion'+(total===1?'':'s')+' ('+parts.join(', ')+').':'';
}

export function failureReason(error,phase){
 if(error instanceof ResponseFailure&&Object.hasOwn(reasons,error.message))return error.message;
 if(phase==='provider'){
  if(capacityError(error))return 'capacity';
  if(['invalid-response','empty-response'].includes(error?.code))return 'format';
  if(error?.code==='provider-timeout')return 'timeout';
  if(error?.code==='subscription-limit'||error?.status===429)return 'quota';
 }
 return phase;
}

export function failureMessage(run){
 if(run?.status==='canceled')return 'Update canceled. Review the estimate to resume.';
 if(run?.status!=='failed')return '';
 const where=run.done<run.total?' at batch '+(run.done+1)+' of '+run.total:'';
 if(run.reason==='entry'&&run.skipped)return 'No valid suggestions were returned. '+skippedMessage(run.skipped)+' Saved memories are unchanged.';
 const reason=Object.hasOwn(reasons,run.reason)?reasons[run.reason]:'Atlas did not record the cause.';
 return (run.mode==='dream'?'Dream failed':'Update stopped'+where)+'. '+reason+' Saved memories are unchanged.';
}
