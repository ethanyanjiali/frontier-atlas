import {createServer} from 'node:http';
import snapshot from '../dist/server/index.js';
const port=4174;
createServer(async(req,res)=>{
  try{
    if(![`127.0.0.1:${port}`,`localhost:${port}`].includes(req.headers.host)){res.writeHead(403);res.end('Unknown host.');return;}
    const response=await snapshot.fetch(new Request(`http://127.0.0.1:${port}${req.url}`,{method:req.method,headers:req.headers}));
    res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
  }catch{res.writeHead(500);res.end('Snapshot preview unavailable.');}
}).listen(port,'127.0.0.1');
console.log(`Snapshot preview: http://127.0.0.1:${port}`);
