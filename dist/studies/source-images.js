const localImage=/^\/api\/artifacts\/[0-9a-f-]{36}\/attachment\/[0-9a-f-]{36}$/;
export function readingImages(source,layout){
 const seen=new Set();return (source.images||[]).filter(i=>(localImage.test(i.url)||/^\/api\/studies\/[0-9a-f-]{36}\/figure\/(original|[0-9a-f-]{36})\/[a-f0-9]{64}\/\d{1,4}$/.test(i.url))&&!seen.has(i.url)&&seen.add(i.url)).map(image=>{
  const placed=(layout?.placements||[]).find(p=>p.url===image.url),authored=Number.isInteger(image.at),at=authored?image.at:placed?.at;
  return {...image,...(Number.isInteger(at)&&at>=0&&at<=source.text.length&&(at===0||at===source.text.length||source.text[at-1]==='\n')?{at,method:authored?'source':placed?.method||'source'}:{at:undefined})};
 });
}
// Images split rendered text only; source offsets and highlight anchors stay intact.
export function passageImages(block,images,bookLength){
 const placements=images.filter(i=>i.placement!=='cover'&&i.at!==undefined&&(bookLength!==undefined?i.at>=block.start&&(i.at<block.end||i.at===block.end&&block.end===bookLength):i.at>block.start&&i.at<=block.end||i.at===0&&block.start===0)).sort((a,b)=>a.at-b.at),parts=[];let start=block.start;
 if(block.table||block.markdown)return [block,...placements.map(image=>({image}))];
 for(const image of placements){if(image.at>start)parts.push({...block,start,end:image.at,text:block.text.slice(start-block.start,image.at-block.start)});parts.push({image});start=image.at;}
 if(start<block.end)parts.push({...block,start,text:block.text.slice(start-block.start)});return parts;
}
