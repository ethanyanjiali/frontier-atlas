// Render structured source cells; the plain text projection remains for search/LLM extraction.
export function renderArticleTable(doc,{rows,definitionList=false}){
 if(!rows?.length)return;
 const columns=Math.max(...rows.map(row=>row.reduce((sum,c)=>sum+c.colSpan,0))),wide=columns>4;
 if(wide)doc.addPage({size:'A4',layout:'landscape',margin:48});else if(doc.y>doc.page.height-180)doc.addPage();
 const width=doc.page.width-96;
 doc.table({position:{x:48,y:doc.y},maxWidth:width,columnStyles:definitionList?[{width:width*.25},{width:width*.75}]:Array.from({length:columns},()=>({width:width/columns})),defaultStyle:{font:{size:9},padding:6,border:.4,borderColor:'#bdc9c0',textColor:'#26342a'},data:rows.map((row,i)=>row.map(cell=>({text:cell.text,colSpan:cell.colSpan,rowSpan:cell.rowSpan,backgroundColor:cell.header?'#e3eadf':i%2?'#f6f8f3':'#ffffff'})))});
 if(wide)doc.addPage({size:'A4',layout:'portrait',margin:48});else{doc.x=48;doc.moveDown(1);}
}
