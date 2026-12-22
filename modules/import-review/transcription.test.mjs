import test from 'node:test';
import assert from 'node:assert/strict';
import {recordingTranscriber} from './transcription.mjs';

test('GPT-Transcribe uses a single expected language, no Whisper segment parameters and no fallback',async()=>{
 const sent=[];
 const adapter=recordingTranscriber({readKey:async()=>'fixture',fetchImpl:async(url,{body})=>{
  assert.equal(url,'https://api.openai.com/v1/audio/transcriptions');
  assert.equal(body.get('model'),'gpt-transcribe');
  for(const field of ['language','response_format','timestamp_granularities[]'])assert.equal(body.has(field),false);
  sent.push(body.getAll('languages[]'));
  return {ok:true,text:async()=>JSON.stringify({text:'hello'})};
 }});
 assert.equal(adapter.rate,0.0045);
 for(const language of ['zh','en'])await adapter.extract(Buffer.from('audio'),'audio/wav','audio.wav',[],language);
 await assert.rejects(adapter.extract(Buffer.from('audio'),'audio/wav','audio.wav',[],'es'));
 assert.deepEqual(sent,[['cmn'],['en']]);
});
