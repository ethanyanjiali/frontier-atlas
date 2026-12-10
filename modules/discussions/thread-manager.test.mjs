import test from 'node:test';
import assert from 'node:assert/strict';
import {hasConversationContent} from '../../dist/discussions/thread-manager.js';

test('empty opened and renamed chats do not appear in conversation history',()=>{
 for(const thread of [{},{messages:[],title:'New discussion'},{messages:[],title:'Renamed',contexts:[{id:'source'}]},{messages:[],composer:'  \n',draft:' '},{messages:[],archivedAt:'2026-11-16'}])assert.equal(hasConversationContent(thread),false);
});
test('conversation history preserves sent messages, unsent drafts and active runs',()=>{
 for(const thread of [{messages:[{role:'user',text:'Question'}]},{messages:[{role:'assistant',text:'Forked reply'}]},{composer:'Unsent idea'},{draft:'Legacy saved draft'},{run:{status:'running'}}])assert.equal(hasConversationContent(thread),true);
});
