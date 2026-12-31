// Account/Drive/map scoped draft attachments, not an authoritative revision store.
const DB='fictio-world-environment-attachments-v1';
const open=()=>new Promise<IDBDatabase|null>(resolve=>{
 if(typeof indexedDB==='undefined'){resolve(null);return;}
 try{const request=indexedDB.open(DB,1);request.onupgradeneeded=()=>request.result.createObjectStore('results');request.onsuccess=()=>resolve(request.result);request.onerror=request.onblocked=()=>resolve(null);}catch{resolve(null);}
});
export async function readEnvironment<T>(key:string):Promise<T|undefined>{
 const db=await open();if(!db)return undefined;
 return new Promise(resolve=>{try{const req=db.transaction('results','readonly').objectStore('results').get(key);req.onsuccess=()=>{db.close();resolve(req.result);};req.onerror=()=>{db.close();resolve(undefined);};}catch{db.close();resolve(undefined);}});
}
async function modify(action:(store:IDBObjectStore)=>void){
 const db=await open();if(!db)throw Error('無法保存本機地圖環境草稿');
 return new Promise<void>((resolve,reject)=>{try{const tx=db.transaction('results','readwrite');action(tx.objectStore('results'));tx.oncomplete=()=>{db.close();resolve();};tx.onerror=tx.onabort=()=>{db.close();reject(Error('無法保存本機地圖環境草稿'));};}catch(error){db.close();reject(error);}});
}
export function writeEnvironment(key:string,value:unknown){return modify(store=>{store.put(value,key);});}
export function deleteEnvironment(key:string){return modify(store=>{store.delete(key);});}
