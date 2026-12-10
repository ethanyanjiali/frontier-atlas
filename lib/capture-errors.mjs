import {HttpError} from './http.mjs';

// Only known codes/statuses cross this boundary, never messages, URLs or CLI output.
export function captureFailure(error,{integration=false,invalidResult=false}={}){
 if(!integration&&error instanceof HttpError)return error;
 const codes=new Set(),statuses=new Set(),names=new Set(),seen=new Set();let current=error;
 for(let depth=0;current&&depth<5&&!seen.has(current);depth++,current=current.cause){
  seen.add(current);codes.add(current.code);names.add(current.name);
  for(const status of [current.status,current.statusCode,current.response?.status])if(Number.isInteger(status))statuses.add(status);
 }
 const has=(...values)=>values.some(value=>codes.has(value));
 let code='CAPTURE_FETCH',message='Could not fetch the URL. Check network access or upload a saved copy.';
 if(integration){code='CAPTURE_INTEGRATION';message='Source integration failed. Check its CLI or Settings bridge diagnostics.';}
 if(invalidResult){code='CAPTURE_FORMAT';message='Source integration returned invalid capture content. Check its adapter output.';}
 else if(has('SOURCE_INTEGRATION_UNAVAILABLE')){code='CAPTURE_PLUGIN';message='Source integration could not load. Reapprove or reinstall it in Settings.';}
 else if(has('PROVIDER_BRIDGE_UNAVAILABLE')){code='CAPTURE_BRIDGE';message='Source bridge is not ready. Check its startup and sign-in diagnostics in Settings.';}
 else if(integration&&has('ENOENT')){code='CAPTURE_EXECUTABLE';message='Source integration executable was not found. Configure its absolute path in Settings.';}
 else if(integration&&has('EACCES','EPERM')){code='CAPTURE_PERMISSION';message='Source integration could not run. Check executable and operating-system permissions.';}
 else if(statuses.has(401)){code='CAPTURE_AUTH';message='Source authentication failed (HTTP 401). Sign in through the configured source integration.';}
 else if(statuses.has(403)){code='CAPTURE_ACCESS';message='Source access was denied (HTTP 403). Check the integration account and document access.';}
 else if(statuses.has(407)){code='CAPTURE_PROXY';message='Proxy authentication is required (HTTP 407). Check the Atlas or integration network configuration.';}
 else if(statuses.has(429)){code='CAPTURE_RATE_LIMIT';message='Source rate limit reached (HTTP 429). Retry later.';}
 else if(has('ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT')||names.has('TimeoutError')||names.has('AbortError')){code='CAPTURE_TIMEOUT';message='Source request timed out. Check the source integration, VPN and network connection.';}
 else if(has('ENOTFOUND','EAI_AGAIN')){code='CAPTURE_DNS';message='Source host could not be resolved. Check VPN and DNS access from Atlas or its integration.';}
 else if(has('DEPTH_ZERO_SELF_SIGNED_CERT','SELF_SIGNED_CERT_IN_CHAIN','UNABLE_TO_VERIFY_LEAF_SIGNATURE','UNABLE_TO_GET_ISSUER_CERT_LOCALLY','CERT_HAS_EXPIRED','ERR_TLS_CERT_ALTNAME_INVALID')){code='CAPTURE_TLS';message='Source TLS certificate validation failed. Check the integration runtime’s trusted certificates.';}
 else if(has('ECONNREFUSED','ECONNRESET','ENETUNREACH','EHOSTUNREACH')){code='CAPTURE_NETWORK';message='Source connection failed. Check the integration service, VPN and network access.';}
 return Object.assign(new HttpError(`${message} [${code}]`,502),{code});
}
