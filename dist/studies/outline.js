// Presentation only: ranges and source text remain untouched.
export function readingSections(sections, granularity = 'overview') {
  const result=[];
  for (const section of sections) {
    if(section.omitted)continue;
    const previous=result.at(-1),group=section.group||'';
    if(granularity==='overview'&&group&&previous?.group===group){
      previous.ranges.push({start:section.start,end:section.end});
      previous.end=section.end;
    }else result.push({...section,title:granularity==='overview'&&group?group:section.title,summary:granularity==='overview'&&group?section.groupSummary||'':section.summary,ranges:[{start:section.start,end:section.end}]});
  }
  return result;
}

// Shared hierarchy for navigation and reader; section indices remain stable.
export function sectionTree(sections, detailed = false) {
  const tree=[];
  sections.forEach((section,index)=>{
    const group=detailed&&section.group;
    if(!group){tree.push({index});return;}
    let parent=tree.at(-1);
    if(parent?.title!==group||!parent.children){
      parent={title:group,summary:section.groupSummary||'',id:`group-${index}`,children:[]};tree.push(parent);
    }
    parent.children.push({index});
  });
  return tree;
}

export function textMatches(text, query) {
  if(!query.trim())return [];
  const expression=new RegExp(query.trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'giu');
  return [...text.matchAll(expression)].map(match=>({start:match.index,end:match.index+match[0].length}));
}

// Use the publisher's spine. For unorganized book PDFs, split only at
// existing block boundaries so the Study snapshot and offsets stay intact.
export function bookSections(study) {
  if(study.structure.method==='epub-spine')return readingSections(study.sections);
  const result=[];
  for(let start=0;start<study.blocks.length;){
    let end=start;
    while(end+1<study.blocks.length&&study.blocks[end+1].end-study.blocks[start].start<=12000)end++;
    const page=study.source.pdfPages?.find(p=>p.end>study.blocks[start].start);
    result.push({title:page?'Page '+page.page:'Part '+(result.length+1),start,end,ranges:[{start,end}]});
    start=end+1;
  }
  return result;
}

export function bookPageAt(study,pages,offset) {
  return Math.max(0,pages.findLastIndex(p=>study.blocks[p.start].start<=offset));
}
