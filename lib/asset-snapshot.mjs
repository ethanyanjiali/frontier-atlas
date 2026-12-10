// Keep renderer code at the same revision as its running backend. Source edits
// become visible together on an explicit backend restart, not on page reload.
export async function snapshotAssets(assets,readAsset){
 const files=new Map(await Promise.all([...new Set([...assets.values()].map(([file])=>file))].map(async file=>[file,await readAsset(file)])));
 return async file=>{
  if(!files.has(file))throw Error('Asset was not included in this runtime.');
  return files.get(file);
 };
}
