// Normalize Electron's async object result to the string contract used by the store.
export function credentialCrypto(safeStorage,platform=process.platform){return {
 async encrypt(text){
  const available=safeStorage.isAsyncEncryptionAvailable?await safeStorage.isAsyncEncryptionAvailable():safeStorage.isEncryptionAvailable();
  if(!available||platform==='linux'&&safeStorage.getSelectedStorageBackend?.()==='basic_text')throw Error('OS credential encryption is unavailable. No plaintext credentials will be saved.');
  return safeStorage.encryptStringAsync?await safeStorage.encryptStringAsync(text):safeStorage.encryptString(text);
 },
 async decrypt(bytes){
  if(!safeStorage.decryptStringAsync)return safeStorage.decryptString(bytes);
  const value=await safeStorage.decryptStringAsync(bytes);
  if(typeof value?.result!=='string')throw Error('OS credential decryption did not return a string.');
  return value.result;
 }
};}
