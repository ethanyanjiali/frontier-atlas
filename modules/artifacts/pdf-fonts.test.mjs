import test from 'node:test';import assert from 'node:assert/strict';import {pdfTextFont,pdfTextAscent} from './pdf-fonts.mjs';
test('PDF ascent uses finite metrics and falls back for missing or nonfinite Type 3 metrics',()=>{
 assert.equal(pdfTextAscent({ascent:.92,descent:-.2}),.92);
 assert.equal(pdfTextAscent({ascent:NaN,descent:-.25}),.75);
 assert.equal(pdfTextAscent({descent:0}),1);
 for(const ascent of [undefined,null,NaN,Infinity,-Infinity]){
  for(const descent of [undefined,null,NaN,Infinity,-Infinity])assert.equal(pdfTextAscent({ascent,descent}),.8);
 }
 assert.equal(pdfTextAscent(),.8);
});
test('PDF selection font retains serif face and style without accepting arbitrary CSS',()=>{
 assert.deepEqual(pdfTextFont('DAAAAA+Georgia','serif'),{fontFamily:'Georgia, serif',fontWeight:'400',fontStyle:'normal'});
 assert.deepEqual(pdfTextFont('ABCDEF+Times-BoldItalic','serif'),{fontFamily:'"Times New Roman", serif',fontWeight:'700',fontStyle:'italic'});
 assert.equal(pdfTextFont('unknown;bad','serif').fontFamily,'serif');
});
