// Private to this extension origin; no extra Chrome permission or remote upload.
export function createAppearanceStore(indexedDB=globalThis.indexedDB){
 let connection;
 function open(){
  return connection??=(new Promise((resolve,reject)=>{
   const request=indexedDB.open('zeta-scene-appearances',1);
   request.onupgradeneeded=()=>request.result.createObjectStore('portraits');
   request.onerror=()=>reject(request.error);
   request.onblocked=()=>reject(new Error('이미지 저장소가 다른 창에서 사용 중이에요.'));
   request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();connection=null;};resolve(db);};
  })).catch(error=>{connection=null;throw error;});
 }
 async function run(mode,operation){
  const db=await open();
  return new Promise((resolve,reject)=>{
   const transaction=db.transaction('portraits',mode),request=operation(transaction.objectStore('portraits'));
   transaction.oncomplete=()=>resolve(request.result??null);
   transaction.onabort=transaction.onerror=()=>reject(transaction.error||request.error);
  });
 }
 return {get:key=>run('readonly',s=>s.get(key)),put:(key,value)=>run('readwrite',s=>s.put(value,key)),delete:key=>run('readwrite',s=>s.delete(key))};
}
