import test from 'node:test';
import assert from 'node:assert/strict';
import {sourceTableParts,sourceTableMarkup} from '../../dist/studies/source-tables.js';
import {passageImages} from '../../dist/studies/source-images.js';

test('tables preserve every source character and exact UTF-16 cell ranges',()=>{
 const text='Intro 🧪\r\n\r\n| Name | Detail |\r\n| :--- | ---: |\r\n| Alpha | Unicode 🧪 |\r\n| Beta | saved value |\r\n\r\nAfter',offset=27;
 const parts=sourceTableParts(text,offset),tables=parts.filter(p=>p.table);
 assert.equal(parts.map(p=>p.text).join(''),text);assert.equal(tables.length,1);
 assert.deepEqual(tables[0].table.align,['left','right']);assert.equal(tables[0].table.rows.length,2);
 for(const part of parts)assert.equal(text.slice(part.start-offset,part.end-offset),part.text);
 for(const row of [tables[0].table.header,...tables[0].table.rows])for(const cell of row)assert.equal(text.slice(cell.start-offset,cell.end-offset),cell.text);
 assert.equal(tables[0].table.rows[0][1].start,offset+text.indexOf('Unicode'));
});

test('recognizes optional boundary pipes and escaped pipes, without treating prose or fenced code as tables',()=>{
 const table='Name | Detail\n--- | :---:\nAlpha | left \\| right\n';
 assert.equal(sourceTableParts(table)[0].table.rows[0][1].text,'left \\| right');
 for(const text of ['a | b\njust prose\n','```markdown\n'+table+'```\n','~~~\n'+table+'~~~\n']){
  assert.equal(sourceTableParts(text).some(p=>p.table),false);assert.equal(sourceTableParts(text).map(p=>p.text).join(''),text);
 }
 assert.equal(sourceTableParts('```\ncode\n```\n'+table).filter(p=>p.table).length,1);
 const mismatched=table+'too | many | columns\n';assert.equal(sourceTableParts(mismatched).at(-1).text,'too | many | columns\n');
});

test('table renderer uses escaped source markup and individually anchored cells',()=>{
 const text='| Column | Value |\n|---|---|\n| Example | <script>bad</script> |\n';
 const html=sourceTableMarkup({text,start:100,end:100+text.length},b=>b.text.replaceAll('<','&lt;').replaceAll('>','&gt;'));
 assert.match(html,/<thead><tr><th scope="col"/);assert.match(html,/<tbody><tr><td/);
 assert.match(html,/&lt;script&gt;bad/);assert.doesNotMatch(html,/<script>/);
 assert.match(html,new RegExp('data-start="'+(100+text.indexOf('<script>'))+'"'));
 assert.equal((html.match(/class="source-block"/g)||[]).length,4);assert.doesNotMatch(html,/---/);
});

test('contextual images within a table follow the complete table without splitting its rows',()=>{
 const text='| Column | Value |\n|---|---|\n| Example | saved |\n';
 const block=sourceTableParts(text)[0],image={url:'fixture',at:text.indexOf('| Example'),placement:'inline'};
 assert.deepEqual(passageImages(block,[image]),[block,{image}]);
});
