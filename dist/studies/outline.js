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
