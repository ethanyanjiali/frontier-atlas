import test from 'node:test';import assert from 'node:assert/strict';import {sourceDateContext} from './source-date.mjs';
test('yearless social publication labels use capture year, not reanalysis year',()=>{
 for(const host of ['facebook.com','team.workplace.com','work.meta.com','www.rednote.com','www.xiaohongshu.com']){const c=sourceDateContext({source:{originalUrl:'https://'+host+'/post'},createdAt:'2026-11-19T12:00:00Z'});assert.equal(c.currentYearAtCapture,2026);assert.match(c.rule,/day-precision/);assert.match(c.rule,/post body/);}
 for(const originalUrl of ['https://example.com','https://workplace.com.attacker.com','https://rednote.com.attacker.com','invalid'])assert.equal(sourceDateContext({source:{originalUrl},createdAt:'2026-11-19T12:00:00Z'}),null);
 assert.equal(sourceDateContext({source:{originalUrl:'https://facebook.com/post'},createdAt:'invalid'}),null);
});
test('release dates in long documentation footers reach date evidence',async()=>{
 const {dateEvidence}=await import('./source-date.mjs');const result=dateEvidence('Body\n'.repeat(10000)+'Example SDK 3.2 release date: 2026-11-10');assert.equal(result.length,1);assert.match(result[0].excerpt,/3.2 release date: 2026-11-10/);
});

test('arXiv version dates require a matching paper, page, version and calendar date',async()=>{
 const {arxivPublication}=await import('./arxiv.mjs');
 const url='https://arxiv.org/abs/2306.12345v2';
 const stamp='arXiv:2306.12345v2  [cs.CL]  9 Feb 2024';
 const read=(text,originalUrl=url,page=1,end=text.length)=>arxivPublication({originalUrl},{text,pageRanges:[{page,start:0,end}]});
 assert.equal(read(stamp).value,'2024-02-09');
 assert.equal(read('arXiv:hep-th/9801001v1 [hep-th] 2 Jan 1998','https://arxiv.org/pdf/hep-th/9801001').value,'1998-01-02');
 assert.equal(read(stamp,url+'x'),undefined);
 assert.equal(read(stamp,'https://arxiv.org.example/pdf/2306.12345'),undefined);
 assert.equal(read(stamp.replace('v2','v1')),undefined);
 assert.equal(read(stamp.replace('12345','99999')),undefined);
 assert.equal(read(stamp.replace('9 Feb','30 Feb')),undefined);
 assert.equal(read(stamp,url,2),undefined);
 assert.equal(read('Body\n\n'+stamp,url,1,4),undefined);
 assert.equal(read('Submitted 9 Feb 2024'),undefined);
 assert.equal(read(stamp+' '+stamp.replace('9 Feb','7 Feb')),undefined);
});
