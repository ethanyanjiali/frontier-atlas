import test from 'node:test';import assert from 'node:assert/strict';import {inboxFolderName} from './folder-name.mjs';
test('readable Inbox names match graph folder naming and strip unsafe path characters',()=>{
 assert.equal(inboxFolderName('AI','11111111-2222-4333-8444-555555555555'),'AI--11111111');assert.equal(inboxFolderName('../Golf / notes','12345678-rest'),'Golf-notes--12345678');assert.equal(inboxFolderName('中文','12345678-rest'),'Graph--12345678');
});
