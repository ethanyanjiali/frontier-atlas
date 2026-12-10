import {Readable,Writable} from 'node:stream';

export function request(method='GET',url='/',body='',headers={}){
  return Object.assign(Readable.from([Buffer.from(body)]),{method,url,headers:{host:'localhost:4173',...headers}});
}
export function response(){
  const chunks=[];
  const res=new Writable({write(chunk,encoding,callback){chunks.push(Buffer.from(chunk));callback();}});
  res.writeHead=(status,headers={})=>{res.status=status;res.headers=headers;res.headersSent=true;return res;};
  res.bytes=()=>Buffer.concat(chunks);res.json=()=>JSON.parse(res.bytes().toString('utf8'));
  return res;
}
