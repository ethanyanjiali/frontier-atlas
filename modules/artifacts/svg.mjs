import {load} from 'cheerio';
const tags=new Set('svg g defs style title desc path rect circle ellipse line polyline polygon text tspan textPath use symbol clipPath mask linearGradient radialGradient stop pattern marker'.toLowerCase().split(' '));
const attributes=new Set('id class xmlns viewbox width height x y x1 x2 y1 y2 cx cy r rx ry d points transform preserveaspectratio fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin opacity color font-family font-size font-weight font-style text-anchor dominant-baseline dx dy rotate offset stop-color stop-opacity gradientunits gradienttransform spreadmethod patternunits patterncontentunits patterntransform markerwidth markerheight refx refy orient markerunits clip-path clip-rule mask marker-start marker-mid marker-end'.split(' '));
const properties=new Set('fill fill-opacity fill-rule stroke stroke-width stroke-opacity stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin opacity color font font-family font-size font-weight font-style text-anchor dominant-baseline visibility display stop-color stop-opacity clip-path mask marker-start marker-mid marker-end'.split(' '));
function localValue(value){return !/[\\@<>]|(?:https?:|file:|data:|\/\/)/i.test(value)&&!(/url\(/i.test(value)&&!/^url\(\s*['"]?#[\w.-]+['"]?\s*\)$/i.test(value));}
function declarations(text){return text.split(';').map(part=>{const colon=part.indexOf(':'),key=part.slice(0,colon).trim().toLowerCase(),value=part.slice(colon+1).trim();return colon>0&&properties.has(key)&&localValue(value)?key+':'+value:'';}).filter(Boolean).join(';');}
// Static vectors only: no scripts, foreign HTML, external resources or CSS imports.
export function safeSvg(input){
 if(Buffer.byteLength(input)>1024*1024)throw Error('SVG exceeds 1 MB.');
 const $=load(input,{xmlMode:true}),root=$('svg').first();if(!root.length)throw Error('Invalid SVG.');
 for(const el of root.find('*').addBack().toArray()){
  const node=$(el),tag=el.tagName.toLowerCase();if(!tags.has(tag)){node.remove();continue;}
  for(const [key,value] of Object.entries(el.attribs||{})){
   if(key==='style'){node.attr(key,declarations(value));continue;}
   if(key==='href'||key==='xlink:href'){if(!/^#[\w.-]+$/.test(value))node.removeAttr(key);continue;}
   if(!attributes.has(key.toLowerCase())||!localValue(value))node.removeAttr(key);
  }
  if(tag==='style'){const rules=[];for(const match of node.text().matchAll(/([^{}]+)\{([^{}]*)\}/g)){if(/^[\w.#\s,:>+*\[\]="'-]+$/.test(match[1]))rules.push(match[1]+'{'+declarations(match[2])+'}');}node.text(rules.join('\n'));}
 }
 root.attr('xmlns','http://www.w3.org/2000/svg');if(!root.attr('font-family'))root.attr('font-family','sans-serif');
 const box=(root.attr('viewBox')||'').trim().split(/[ ,]+/).map(Number);if(box.length===4&&box.every(Number.isFinite)&&box[2]>0&&box[3]>0){root.attr('width',String(Math.min(2200,box[2])));root.attr('height',String(Math.min(2200,box[2])*box[3]/box[2]));}
 return Buffer.from($.xml(root));
}
