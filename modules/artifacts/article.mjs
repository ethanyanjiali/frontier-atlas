import {captureCoverage} from './page-structure.mjs';
import {savedCharts} from './charts.mjs';
import {load} from 'cheerio';
import {inlineArticleSvgStyles} from './article-svg.mjs';
function proseText(node){const copy=node.clone();copy.find('br').replaceWith('\u2028');return copy.text().replace(/\u2060/g,'').replace(/[ \t\r\n\f]+/g,' ').replace(/ *\u2028 */g,'\n').trim();}
// Parse only saved markup. No JavaScript, CSS, network or publisher embeds execute.
export function articleContent(html,{stylesheets=[]}={}){
 const $=load(html),svgSnapshots=inlineArticleSvgStyles($,stylesheets),charts=savedCharts($);for(const [id] of charts){$('[id]').filter((_,el)=>$(el).attr('id')===id).attr('data-atlas-chart',id);} $('.headerlink').remove();const title=$('meta[property="og:title"]').attr('content')||$('h1').first().text()||$('title').text();
 const author=$('meta[name="author"]').attr('content')||$('meta[name="citation_author"]').map((_,e)=>$(e).attr('content')).get().join(', ')||$('.byline-names').first().text();
 const published=$('meta[property="article:published_time"]').attr('content')||$('[data-article-hero-copy-region="meta"] p').first().text().trim()||$('time[datetime]').first().attr('datetime')||'';
 // Keep article images wrapped in lightbox buttons, without retaining controls.
 $('button').has('img').each((_,el)=>$(el).replaceWith($(el).find('img')));
 $('script,noscript,template,nav,footer,form,button,.sr-only,[aria-hidden="true"]').remove();$('style').filter((_,el)=>!$(el).parents('svg').length).remove();
 const main=$('.available-content .body.markup').first().length?$('.available-content .body.markup').first():$('.body.markup').first().length?$('.body.markup').first():$('article').first().length?$('article').first():$('main').first().length?$('main').first():$('body');
 let recommendations=false;const blocks=[];main.find('h1,h2,h3,h4,p,li,pre,figcaption,figure[data-interactive-app] iframe,img,svg,canvas,table,dl,div,dt,dd,[data-atlas-chart]').each((_,el)=>{const n=$(el),tag=el.tagName;if(/^h[1-4]$/.test(tag)&&/^(?:keep reading|latest articles)$/i.test(n.text().trim()))recommendations=true;if(recommendations)return;if(n.parents('table,svg,pre,dl').length)return;if(tag==='div'&&(n.find('div,p,li,pre,h1,h2,h3,h4,figure,figcaption,img,svg,canvas,table,dl,dt,dd,section,article,[data-atlas-chart]').length||n.parents('p,li,figcaption,dt,dd').length))return;if(['p','li'].includes(tag)&&n.find('p,li').length)return;
  if(n.attr('data-atlas-chart')){const chart=charts.get(n.attr('data-atlas-chart'));blocks.push({type:'image',src:'chart:'+n.attr('data-atlas-chart'),chart,alt:chart.spec.description||'Chart'});return;}
  if(tag==='iframe'){
   const height=Number(n.attr('style')?.match(/--app-height:\s*(\d+)px/)?.[1])||600;
   blocks.push({type:'image',frame:true,src:n.attr('src')||'',height:Math.min(1600,Math.max(200,height)),alt:n.attr('title')||'Interactive figure'});return;
  }
  if(tag==='img'){
   const src=n.attr('data-src')||n.attr('src'),full=n.closest('figure').closest('a[href]').attr('href');
   if(src)blocks.push({type:'image',src,alt:n.attr('alt')||'',...(full?{full}: {})});return;
  }
  if(tag==='svg'){if(Number(n.attr('width'))>0&&Number(n.attr('width'))<=24&&Number(n.attr('height'))>0&&Number(n.attr('height'))<=24)return;blocks.push({type:'image',src:'inline-svg:'+blocks.length,svg:svgSnapshots.get(el)||$.html(el),alt:n.attr('aria-label')||n.find('title').first().text()||'Diagram'});return;}
  if(tag==='canvas'){blocks.push({type:'unsupported',text:'Embedded vector or interactive chart is not captured in this reading PDF.'});return;}
  if(tag==='dl'){
   const rows=[];let terms=[],values=[];
   const flush=()=>{if(terms.length||values.length)rows.push([{text:terms.join(' / '),header:true,colSpan:1,rowSpan:1},{text:values.join('\n'),header:false,colSpan:1,rowSpan:1}]);terms=[];values=[];};
   n.find('dt,dd').filter((_,cell)=>$(cell).closest('dl')[0]===el).each((_,cell)=>{const text=proseText($(cell));if(cell.tagName==='dt'){if(values.length)flush();terms.push(text);}else values.push(text);});flush();
   if(rows.length)blocks.push({type:'table',definitionList:true,rows,text:rows.map(row=>row[0].text+': '+row[1].text).join('\n')});return;
  }
  if(tag==='table'){
   const cellText=cell=>proseText($(cell));
   const rows=n.find('tr').filter((_,tr)=>$(tr).closest('table')[0]===el).map((_,tr)=>[$(tr).children('th,td').map((_,cell)=>({text:cellText(cell),header:cell.tagName==='th',colSpan:Math.max(1,Math.min(32,Number($(cell).attr('colspan'))||1)),rowSpan:Math.max(1,Math.min(100,Number($(cell).attr('rowspan'))||1))})).get()]).get();
   blocks.push({type:'table',rows,text:rows.map(row=>row.map(c=>c.text).join(' | ')).join('\n')});return;
  }
  const text=tag==='pre'?n.text().replace(/\u2060/g,'').replace(/\r\n/g,'\n').trimEnd():proseText(n);
  const card=/^h[2-4]$/.test(tag)&&n.parent().is('a[href]')&&n.prev().is('p')&&n.next().is('p')?n.parent():null;
  if(text)blocks.push({...(card?{href:card.attr('href'),card:{label:proseText(n.prev()),description:proseText(n.next())}}:{}),...(n.attr('id')?.startsWith('atlas-page-')?{destination:n.attr('id')}:{ }),...(n.children('a').length===1&&n.children('a').text()===n.text()?{href:n.children('a').attr('href')}:{ }),type:/^h/.test(tag)?'heading':tag==='figcaption'?'caption':tag==='li'?'list':tag==='pre'?'code':'text',text});
 });
 if(!blocks.length&&main.text().trim())blocks.push({type:'text',text:main.text().trim()});
 return {...captureCoverage(html),title:title.trim(),author:author?.trim()||'',published,blocks,text:[title,author,published,...blocks.filter(b=>b.text).map(b=>b.text)].filter(Boolean).join('\n\n')};
}
export function arxivPdfUrl(input){try{const u=new URL(input);if(!['arxiv.org','www.arxiv.org','export.arxiv.org'].includes(u.hostname)||u.username||u.password||!['http:','https:'].includes(u.protocol))return null;const m=u.pathname.match(/^\/(?:abs|html|pdf)\/((?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(?:v\d+)?)(?:\.pdf)?\/?$/i);return m?'https://arxiv.org/pdf/'+m[1]:null;}catch{return null;}}
