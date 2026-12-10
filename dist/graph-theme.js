const hues=[143,268,36,204,349,55,177,309];
export function mapTheme(n,layout){
 if(!n.parent)return {fill:'var(--ui-terrain-root)',border:'var(--ui-terrain-root-border)',lightness:82};
 let branch=n;while(branch.parent&&layout.index.get(branch.parent)?.parent)branch=layout.index.get(branch.parent);
 const roots=layout.nodes.filter(x=>x.depth===1),siblings=layout.index.get(n.parent)?.kids||[],slot=siblings.indexOf(n.id);
 const variation=n.depth>1?(slot%3-1)*1.5:0,hue=hues[Math.max(0,roots.findIndex(x=>x.id===branch.id))%hues.length];
 // Keep a branch's hue stable; depth is encoded primarily by lightness.
 const shades=[93,76,59,44,32,24,18];
 const lightness=Math.max(12,(shades[n.depth-1]??Math.max(12,18-(n.depth-7)*2))+variation);
 return {fill:`hsl(${hue} var(--ui-terrain-saturation) calc(var(--ui-terrain-base) + ${lightness} * var(--ui-terrain-factor)))`,border:`hsl(${hue} 38% calc(var(--ui-terrain-border-base) + ${Math.max(30,lightness-30)} * var(--ui-terrain-border-factor)))`,lightness};
}
export function mapColor(n,layout){return mapTheme(n,layout).border;}

export function relatedNodeIds(layout,selected){
 if(!layout.index.has(selected))return null;
 const related=new Set();for(let n=layout.index.get(selected);n;n=layout.index.get(n.parent))related.add(n.id);
 for(const n of layout.nodes){let p=n;while(p){if(p.id===selected){related.add(n.id);break;}p=layout.index.get(p.parent);}}
 return related;
}
