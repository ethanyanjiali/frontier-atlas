export const appearanceKey='atlas.appearance';
export const appearanceModes=['system','light','dark'];
export const normalizeAppearance=value=>appearanceModes.includes(value)?value:'system';
// Injected ports keep appearance independent of feature records and APIs.
export function createAppearance({read=()=>null,write=()=>{},apply=()=>{},subscribe=()=>()=>{},native}={}){
 let current=normalizeAppearance(read()),version=0,disposed=false;
 const listeners=new Set();
 const update=value=>{if(disposed)return;current=normalizeAppearance(value);apply(current);for(const listener of listeners)listener(current);};
 update(current);
 const offStorage=subscribe(value=>{version++;update(value);});
 const offNative=native?.subscribe?.(value=>{version++;try{write(value);}catch{}update(value);});
 const startVersion=version;
 const ready=native?.read?Promise.resolve().then(()=>native.read()).then(value=>{if(version!==startVersion||disposed)return;try{write(value);}catch{}update(value);}).catch(()=>{}):Promise.resolve();
 return {
  get value(){return current;}, ready,
  async set(value){if(!appearanceModes.includes(value))throw Error('Choose System, Light or Dark.');const request=++version;if(native?.write)await native.write(value);if(request!==version&&current!==value)return;try{write(value);}catch{}update(value);},
  onChange(listener){listeners.add(listener);listener(current);return ()=>listeners.delete(listener);},
  dispose(){disposed=true;offStorage?.();offNative?.();listeners.clear();}
 };
}
