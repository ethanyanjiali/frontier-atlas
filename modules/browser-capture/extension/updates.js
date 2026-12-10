const repository='https://api.github.com/repos/ethanyanjiali/frontier-atlas-downloads/releases?per_page=50';
export function extensionRelease(releases,current){
 const parts=v=>v.split('.').map(Number),compare=(a,b)=>{const x=parts(a),y=parts(b);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]-y[i];return 0;};
 return releases.filter(r=>!r.draft&&!r.prerelease&&/^chrome-v\d+\.\d+\.\d+$/.test(r.tag_name)&&r.html_url===`https://github.com/ethanyanjiali/frontier-atlas-downloads/releases/tag/${r.tag_name}`).map(r=>({version:r.tag_name.slice(8),url:r.html_url})).filter(r=>compare(r.version,current)>0).sort((a,b)=>compare(b.version,a.version))[0]||null;
}
const fallback='https://raw.githubusercontent.com/ethanyanjiali/frontier-atlas-downloads/main/releases.json';
export async function checkExtensionUpdate(current,fetcher=fetch){const options={credentials:'omit',signal:AbortSignal.timeout(15000)};let response=await fetcher(repository,options);if([403,429].includes(response.status))response=await fetcher(fallback,options);if(!response.ok)throw Error('Could not check GitHub releases. Retry later.');return extensionRelease(await response.json(),current);}
