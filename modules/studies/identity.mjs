import {HttpError} from '../../lib/http.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function studyKey(artifactId,sourceKey=''){
 if(!uuid.test(artifactId)||sourceKey&&!uuid.test(sourceKey))throw new HttpError('Invalid Study source.',400);
 return artifactId+(sourceKey?':'+sourceKey:'');
}
export function studyIdentity(key){
 const [artifactId,sourceKey='',extra]=key.split(':');
 if(extra!==undefined)throw new HttpError('Invalid Study source.',400);
 studyKey(artifactId,sourceKey);return {artifactId,sourceKey};
}
