import {lexMarkdown,lexInlineMarkdown} from '../discussions/vendor/markdown.js';
import {sourceTableParts,sourceTableMarkup} from './source-tables.js';
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const slice=(v,start,end=v.text.length)=>({text:v.text.slice(start,end),ranges:v.ranges.slice(start,end)});
function view(text,offset){
 const ranges=[];let normalized='';
 for(let i=0;i<text.length;i++){const start=i;if(text[i]==='\r'&&text[i+1]==='\n')i++;normalized+=text[start]==='\r'?'\n':text[i];ranges.push([offset+start,offset+i+1]);}
 return {text:normalized,ranges};
}
// Marked removes quote/list indentation. Match whole lines, never guess character
// positions: if a transformed line cannot be mapped exactly, show that token raw.
function lines(text,parent){
 const source=[...parent.text.matchAll(/[^\n]*\n|[^\n]+$/g)],ranges=[];let cursor=0;
 for(const match of text.matchAll(/[^\n]*\n|[^\n]+$/g)){
  const raw=match[0],value=raw.replace(/\n$/,'');let found=false;
  while(cursor<source.length){const candidate=source[cursor++],body=candidate[0].replace(/\n$/,''),at=body.lastIndexOf(value);
   if(at>=0&&body.slice(at+value.length).trim()===''){
    const start=candidate.index+at;ranges.push(...parent.ranges.slice(start,start+value.length));
    if(raw.endsWith('\n')){const newline=candidate.index+candidate[0].length-1;if(parent.text[newline]!=='\n')throw Error('Unmapped newline');ranges.push(parent.ranges[newline]);}
    found=true;break;
   }
  }
  if(!found)throw Error('Unmapped Markdown line');
 }
 if(ranges.length!==text.length)throw Error('Unmapped Markdown text');return {text,ranges};
}
function inner(text,parent,from=0){const at=parent.text.indexOf(text,from);if(at<0)return lines(text,parent);return slice(parent,at,at+text.length);}
function decode(v){
 let text='',ranges=[],at=0;
 for(const m of v.text.matchAll(/&(?:#[xX][\da-fA-F]+|#\d+|[a-zA-Z][a-zA-Z\d]+);/g)){
  text+=v.text.slice(at,m.index);ranges.push(...v.ranges.slice(at,m.index));
  // DOM decoding is text-only; this element never enters the document.
  let value=m[0];if(typeof document!=='undefined'){const el=document.createElement('textarea');el.innerHTML=m[0];value=el.value;}
  else{const numeric=m[0].match(/^&#(x[\da-f]+|\d+);$/i);if(numeric){const n=numeric[1][0].toLowerCase()==='x'?parseInt(numeric[1].slice(1),16):Number(numeric[1]);if(n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff))value=String.fromCodePoint(n);}else value=({ '&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'",'&nbsp;':'\u00a0'})[m[0]]||m[0];}
  const range=[v.ranges[m.index][0],v.ranges[m.index+m[0].length-1][1]];text+=value;for(let i=0;i<value.length;i++)ranges.push(range);at=m.index+m[0].length;
 }
 text+=v.text.slice(at);ranges.push(...v.ranges.slice(at));return {text,ranges};
}
export function isMarkdownSource(source){
 if(/^(?:text\/)?(?:x-)?markdown$/i.test(source.textFormat||'')||/\.(?:md|markdown|mdown)$/i.test(source.filename||''))return true;
 if(['transcript','document'].includes(source.basis)||source.pdfPages?.length)return false;
 try{return lexMarkdown(source.text||'').some(token=>['heading','code','blockquote','list','table','hr'].includes(token.type)||token.tokens?.some(t=>['strong','em','del','codespan','link'].includes(t.type)));}catch{return false;}
}

// Every visible leaf owns precise source ranges. Syntax is never inserted into
// the saved source and HTML/URLs cannot escape the trusted presentation tags.
export function markdownLinks(text){return lexMarkdown(text).links||{};}
export function markdownPassages(text,offset=0){
 const root=view(text,offset),tokens=lexMarkdown(root.text),parts=[];let cursor=0,start=offset;
 for(const token of tokens){const at=root.text.indexOf(token.raw,cursor);if(at<0)return [{text,start:offset,end:offset+text.length,markdown:true}];cursor=at+token.raw.length;if(!cursor)continue;const end=root.ranges[cursor-1][1];parts.push({text:text.slice(start-offset,end-offset),start,end,markdown:true});start=end;}
 if(start<offset+text.length)parts.push({text:text.slice(start-offset),start,end:offset+text.length,markdown:true});return parts;
}

export function articlePassages(text,start,layout){
 const parts=[],tables=new Map(layout.tables.map(t=>[t.at,t.text]));
 for(const chunk of sourceTableParts(text,start)){
  if(chunk.table){parts.push({...chunk,markdown:true});continue;}
  for(const line of chunk.text.matchAll(/[^\n]+\n?|\n/g)){
   const at=chunk.start+line.index,value=line[0].replace(/\r?\n$/,'');
   const table=tables.get(at);
   if(!table&&!value.trim()){
    if(parts.length)parts.at(-1).end=at+line[0].length;
    continue;
   }
   parts.push({start:at,end:at+line[0].length,text:value,markdown:true,detachedTable:table,
    bold:layout.bold.filter(b=>b.start<at+value.length&&b.end>at)});
  }
 }
 return parts;
}

export function renderSourceMarkdown(block,annotations=[],links={}){
 // Detached cells have no offsets in the saved snapshot. Do not let a
 // selection inside them create a highlight over unrelated prose.
 if(block.detachedTable){
  const parts=sourceTableParts(block.detachedTable);
  if(parts.length!==1||!parts[0].table)return '<pre>'+escape(block.detachedTable)+'</pre>';
  return '<div class="source-markdown detached-table">'+sourceTableMarkup(parts[0],c=>escape(c.text),false)+'</div>';
 }
 const root=view(block.text,block.start);
 const highlights=annotations.filter(a=>a.highlighted===true&&a.start<block.start+block.text.length&&a.end>block.start);
 function leaf(v,soft=false){
  if(!v.text)return '';const text=soft?v.text.replace(/\n/g,' '):v.text;
  const linear=v.ranges.every(([start,end],i)=>start===v.ranges[0][0]+i&&end===start+1);
  let body='',last=null,buffer='';const flush=()=>{if(buffer)body+=last?`<mark data-annotation="${escape(last)}" title="Open annotation">${escape(buffer)}</mark>`:escape(buffer);buffer='';};
  if(!block.bold?.length&&!highlights.length)body=escape(text);
  else{
   let active=false;
   for(let i=0;i<text.length;i++){
    const [start,end]=v.ranges[i],bold=!!block.bold?.some(b=>b.start<end&&b.end>start);
    if(bold!==active){flush();body+=bold?'<strong>':'</strong>';active=bold;}
    const id=highlights.find(a=>a.start<end&&a.end>start)?.id||null;
    if(id!==last){flush();last=id;}
    buffer+=text[i];
   }
   flush();if(active)body+='</strong>';
  }
  return `<span class="source-block" data-start="${v.ranges[0][0]}"${linear?'':` data-source-map="${escape(JSON.stringify(v.ranges))}"`}>${body}</span>`;
 }
 const group=(tag,body,extra='')=>`<${tag} class="source-search-block"${extra}>${body}</${tag}>`;
 function sequence(tokens,parent,inline=false){let cursor=0;return tokens.map(token=>{
  if(token.type==='checkbox')return `<input class="source-task" type="checkbox" disabled${token.checked?' checked':''} aria-label="${token.checked?'Completed':'Incomplete'} task">`;
  const at=parent.text.indexOf(token.raw,cursor);if(at<0)throw Error('Unmapped token');cursor=at+token.raw.length;
  const part=slice(parent,at,cursor);try{return render(token,part,inline);}catch{return group('div',leaf(part));}
 }).join('');}
 const inline=(tokens,v)=>sequence(tokens,v,true);
 function render(token,v,inLine){
  switch(token.type){
   case 'space':case 'def':return '';
   case 'hr':return '<hr>';
   case 'heading':return group('h'+token.depth,inline(token.tokens,inner(token.text,v,v.text.match(/^ {0,3}#{1,6}[ \t]+/)?.[0].length||0)));
   case 'paragraph':return group('p',inline(token.tokens,inner(token.text,v)));
   case 'text':{const content=token.tokens?inline(token.tokens,inner(token.text,v)):leaf(decode(v),true);return inLine?content:group('p',content);}
   case 'strong':case 'em':case 'del':return `<${token.type}>${inline(token.tokens,inner(token.text,v,1))}</${token.type}>`;
   case 'escape':return leaf(slice(v,1));
   case 'codespan':{const size=v.text.match(/^`+/)[0].length;let code=slice(v,size,v.text.length-size);code={...code,text:code.text.replace(/\n/g,' ')};if(code.text.startsWith(' ')&&code.text.endsWith(' ')&&/[^ ]/.test(code.text))code=slice(code,1,code.text.length-1);return '<code>'+leaf(code)+'</code>';}
   case 'br':return leaf(slice(v,v.text.length-1));
   case 'html':return inLine?leaf(v):group('div',leaf(v));
   case 'link':case 'image':{
    let label;const from=v.text.startsWith('![')?2:v.text.startsWith('[')||v.text.startsWith('<')?1:0;
    const mapped=inner(token.text,v,from);label=token.tokens?inline(token.tokens,mapped):leaf(mapped);
    if(token.type==='image')return `<span class="source-image-label" title="Image reference; saved images are displayed separately">${label}</span>`;
    try{const url=new URL(token.href);if(['http:','https:','mailto:'].includes(url.protocol)&&!url.username&&!url.password)return `<a href="${escape(url.href)}" target="_blank" rel="noopener noreferrer">${label}</a>`;}catch{}
    return label;
   }
   case 'blockquote':return '<blockquote>'+sequence(token.tokens,lines(token.text,v))+'</blockquote>';
   case 'list':{let cursor=0;const body=token.items.map(item=>{const at=v.text.indexOf(item.raw,cursor);if(at<0)throw Error('Unmapped list item');cursor=at+item.raw.length;const mapped=lines(item.text,slice(v,at,cursor));return '<li>'+sequence(item.tokens,mapped)+'</li>';}).join('');const tag=token.ordered?'ol':'ul';return `<${tag}${token.ordered&&Number.isSafeInteger(token.start)?` start="${token.start}"`:''}>${body}</${tag}>`;}
   case 'code':{
    let parent=v;if(/^ {0,3}(?:`{3,}|~{3,})/.test(v.text))parent=slice(v,v.text.indexOf('\n')+1);
    const code=lines(token.text,parent),language=(token.lang||'').split(/\s/)[0];
    return `<div class="source-code">${language?`<div class="source-code-language">${escape(language)}</div>`:''}${group('pre','<code>'+leaf(code)+'</code>')}</div>`;
   }
   case 'table':{
    const table=sourceTableParts(v.text)[0]?.table;if(!table)throw Error('Unmapped table');
    const row=(cells,tag)=>'<tr>'+cells.map((c,i)=>{const mapped=slice(v,c.start,c.end);return `<${tag}${tag==='th'?' scope="col"':''} style="text-align:${table.align[i]}">${group('div',inline(lexInlineMarkdown(mapped.text,links),mapped))}</${tag}>`;}).join('')+'</tr>';
    return `<div class="source-table-scroll" tabindex="0" role="region" aria-label="Source table"><table class="source-table"><thead>${row(table.header,'th')}</thead><tbody>${table.rows.map(r=>row(r,'td')).join('')}</tbody></table></div>`;
   }
   default:return leaf(v);
  }
 }
 try{return '<div class="source-markdown">'+sequence(lexMarkdown(root.text,links),root)+'</div>';}catch{return '<div class="source-markdown">'+group('div',leaf(root))+'</div>';}
}
