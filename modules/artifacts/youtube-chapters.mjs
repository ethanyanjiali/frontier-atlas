import {decodeCaptionText} from '../../lib/text-entities.mjs';

// Creator-authored description timestamps, not YouTube's inferred chapters.
export function descriptionChapters(description=''){
 const chapters=[];
 for(const line of description.split(/\r?\n/)){
  const match=line.match(/^\s*(?:[-•]\s*)?[([]?(\d{1,3}:\d{2}(?::\d{2})?)[)\]]?\s*(?:[-–—|]\s*)?(.+?)\s*$/);
  if(!match)continue;
  const parts=match[1].split(':').map(Number);if(parts.slice(1).some(n=>n>=60))return [];
  const startSeconds=parts.reduce((total,n)=>total*60+n,0),title=decodeCaptionText(match[2]).trim();
  if(!title||title.length>160||chapters.length>=300)return [];
  chapters.push({title,startSeconds});
 }
 return chapters.length>=3&&chapters[0].startSeconds===0&&chapters.every((c,i)=>!i||c.startSeconds-chapters[i-1].startSeconds>=10)?chapters:[];
}

export function youtubeTranscript(snapshot){
 const segments=snapshot.transcript?.segments||[],plain=snapshot.transcript?.textEncoding==='plain';
 const values=segments.map(s=>plain?String(s.text||''):decodeCaptionText(String(s.text||''))),text=values.join(' ');
 const chapters=descriptionChapters(snapshot.metadata?.description);
 if(!text||!chapters.length||segments.some((s,i)=>!Number.isFinite(s.offset)||s.offset<0||i&&s.offset<segments[i-1].offset))return {text};
 let offset=0;const starts=values.map((value,i)=>{const start=offset;offset+=value.length+(i<values.length-1?1:0);return start;});
 const ranges=chapters.map((c,i)=>({...c,start:i?starts[segments.findIndex(s=>s.offset>=c.startSeconds)]:0}));
 if(ranges.some((c,i)=>!Number.isInteger(c.start)||i&&c.start<=ranges[i-1].start))return {text};
 return {text,chapters:ranges.map((c,i)=>({...c,end:ranges[i+1]?.start??text.length})),chapterSource:'creator-description'};
}
