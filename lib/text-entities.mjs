// Decode text only. Callers must still escape it when rendering HTML.
export function decodeEntities(text){return text.replace(/&(?:#(x[0-9a-f]+|\d+)|([a-z]+));/gi,(match,num,name)=>{
 if(num){const n=num[0].toLowerCase()==='x'?parseInt(num.slice(1),16):Number(num);return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):match;}
 return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',mdash:'—',ndash:'–',lsquo:'‘',rsquo:'’',ldquo:'“',rdquo:'”',hellip:'…'})[name.toLowerCase()]||match;
});}

// Caption endpoints can encode their XML text twice (e.g. &amp;#39;).
export function decodeCaptionText(text){return decodeEntities(decodeEntities(text));}
