// One application lifetime: cancellation never changes provider or authentication.
export function jobCancellation(){
 const controller=new AbortController();
 return {cancel:()=>controller.abort(Error('Atlas is shutting down. Saved work was kept; unfinished work was interrupted.')),
 wrap(client){return {...client,async generateText(request){const signal=request.signal?AbortSignal.any([request.signal,controller.signal]):controller.signal;signal.throwIfAborted();let rejectAbort;const aborted=new Promise((_,reject)=>{rejectAbort=()=>reject(signal.reason);signal.addEventListener('abort',rejectAbort,{once:true});});try{return await Promise.race([client.generateText({...request,signal}),aborted]);}finally{signal.removeEventListener('abort',rejectAbort);}}};}};
}
