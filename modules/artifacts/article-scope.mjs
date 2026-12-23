// A single story may alternate prose and full-width figures outside <article>.
// Keep the selection bounded to siblings. Feeds often have repeated linked
// headlines, independent bylines or publication dates.
export function articleScope($){
 for(const selector of ['.available-content .body.markup','.body.markup']){
  const body=$(selector).first();
  if(body.length)return body;
 }
 const first=$('article').first();
 if(!first.length)return $('main').first().length?$('main').first():$('body');
 const parent=first.parent(),parts=parent.children('article');
 if(parts.length<2||parent.closest('[role="feed"],aside').length)return first;
 const independent=parts.filter((_,el)=>$(el).find('h1,h2 a[href]:not([href^="#"]),h3 a[href]:not([href^="#"]),[rel="author"],time[datetime],[itemprop="datePublished"]').length>0);
 if(independent.toArray().some(el=>el!==first[0])||parts.slice(1).find('h1').length)return first;
 const siblings=parent.children(),start=siblings.index(first),end=siblings.index(parts.last());
 const between=siblings.slice(start,end+1);
 // Require positive evidence of continuity, not just multiple article tags.
 const figures=between.filter('figure').add(between.filter('div,section').children('figure'));
 const sections=parts.filter((_,el)=>$(el).find('p,li').length);
 const anchors=new Set($('a[href^="#"]').map((_,el)=>el.attribs.href.slice(1)).get());
 const linked=parts.filter((_,part)=>$(part).find('h2[id],h3[id]').toArray().some(el=>anchors.has(el.attribs.id)));
 if(sections.length<2||(!figures.length&&linked.length<2))return first;
 // Include a lead figure and trailing illustrations, but no sidebar or footer.
 return between.filter('article,figure').add(figures).add(first.prev('figure')).add(parts.last().next('figure'));
}

// Only add disjoint, visible, article-like siblings. Neither model output nor
// stored plans are selectors. Rebuild the same allowlist on every read.
export function inspectScope($,main,plan,inspect){
 if(!inspect&&!plan?.ids?.length)return main;
 const excluded='nav,aside,footer,form,[hidden],[inert],[role="feed"],[role="navigation"],[role="complementary"],[role="contentinfo"],[aria-hidden="true"]';
 const visual='img,video,table,canvas,svg[viewBox],iframe';
 const describe=node=>({
  tag:node[0]?.tagName,characters:node.text().trim().length,
  headings:node.find('h1,h2,h3,h4').length,
  visuals:node.find(visual).length+node.filter(visual).length,
  label:node.find('h1,h2,h3,h4,figcaption').first().text().trim().slice(0,96)
 });
 const candidates=[],nodes=[];
 let root=main.first();
 for(let level=0;level<4&&root.length&&!root.is('body')&&!root.closest(excluded).length;level++,root=root.parent()){
  for(const el of root.siblings('article,section,div,figure,table,main').toArray()){
   if(nodes.length>=48)break;
   const node=$(el);
   if(main.is(el)||main.closest(node).length||node.find(main).length||node.is(excluded)||node.find(excluded).length)continue;
   if(node.find('h1,h2 a[href]:not([href^="#"]),h3 a[href]:not([href^="#"]),[rel="author"],time[datetime],[itemprop="datePublished"]').length)continue;
   const info=describe(node);
   if(!info.visuals&&(!node.find('p,li,pre').length||(!info.headings&&info.characters<60)))continue;
   if(node.find('a').text().length>info.characters*0.6)continue;
   candidates.push({id:nodes.length,...info});nodes.push(el);
  }
 }
 const selected=new Set(plan?.ids||[]);
 let scope=main;
 nodes.forEach((node,i)=>{if(selected.has(i))scope=scope.add(node);});
 inspect?.({included:describe(main),candidates});
 return scope;
}
