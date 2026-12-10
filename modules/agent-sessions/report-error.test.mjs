import {test} from 'node:test';import assert from 'node:assert/strict';
import {claudeReportError} from './report-error.mjs';
test('native diagnostics distinguish actionable failures without echoing private output',()=>{
 for(const [input,expected] of [['429 rate limit exceeded','rate-limited'],['Not logged in','sign-in'],['No conversation found','find the connected'],['unknown option --safe-mode','Update the selected'],['prompt is too long','context limit'],['unexpected failure','previous timeline were kept']]){
 const message=claudeReportError({stderr:input+' secret-value /private/session',stdout:''});assert.match(message,new RegExp(expected));assert.doesNotMatch(message,/secret-value|\/private/);
 }
 assert.match(claudeReportError({stdout:JSON.stringify({is_error:true,result:'API Error: 401 unauthorized'})}),/sign-in/);
});
