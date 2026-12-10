import test from 'node:test';
import assert from 'node:assert/strict';
import {savedFigure} from './figures.js';
test('saved Atlas HTML diagrams decode with bounded sizing',()=>{
 assert.deepEqual(savedFigure(JSON.stringify({format:'html',title:'Career',html:'<svg></svg>',height:800})),{title:'Career',html:'<svg></svg>',height:800});
 assert.equal(savedFigure('{"format":"html","html":"test","height":9000}').height,1200);
 assert.throws(()=>savedFigure('bad'));
 assert.throws(()=>savedFigure('{"format":"unknown"}'));
});
import {figureForCode} from './figures.js';
import {marked} from 'marked';
test('saved SVG and HTML render across fence labels, ordinary code remains code',()=>{
 for(const language of ['atlas-html','svg','xml','']) {
  const token=marked.lexer('```'+language+'\n<svg viewBox="0 0 100 80"><circle cx="20" cy="20" r="10"/></svg>\n```')[0];
  assert.equal(figureForCode(token.text,token.lang).title,'Diagram');
 }
 for(const language of ['atlas-html','html','']) assert.match(figureForCode('<style>.nv{color:red}</style><section>Diagram</section>',language).html,/<section>/);
 assert.equal(figureForCode('const x = 2','javascript'),null);
 assert.equal(figureForCode('<section>Example</section>','html-source'),null);
 assert.equal(figureForCode('print("hi")',''),null);
});
