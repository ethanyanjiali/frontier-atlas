// One-pixel grid rows let natural-height tiles pack without shared row height.
export function tileRowSpan(height, gap=16){return Math.max(1,Math.ceil(height+gap));}
export function observeTileLayout(grid){
 const pending=new Set();let frame=0;
 const observer=new ResizeObserver(entries=>{
  for(const {target} of entries)pending.add(target);
  if(!frame)frame=requestAnimationFrame(()=>{
   frame=0;
   for(const tile of pending){
    const span=String(tileRowSpan(tile.getBoundingClientRect().height));
    if(tile.dataset.rowSpan!==span){tile.dataset.rowSpan=span;tile.style.gridRowEnd='span '+span;}
   }
   pending.clear();
  });
 });
 for(const tile of grid.children)observer.observe(tile);
 return ()=>{observer.disconnect();cancelAnimationFrame(frame);pending.clear();};
}
