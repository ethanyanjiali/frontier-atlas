// Generated discovery text is a complete thought. Only local fallbacks are clipped.
export const shortSummaryLimit=100;
export function validShortSummary(value){
 if(typeof value!=='string')return;
 const text=value.replace(/\s+/gu,' ').trim();
 if(text&&text.length<=shortSummaryLimit&&!/(?:…|\.{3})$/u.test(text))return text;
}

const segments=new Intl.Segmenter('en',{granularity:'grapheme'});
function excerpt(text,limit){
 if(text.length<=limit)return text;
 let end=0;
 for(const {index,segment} of segments.segment(text)){
  if(index+segment.length>=limit)break;
  end=index+segment.length;
 }
 const prefix=text.slice(0,end);
 const sentence=prefix.match(/^.*(?:[。！？]|[.!?](?=\s))/u)?.[0];
 if(sentence?.length>=limit*0.55)return sentence;
 const phrase=prefix.replace(/[\s,，、；;:：]+[^\s,，、；;:：]*$/u,'');
 return (phrase.length>=limit*0.75?phrase:prefix).trimEnd()+'…';
}

export function agentSummaries(summary){
 const text=String(summary||'').replace(/!?\[([^\]]*)\]\(https?:\/\/[^)\s]+\)/gi,'$1')
  .replace(/^ {0,3}(?:#{1,6}|[-*])\s+/gm,'').replace(/\*\*([^*]+)\*\*/g,'$1')
  .replace(/\s+/gu,' ').trim();
 if(text)return {brief:excerpt(text,100),recommended:excerpt(text,240)};
}

export function syncAgentSummaries(items,previous){
 let changed=0;
 for(const [id,item] of Object.entries(items)){
  if(item.deletedAt||item.inboxState==='discarded')continue;
  const prior=previous?.[id];
  if(prior&&!prior.deletedAt&&prior.inboxState!=='discarded'&&prior.summary===item.summary&&prior.shortSummary===item.shortSummary)continue;
  const short=item.summary&&validShortSummary(item.shortSummary);
  if(short){
   if(item.agentSummaries){delete item.agentSummaries;changed++;}
   continue;
  }
  if(item.shortSummary!==undefined){delete item.shortSummary;changed++;}
  const next=agentSummaries(item.summary);
  if(next?.brief===item.agentSummaries?.brief&&next?.recommended===item.agentSummaries?.recommended)continue;
  if(next)item.agentSummaries=next;
  else delete item.agentSummaries;
  changed++;
 }
 return changed;
}
