import test from 'node:test';import assert from 'node:assert/strict';
import {parseStockSource,supportsStockTable,directStockRows} from './stock-source.mjs';import {Jobs} from './jobs.mjs';
const url='https://stockanalysis.com/stocks/aaa/',ts=Date.parse('2026-01-02T21:00:00Z'),now=ts+3600000;
const page=(symbol='AAA')=>`<link rel="canonical" href="https://stockanalysis.com/stocks/${symbol.toLowerCase()}/"><script>data={quote:{p:105,cl:100,cp:5,ts:${ts},u:"Jan 2, 2026, 4:00 PM EST",td:"2026-01-02",ms:"closed",uid:"${symbol}",ec:-.07},curr:{price:"USD"}}</script><table><tr><td>Forward PE</td><td>12.50</td></tr><tr><td>Dividend</td><td>$1.05 (1.00%)</td></tr></table>`;
const template={headers:['Stock','Price (USD)','Day change','Forward P/E','Div. yield'],rows:[{id:0,url}]};
test('direct parser reads literal source values, times and missing fields without inventing numbers',()=>{
 assert.equal(supportsStockTable(template),true);assert.equal(supportsStockTable({...template,headers:['Other']}),false);
 const row=parseStockSource(page(),url,{now});assert.deepEqual(row.cells,['$105.00','+5.00%','12.50×','1.00%']);assert.match(row.asOf,/regular-session close/);
 const missing=parseStockSource(page().replace('12.50','n/a').replace('$1.05 (1.00%)','n/a'),url,{now});assert.deepEqual(missing.cells.slice(2),['N/A','N/A']);assert.match(missing.note,/not assumed to be zero/);
 const conflict=parseStockSource(page().replace('cp:5','cp:7'),url,{now:now+4*86400000});assert.match(conflict.note,/differs/);assert.match(conflict.note,/older than 72/);assert.equal(conflict.cells[1],'+7.00%');
});
test('source changes, wrong listings, currency, code expressions and invalid times fail closed',()=>{
 for(const html of [page().replace('uid:"AAA"','uid:"BBB"'),page().replace('stocks/aaa/','stocks/bbb/'),page().replace('price:"USD"','price:"EUR"'),page().replace('p:105','p:(globalThis.pwned=1)'),page().replace('Forward PE','Unknown field'),page().replace(`ts:${ts}`,`ts:${now+900000}`),page().replace('2026-01-02','2026-01-01'),page().replace('4:00 PM','3:00 PM'),page().replace('1.00%','1..0%')])assert.throws(()=>parseStockSource(html,url,{now}));assert.equal(globalThis.pwned,undefined);
});
test('direct fetch uses the shared pool, preserves order and rejects one failed row atomically',async()=>{
 const pool=new Jobs(2),rows=['aaa','bbb','ccc'].map((s,id)=>({id,url:`https://stockanalysis.com/stocks/${s}/`}));let active=0,peak=0;
 const result=await directStockRows({template:{rows},pool,readSource:async url=>{active++;peak=Math.max(active,peak);await new Promise(r=>setTimeout(r,2));active--;return {url,text:page(url.split('/')[4].toUpperCase())};}});assert.equal(peak,2);assert.deepEqual(result.map(x=>x.id),[0,1,2]);
 await assert.rejects(directStockRows({template:{rows},pool,readSource:async url=>({url,text:url.includes('/bbb/')?'blocked':page(url.split('/')[4].toUpperCase())})}),/no model fallback/);
});

