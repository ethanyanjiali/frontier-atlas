import test from 'node:test';
import assert from 'node:assert/strict';
import {captureFailure} from './capture-errors.mjs';
import {HttpError} from './http.mjs';

test('capture failures expose only known reason codes, never internal source or credential details',()=>{
 const secret='https://private.example/document/private-id?token=secret';
 const cases=[
  [{code:'ENOENT'},'CAPTURE_EXECUTABLE'],[{code:'EACCES'},'CAPTURE_PERMISSION'],
  [{status:401},'CAPTURE_AUTH'],[{statusCode:403},'CAPTURE_ACCESS'],[{response:{status:407}},'CAPTURE_PROXY'],
  [{status:429},'CAPTURE_RATE_LIMIT'],[{name:'TimeoutError'},'CAPTURE_TIMEOUT'],
  [{code:'ETIMEDOUT'},'CAPTURE_TIMEOUT'],[{code:'ENOTFOUND'},'CAPTURE_DNS'],
  [{code:'UNABLE_TO_GET_ISSUER_CERT_LOCALLY'},'CAPTURE_TLS'],[{code:'ECONNREFUSED'},'CAPTURE_NETWORK'],
  [{code:'SOURCE_INTEGRATION_UNAVAILABLE'},'CAPTURE_PLUGIN'],[{code:'PROVIDER_BRIDGE_UNAVAILABLE'},'CAPTURE_BRIDGE'],
  [{code:1,stderr:secret},'CAPTURE_INTEGRATION'],[{code:secret},'CAPTURE_INTEGRATION']
 ];
 for(const [detail,code] of cases){
  const failure=captureFailure(Object.assign(Error(secret),detail),{integration:true});
  assert.equal(failure.status,502);assert.equal(failure.code,code);assert.ok(failure.message.includes('['+code+']'));
  assert.doesNotMatch(failure.message,/private-id|token=secret|private\.example/);assert.equal(failure.cause,undefined);
 }
 const cycle=Error(secret);cycle.cause=cycle;assert.equal(captureFailure(cycle).code,'CAPTURE_FETCH');
 const nested=Error('fetch failed',{cause:Object.assign(Error(secret),{code:'ENOTFOUND'})});assert.equal(captureFailure(nested).code,'CAPTURE_DNS');
});

test('application errors remain specific; untrusted integration validation errors are sanitized',()=>{
 const existing=new HttpError('Read-only graph',423);assert.equal(captureFailure(existing),existing);
 const format=captureFailure(Error('private source body'),{integration:true,invalidResult:true});assert.equal(format.code,'CAPTURE_FORMAT');assert.doesNotMatch(format.message,/private source body/);
 assert.equal(captureFailure(new HttpError('private source body',403),{integration:true}).code,'CAPTURE_ACCESS');
});
