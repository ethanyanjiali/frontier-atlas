// Built into the local editor bundle. No HTML or editor-specific JSON is stored.
import {EditorState} from 'prosemirror-state';
import {EditorView} from 'prosemirror-view';
import {Fragment,Slice} from 'prosemirror-model';
import {schema,defaultMarkdownParser as parser,defaultMarkdownSerializer as serializer} from 'prosemirror-markdown';
import {history,undo,redo} from 'prosemirror-history';
import {baseKeymap,chainCommands,lift,setBlockType,toggleMark,wrapIn} from 'prosemirror-commands';
import {liftListItem,sinkListItem,splitListItem,wrapInList} from 'prosemirror-schema-list';
import {keymap} from 'prosemirror-keymap';
import {inputRules,wrappingInputRule,textblockTypeInputRule,undoInputRule} from 'prosemirror-inputrules';

const {nodes,marks}=schema;
function address(value){
 try{const url=new URL(value);if(['http:','https:'].includes(url.protocol)&&!url.username&&!url.password)return url.href;}catch{}
}
// Only render text and web links. Strip external images, unsafe links and
// language directives from clipboard fragments and documents before display.
function clean(fragment){
 const out=[];
 fragment.forEach(node=>{
  if(node.type===nodes.image){if(node.attrs.alt)out.push(schema.text(node.attrs.alt));return;}
  if(node.type===nodes.code_block)node=nodes.code_block.create(null,node.content);
  if(node.isInline)node=node.mark(node.marks.filter(m=>m.type!==marks.link||address(m.attrs.href)));
  out.push(node.isLeaf?node:node.copy(clean(node.content)));
 });
 return Fragment.fromArray(out);
}
function inside(state,type){
 const pos=state.selection.$from;
 for(let i=pos.depth;i>0;i--)if(pos.node(i).type===type)return pos.node(i);
}
function active(state,mark){
 const {from,to,empty,$from}=state.selection;
 return empty?mark.isInSet(state.storedMarks||$from.marks()):state.doc.rangeHasMark(from,to,mark);
}
function list(type){
 return (state,dispatch)=>{
  if(inside(state,type))return liftListItem(nodes.list_item)(state,dispatch);
  const other=type===nodes.bullet_list?nodes.ordered_list:nodes.bullet_list;
  const pos=state.selection.$from;
  for(let d=pos.depth;d>0;d--)if(pos.node(d).type===other){
   dispatch(state.tr.setNodeMarkup(pos.before(d),type,{tight:true}));return true;
  }
  return wrapInList(type,{tight:true})(state,dispatch);
 };
}

export function mountEditor(root,{markdown,onChange,save}){
 const $=s=>root.querySelector(s),bar=$('[data-tools]'),picker=$('[data-block]'),link=$('[data-link-form]'),url=link.querySelector('input');
 const parsed=parser.parse(markdown),initial=parsed.copy(clean(parsed.content));
 const buttons=[],commands={bold:toggleMark(marks.strong),italic:toggleMark(marks.em),code:toggleMark(marks.code),
  bullet:list(nodes.bullet_list),number:list(nodes.ordered_list),undo,redo,
  quote:(state,dispatch)=>(inside(state,nodes.blockquote)?lift:wrapIn(nodes.blockquote))(state,dispatch),
  link:state=>{
   if(active(state,marks.link))return toggleMark(marks.link)(state,view.dispatch);
   link.hidden=false;url.value='';url.focus();return true;
  }
 };
 function run(command){
  link.hidden=true;view.focus();command(view.state,view.dispatch,view);
 }
 function toggle(name,label,icon,check){
  const button=document.createElement('button');
  button.type='button';button.title=label;button.ariaLabel=label;button.dataset.format=name;
  button.innerHTML=icon.startsWith('M')?'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+icon+'"/></svg>':icon;
  button.onmousedown=e=>e.preventDefault();
  button.onclick=()=>run(commands[name]);bar.append(button);buttons.push({button,check,name});
 }
 const split=()=>bar.append(document.createElement('i'));
 split();
 toggle('bold','Bold (⌘B)','<b>B</b>',s=>active(s,marks.strong));
 toggle('italic','Italic (⌘I)','<em>I</em>',s=>active(s,marks.em));
 toggle('code','Inline code','M8 6 2 12l6 6m8-12 6 6-6 6m-3-14-2 16',s=>inside(s,nodes.code_block)||active(s,marks.code));
 toggle('link','Add or remove link (⌘K)','M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',s=>active(s,marks.link));
 split();
 toggle('bullet','Bulleted list','M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5',s=>inside(s,nodes.bullet_list));
 toggle('number','Numbered list','M9 7h12M9 17h12M2 5l2-1v6M2 15a2 2 0 1 1 3 2l-3 3h4',s=>inside(s,nodes.ordered_list));
 toggle('quote','Quote','M4 13h6V6H4v7c0 3 1 4 3 5m7-5h6V6h-6v7c0 3 1 4 3 5',s=>inside(s,nodes.blockquote));
 split();toggle('undo','Undo (⌘Z)','M9 5 3 11l6 6M4 11h10a6 6 0 0 1 6 6');
 toggle('redo','Redo (⇧⌘Z)','M15 5l6 6-6 6m5-6H10a6 6 0 0 0-6 6');
 const keys={'Mod-b':commands.bold,'Mod-i':commands.italic,'Mod-k':commands.link,'Mod-z':undo,'Shift-Mod-z':redo,'Mod-y':redo,
  'Mod-s':()=>{save();return true;},'Enter':splitListItem(nodes.list_item),'Tab':sinkListItem(nodes.list_item),'Shift-Tab':liftListItem(nodes.list_item),
  'Shift-Enter':(s,d)=>{d(s.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView());return true;},
  'Backspace':chainCommands(undoInputRule,baseKeymap.Backspace)};
 const rules=inputRules({rules:[
  textblockTypeInputRule(/^(#{1,3})\s$/,nodes.heading,m=>({level:m[1].length})),
  wrappingInputRule(/^\s*[-*+]\s$/,nodes.bullet_list,{tight:true}),
  wrappingInputRule(/^\s*1\.\s$/,nodes.ordered_list,{tight:true}),
  wrappingInputRule(/^\s*>\s$/,nodes.blockquote)
 ]});
 const view=new EditorView($('[data-page]'),{
  state:EditorState.create({doc:initial,plugins:[history(),rules,keymap(keys),keymap(baseKeymap)]}),
  attributes:{role:'textbox','aria-label':'Artifact text','aria-multiline':'true',spellcheck:'true'},
  transformPasted:slice=>new Slice(clean(slice.content),slice.openStart,slice.openEnd),
  dispatchTransaction(tr){this.updateState(this.state.apply(tr));refresh(tr.docChanged);}
 });
 function refresh(changed){
  const state=view.state;
  picker.value=String(inside(state,nodes.heading)?.attrs.level||0);
  for(const {button,check,name} of buttons){
   if(check)button.setAttribute('aria-pressed',String(!!check(state)));
   else button.disabled=!commands[name](state);
  }
  if(changed){
   const empty=!state.doc.textContent.trim();
   view.dom.classList.toggle('is-empty',empty&&state.doc.childCount===1&&state.doc.firstChild.type===nodes.paragraph);
   onChange(empty,!state.doc.eq(initial));
  }
 }
 picker.onchange=()=>run(+picker.value?setBlockType(nodes.heading,{level:+picker.value}):setBlockType(nodes.paragraph));
 url.oninput=()=>url.setCustomValidity('');
 link.onsubmit=e=>{
  e.preventDefault();
  const href=address(url.value.trim());
  if(!href){url.setCustomValidity('Enter a full http or https address without credentials.');url.reportValidity();return;}
  const {from,to,empty}=view.state.selection,tr=view.state.tr;
  if(empty)tr.replaceSelectionWith(schema.text(href,[marks.link.create({href})]),false);
  else tr.addMark(from,to,marks.link.create({href}));
  view.dispatch(tr.removeStoredMark(marks.link));link.hidden=true;view.focus();
 };
 link.querySelector('button[type=button]').onclick=()=>{link.hidden=true;view.focus();};
 refresh(true);
 return {focus:()=>view.focus(),destroy:()=>view.destroy(),text:()=>serializer.serialize(view.state.doc),firstLine:()=>view.state.doc.textBetween(0,view.state.doc.content.size,'\n').trim().split('\n')[0].slice(0,120)};
}
