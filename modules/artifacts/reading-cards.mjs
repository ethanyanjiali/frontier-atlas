// Keep a simple linked card's heading, category and description together.
// Prose extraction still uses the individual blocks in source order.
export function renderCardGrid(doc,blocks,start,width,resolveLink){
 const cards=[];
 for(let i=start;i+2<blocks.length&&i+2<1800;i+=3){
  const [label,title,description]=blocks.slice(i,i+3);
  if(!title.card||label.type!=='text'||description.type!=='text'||label.text!==title.card.label||description.text!==title.card.description)break;
  cards.push({label:label.text,title:title.text,description:description.text,href:title.href});
 }
 if(cards.length<2)return 0;
 const cols=cards.length===2?2:3,gap=10,w=(width-gap*(cols-1))/cols;
 const fields=[['label',9,'#516373'],['title',13,'#21538b'],['description',10,'#253341']];
 const options={width:w-20,lineGap:2};
 const heights=cards.map(card=>fields.reduce((h,[key,size])=>h+doc.fontSize(size).heightOfString(card[key],options)+5,20));
 if(Math.max(...heights)>doc.page.height-108)return 0;
 for(let i=0;i<cards.length;i+=cols){
  const h=Math.max(...heights.slice(i,i+cols));
  if(doc.y+h>doc.page.height-48)doc.addPage();
  const y=doc.y;
  cards.slice(i,i+cols).forEach((card,column)=>{
   const x=48+column*(w+gap);
   doc.save().roundedRect(x,y,w,h,7).lineWidth(.7).stroke('#d1dbe2').restore();
   let top=y+10;
   for(const [key,size,color] of fields){
    doc.fontSize(size).fillColor(color).text(card[key],x+10,top,options);
    top=doc.y+5;
   }
   const {link}=resolveLink(card.href);if(link)doc.link(x,y,w,h,link);
  });
  doc.x=48;doc.y=y+h+gap;
 }
 return cards.length*3;
}
