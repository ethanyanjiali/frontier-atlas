import {assets} from './lib/assets.mjs';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {dirname,resolve,relative} from 'node:path';
import {fileURLToPath} from 'node:url';

const root=dirname(fileURLToPath(import.meta.url));
async function sources(directory){const out=[];for(const entry of await readdir(resolve(root,directory),{withFileTypes:true})){const path=directory+'/'+entry.name;if(entry.isDirectory())out.push(...await sources(path));else if(/\.(?:mjs|js)$/.test(path)&&!path.endsWith('.test.mjs'))out.push(path);}return out;}
function owner(path){
 if(path.startsWith('modules/agents/')||path.startsWith('dist/agents/'))return 'agents';
 if(path.startsWith('modules/embeddings/'))return 'embeddings';
 if(path.startsWith('modules/memory/'))return 'memory';
 if(path.startsWith('modules/presentation/')||path.startsWith('dist/presentation/'))return 'presentation';
 if(path==='test/stalled-indexes.mjs')return 'testFixture'; // Temporary pipes for desktop cold-start testing.
 if(path==='test/calibre-fixture.mjs')return 'testFixture'; // Disposable catalogue and Study for the isolated Calibre probe.
 if(path==='test/pdf-type3-fixture.mjs')return 'testFixture'; // Synthetic PDF bytes for isolated native probes; never a production dependency.
 if(path.startsWith('modules/agent-sessions/'))return 'agentSessions';
 if(path.startsWith('modules/projects/')||path.startsWith('dist/projects/'))return 'projects';
 if(path.startsWith('modules/planning/')||path.startsWith('dist/planning/'))return 'planning';
 if(path.startsWith('modules/import-review/')||path.startsWith('dist/import-review/'))return 'importReview';
 if(path.startsWith('modules/dashboard/')||path.startsWith('dist/dashboard/'))return 'dashboard';
 if(path.startsWith('modules/studies/')||path.startsWith('dist/studies/'))return 'studies';
  if(path.startsWith('modules/notes/')||path.startsWith('dist/notes/'))return 'notes';
  if(path.startsWith('modules/inbox/')||path.startsWith('dist/inbox/'))return 'inbox';
  if(path==='scripts/desktop-writing-smoke.mjs')return 'artifacts'; // Artifact editor and thread actions against a disposable store.
  if(path==='scripts/desktop-study-pdf-smoke.mjs')return 'artifacts'; // Isolated PDF geometry/rendering fixture; no app stores.
  if(path==='scripts/sidecar-runtime-smoke.mjs')return 'plugins';
  if(path==='scripts/codex-progress-smoke.mjs')return 'agentSessions'; // Isolated native protocol fixture; no project/library state.
  if(['scripts/manual-article-capture.mjs','scripts/desktop-capture-layout-smoke.mjs','scripts/desktop-scroll-capture-smoke.mjs','scripts/desktop-gmail-capture-smoke.mjs'].includes(path))return 'capture'; // Isolated Chromium print fixture owns no app state.
  if(path==='scripts/desktop-update-smoke.mjs')return 'release'; // Builds disposable signed apps; generated relative imports live in their release fixture.
  if(path==='scripts/dark-appearance-fixture.mjs')return 'testFixture'; // Visual assertions shared only by disposable native probes.
  if(/^scripts\/desktop-.*-smoke\.mjs$/.test(path))return 'desktopProbe'; // Desktop integration probes exercise the composition root.
  if(path.startsWith('modules/desktop-updates/'))return 'updates';
  if(path.startsWith('modules/desktop-release/'))return 'release';
  if(path.startsWith('modules/desktop/'))return 'desktop';
  if(path.startsWith('modules/provider-plugins/'))return 'plugins';
  if(path.startsWith('modules/understanding/')||path.startsWith('dist/understanding/'))return 'understanding';
  if(path.startsWith('modules/revision-agent/'))return 'revision';
  if(path.startsWith('modules/recent-work/')||path.startsWith('dist/recent-work/'))return 'recent';
  if(path.startsWith('modules/browser-capture/'))return 'capture';
  if(path.startsWith('modules/artifacts/')||path.startsWith('dist/artifacts/'))return 'artifacts';
  if(path.startsWith('modules/discussions/')||path.startsWith('dist/discussions/'))return 'discussions';
  if(path.startsWith('modules/conversation-runtime/'))return 'conversation';
  if(path.startsWith('modules/llm/'))return 'llm';
  if(path.startsWith('modules/release/')||path.startsWith('scripts/')||path.startsWith('dist/server/'))return 'release';
  if(path.startsWith('modules/graph/')||['store.mjs','seed.mjs','dist/app.js','dist/graph-camera.js','dist/graph-codebase.js','dist/graph-codebase-link.js','dist/graph-search.js','dist/graph-icons.js','dist/graph-view.js','dist/graph-drag.js','dist/graph-map.js','dist/graph-map-worker.js','dist/graph-layout-session.js','dist/graph-map-render.js','dist/graph-tiles.js','dist/graph-tiles-render.js','dist/graph-mind.js','dist/graph-compact.js','dist/graph-radial.js','dist/graph-city.js','dist/graph-theme.js'].includes(path))return 'graph';
  if(path==='dist/mention-view.js'||path==='dist/integration-settings.js'||path==='dist/codeviz-integration.js'||path==='dist/html-visual.js'||path==='dist/page-routes.js'||path==='dist/writing-drafts.js'||path==='dist/portable-state.js')return 'http';
  if(path.startsWith('modules/library/')||path.startsWith('dist/library/'))return 'library';
  if(path.startsWith('modules/workspace/')||path==='dist/navigation.js'||path==='dist/panel-layout.js'||path==='dist/shell-controls.js')return 'workspace';
  if(path.startsWith('lib/'))return 'http';
  if(path==='server.mjs'||path.startsWith('desktop/')||path==='dist/desktop-settings.js')return 'composition';
  return null;
}
const allowed={embeddings:new Set(['embeddings']),agents:new Set(['agents','http']),memory:new Set(['memory','http']),presentation:new Set(['presentation']),agentSessions:new Set(['agentSessions']),projects:new Set(['projects','http']),planning:new Set(['planning','http']),importReview:new Set(['importReview','http']),dashboard:new Set(['dashboard','http']),studies:new Set(['studies','http']),notes:new Set(['notes','http']),updates:new Set(['updates']),inbox:new Set(['inbox','http']),desktopProbe:new Set(['testFixture','importReview','composition','desktop','llm','studies','discussions','dashboard','planning','projects','http']),desktop:new Set(['desktop']),plugins:new Set(['plugins','http']),library:new Set(['library','graph','artifacts','http']),understanding:new Set(['understanding','http']),revision:new Set(['revision','http']),recent:new Set(['recent','understanding','http']),capture:new Set(['capture']),conversation:new Set(['conversation','llm','http']),discussions:new Set(['discussions','http']),graph:new Set(['graph','http']),artifacts:new Set(['artifacts','http']),llm:new Set(['llm','http']),workspace:new Set(['workspace','http']),http:new Set(['http']),release:new Set(['release','graph','artifacts','library','http'])};
function dependencyPath(file,specifier){
  const path=specifier.split(/[?#]/,1)[0];
  if(file.startsWith('dist/')&&path.startsWith('/')&&!path.startsWith('//'))return relative(root,resolve(root,'dist','.'+path));
  return path.startsWith('.')?relative(root,resolve(root,dirname(file),path)):null;
}
test('every feature has explicit ownership and a module README; unknown features are never composition',async()=>{
  for(const entry of await readdir(resolve(root,'modules'),{withFileTypes:true}))if(entry.isDirectory()){
    assert.ok(owner('modules/'+entry.name+'/index.mjs'),entry.name+' needs a declared boundary');
    assert.ok((await readFile(resolve(root,'modules',entry.name,'README.md'),'utf8')).trim(),entry.name+' needs a contract README');
  }
  assert.equal(owner('modules/unregistered/index.mjs'),null);
  assert.equal(owner('dist/unregistered/index.js'),null);
});
test('browser absolute and cache-versioned imports cannot bypass dependency boundaries',()=>{
  for(const specifier of ['../artifacts/store.mjs','../artifacts/store.mjs?v=2']){
    const dependency=dependencyPath('modules/projects/service.mjs',specifier);
    assert.equal(owner(dependency),'artifacts');assert.equal(allowed.projects.has(owner(dependency)),false);
  }
  for(const specifier of ['/artifacts/index.js','/artifacts/index.js?v=2#module']){
    const dependency=dependencyPath('dist/projects/index.js',specifier);
    assert.equal(dependency,'dist/artifacts/index.js');assert.equal(allowed.projects.has(owner(dependency)),false);
  }
});
test('each local browser import resolves to a served JavaScript asset',async()=>{
  for(const [url,[file,type]] of assets){
    if(!type.includes('javascript')||file.includes('/vendor/'))continue;
    const source=await readFile(resolve(root,'dist',file),'utf8');
    for(const [,specifier] of source.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)['"]([./][^'"]+)['"]/g)){
      const dependency=new URL(specifier,'http://local'+url).pathname;
      assert.ok(assets.get(dependency)?.[1].includes('javascript'),url+' imports an unserved script '+dependency);
    }
  }
});
test('feature dependencies remain behind declared module boundaries',async()=>{
  const files=['store.mjs','seed.mjs',...await sources('modules'),...(await sources('dist')).filter(p=>!p.startsWith('dist/server/')&&!p.startsWith('dist/discussions/vendor/')),...await sources('lib'),...await sources('scripts')];
  for(const file of files){
    const from=owner(file),source=await readFile(resolve(root,file),'utf8');
    assert.ok(from,`${file} needs explicit ownership`);
    const imports=[...source.matchAll(/(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)['"]([^'"]+)['"]/g)].map(m=>m[1]);
    for(const specifier of imports){
      const dependency=dependencyPath(file,specifier);
      if(dependency===null){if(file.startsWith('dist/'))assert.ok(!specifier.startsWith('node:'),`${file} cannot import a server runtime`);continue;}
      const to=owner(dependency);
      if(file.startsWith('dist/')&&['dist/presentation/icons.js','dist/presentation/entry.js','dist/presentation/theme.js','dist/presentation/activity.js'].includes(dependency))continue; // Public presentation-only entry points; no feature state access.
      assert.ok(to,`${file} imports an unregistered module: ${dependency}`);
      if(file==='scripts/desktop-codebase-smoke.mjs'&&['store.mjs','modules/graph/codebase.mjs','modules/library/state.mjs','modules/library/read-only.mjs'].includes(dependency))continue; // Isolated public graph/preferences/navigation integration.
      if(['scripts/desktop-notes-smoke.mjs','scripts/desktop-writing-smoke.mjs'].includes(file)&&dependency==='modules/library/writing-drafts.mjs')continue; // Exercise the shared draft API with a temporary graph.
      if(file==='scripts/desktop-tiles-startup-smoke.mjs'&&['modules/library/location.mjs','dist/graph-layout-session.js'].includes(dependency))continue; // Disposable library with an existing tile layout.
      if(file==='scripts/desktop-projects-smoke.mjs'&&['modules/library/state.mjs','modules/memory/index.mjs','modules/agents/index.mjs'].includes(dependency))continue; // Real preferences and memory in the isolated Projects probe.
      if(file==='scripts/desktop-study-sources-smoke.mjs'&&['modules/artifacts/study-source.mjs','modules/artifacts/routes.mjs'].includes(dependency))continue; // Isolated integration of public PDF-source and page interfaces.
      if(file==='dist/dashboard/index.js'&&dependency==='dist/discussions/index.js')continue; // Public injected chat component only.
      if(file==='modules/desktop-release/install.mjs'&&dependency==='modules/desktop/app-bundle.mjs')continue; // Shared verified bundle-copy contract.
      if(file==='dist/projects/view.js'&&dependency==='dist/discussions/message-view.js')continue; // Public safe Markdown renderer for project timeline.
      if(file==='dist/desktop-settings.js'&&dependency==='dist/agents/host.js')continue; // Agents presentation.
      if(file==='dist/desktop-settings.js'&&dependency==='dist/projects/host.js')continue; // Public Projects presentation.
      if(file==='dist/desktop-settings.js'&&dependency==='dist/planning/host.js')continue; // Public Planning presentation.
      if(file==='dist/planning/index.js'&&['dist/discussions/message-view.js','dist/discussions/model-controls.js'].includes(dependency))continue; // Shared safe message renderer only.
      if(file==='dist/desktop-settings.js'&&dependency==='dist/dashboard/host.js')continue; // Public same-window Dashboard presentation.
      if(file==='scripts/install-local-app.mjs'&&dependency==='modules/desktop/app-bundle.mjs')continue; // Explicit staged bundle installation contract.
      if(file==='scripts/desktop-recovery-smoke.mjs'&&['modules/library/catalog.mjs','modules/memory/store.mjs','test/stalled-indexes.mjs'].includes(dependency))continue; // Disposable graph and machine-local opt-in.
      // Read-only operator check of the public catalog, saved schedule discovery and process health.
      if(file==='scripts/verify-local-startup.mjs'&&['modules/desktop/runtime-health.mjs','modules/library/catalog.mjs','modules/memory/scheduled-graphs.mjs'].includes(dependency))continue;
      if(file==='scripts/build-desktop.mjs'&&dependency==='modules/desktop/development.mjs')continue; // Build embeds the public shell fingerprint for restart diagnostics.
      if(from==='artifacts'&&dependency==='dist/discussions/vendor/markdown.js')continue; // Shared safe Markdown renderer; no discussion state.
      if(from==='studies'&&['dist/discussions/vendor/markdown.js','dist/discussions/message-view.js','dist/discussions/model-controls.js'].includes(dependency))continue; // Shared rendering and provider option labels only.
      if(['understanding','recent','notes'].includes(from)&&['dist/discussions/message-view.js','dist/discussions/diagrams.js'].includes(dependency))continue; // Explicit shared safe rendering contract, no discussion state access.
      assert.ok(allowed[from]?.has(to),`${file} imports ${dependency}; ${from} cannot depend on ${to}`);
    }
  }
});

// Parsing entry points catches startup failures before DOM-dependent modules run.
test('all browser modules parse without duplicate declarations or syntax errors',async()=>{
 const files=(await sources('dist')).filter(p=>!p.startsWith('dist/server/')&&!p.startsWith('dist/discussions/vendor/'));
 for(const file of files)assert.doesNotThrow(()=>execFileSync(process.execPath,['--check',resolve(root,file)],{stdio:'pipe'}),file+' must parse');
});

test('LLM feature modules express purpose and cost class without vendor model-name heuristics',async()=>{
 for(const file of ['modules/artifacts/enrichment.mjs','modules/artifacts/suggestions.mjs','modules/artifacts/date-research.mjs','modules/discussions/titles.mjs','modules/graph/icons.mjs']){const code=await readFile(resolve(root,file),'utf8');assert.match(code,/modelClass:'economy'/,file);assert.doesNotMatch(code,/luna|haiku|flash|ember|gpt-/,file);}
 for(const file of ['modules/discussions/agent.mjs','modules/revision-agent/agent.mjs','modules/revision-agent/diagrams.mjs'])assert.match(await readFile(resolve(root,file),'utf8'),/purpose:'/);
});
