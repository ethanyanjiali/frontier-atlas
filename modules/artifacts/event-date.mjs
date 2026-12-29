import {HttpError} from '../../lib/http.mjs';
// Refetch starts a new source revision without a summary. Regeneration
// retains the previous summary until a replacement is ready.
export function needsInitialDate(item){
  return !item.summary&&!item.eventDate&&!item.eventDateManual;
}

// Preserve source precision: a day/month/year is not an invented midnight timestamp.
export function eventDate(value,{manual=false}={}){
  if(value==null||value==='')return null;
  const record=typeof value==='string'?{value}:value;
  if(!record||typeof record.value!=='string')throw new HttpError('Use an ISO event date or timestamp.');
  const v=record.value;let precision;
  if(/^\d{4}$/.test(v))precision='year';
  else if(/^\d{4}-(0[1-9]|1[0-2])$/.test(v))precision='month';
  else if(/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v)precision='day';
  else if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v))&&Number.isFinite(Date.parse(v.slice(0,10)))&&new Date(v.slice(0,10)).toISOString().slice(0,10)===v.slice(0,10))precision='time';
  else throw new HttpError('Use YYYY, YYYY-MM, YYYY-MM-DD, or an ISO timestamp with timezone.');
  const basis=manual?'manual':['event','publication'].includes(record.basis)?record.basis:'event';
  return {value:v,precision,basis,estimated:!manual,method:manual?'manual':'llm',evidence:typeof record.evidence==='string'?record.evidence.slice(0,500):''};
}
