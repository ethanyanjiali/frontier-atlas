// Message admission and complete-turn history budgets are independent.
export const MESSAGE_MAX_CHARS=100000;
export function conversationHistory(messages,{maxMessages=Infinity,budget=240000}={}){
 const turns=[];
 for(const message of [...messages].reverse()){
  if(message.role==='tool')continue;
  const size=message.text?.length||0;
  if(turns.length&&(turns.length>=maxMessages||size>budget))break;
  turns.unshift(message);budget-=size;
 }
 return turns;
}
