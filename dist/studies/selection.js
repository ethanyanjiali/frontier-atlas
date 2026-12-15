// Resolve browser selections even when PDF drag endpoints land on layer containers.
export function sourceSelection(host, selected){
 if(!selected?.rangeCount||selected.isCollapsed)return null;
 const range=selected.getRangeAt(0),parts=[];
 for(const block of host.querySelectorAll('.source-block')){
  if(!range.intersectsNode(block))continue;
  const clipped=document.createRange();clipped.selectNodeContents(block);
  if(range.compareBoundaryPoints(Range.START_TO_START,clipped)>0)clipped.setStart(range.startContainer,range.startOffset);
  if(range.compareBoundaryPoints(Range.END_TO_END,clipped)<0)clipped.setEnd(range.endContainer,range.endOffset);
  if(clipped.collapsed||!clipped.toString().length)continue;
  const prefix=document.createRange();prefix.selectNodeContents(block);prefix.setEnd(clipped.startContainer,clipped.startOffset);
  const from=prefix.toString().length,to=from+clipped.toString().length;
  parts.push({start:sourceOffset(block,from),end:sourceOffset(block,to,true)});
 }
 if(!parts.length)return null;
 return {start:Math.min(...parts.map(p=>p.start)),end:Math.max(...parts.map(p=>p.end)),rect:range.getBoundingClientRect()};
}

// Markdown removes syntax and decodes entities; PDF/plain spans remain linear.
export function sourceOffset(block,index,end=false){
 if(block.dataset.sourceMap){const map=JSON.parse(block.dataset.sourceMap);return end?map[Math.max(0,index-1)]?.[1]:map[index]?.[0];}
 return Number(block.dataset.start)+index;
}
