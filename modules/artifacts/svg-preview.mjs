import {load} from 'cheerio';
// Static SVG only: no scripting, CSS, external resources, animation or HTML.
const tags=new Set('svg g defs path rect circle ellipse line polyline polygon text tspan title desc linearGradient radialGradient stop clipPath marker'.split(' '));
const attributes=new Set('id viewBox xmlns width height x y x1 y1 x2 y2 cx cy r rx ry d points transform fill stroke stroke-width fill-opacity stroke-opacity opacity fill-rule stroke-linecap stroke-linejoin stroke-dasharray font-size font-family font-weight text-anchor dominant-baseline dx dy offset stop-color stop-opacity gradientUnits gradientTransform markerWidth markerHeight refX refY orient marker-start marker-mid marker-end clip-path'.split(' '));
export function svgPreview(raw){
 const $=load(raw,{xmlMode:true}),root=$('svg').first();if(!root.length)throw Error('SVG document has no svg root.');
 root.find('*').each((_,el)=>{if(!tags.has(el.name))$(el).remove();});
 root.find('*').addBack().each((_,el)=>{for(const [key,value] of Object.entries(el.attribs||{})){if(!attributes.has(key)||/[\\<>]|(?:https?:|file:|data:|javascript:|\/\/)/i.test(value)&&key!=='xmlns'||/url\(/i.test(value)&&!/^url\(#[\w.-]+\)$/.test(value))$(el).removeAttr(key);}});
 root.attr('xmlns','http://www.w3.org/2000/svg');
 return {svg:$.xml(root),text:root.find('title,desc,text').map((_,el)=>$(el).text()).get().join('\n').slice(0,48000)};
}
