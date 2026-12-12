/**
 * The server keys a download receipt by request ID. Reserve the request and
 * local work IDs together so an unacknowledged request can be retried safely.
 */
export function reserveResourceDownload(storage,key,createId=()=>crypto.randomUUID()){
 let saved;
 try{saved=JSON.parse(storage?.getItem(key)??'null');}catch{}
 if(typeof saved?.requestId==='string'&&typeof saved?.itemId==='string')return saved;
 const receipt={requestId:createId(),itemId:createId()};
 storage?.setItem(key,JSON.stringify(receipt));
 return receipt;
}
