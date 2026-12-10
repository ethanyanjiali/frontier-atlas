export const codebasePreferenceKey=uuid=>'atlas.workspace.node-codebase.'+uuid;
// The grant is tied to the exact destination, so editing a link cannot silently
// grant an agent access to a different codebase.
export const codebaseQueryKey=uuid=>'atlas.workspace.node-codebase-query.'+uuid;

export function codebaseBadge(width,height,scale=1){
 return `<g class="codebase-badge" transform="translate(${(width/2-34)/scale},${(-height/2+10)/scale}) scale(${1/scale})" role="img" aria-label="Linked to Codeviz"><title>Linked to Codeviz</title><image href="/graph-codeviz-icon.png" width="24" height="24"/></g>`;
}

const controls=/[\u0000-\u001f\u007f]/;
const localFolder=source=>source.startsWith('/')&&!source.startsWith('//');
function gitSource(source){
 if(/^git@[^\s/:]+:[^\s]+$/.test(source))return true;
 try{const url=new URL(source);return ['https:','ssh:'].includes(url.protocol)&&!!url.hostname&&!url.password&&url.pathname.length>1;}catch{return false;}
}

// Match Codeviz's documented open contract, including dev-box and diagram links.
export function codebaseTarget(value){
 if(typeof value!=='string'||!value.trim()||value.length>8192)throw Error('Enter a folder path or Codeviz link.');
 const source=value.trim().replace(/^codeviz: +(?=\/\/)/i,'codeviz:');
 if(/^codeviz:/i.test(source)){
  let url;try{url=new URL(source);}catch{throw Error('Use a valid Codeviz link.');}
  const action=url.hostname.toLowerCase()==='open'&&['','/'].includes(url.pathname)||!url.hostname&&/^\/?open\/?$/.test(url.pathname);
  if(url.protocol!=='codeviz:'||!action||url.port||url.username||url.password||url.hash||controls.test(source))throw Error('Use a valid codeviz://open link.');
  const query=url.searchParams,keys=['source','path','sel','select','backend'];
  if(query.getAll('source').length!==1||!query.get('source'))throw Error('Use a Codeviz link with one source.');
  if([...query.keys()].some(key=>!keys.includes(key)))throw Error('This Codeviz link contains an unsupported option.');
  if(keys.some(key=>query.getAll(key).length>1)||query.has('sel')&&query.has('select'))throw Error('Use each Codeviz option only once.');
  const target={source:query.get('source')};
  if(target.source.length>4096||controls.test(target.source)||!(localFolder(target.source)||target.source.startsWith('~/')||gitSource(target.source)))throw Error('Use a Codeviz source containing a folder path or Git URL.');
  for(const key of ['path','sel','backend']){
   const option=query.get(key)||(key==='sel'?query.get('select'):'')||'';
   if(option.length>1024||controls.test(option))throw Error('Use a valid Codeviz '+key+' option.');
   if(option)target[key]=option;
  }
  return target;
 }
 if(!localFolder(source)||controls.test(source)||source.length>4096)throw Error('Use an absolute folder path, starting with /.');
 return {source};
}

export const codebaseSource=value=>codebaseTarget(value).source;
export const codebaseUrl=value=>'codeviz://open?'+Object.entries(codebaseTarget(value)).map(([key,value])=>key+'='+encodeURIComponent(value)).join('&');
// Keep existing plain-path preferences compatible; retain the complete destination
// whenever a link selects a remote backend, diagram level, part or Git source.
export function codebaseShortcut(value){const target=codebaseTarget(value);if(Object.keys(target).length===1&&localFolder(target.source))return target.source;const url=codebaseUrl(value);if(url.length>8192)throw Error('Use a Codeviz link of at most 8,192 characters.');return url;}
