// A presentation projection, not a source rewrite. Each cell retains its exact
// UTF-16 range so the shared selection/search/highlight code can use it directly.
function row(line) {
 const pipes=[];let escaped=false;
 for(let i=0;i<line.text.length;i++){
  const c=line.text[i];if(c==='|'&&!escaped)pipes.push(i);
  escaped=c==='\\'&&!escaped;
 }
 if(!pipes.length)return null;
 let start=0,end=line.text.length;
 if(!line.text.slice(0,pipes[0]).trim())start=pipes.shift()+1;
 if(pipes.length&&!line.text.slice(pipes.at(-1)+1).trim())end=pipes.pop();
 const cuts=[start,...pipes.filter(p=>p>=start&&p<end).map(p=>p+1),end+1];
 return cuts.slice(0,-1).map((from,i)=>{
  const raw=line.text.slice(from,cuts[i+1]-1),left=raw.length-raw.trimStart().length;
  const text=raw.trim(),at=line.start+from+left;
  return {start:at,end:at+text.length,text};
 });
}

export function sourceTableParts(text,offset=0){
 const lines=[];let at=offset;
 for(const match of text.matchAll(/[^\n]*\n|[^\n]+$/g)){
  lines.push({start:at,end:at+match[0].length,text:match[0].replace(/\r?\n$/,'')});at+=match[0].length;
 }
 const parts=[];let pending=offset,fence=null;
 const plain=end=>{if(end>pending)parts.push({start:pending,end,text:text.slice(pending-offset,end-offset)});};
 for(let i=0;i<lines.length-1;i++){
  const marker=lines[i].text.match(/^ {0,3}(`{3,}|~{3,})/);
  if(marker){if(!fence)fence=marker[1];else if(marker[1][0]===fence[0]&&marker[1].length>=fence.length)fence=null;continue;}
  if(fence)continue;
  const header=row(lines[i]),separator=row(lines[i+1]);
  if(!header||header.length<2||separator?.length!==header.length||!separator.every(c=>/^:?-+:?$/.test(c.text)))continue;
  const align=separator.map(c=>c.text.startsWith(':')&&c.text.endsWith(':')?'center':c.text.endsWith(':')?'right':'left');
  const rows=[];let last=i+1;
  while(last+1<lines.length){const cells=row(lines[last+1]);if(cells?.length!==header.length)break;rows.push(cells);last++;}
  plain(lines[i].start);
  const end=lines[last].end;
  parts.push({start:lines[i].start,end,text:text.slice(lines[i].start-offset,end-offset),table:{header,rows,align}});
  pending=end;i=last;
 }
 plain(offset+text.length);return parts;
}

export function sourceTableMarkup(block,markup,anchored=true){
 const span=b=>!anchored?markup(b):`<div class="source-block" data-block="b${b.start}" data-start="${b.start}">${markup(b)}</div>`;
 return sourceTableParts(block.text,block.start).map(part=>{
  if(!part.table)return part.text.trim()?span({...block,...part}):'';
  const {header,rows,align}=part.table;
  const cells=(row,tag)=>row.map((cell,i)=>`<${tag}${tag==='th'?' scope="col"':''} style="text-align:${align[i]}">${span(cell)}</${tag}>`).join('');
  return `<div class="source-table-scroll" tabindex="0" role="region" aria-label="Source table"><table class="source-table"><thead><tr>${cells(header,'th')}</tr></thead><tbody>${rows.map(row=>`<tr>${cells(row,'td')}</tr>`).join('')}</tbody></table></div>`;
 }).join('');
}
