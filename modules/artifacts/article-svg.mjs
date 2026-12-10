// A deliberately bounded static CSS subset for saved article diagrams. No CSS
// imports, scripts, fonts, URLs, media queries or interactive states execute.
const presentation=new Set('fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin opacity color font-family font-size font-weight font-style text-anchor dominant-baseline visibility display stop-color stop-opacity clip-path mask marker-start marker-mid marker-end'.split(' '));
const inherited=new Set([...presentation].filter(key=>!['opacity','display','clip-path','mask'].includes(key)));
const local=value=>!/[\\@<>]|(?:https?:|file:|data:|\/\/)/i.test(value)&&!(/url\(/i.test(value)&&!/^url\(\s*['"]?#[\w.-]+['"]?\s*\)$/i.test(value));
const supported=selector=>selector===':root'||/^[\w.#*\s>+~-]+$/.test(selector);
const specificity=selector=>selector===':root'?[0,1,0]:[(selector.match(/#/g)||[]).length,(selector.match(/\./g)||[]).length,(selector.match(/(?:^|[\s>+~])\s*[a-zA-Z][\w-]*/g)||[]).length];
const higher=(a,b)=>!b||a.some((v,i)=>v!==b[i]&&a.slice(0,i).every((n,j)=>n===b[j])&&v>b[i]);
function declarations(body){return body.split(';').flatMap(part=>{const i=part.indexOf(':'),key=part.slice(0,i).trim(),raw=part.slice(i+1).trim(),important=/\s*!important\s*$/i.test(raw),value=raw.replace(/\s*!important\s*$/i,'');return i>0&&(presentation.has(key)||/^--[\w-]+$/.test(key))&&local(value)?[{key,value,important}]:[];});}
// Read balanced blocks, ignoring delimiters inside strings/comments. Conditional
// blocks are skipped rather than incorrectly applying mobile/dark/hover rules.
function rules(css,nesting=0){
 if(nesting>8)return [];
 const result=[];let start=0,open=-1,depth=0,quote='',comment=false;
 for(let i=0;i<css.length;i++){
  const c=css[i],next=css[i+1];
  if(comment){if(c==='*'&&next==='/'){comment=false;i++;if(!depth)start=i+1;}continue;}
  if(quote){if(c==='\\')i++;else if(c===quote)quote='';continue;}
  if(c==='\\'){i++;continue;}
  if(c==='/'&&next==='*'){comment=true;i++;continue;}
  if(c==='"'||c==="'"){quote=c;continue;}
  if(c===';'&&!depth){start=i+1;continue;}
  if(c==='{'){if(!depth)open=i;depth++;continue;}
  if(c!=='}'||!depth)continue;
  if(--depth)continue;
  const selector=css.slice(start,open).replace(/\/\*[\s\S]*?\*\//g,'').trim(),body=css.slice(open+1,i);start=i+1;
  if(/^@layer(?:\s+[\w.-]+)?$/.test(selector))result.push(...rules(body,nesting+1));
  else if(!selector.startsWith('@')&&!/[{}]/.test(body))for(const value of selector.split(',')){const s=value.trim();if(s&&supported(s))result.push({selector:s,specificity:specificity(s),declarations:declarations(body)});}
  if(result.length>=4000)break;
 }
 return result.slice(0,4000);
}
function resolve(value,variables,seen=new Set()){
 if(seen.size>32||value.length>8192)return null;
 // Nested fallbacks resolve inside-out, with a depth bound and cycle detection.
 for(let i=0;i<16&&value.includes('var(');i++){
  let changed=false;
  value=value.replace(/var\(\s*(--[\w-]+)\s*(?:,\s*([^()]*))?\)/g,(_,name,fallback)=>{
   changed=true;const raw=variables[name],resolved=raw===undefined||seen.has(name)?null:resolve(raw,variables,new Set([...seen,name]));return resolved??fallback??'';
  });
  if(!changed)return null;
 }
 return value&& !value.includes('var(')&&local(value)?value:null;
}
export function inlineArticleSvgStyles($,stylesheets=[]){
 const svgs=$('svg').toArray(),snapshots=new Map();if(!svgs.length)return snapshots;
 // Already self-contained SVGs continue through the existing SVG sanitizer,
 // which supports presentation rules beyond this page-CSS subset.
 if(!stylesheets.length&&!$('style').filter((_,el)=>!$(el).parents('svg').length).length&&!$('svg').parents('[style]').length)return snapshots;
 // Only SVG trees and their ancestors participate; page size does not multiply
 // selector/cascade work. Excessive graphics remain subject to PDF image bounds.
 const relevant=new Set();for(const svg of svgs.slice(0,80))for(const el of $(svg).parents().addBack().add($(svg).find('*')).toArray())relevant.add(el);
 if(relevant.size>12000)return snapshots;
 const external=new Map(stylesheets.map(s=>[s.href,s.css]));
 const sheets=$('style,link[rel~="stylesheet"]').map((_,el)=>el.tagName==='style'?$(el).text():external.get($(el).attr('href'))||'').get();let budget=0;
 const parsed=sheets.flatMap(sheet=>{budget+=Buffer.byteLength(sheet);return budget<=1024*1024?rules(sheet):[];}).slice(0,6000),assigned=new Map();
 parsed.forEach((rule,order)=>{
  let nodes;try{nodes=rule.selector===':root'?$('html'):$(rule.selector);}catch{return;}
  for(const el of nodes.toArray()){if(!relevant.has(el))continue;const values=assigned.get(el)||new Map();assigned.set(el,values);
   for(const declaration of rule.declarations){const rank=[Number(declaration.important),0,...rule.specificity,order],old=values.get(declaration.key);if(higher(rank,old?.rank))values.set(declaration.key,{...declaration,rank});}
  }
 });
 const computed=new Map();
 function style(el,depth=0){
  if(depth>128)return {variables:{},values:{}};
  if(computed.has(el))return computed.get(el);
  const parent=el.parent?.type==='tag'?style(el.parent,depth+1):{variables:{},values:{}},variables={...parent.variables},raw={},values={},node=$(el),chosen=assigned.get(el)||new Map();
  for(const key of presentation){if(inherited.has(key)&&parent.values[key])raw[key]=parent.values[key];if(node.attr(key)!==undefined)raw[key]=node.attr(key);}
  for(const d of declarations(node.attr('style')||'')){const rank=[Number(d.important),1,0,0,0,0];if(higher(rank,chosen.get(d.key)?.rank))chosen.set(d.key,{...d,rank});}
  for(const [key,d] of chosen){if(key.startsWith('--'))variables[key]=d.value;else raw[key]=d.value;}
  for(const [key,value] of Object.entries(raw)){const resolved=resolve(value,variables);if(resolved)values[key]=resolved;}
  if(values.color)for(const [key,value] of Object.entries(values))if(value==='currentColor')values[key]=values.color;
  const result={variables,values};computed.set(el,result);return result;
 }
 for(const svg of svgs.slice(0,80)){
  const copy=$(svg).clone(),originals=$(svg).find('*').addBack().toArray(),clones=copy.find('*').addBack().toArray();
  originals.forEach((el,i)=>{const values=style(el).values;for(const [key,value] of Object.entries(values))$(clones[i]).attr(key,value);$(clones[i]).removeAttr('style');});
  // The resolved presentation is self-contained. Retaining styles would let
  // unresolved variables override the frozen attributes during rasterization.
  copy.find('style').remove();snapshots.set(svg,$.html(copy));
 }
 return snapshots;
}

export async function articleStylesheets(html,base,{capture,readBytes}){
 const {load}=await import('cheerio'),$=load(html),urls=[],links=[],seen=new Set();let origin;
 try{origin=new URL(base).origin;}catch{return {stylesheets:[],missing:0};}
 if(!$('svg').length)return {stylesheets:[],missing:0};
 for(const el of $('link[rel~="stylesheet"]').toArray()){
  const node=$(el);if(node.attr('disabled')!==undefined||!['','all','screen'].includes((node.attr('media')||'').trim()))continue;
  try{const href=node.attr('href');if(!href)continue;const url=new URL(href,base);if(!['https:','http:'].includes(url.protocol)||url.origin!==origin||url.username||url.password)continue;links.push({href,url:url.href});if(seen.has(url.href))continue;seen.add(url.href);urls.push(url.href);}catch{}
 }
 const stylesheets=[],fetched=new Map();let total=0,missing=Math.max(0,urls.length-8);
 for(const url of urls.slice(0,8))try{
  const response=await capture(url);if(!/^text\/css(?:;|$)/i.test(response.mimeType||'')){response.stream.destroy?.();throw Error('Not CSS');}
  const bytes=await readBytes(response.stream,Math.min(512*1024,1024*1024-total));total+=bytes.length;fetched.set(url,bytes.toString('utf8'));
 }catch{missing++;}
 for(const {href,url} of links)if(fetched.has(url))stylesheets.push({href,css:fetched.get(url)});
 return {stylesheets,missing};
}
