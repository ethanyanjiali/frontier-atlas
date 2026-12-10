export async function api(path='',body,method='POST'){
  const r=await fetch('/api/discussions'+path,body===undefined?{cache:'no-store'}:{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const value=await r.json();if(!r.ok)throw Error(value.error||'Discussion request failed.');return value;
}
