import {math} from './math.js';
import {htmlFigure} from '../../dist/html-visual.js';
import {Marked} from 'marked';
import hljs from 'highlight.js/lib/common';
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const parser=new Marked({extensions:[math],gfm:true,breaks:false,async:false,renderer:{
  html:token=>escape(token.text),
  image:token=>escape(token.text),
  link(token){
    const ref=token.href.match(/^atlas:\/\/(node|artifact|thread)\/([-\w]{1,150})$/);
    if(ref)return `<button class="chat-source-badge" data-reference-type="${ref[1]}" data-reference-id="${ref[2]}">▤ ${escape(token.text)}</button>`;
    try{const u=new URL(token.href);if(['http:','https:'].includes(u.protocol)&&!u.username&&!u.password)return `<a class="chat-source-badge" href="${escape(u.href)}" target="_blank" rel="noopener noreferrer">${escape(token.text)} ↗</a>`;}catch{}
    return escape(token.text);
  },
  code(token){
    const language=(token.lang||'').split(/\s/)[0].toLowerCase(),source=token.text;
    if(language==='atlas-html'&&source.length<=40000)return htmlFigure({title:'Visual explanation',html:source,height:560,autoHeight:true}).replace('understanding-figure understanding-html-figure','chat-html-figure');
    if(language==='mermaid'&&source.length<=20000)return `<figure class="chat-diagram" data-diagram="${escape(source)}"><pre><code>${escape(source)}</code></pre><figcaption>Diagram</figcaption></figure>`;
    const rendered=language&&hljs.getLanguage(language)&&source.length<100000?hljs.highlight(source,{language,ignoreIllegals:true}).value:escape(source);
    return `<div class="chat-code"><div class="chat-code-header"><span>${escape(language||'Code')}</span><button data-copy-code type="button">Copy code</button></div><pre><code class="hljs">${rendered}</code></pre></div>`;
  }
}});
export const renderMarkdown=value=>parser.parse(String(value));
// Study shares Markdown syntax, but supplies its own source-anchored presentation.
export const lexMarkdown=(value,links={})=>{const lexer=new parser.Lexer({gfm:true});lexer.tokens.links={...links};return lexer.lex(String(value));};
export const lexInlineMarkdown=(value,links={})=>{const lexer=new parser.Lexer({gfm:true});lexer.tokens.links={...links};return lexer.inlineTokens(String(value));};
