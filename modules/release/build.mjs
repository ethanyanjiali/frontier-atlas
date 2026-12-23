import {readFile,writeFile,mkdir,rename} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {atlasPaths} from '../../lib/storage-paths.mjs';
import {assets} from '../../lib/assets.mjs';
import {PAGE_PATH_PATTERN} from '../../dist/page-routes.js';
import {validateGraphData} from '../graph/state.mjs';
import {validateArtifactIndex} from '../artifacts/records.mjs';
import {extractArtifact} from '../artifacts/extract.mjs';
import {validateLayout} from '../library/state.mjs';
import {sourceContent} from '../artifacts/content.mjs';
import {createSnapshotHandler} from './snapshot.mjs';

export async function buildSnapshot({root,dataDirectory=join(root,'.local'),output=join(root,'dist/server/index.js'),capturedAt=new Date().toISOString(),includeFiles=true}){
  if(!Number.isFinite(Date.parse(capturedAt)))throw Error('Invalid snapshot capture date.');
  if(!resolve(output).startsWith(resolve(root,'dist/server')+'/'))throw Error('Snapshot output must stay in dist/server/.');
  const paths=await atlasPaths(dataDirectory),artifactRoot=paths.artifacts;
  const graphPath=paths.graph,indexPath=join(artifactRoot,'index.json');
  const graphBytes=await readFile(graphPath,'utf8'),indexBytes=await readFile(indexPath,'utf8');
  let layoutBytes=null;try{layoutBytes=await readFile(paths.layout,'utf8');}catch(e){if(e.code!=='ENOENT')throw e;}
  let tileLayout=null;if(layoutBytes){const value=JSON.parse(layoutBytes).value;if(value){validateLayout(value);tileLayout={schema:1,cache:value.cache,signature:value.signature,history:[],camera:null};}}
  const savedGraph=validateGraphData(JSON.parse(graphBytes)),index=validateArtifactIndex(JSON.parse(indexBytes));
  const graph={schema:1,revision:savedGraph.revision,nodes:savedGraph.nodes,canUndo:false};
  const artifacts=Object.values(index.artifacts).filter(item=>!item.deletedAt&&item.inboxState!=='pending').sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
  const ids=new Set(graph.nodes.map(n=>n.id)),objects={},previews={};let total=0;
  for(const item of artifacts){
    if(item.nodeIds.some(id=>!ids.has(id)))throw Error('Snapshot contains an artifact with an unknown node link.');
    total+=item.size;if(includeFiles&&total>20*1024*1024)throw Error('Snapshot artifacts exceed 20 MB. Use durable hosted storage for a larger release.');
    const bytes=await readFile(join(artifactRoot,'objects',item.contentKey||item.id));
    if(bytes.length!==item.size||createHash('sha256').update(bytes).digest('hex')!==item.sha256)throw Error('Artifact integrity check failed. No snapshot was produced.');
    if(includeFiles)objects[item.id]=bytes.toString('base64');
    else{const extracted=await extractArtifact(item,join(artifactRoot,'objects',item.contentKey||item.id));previews[item.id]={text:extracted.text?.slice(0,48000)||'No readable text could be extracted from the saved source.',format:'text',limited:!!extracted.partial||(extracted.text?.length||0)>48000,notice:'Text-only published copy. PDFs, images and originals remain in the local library.'};}
    if(item.pdf?.status==='ready'){const pdf=await readFile(join(artifactRoot,'objects',item.pdf.key));if(pdf.length!==item.pdf.size||createHash('sha256').update(pdf).digest('hex')!==item.pdf.sha256)throw Error('Reading PDF integrity check failed.');total+=pdf.length;if(includeFiles&&total>20*1024*1024)throw Error('Snapshot artifacts exceed 20 MB.');if(includeFiles)objects[item.id+':pdf']=pdf.toString('base64');}
    if(includeFiles&&bytes.length<=2*1024*1024&&/^(text\/|application\/(json|xml|javascript))/.test(item.mimeType)){
      const html=item.mimeType==='text/html',raw=bytes.toString('utf8');
      previews[item.id]={text:html||['x-oembed','x-api','youtube'].includes(item.source.captureMethod)?sourceContent(raw,item.mimeType,item.source?.readingPlan).text:raw,format:html?'html-text':'text',limited:html};
    }
  }
  const publicAssets={};
  for(const [path,[file,type]] of assets){
    let body=await readFile(join(root,'dist',file),'utf8');
    if(file==='index.html')body=body.replace('<html lang="en">','<html lang="en" data-read-only="true">').replace('<section class="graph-panel" aria-label="Knowledge graph">',`<section class="graph-panel" aria-label="Knowledge graph"><p class="snapshot-note">Read-only snapshot · ${capturedAt.slice(0,10)}</p>`).replace('</head>','<style>.snapshot-note{position:absolute;z-index:1;bottom:78px;right:22px;margin:0;font-size:12px;color:#667364;pointer-events:none}[data-read-only="true"] [data-edit-control]{display:none!important}</style></head>');
    publicAssets[path]={type,body};
  }
  // Fail rather than mix a graph/index that changed while it was being packaged.
  if(await readFile(graphPath,'utf8')!==graphBytes||await readFile(indexPath,'utf8')!==indexBytes)throw Error('Saved data changed during capture. Retry the snapshot build.');
  if(layoutBytes!==null&&await readFile(paths.layout,'utf8')!==layoutBytes)throw Error('Saved tile layout changed during capture. Retry the snapshot build.');
  const publishedArtifacts=includeFiles?artifacts:artifacts.map(a=>({...a,filesAvailable:false,pdf:undefined}));
  const snapshot={assets:publicAssets,graph,artifacts:publishedArtifacts,objects,previews,capturedAt,tileLayout,includeFiles,pagePattern:PAGE_PATH_PATTERN};
  const source=`// Generated read-only snapshot. Private user data: never commit this file.\nconst createSnapshotHandler=${createSnapshotHandler.toString()};\nexport default {fetch:createSnapshotHandler(${JSON.stringify(snapshot)})};\n`;
  await mkdir(dirname(output),{recursive:true});const temporary=output+'.'+randomUUID()+'.tmp';
  await writeFile(temporary,source,{mode:0o600});await rename(temporary,output);
  return {output,nodes:graph.nodes.length,artifacts:artifacts.length,artifactBytes:includeFiles?total:0,localArtifactBytes:total,includeFiles,capturedAt,graphRevision:graph.revision};
}
