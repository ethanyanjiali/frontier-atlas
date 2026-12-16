// Keep the Messages API stop protocol shared by restricted generation and research.
export async function completeClaudeMessage(send,body,{allowPause=false}={}){
 let messages=body.messages;
 const content=[];
 for(let attempt=0;attempt<4;attempt++){
  const response=await send({...body,messages});
  const blocks=Array.isArray(response.content)?response.content:[];
  if(response.stop_reason==='refusal')throw Object.assign(Error('Claude declined this request.'),{code:'provider-refusal'});
  if(response.stop_reason==='max_tokens')throw Object.assign(Error('Claude reached the output limit before finishing.'),{code:'output-limit'});
  if(response.stop_reason==='pause_turn'){
   if(!allowPause||!blocks.length)break;
   content.push(...blocks);
   // The server resumes its own search from the exact returned blocks.
   messages=[...messages,{role:'assistant',content:blocks}];
   continue;
  }
  const text=blocks.filter(block=>block.type==='text').map(block=>block.text).join('');
  if(!text.trim()&&response.stop_reason==='end_turn'&&attempt===0){
   const [user]=messages;
   messages=[{...user,content:[...user.content,{type:'text',text:'Return the requested final answer in this turn.'}]}];
   continue;
  }
  return {...response,content:[...content,...blocks]};
 }
 throw Object.assign(Error('Claude did not finish its research after continuation.'),{code:'provider-incomplete'});
}
