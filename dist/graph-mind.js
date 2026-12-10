import {codebaseBadge} from './graph-codebase-link.js';
// Restored pre-tile Graph presentation. Persisted coordinates are read, not replaced by lanes.
import {createLayout,visibleNodes,detailLevel,screenSize} from './graph-view.js';
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function createMind(input){
 const layout=createLayout(input);
 for(const n of layout.nodes){Object.assign(n,screenSize(n));n.kids=layout.nodes.filter(c=>c.parent===n.id).map(c=>c.id);n.showScale=0;}
 return layout;
}
export function mindView(layout,scale,overviewScale=1,detail=1){return visibleNodes(layout,scale,detailLevel(scale*detail,overviewScale,layout.maxDepth));}
export function mindEdges(visible,scale,selected){
 const index=new Map(visible.map(n=>[n.id,n]));return visible.filter(n=>index.has(n.parent)).map(n=>{
 const p=index.get(n.parent),mid=(p.x+n.x)/2;return `<path class="edge ${selected===n.id||selected===p.id?'active':''}" vector-effect="non-scaling-stroke" d="M${p.x},${p.y} C${mid},${p.y} ${mid},${n.y} ${n.x},${n.y}"/>`;
 }).join('');
}
export function graphNodeMarkup(n,{scale,selected,target,moving,color,codebase=false}){

    const root=!n.parent,branch=n.depth===1,w=n.width/scale,h=n.height/scale;
    const titleY=-n.height/2+26;
    const titleLimit=Math.max(1,Math.floor((n.width-(root?44:64))/9.5));
    const lines=codebase?n.lines.map(line=>line.length>titleLimit?line.slice(0,titleLimit-1)+'…':line):n.lines;
    return `<g class="node ${root?'root':''} ${branch?'branch':''} ${selected===n.id?'selected':''} ${moving?'drag-preview':''} ${target?'drop-target':''}" data-id="${escape(n.id)}" transform="translate(${n.x},${n.y})" style="--color:${color}" tabindex="0" role="button" aria-label="${escape(n.title)}${n.hiddenCount?`, ${n.hiddenCount} grouped subtopics`:''}" aria-pressed="${selected===n.id}">
      <rect x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" rx="${10/scale}" vector-effect="non-scaling-stroke"/>
      ${root?'':`<circle class="dot" cx="${(-n.width/2+16)/scale}" cy="${(titleY-6)/scale}" r="${4/scale}"/>`}
      <title>${escape(n.title)}</title>
      ${lines.map((line,i)=>`<text text-anchor="middle" x="${((root?0:5)-(codebase?12:0))/scale}" y="${(titleY+i*23)/scale}" style="font-size:${18/scale}px">${escape(line)}</text>`).join('')}
      ${codebase?codebaseBadge(n.width,n.height,scale):''}
      ${n.hiddenCount?`<g class="cluster" data-expand="${escape(n.id)}" tabindex="0" role="button" aria-label="Zoom into ${escape(n.title)}, ${n.hiddenCount} grouped subtopics"><rect x="${(-n.width/2+10)/scale}" y="${(n.height/2-27)/scale}" width="${(n.width-20)/scale}" height="${21/scale}" rx="${4/scale}"/><text text-anchor="middle" x="0" y="${(n.height/2-12)/scale}" style="font-size:${12/scale}px">${n.hiddenCount} subtopics ＋</text></g>`:''}
    </g>`;

}
