// Decode the persisted Atlas figure contract without changing the saved document.
export function savedFigure(source) {
 const value=JSON.parse(source);
 if(value.format!=='html'||typeof value.html!=='string'||value.html.length>40000) throw Error('Unsupported saved diagram');
 return {html:value.html,title:typeof value.title==='string'?value.title:'Diagram',height:Math.max(240,Math.min(1200,Number(value.height)||500))};
}

// Older saved replies also contain unlabeled or xml-labeled HTML/SVG fences.
// Leave ordinary code and deliberately inert saved source views untouched.
export function figureForCode(source, language = '') {
 const lang=language.toLowerCase().split(/\s+/)[0];
 if(lang==='html-source') return null;
 if(lang==='atlas-diagram') return savedFigure(source);
 const markup=/^\s*(?:<\?xml[^>]*>\s*)?(?:<!doctype\s+html\b|<(?:svg|html|style|section|div|figure|article)\b)/i.test(source);
 if(!['atlas-html','html','svg','xml',''].includes(lang)||!markup) return null;
 if(source.length>100000) throw Error('Diagram too large');
 return {html:source,title:'Diagram',height:500};
}
