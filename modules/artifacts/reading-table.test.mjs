import test from 'node:test';import assert from 'node:assert/strict';import PDFDocument from 'pdfkit';import {getDocumentProxy} from 'unpdf';import {articleContent} from './article.mjs';import {renderArticleTable} from './reading-table.mjs';
test('benchmark tables retain cells, line breaks and spans; PDF lays columns out horizontally on a wide page',async()=>{
 const article=articleContent('<article><table><tr><th>Benchmark</th><th>Stock</th><th>Looped 2</th><th>Looped 3</th><th>LoopCD</th><th>Delta</th></tr><tr><td>AIME</td><td>90.0%<br>19.6k tokens</td><td>86.7%</td><td>86.7%</td><td>93.3%</td><td>-49%</td></tr></table></article>');
 const table=article.blocks[0];assert.equal(table.type,'table');assert.equal(table.rows.length,2);assert.equal(table.rows[1][1].text,'90.0%\n19.6k tokens');assert.equal(table.rows[0][0].header,true);
 const doc=new PDFDocument({margin:48}),chunks=[];const complete=new Promise((resolve,reject)=>{doc.on('data',c=>chunks.push(c));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject);});renderArticleTable(doc,table);doc.end();const pdf=await getDocumentProxy(new Uint8Array(await complete));
 try{let found=false;for(let i=1;i<=pdf.numPages;i++){const page=await pdf.getPage(i),text=await page.getTextContent(),cells=text.items.filter(x=>'str'in x),first=cells.find(x=>x.str==='Benchmark'),second=cells.find(x=>x.str==='Stock');if(!first||!second)continue;found=true;assert.ok(page.view[2]>page.view[3]);assert.ok(second.transform[4]>first.transform[4]+50);assert.ok(Math.abs(second.transform[5]-first.transform[5])<1);assert.ok(cells.some(x=>x.str==='AIME'));assert.ok(cells.some(x=>x.str==='93.3%'));assert.ok(!cells.some(x=>x.str.includes(' | ')));}assert.equal(found,true);}finally{await pdf.destroy?.();}
});

test('deal-sheet definition lists render paired labels and values on the same PDF row',async()=>{
 const article=articleContent('<article><h2>Deal Sheet</h2><dl><div><dt>Round</dt><dd>Series A</dd></div><div><dt>Raised / Value</dt><dd>$112.5M / not disclosed</dd></div><div><dt>Investors</dt><dd>Investor One, Investor Two, Investor Three</dd></div></dl></article>');
 const table=article.blocks[1];assert.equal(table.definitionList,true);assert.equal(table.rows.length,3);assert.equal(article.blocks.length,2);
 const doc=new PDFDocument({margin:48}),chunks=[];const complete=new Promise(resolve=>{doc.on('data',c=>chunks.push(c));doc.on('end',()=>resolve(Buffer.concat(chunks)));});renderArticleTable(doc,table);doc.end();
 const pdf=await getDocumentProxy(new Uint8Array(await complete)),page=await pdf.getPage(1),content=await page.getTextContent();
 const label=content.items.find(x=>x.str==='Round'),value=content.items.find(x=>x.str==='Series A');assert.ok(label&&value);assert.ok(Math.abs(label.transform[5]-value.transform[5])<1);assert.ok(value.transform[4]>label.transform[4]+100);assert.ok(page.view[3]>page.view[2]);await pdf.destroy?.();
});
