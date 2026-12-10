import test from 'node:test';import assert from 'node:assert/strict';import {load} from 'cheerio';
import {tableTemplate,refreshTable,applyTableData} from './table-refresh.mjs';import {Jobs} from './jobs.mjs';
const html='<section><style>.gain{color:green}.loss{color:red}</style><h2>Watchlist</h2><p>Old quote date</p><table><thead><tr><th>Company</th><th>Price</th><th>Change</th></tr></thead><tbody><tr><th><a href="https://example.com/a">A</a></th><td>10</td><td class="gain" aria-describedby="old-note">+2%</td></tr><tr><th><a href="https://example.com/b">B</a></th><td>20</td><td class="loss">-1%</td></tr></tbody></table><p id="old-note">Old warning</p></section>';
const row=id=>({id,cells:['<script>not markup</script>','−3%'],asOf:'2026-01-01 close',note:'Verified',sources:['https://example.com/source']});
test('table data update preserves structure and CSS, escapes values and updates sign classes',()=>{
 const template=tableTemplate(html),next=applyTableData(html,template,[row(0),row(1)]),$=load(next);
 assert.equal($('style').text(),load(html)('style').text());assert.equal($('h2').text(),'Watchlist');assert.equal($('table tbody tr').length,2);assert.equal($('script').length,0);assert.equal($('td').first().text(),'<script>not markup</script>');assert.ok($('td').eq(1).hasClass('loss'));assert.equal($('[aria-describedby]').length,0);assert.doesNotMatch($('p').text(),/Old quote|Old warning/);
 const missing=applyTableData(next,template,[{...row(0),cells:['N/A','N/A']},row(1)]);const recovered=load(applyTableData(missing,template,[{...row(0),cells:['12','+1%']},row(1)]));assert.ok(recovered('td').eq(1).hasClass('gain'));assert.equal(recovered('td').eq(1).hasClass('missing'),false);
});
test('unsupported templates and incomplete, duplicate or unsafe data are rejected',()=>{
 assert.equal(tableTemplate('<p>No table</p>'),null);assert.equal(tableTemplate(html+'<svg/>'),null);assert.equal(tableTemplate(html.replace('<td>10</td>','<td><b>10</b></td>')),null);
 const template=tableTemplate(html);for(const rows of [[row(0)],[row(0),row(0)],[row(0),{...row(1),sources:['javascript:alert(1)']}],[row(0),{...row(1),cells:['10']}],[row(0),{...row(1),asOf:''}]])assert.throws(()=>applyTableData(html,template,rows),/Invalid table data/);
});
test('fixed table starts independent workers, skips synthesis and caches eligibility',async()=>{
 const template=tableTemplate(html);let plans=0,calls=0;const pending=[];
 const options={html,template,tile:{title:'Fixture',model:'custom',effort:'high'},plan:{mode:'research',instructions:'Keep A and B'},instruction:'Refresh metrics',pool:new Jobs(3),generation:{generateText:async r=>{plans++;assert.equal(r.purpose,'dashboard.table-plan');return {text:'{"fixedRows":true}'};}},conversation:{generateText:r=>{calls++;assert.equal(r.modelClass,'economy');assert.equal(r.model,undefined);assert.equal(r.reasoningEffort,undefined);return new Promise(resolve=>pending.push(()=>resolve({text:JSON.stringify({rows:JSON.parse(r.input).rows.map(x=>({...row(x.id),sources:["[Source](https://example.com/source)"]}))})})));}}};
 const run=refreshTable(options);while(pending.length<2)await new Promise(r=>setTimeout(r,1));pending.reverse().forEach(r=>r());const result=await run;assert.ok(result.html);assert.equal(calls,2);assert.equal(plans,1);
 options.conversation.generateText=async r=>({text:JSON.stringify({rows:JSON.parse(r.input).rows.map(x=>row(x.id))})});await refreshTable({...options,cache:result.cache});assert.equal(plans,1);await refreshTable({...options,cache:result.cache,instruction:'Other requirement'});assert.equal(plans,2);
});
test('ineligible changing lists return to general refresh, and worker failure never returns partial HTML',async()=>{
 const options={html,template:tableTemplate(html),tile:{},plan:{},instruction:'',pool:new Jobs(3),generation:{generateText:async()=>({text:'{"fixedRows":false}'})},conversation:{generateText:async()=>{throw Error('failed');}}};
 const result=await refreshTable(options);assert.equal(result.html,undefined);assert.equal(result.cache.approved,false);
 await assert.rejects(refreshTable({...options,generation:{generateText:async()=>({text:'{"fixedRows":true}'})}}),/2 of 2 table-data tasks failed/);
});

test('supported stock table bypasses research models and fails closed on broken direct evidence',async()=>{
 const {sourceFingerprint}=await import('./refresh.mjs');
 const table='<p>Old</p><table><thead><tr><th>Stock</th><th>Price (USD)</th><th>Day change</th><th>Forward P/E</th><th>Div. yield</th></tr></thead><tbody><tr><th><a href="https://stockanalysis.com/stocks/aaa/">AAA</a></th><td>1</td><td class="gain">+1%</td><td>1</td><td>1%</td></tr></tbody></table>';
 const template=tableTemplate(table),plan={mode:'research',instructions:'Track these fields'},instruction='Refresh',cache={key:sourceFingerprint(JSON.stringify({template:template.key,plan,instruction})),approved:true};
 const ts=Date.parse('2026-01-02T21:00:00Z');const source=`<script>data={quote:{p:105,cl:100,cp:5,ts:${ts},u:"Jan 2, 2026, 4:00 PM EST",td:"2026-01-02",ms:"closed",uid:"AAA"},curr:{price:"USD"}}</script><table><tr><td>Forward PE</td><td>12</td></tr><tr><td>Dividend</td><td>n/a</td></tr></table>`;
 const options={html:table,template,tile:{},plan,instruction,cache,pool:new Jobs(3),generation:{generateText:()=>{throw Error('No model expected');}},conversation:{generateText:()=>{throw Error('No model expected');}},readStructuredSource:async url=>({url,text:source})};
 const result=await refreshTable(options);assert.equal(result.model,'Direct source (no LLM)');assert.match(result.html,/\$105.00/);assert.match(result.html,/N\/A/);
 await assert.rejects(refreshTable({...options,readStructuredSource:async()=>({text:'blocked'})}),/no model fallback/);
});
