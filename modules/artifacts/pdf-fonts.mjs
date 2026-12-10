// Type 3 fonts can report NaN for both metrics. Nullish coalescing alone lets
// that poison every text coordinate, even though the glyphs and text are valid.
export function pdfTextAscent({ascent,descent}={}){
 return Number.isFinite(ascent)?ascent:Number.isFinite(descent)?1+descent:.8;
}
// Known local faces preserve glyph advances; never inject arbitrary PDF font names into CSS.
export function pdfTextFont(name='',fallback='sans-serif'){
 const clean=name.replace(/^[A-Z]{6}\+/,'');
 const family=/Georgia/i.test(clean)?'Georgia':/Times/i.test(clean)?'"Times New Roman"':/Arial/i.test(clean)?'Arial':/Helvetica/i.test(clean)?'Helvetica':/Courier/i.test(clean)?'"Courier New"':/Verdana/i.test(clean)?'Verdana':/Tahoma/i.test(clean)?'Tahoma':/Trebuchet/i.test(clean)?'"Trebuchet MS"':null;
 const generic=['serif','sans-serif','monospace'].includes(fallback)?fallback:'sans-serif';
 return {fontFamily:family?`${family}, ${generic}`:generic,fontWeight:/Bold|Black|Heavy/i.test(clean)?'700':'400',fontStyle:/Italic|Oblique/i.test(clean)?'italic':'normal'};
}
