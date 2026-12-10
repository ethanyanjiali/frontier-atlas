import {execFileSync,spawnSync} from 'node:child_process';
export function signingOptions(env=process.env,{requireNotary=true}={}){
 const identity=env.ATLAS_SIGNING_IDENTITY?.trim(),profile=env.ATLAS_NOTARY_PROFILE?.trim();
 if(!identity&&!profile)return null;
 if(!identity?.startsWith('Developer ID Application: ')||(requireNotary&&!profile))throw Error('Set ATLAS_SIGNING_IDENTITY to the Developer ID Application identity and ATLAS_NOTARY_PROFILE to a stored notarytool Keychain profile.');
 return {identity,profile};
}
export function verifyPublicSignature(app,{run=execFileSync,inspect=spawnSync}={}){
 run('/usr/bin/codesign',['--verify','--deep','--strict',app],{stdio:'pipe'});
 const result=inspect('/usr/bin/codesign',['-d','--verbose=4',app],{encoding:'utf8'}),text=String(result.stderr||'');
 if(result.status!==0||!/^Authority=Developer ID Application: /m.test(text)||!/^TeamIdentifier=[A-Z0-9]{10}$/m.test(text)||!text.includes('runtime'))throw Error('Public releases require a Developer ID Application signature with hardened runtime.');
 return {teamId:/^TeamIdentifier=([A-Z0-9]{10})$/m.exec(text)[1]};
}
