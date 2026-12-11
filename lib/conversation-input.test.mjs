import test from 'node:test';
import assert from 'node:assert/strict';
import {conversationHistory,MESSAGE_MAX_CHARS} from './conversation-input.mjs';
test('history preserves long newest questions and drops only complete older turns',()=>{
 const messages=[{role:'user',text:'old'.repeat(60000)},{role:'assistant',text:'answer'},{role:'tool',text:'tool'},{role:'user',text:'x'.repeat(MESSAGE_MAX_CHARS-4)+'TAIL'}];
 assert.deepEqual(conversationHistory(messages),[messages[1],messages[3]]);
 assert.equal(conversationHistory(messages,{budget:100})[0].text,messages[3].text);
 assert.deepEqual(conversationHistory(messages,{maxMessages:1}),[messages[3]]);
});
