import katex from 'katex';

// Marked tries extensions before escape and emphasis tokens. Code spans and
// fenced blocks consume their own contents, so examples remain literal.
const delimiters=/\\[([]|\$/;
const pairs={'\\(':'\\)','\\[':'\\]','$$':'$$','$':'$'};
export const math={
 name:'equation',level:'inline',
 start(src){return src.search(delimiters);},
 tokenizer(src){
  const open=/^(?:\\[([]|\$\$?)/.exec(src)?.[0];
  if(!open)return;
  const close=pairs[open],single=open==='$';
  if(single&&/\s/.test(src[1]))return;
  const end=src.indexOf(close,open.length);
  if(end<=open.length)return;
  const text=src.slice(open.length,end);
  if(single&&(/^\d[\d,.]*$|\s$|\n/.test(text)||/\d/.test(src[end+1])))return;
  return {type:'equation',raw:src.slice(0,end+close.length),text,display:open==='$$'||open==='\\['};
 },
 renderer({raw,text,display}){
  try{
   if(text.length>8192)throw Error();
   let denied=false;
   const html=katex.renderToString(text,{displayMode:display,throwOnError:true,strict:'error',maxExpand:500,maxSize:20,trust:()=>{denied=true;return false;}});
   if(denied)throw Error();
   return '<span class="chat-equation'+(display?' display':'')+'">'+html+'</span>';
  }catch{return raw.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');}
 }
};
