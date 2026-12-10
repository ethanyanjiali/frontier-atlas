// Native messaging and local socket framing. No credentials or feature stores.
export const HOST='local.atlas.capture';
export const MAX_MESSAGE=46*1024*1024;
export function frame(value){const body=Buffer.from(JSON.stringify(value)),header=Buffer.alloc(4);if(body.length>MAX_MESSAGE)throw Error('Capture exceeds message limit.');header.writeUInt32LE(body.length);return Buffer.concat([header,body]);}
export function reader(onMessage,onError){let buffer=Buffer.alloc(0),ended=false;return chunk=>{if(ended)return;try{buffer=Buffer.concat([buffer,chunk]);if(buffer.length>MAX_MESSAGE+4)throw Error('Capture exceeds message limit.');if(buffer.length>=4){const length=buffer.readUInt32LE(0);if(length<2||length>MAX_MESSAGE)throw Error('Invalid capture message size.');if(buffer.length>=length+4){ended=true;onMessage(JSON.parse(buffer.subarray(4,length+4).toString('utf8')));}}}catch(e){ended=true;onError(e);}};}
export function validateCapture(message){
 if(message?.version!==2)throw Error('Update Save to Atlas and Atlas: capture protocol v2 is required.');
 if(!['capabilities','import-url','upload','custom-capture'].includes(message.action))throw Error('Unsupported capture action.');
 if(message.action!=='capabilities'&&!/^[0-9a-f-]{36}$/.test(message.graphId||''))throw Error('Invalid destination graph.');
 if(message.action==='import-url'){const url=new URL(message.url);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('Invalid source URL.');}
 if(message.action==='custom-capture'){if(typeof message.title!=='string'||message.title.length>300||typeof message.text!=='string'||Buffer.byteLength(message.text)>1024*1024||!Array.isArray(message.files)||message.files.length>8||Buffer.byteLength(JSON.stringify(message))>MAX_MESSAGE)throw Error('Invalid custom capture payload.');const url=new URL(message.url);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('Invalid source URL.');}
 if(message.action==='upload'){
  if(typeof message.data!=='string'||message.data.length>44739244||!/^[A-Za-z0-9+/]*={0,2}$/.test(message.data))throw Error('Invalid PDF payload.');
  const pdf=Buffer.from(message.data,'base64');if(pdf.length>32*1024*1024||pdf.subarray(0,5).toString()!=='%PDF-')throw Error('Invalid PDF payload.');
  if(!['chrome-print','chrome-pdf'].includes(message.metadata?.capture?.method))throw Error('Invalid capture metadata.');
 }
 return message;
}
