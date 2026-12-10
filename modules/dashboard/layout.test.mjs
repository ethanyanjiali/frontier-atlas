import test from 'node:test';import assert from 'node:assert/strict';
import {tileRowSpan} from '../../dist/dashboard/layout.js';
test('natural-height row spans round up to preserve the gutter without clipping fractional heights',()=>{
 assert.equal(tileRowSpan(200),216);assert.equal(tileRowSpan(200.4),217);assert.equal(tileRowSpan(0),16);
});
