// Ask once at the capabilities handshake. Every subsequent save is bound
// to the chosen UUID, including when the frontmost window changes.
export async function captureDestination({graphs,default_graph},choose){
 const choices=graphs.filter(g=>!g.readOnly);
 if(!choices.length)throw Error('The destination is read-only or unavailable. Unlock a graph in Atlas before saving.');
 if(graphs.length===1)return choices[0].id;
 const buttons=choices.map(g=>graphs.some(other=>other.id!==g.id&&other.name===g.name)?g.name+' · '+g.id.slice(0,8):g.name);
 const {response}=await choose({type:'question',message:'Save to which graph?',title:'Save to Atlas',
  detail:choices.length===graphs.length?'Chrome capture':'Only writable graphs are available.',
  buttons:[...buttons,'Cancel'],defaultId:Math.max(0,choices.findIndex(g=>g.id===default_graph)),cancelId:choices.length,noLink:true});
 if(!choices[response])throw Error('Capture canceled.');
 return choices[response].id;
}
