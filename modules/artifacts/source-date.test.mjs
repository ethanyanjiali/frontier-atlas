import test from 'node:test';import assert from 'node:assert/strict';import {sourceDateContext} from './source-date.mjs';
test('yearless social publication labels use capture year, not reanalysis year',()=>{
 for(const host of ['facebook.com','team.workplace.com','work.meta.com','www.rednote.com','www.xiaohongshu.com']){const c=sourceDateContext({source:{originalUrl:'https://'+host+'/post'},createdAt:'2026-11-19T12:00:00Z'});assert.equal(c.currentYearAtCapture,2026);assert.match(c.rule,/day-precision/);assert.match(c.rule,/post body/);}
 for(const originalUrl of ['https://example.com','https://workplace.com.attacker.com','https://rednote.com.attacker.com','invalid'])assert.equal(sourceDateContext({source:{originalUrl},createdAt:'2026-11-19T12:00:00Z'}),null);
 assert.equal(sourceDateContext({source:{originalUrl:'https://facebook.com/post'},createdAt:'invalid'}),null);
});
test('release dates in long documentation footers reach date evidence',async()=>{
 const {dateEvidence}=await import('./source-date.mjs');const result=dateEvidence('Body\n'.repeat(10000)+'Example SDK 3.2 release date: 2026-11-10');assert.equal(result.length,1);assert.match(result[0].excerpt,/3.2 release date: 2026-11-10/);
});
