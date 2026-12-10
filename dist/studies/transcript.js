// Source-offset preserving presentation, including flattened transcript exports.
export function transcriptTurns(text, offset = 0, {namedSpeakers = true} = {}) {
  const matches = [...text.matchAll(/(?:^|(?<=\s{2})|(?<=\n))(Speaker\s+(?:\d+|[A-Z])\b(?:[ \t]*:)?|[A-Z][a-z]+(?:[ \t]+[A-Z][a-z]+){1,3}:)(?=\s)/g)].filter(m=>namedSpeakers||/^Speaker\s/.test(m[1]));
  if (!matches.length) return [{start:offset,end:offset+text.length,text}];
  const cuts = [...new Set([0,...matches.map(m=>m.index),text.length])];
  const labels = new Map(matches.map(m=>[m.index,m[1]]));
  return cuts.slice(0,-1).map((start,i)=>({start:offset+start,end:offset+cuts[i+1],text:text.slice(start,cuts[i+1]),speaker:labels.get(start)||'',speakerEnd:labels.has(start)?offset+start+labels.get(start).length:null}));
}
