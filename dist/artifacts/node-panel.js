import {newTextArtifact,writeIcon} from './writing.js';
import {timelineMarkup,topicArtifactScope} from './timeline.js';
import {artifactApi} from './api.js';
import {summaryPending} from './summary.js';
import {transferInputs,urlsFromText} from './intake.js';

const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

export function mountNodeArtifacts({root,dropTarget,api=artifactApi}){
  const readOnly=document.documentElement.dataset.readOnly==='true';
  let includeDescendants=true;try{includeDescendants=localStorage.getItem('atlas:artifact-descendants')!=='false';}catch{}
  let node=null,nodes=[],artifacts=[],poll=null,loadVersion=0,queue=Promise.resolve();
  root.innerHTML=`<div class="node-artifact-toolbar"><div class="node-artifact-heading"><h3>Timeline</h3></div><div class="node-artifact-scope" role="group" aria-label="Artifact scope" hidden><button type="button" data-scope="direct" title="This topic only" aria-label="This topic only"><svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" rx="2"/></svg></button><button type="button" data-scope="descendants" title="Include descendant topics" aria-label="Include descendant topics"><svg viewBox="0 0 24 24"><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M12 8v5M5 17v-4h14v4"/><rect x="2" y="17" width="6" height="5" rx="1"/><rect x="16" y="17" width="6" height="5" rx="1"/></svg></button></div><form class="node-artifact-url" data-edit-control><input type="url" aria-label="Paste artifact URL" placeholder="Paste a URL or drop files" autocomplete="off"><button type="button" class="node-artifact-write" aria-label="Add text artifact" title="Add text artifact">${writeIcon}</button><button type="button" class="node-artifact-pick" aria-label="Upload files" title="Upload files">↑</button><button type="submit" aria-label="Confirm and save URL" title="Confirm and save URL">✓</button></form><input type="file" multiple hidden></div><p class="node-artifact-status" role="status" aria-live="polite"></p><div class="node-artifact-list"></div>`;
  const $=s=>root.querySelector(s),input=$('.node-artifact-url input'),files=$('input[type="file"]');
  function status(message,error=false){$('.node-artifact-status').textContent=message;$('.node-artifact-status').classList.toggle('error',error);}
  function render(){
    const scope=topicArtifactScope(artifacts,nodes,node?.id,includeDescendants);
    $('.node-artifact-scope').hidden=!scope.hasChildren;root.querySelectorAll('[data-scope]').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.scope==='descendants')===includeDescendants)));
    $('.node-artifact-list').innerHTML=timelineMarkup(scope.items,{topicLabels:scope.hasChildren&&includeDescendants?scope.topicLabels:()=>[]});
    root.querySelectorAll('[data-artifact]').forEach(button=>button.onclick=()=>document.dispatchEvent(new CustomEvent('atlas:artifact-open',{detail:{id:button.dataset.artifact}})));
  }
  function schedulePoll(){
    if(poll||!artifacts.some(summaryPending))return;
    let attempts=0;poll=setInterval(async()=>{
      try{artifacts=await api.list();render();}catch{}
      if(++attempts>=120||!artifacts.some(summaryPending)){clearInterval(poll);poll=null;}
    },1500);
  }
  async function refresh(){const version=++loadVersion;try{const [loaded,graphNodes]=await Promise.all([api.list(),api.nodes().catch(()=>nodes)]);if(version!==loadVersion)return;artifacts=loaded;nodes=graphNodes;render();schedulePoll();}catch{if(version===loadVersion)status('Artifacts are unavailable. Your graph still works.',true);}}
  root.querySelectorAll('[data-scope]').forEach(b=>b.onclick=()=>{includeDescendants=b.dataset.scope==='descendants';try{localStorage.setItem('atlas:artifact-descendants',String(includeDescendants));}catch{}render();});
  document.addEventListener('atlas:graph-changed',()=>{if(node)refresh();});
  function enqueue({files=[],urls=[]}){
    if(readOnly||document.body.classList.contains('graph-locked')||!node)return;const target={...node};
    for(const item of [...files.map(file=>({file})),...urls.map(url=>({url}))]){
      if(item.file&&(/^(audio|video)\//.test(item.file.type)||/\.(?:mp4|mov|mkv|webm|mp3|wav|m4a|flac|avi|ogg)$/i.test(item.file.name))){status('Raw audio/video uploads are deferred. Add a YouTube link or transcript instead.',true);continue;}
      if(item.file&&item.file.size>256*1024*1024){status('Choose a file of 256 MB or less.',true);continue;}
      if(node.id===target.id)status('Saving to '+target.title+'…');
      queue=queue.then(async()=>{
        if(node?.id===target.id)status('Saving '+(item.file?.name||'URL')+'…');
        try{
          const metadata={nodeIds:[target.id],autoTitle:true};
          const artifact=item.file?await api.upload(item.file,metadata):await api.create({...metadata,mode:'url',url:item.url});
          artifacts=[artifact,...artifacts.filter(a=>a.id!==artifact.id)];render();schedulePoll();
          if(node?.id===target.id){if(item.url&&input.value.trim()===item.url)input.value='';status('Added. Saved locally and linked to this node.');}
          document.dispatchEvent(new CustomEvent('atlas:artifact-changed',{detail:{id:artifact.id}}));
        }catch(error){if(node?.id===target.id)status(error.message||'Could not save this source. Try again.',true);}
      });
    }
  }
  $('.node-artifact-url').onsubmit=e=>{e.preventDefault();const urls=urlsFromText(input.value);if(urls.length){enqueue({urls});}else status('Paste a complete http or https URL.',true);};
  $('.node-artifact-write').onclick=async()=>{
    if(readOnly||document.body.classList.contains('graph-locked')||!node)return;
    const target={...node},item=await newTextArtifact(api,target);
    if(!item)return;
    if(node?.id===target.id)status('Text saved and linked to this topic.');
    document.dispatchEvent(new CustomEvent('atlas:artifact-changed',{detail:{id:item.id}}));
  };
  $('.node-artifact-pick').onclick=()=>files.click();files.onchange=()=>{enqueue({files:[...files.files]});files.value='';};
  document.addEventListener('paste',e=>{
    if(readOnly||document.body.classList.contains('graph-locked')||!node||document.querySelector('dialog[open]'))return;
    if(e.target.closest?.('input,textarea,[contenteditable="true"]')&&e.target!==input)return;
    const content=transferInputs(e.clipboardData);if(!content.files.length&&!content.urls.length)return;
    if(e.target===input&&!content.files.length)return;
    e.preventDefault();if(content.files.length)enqueue({files:content.files});if(content.urls.length){input.value=content.urls[0];input.focus();status('Confirm with ✓ or Enter to save this URL.');}
  });
  dropTarget.addEventListener('dragover',e=>{
    if(readOnly||document.body.classList.contains('graph-locked')||!node)return;const types=[...(e.dataTransfer?.types||[])];if(!types.some(t=>['Files','text/uri-list','text/plain','text/html'].includes(t)))return;
    e.preventDefault();e.dataTransfer.dropEffect='copy';root.classList.add('drop-active');
  });
  dropTarget.addEventListener('dragleave',e=>{if(!dropTarget.contains(e.relatedTarget))root.classList.remove('drop-active');});
  dropTarget.addEventListener('drop',e=>{
    if(readOnly||document.body.classList.contains('graph-locked')||!node)return;e.preventDefault();root.classList.remove('drop-active');
    const content=transferInputs(e.dataTransfer);if(!content.files.length&&!content.urls.length)return status('Drop a file or a complete http or https URL.',true);
    if(content.files.length)enqueue({files:content.files});if(content.urls.length){input.value=content.urls[0];input.focus();status('Confirm with ✓ or Enter to save this URL.');}
  });
  document.addEventListener('atlas:node-selected',e=>{
    if(!e.detail?.id)return;
    if(e.detail.id==='world'){node=null;loadVersion++;clearInterval(poll);poll=null;root.hidden=true;return;}
    if(node?.id!==e.detail.id){node={...e.detail};root.hidden=false;status('');input.value='';render();refresh();}else node={...e.detail};
  });
  document.addEventListener('atlas:artifact-changed',()=>{if(node)refresh();});
  return {refresh};
}

const root=document.querySelector('#node-artifacts'),dropTarget=document.querySelector('#details');
if(root&&dropTarget)mountNodeArtifacts({root,dropTarget});
