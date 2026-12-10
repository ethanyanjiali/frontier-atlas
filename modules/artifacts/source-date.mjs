// Only current-year social labels omit a year. Capture time anchors the year,
// never supplies the event month/day and never invents a timezone.
export function sourceDateContext(item){
 let host='';try{host=new URL(item.source?.originalUrl||'').hostname.toLowerCase();}catch{}
 const social=/(^|\.)(facebook\.com|workplace\.com|work\.meta\.com|rednote\.com|xiaohongshu\.com)$/.test(host);
 const captured=item.createdAt;
 if(!social||typeof captured!=='string'||!/^\d{4}-/.test(captured)||!Number.isFinite(Date.parse(captured)))return null;
 return {currentYearAtCapture:Number(captured.slice(0,4)),rule:'For a visible post publication label containing month and day but no year, use currentYearAtCapture. Quote that label and explain that the year was inferred. Do not apply this rule to dates mentioned in the post body. A label without a timezone must remain a day-precision date; never append Z or invent a timezone.'};
}

// The current capture's timestamp, not the estimation request time.
export function relativeDateContext(item){
 const value=item.source?.refetchedAt||item.createdAt;
 if(typeof value!=='string'||!Number.isFinite(Date.parse(value)))return null;
 return {capturedAt:new Date(value).toISOString(),anchor:item.source?.refetchedAt?'latest source refetch':'artifact capture',rule:'Read visible publication timestamps in saved text or screenshots. A relative label such as “3 hr ago” means approximately 3 hours before capturedAt, never before the current date/time. Subtract the stated duration from capturedAt and return an estimated ISO timestamp with timezone for hours/minutes; retain coarse day precision for day labels. Quote the label and explain the capture-time calculation in evidence. Relative labels are rounded, so never claim exact publication time. Use this only for a label attached to the source post/article, not a comment or a relative phrase in prose. Do not infer a timezone for yesterday/calendar labels when local timezone is unknown. If an uploaded screenshot predates its Atlas capture or the timestamp meaning is uncertain, leave the date unknown instead of assuming the screenshot was taken at upload.'};
}

// Preserve date-bearing footer evidence even when the main body exceeds the model budget.
export function dateEvidence(text){
 const lines=String(text||'').split(/\n/),matches=[];
 const label=/\b(?:created[_ ]?(?:at|time|date)|published[_ ]?(?:at|time)|created(?:\s+(?:at|on|time|date))?|creation(?:\s+(?:time|date))?|published(?:\s+(?:at|on))?|publication|release(?:d|\s+date)?|posted|timestamp|modified(?:\s+(?:at|on))?)\b/i;
 const date=/\b\d{10}(?:\d{3})?\b|\d{4}-\d{2}-\d{2}|\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}|\b\d+\s*(?:min(?:ute)?s?|h(?:ou)?rs?|days?)\s+ago\b/i;
 for(let i=0;i<lines.length;i++){const match=label.exec(lines[i]);if(!match)continue;const nearby=[(lines[i-1]||'').slice(-150),lines[i].slice(Math.max(0,match.index-100),match.index+650),...(lines.slice(i+1,i+3).map(line=>line.slice(0,200)))].join('\n');if(date.test(nearby))matches.push({line:i+1,excerpt:nearby.slice(0,1200)});}
 // API metadata often appears at the end. Bound evidence separately from the body.
 return matches.slice(-8);
}

// RedNote share tokens do not change the identity of an immutable post.
export function rednotePostIdentity(value){
 try{const u=new URL(value);if(!['https:','http:'].includes(u.protocol)||u.username||u.password||!/(^|\.)(rednote\.com|xiaohongshu\.com)$/.test(u.hostname))return null;return u.pathname.match(/^\/(?:discovery\/item|explore)\/([a-f0-9]{24})\/?$/)?.[1]||null;}catch{return null;}
}
