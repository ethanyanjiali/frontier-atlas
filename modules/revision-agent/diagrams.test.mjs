import test from 'node:test';import assert from 'node:assert/strict';
import {diagramDesigner} from './diagrams.mjs';import {figureMarkdown} from '../../dist/understanding/figures.js';
const figure={title:'Scheduling',mermaid:'flowchart LR\nA["1. Schedule"] --> B["Execute"]',callouts:[{nodeId:'A',title:'Scheduling example',language:'cpp',code:'launch<T>(stream); // ```',explanation:'Illustrative scheduling call.'}]};
const htmlDesign={format:'html',title:'GPU memory',html:'<style>.layers{display:grid;gap:12px}</style><section class="layers"><h2>Memory hierarchy</h2><article>Shared memory<pre><code>load&lt;T&gt;(); // $&amp;</code></pre></article><svg viewBox="0 0 100 30"><path d="M10 15H90" stroke="green"/></svg></section>',height:420};
test('diagram designer prefers HTML, pins settings, supports briefs and legacy sources, reuses unchanged revisions',async()=>{
 let calls=0;const design=diagramDesigner({generateText:async r=>{calls++;assert.equal(r.model,'chosen');assert.equal(r.reasoningEffort,'high');assert.match(r.instructions,/HTML\/CSS/);assert.deepEqual(r.jsonSchema.properties.format.enum,['html']);return {text:JSON.stringify(htmlDesign)};}});
 for(const format of ['atlas-visual','mermaid','atlas-diagram']){
  const source='```'+format+'\nExplain memory with code\n```';
  const result=await design({markdown:source,model:'chosen',effort:'high'});
  assert.deepEqual(JSON.parse(result.markdown.match(/```atlas-diagram\n([\s\S]*?)```/)[1]),htmlDesign);
  const count=calls;assert.equal((await design({markdown:result.markdown,previous:result.markdown})).markdown,result.markdown);assert.equal(calls,count);
 }
});
test('HTML designer rejects active markup, external resources, malformed output and oversized figures',async()=>{
 const badHtml=['<script>alert(1)</script>','<img src="https://example.com/a">','<svg onload="alert(1)"></svg>','<iframe srcdoc="bad"></iframe>','<meta http-equiv="refresh" content="0;url=https://example.com">','<a href="https://example.com">go</a>','<style>@import "https://example.com";</style>','<style>div{background:url(https://example.com)}</style>'];
 for(const bad of [...badHtml.map(html=>({...htmlDesign,html})),{...htmlDesign,height:99999},{...htmlDesign,html:'a'.repeat(40001)},figure]){
  await assert.rejects(diagramDesigner({generateText:async()=>({text:JSON.stringify(bad)})})({markdown:'```atlas-visual\nMemory\n```'}),/Diagram/);
 }
});
test('HTML figures isolate markup and styles with an escaped sandboxed srcdoc and restrictive CSP',()=>{
 const html=figureMarkdown('```atlas-diagram\n'+JSON.stringify({...htmlDesign,title:'<unsafe>',html:'</iframe><script>parent.bad=true</script>'})+'\n```',s=>s);
 assert.match(html,/sandbox="allow-scripts"/);assert.match(html,/referrerpolicy="no-referrer"/);assert.match(html,/script-src &#39;nonce-[a-f0-9]+&#39;/);assert.match(html,/connect-src &#39;none&#39;/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>|allow-same-origin/);
 assert.equal((html.match(/<iframe /g)||[]).length,1);assert.match(html,/&lt;unsafe&gt;/);
 assert.match(figureMarkdown('```atlas-diagram\n'+JSON.stringify({...htmlDesign,height:'400;bad'})+'\n```',s=>s),/could not render/);
});
test('code bubbles escape labels and keep code in safe fenced rendering',()=>{const render=s=>s.replaceAll('<','&lt;').replaceAll('>','&gt;');const html=figureMarkdown('```atlas-diagram\n'+JSON.stringify({...figure,title:'<img onerror=bad>',callouts:[{...figure.callouts[0],title:'<script>bad</script>'}]}).replaceAll('`','\\u0060')+'\n```',render);assert.ok(!html.includes('<img'));assert.ok(!html.includes('<script>'));assert.match(html,/data-callout="A"/);assert.match(html,/````cpp/);assert.match(html,/launch&lt;T&gt;/);assert.match(figureMarkdown('```atlas-diagram\n{}\n```',render),/could not render/);});
test('code bubbles find safely namespaced Mermaid workflow nodes',async()=>{const {isWorkflowNode}=await import('../../dist/understanding/figures.js');assert.ok(isWorkflowNode('atlas-diagram-uuid-flowchart-Schedule-3','Schedule'));assert.ok(isWorkflowNode('flowchart-Schedule-3','Schedule'));assert.ok(!isWorkflowNode('atlas-diagram-uuid-flowchart-ScheduleMore-3','Schedule'));});
