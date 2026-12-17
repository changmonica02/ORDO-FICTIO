// In-memory, account-scoped thumbnail cache. Never persisted.
export const imageCacheKey=file=>JSON.stringify([file?.libraryScope?.ownerId,file?.libraryScope?.driveId,file?.libraryScope?.rootFolderId??null,file?.libraryAssetId,file?.resourceKey??null]);
export class ImageBlobCache {
  #entries=new Map();
  #bytes=0;
  constructor({maxBytes=32*1024*1024,maxEntries=128,maxItemBytes=8*1024*1024,ttl=30_000,now=()=>Date.now()}={}){
    Object.assign(this,{maxBytes,maxEntries,maxItemBytes,ttl,now});
  }
  get(key,{fresh=true}={}){
    const entry=this.#entries.get(key);
    if(!entry||(fresh&&this.now()-entry.checkedAt>=this.ttl))return null;
    this.#entries.delete(key);this.#entries.set(key,entry);return entry;
  }
  set(key,blob,version){
    this.delete(key);
    if(!blob?.size||blob.size>this.maxItemBytes||blob.size>this.maxBytes)return;
    this.#entries.set(key,{blob,version,checkedAt:this.now()});this.#bytes+=blob.size;
    while(this.#entries.size>this.maxEntries||this.#bytes>this.maxBytes)this.delete(this.#entries.keys().next().value);
  }
  delete(key){const old=this.#entries.get(key);if(old){this.#bytes-=old.blob.size;this.#entries.delete(key);}}
  clear(){this.#entries.clear();this.#bytes=0;}
}
// Keep URLs alive while their elements are attached. Multiple elements share one URL per Blob.
export class ImageUrls {
  #blobs=new Map();
  #nodes=new Map();
  constructor({create=blob=>URL.createObjectURL(blob),revoke=url=>URL.revokeObjectURL(url)}={}){this.create=create;this.revoke=revoke;}
  attach(node,blob,owner,key){
    const old=this.#nodes.get(node);
    if(old?.blob===blob&&old.owner===owner&&old.key===key)return old.url;
    this.release(node);
    let entry=this.#blobs.get(blob);
    if(!entry){entry={url:this.create(blob),count:0};this.#blobs.set(blob,entry);}
    entry.count++;
    this.#nodes.set(node,{blob,url:entry.url,owner,key});
    node.src=entry.url;return entry.url;
  }
  has(node){return this.#nodes.has(node);}
  release(node,{clear=false}={}){
    const record=this.#nodes.get(node);if(!record)return;
    this.#nodes.delete(node);
    if(clear&&node.src===record.url)node.removeAttribute('src');
    const entry=this.#blobs.get(record.blob);
    if(--entry.count===0){this.revoke(entry.url);this.#blobs.delete(record.blob);}
  }
  sweep(){for(const node of this.#nodes.keys())if(!node.isConnected)this.release(node);}
  clearOwner(owner){for(const [node,record] of this.#nodes)if(record.owner===owner)this.release(node,{clear:true});}
  clearKey(owner,key){for(const [node,record] of this.#nodes)if(record.owner===owner&&record.key===key)this.release(node,{clear:true});}
}
