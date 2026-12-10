import test from 'node:test';
import assert from 'node:assert/strict';
import {readingSections,sectionTree,textMatches} from '../../dist/studies/outline.js';
import {transcriptTurns} from '../../dist/studies/transcript.js';
import {StudyService,sourceBlocks} from './service.mjs';
test('reading granularity changes source groups without dropping or adding passages',()=>{
 const sections=[{title:'Supply',group:'GPU market',start:0,end:2},{title:'Controls',omitted:true,start:3,end:3},{title:'Rental prices',group:'GPU market',start:4,end:5},{title:'Credit risk',group:'Financing',start:6,end:8},{title:'Conclusion',start:9,end:9}];
 const before=structuredClone(sections),broad=readingSections(sections),detail=readingSections(sections,'detailed');
 assert.equal(broad.length,3);assert.equal(detail.length,4);assert.equal(broad[0].title,'GPU market');assert.equal(detail[0].title,'Supply');
 assert.deepEqual(broad.flatMap(s=>s.ranges),detail.flatMap(s=>s.ranges));assert.deepEqual(broad[0].ranges,[{start:0,end:2},{start:4,end:5}]);assert.deepEqual(sections,before);
});
test('flattened transcript separates speaker turns and preserves exact annotation offsets',()=>{
 const source='Saved article.  Speaker 1  Hello there.  Speaker 4  A reply.\n\nSpeaker 1  Next question?';
 const turns=transcriptTurns(source,100);assert.deepEqual(turns.map(t=>t.speaker),['','Speaker 1','Speaker 4','Speaker 1']);assert.equal(turns.map(t=>t.text).join(''),source);
 for(const t of turns)assert.equal(source.slice(t.start-100,t.end-100),t.text);
 const blocks=sourceBlocks(source);assert.equal(blocks.map(b=>b.text).join(''),source);assert.ok(blocks.every(b=>(b.text.match(/Speaker \d/g)||[]).length<=1));
 const named=transcriptTurns('Joe Smith: Hello\nTracy Jones: Hi');assert.equal(named.length,2);assert.equal(named[1].speaker,'Tracy Jones:');assert.equal(transcriptTurns('The speaker explains the evidence.').length,1);
});

test('detailed hierarchy preserves consecutive parent groups and child order',()=>{
 const sections=[{title:'One',group:'Market'},{title:'Two',group:'Market'},{title:'Standalone'},{title:'Three',group:'Market'}];
 const tree=sectionTree(sections,true);assert.equal(tree.length,3);assert.equal(tree[0].title,'Market');assert.deepEqual(tree[0].children,[{index:0},{index:1}]);assert.deepEqual(tree[1],{index:2});assert.equal(tree[2].id,'group-3');assert.deepEqual(sectionTree(sections,false),sections.map((_,index)=>({index})));
});

test('source search is literal, case-insensitive and preserves UTF-16 offsets',()=>{
 assert.deepEqual(textMatches('GPU gpu','gpu'),[{start:0,end:3},{start:4,end:7}]);assert.deepEqual(textMatches('a+b [x]','a+b'),[{start:0,end:3}]);assert.deepEqual(textMatches('😀GPU','gpu'),[{start:2,end:5}]);assert.deepEqual(textMatches('Anything','  '),[]);assert.deepEqual(textMatches('A.b','.'),[{start:1,end:2}]);
});

 test('organization units never detach multiline speaker labels or split continuous paragraphs',()=>{
 const paragraph='A continuous paragraph '+ 'with detail '.repeat(400);
 const source=paragraph+'\n\nSpeaker 1\nThe speaker begins.\nAnd continues on another line.\n\nSpeaker 2\nA reply.';
 const blocks=sourceBlocks(source);assert.equal(blocks.length,3);assert.equal(blocks.map(b=>b.text).join(''),source);
 assert.ok(blocks[1].text.startsWith('Speaker 1\nThe speaker'));assert.ok(blocks[1].text.includes('And continues'));assert.ok(blocks[0].text.includes(paragraph));
 });

test('whole-document categories preserve detailed sections and reject flattened categories',async()=>{
 const sections=Array.from({length:8},(_,i)=>({title:'Detail '+i,summary:'Specific topic',start:i*2,end:i*2+1}));
 const fake={structureModel:{generateText:async()=>({text:JSON.stringify({groups:[{title:'Markets',summary:'Market context',start:0,end:3},{title:'Financing',summary:'Credit context',start:4,end:7}]})})}};
 const grouped=await StudyService.prototype.groupSections.call(fake,'Document',sections);
 assert.deepEqual(grouped.map(({group,groupSummary,...s})=>s),sections);assert.equal(new Set(grouped.map(s=>s.group)).size,2);
 fake.structureModel.generateText=async()=>({text:JSON.stringify({groups:sections.map((s,i)=>({...s,start:i,end:i}))})});
 await assert.rejects(StudyService.prototype.groupSections.call(fake,'Document',sections),/fewer broad topics/);
});
