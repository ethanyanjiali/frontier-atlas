export class HttpError extends Error {
  constructor(message,status=400){super(message);this.status=status;}
}
export function sendJson(res,status,value){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(value));
}
export async function readJson(req,limit=1024*1024){
  const chunks=[];let size=0;
  for await(const chunk of req){const bytes=Buffer.from(chunk);size+=bytes.length;if(size>limit)throw new HttpError('Request is too large.',413);chunks.push(bytes);}
  try{const value=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');if(!value||typeof value!=='object'||Array.isArray(value))throw Error();return value;}
  catch{throw new HttpError('Expected a JSON object.');}
}

// Chromium can preconnect without ever sending an HTTP request. Node's
// server.close() drains keep-alives but may wait forever for a first request.
// Stop accepting new sockets first, then discard only unused connections.
// Requests already handed to the application keep their normal drain path.
export function trackHttpShutdown(server){
  const waiting=new Set();
  server.on('connection',socket=>{
    waiting.add(socket);
    socket.once('close',()=>waiting.delete(socket));
  });
  server.on('request',req=>waiting.delete(req.socket));
  return ()=>new Promise((resolve,reject)=>{
    server.close(error=>error?reject(error):resolve());
    for(const socket of waiting)socket.destroy();
  });
}
