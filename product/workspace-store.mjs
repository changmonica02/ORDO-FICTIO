const databaseName='fictio-workspace';
const schema=2;
const cacheLifetime=3600_000;
const maxCacheBytes=12_000_000;
const openings=new Map();
const storageTimeout=12000;
const storageError=()=>new Error('瀏覽器儲存空間回應逾時，未同步資料仍保留');
function database(name=databaseName){
  if(openings.has(name))return openings.get(name);
  const opening=new Promise((resolve,reject)=>{
    const request=globalThis.indexedDB.open(name,schema);
    let expired=false;
    const timer=setTimeout(()=>{expired=true;reject(storageError());},storageTimeout);
    request.onupgradeneeded=()=>{
      if(expired){request.transaction.abort();return;}
      const db=request.result;
      if(!db.objectStoreNames.contains('cache'))db.createObjectStore('cache');
      for(const name of ['operations','purges']){
        if(!db.objectStoreNames.contains(name))
          db.createObjectStore(name,{keyPath:['scope','id']}).createIndex('scope','scope');
      }
    };
    request.onsuccess=()=>{
      const db=request.result;
      clearTimeout(timer);
      if(expired){db.close();return;}
      db.onversionchange=()=>{db.close();openings.delete(name);};
      resolve(db);
    };
    request.onerror=()=>{clearTimeout(timer);reject(request.error);};
    request.onblocked=()=>{clearTimeout(timer);expired=true;reject(new Error('請關閉舊版 FICTIO 分頁以更新瀏覽器儲存空間'));};
  }).catch(error=>{if(openings.get(name)===opening)openings.delete(name);throw error;});
  openings.set(name,opening);return opening;
}
async function transact(name,mode,action,dbName){
  const db=await database(dbName);
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(name,mode);
    const request=action(tx.objectStore(name));
    const timer=setTimeout(()=>{try{tx.abort();}catch{}reject(storageError());},storageTimeout);
    tx.oncomplete=()=>{clearTimeout(timer);resolve(request.result);};
    tx.onabort=()=>{clearTimeout(timer);reject(tx.error??new Error('瀏覽器無法保存創作資料'));};
  });
}

async function changeOperation(scope,id,change,name='operations',dbName){
  const db=await database(dbName);
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(name,'readwrite');
    const table=tx.objectStore(name);
    const read=table.get([scope,id]);
    let result;
    read.onsuccess=()=>{
      result=change(read.result);
      if(result)table.put(result);
    };
    const timer=setTimeout(()=>{try{tx.abort();}catch{}reject(storageError());},storageTimeout);
    tx.oncomplete=()=>{clearTimeout(timer);resolve(result);};
    tx.onabort=()=>{clearTimeout(timer);reject(tx.error??new Error('瀏覽器無法更新待同步操作'));};
  });
}

export function workspaceRecoveryKey(owner,driveActor){return 'fictio-workspace-recovery:'+JSON.stringify([owner,driveActor]);}
export function workspaceStore(owner,binding,driveActor){
  const recoveryKey=workspaceRecoveryKey(owner,driveActor);
  const generation=()=>{try{return localStorage.getItem(recoveryKey)||'';}catch{return '';}};
  const revision=generation();
  const dbName=revision?databaseName+'-recovery-'+revision:databaseName;
  const current=()=>generation()===revision;
  const check=()=>{if(!current())throw new Error('此帳號的本機資料已在其他分頁重建，請重新開啟 FICTIO');};
  const transactHere=(name,mode,action)=>{check();return transact(name,mode,action,dbName);};
  const changeHere=(scope,id,change,name)=>{check();return changeOperation(scope,id,change,name,dbName);};
  // Reauthorizing the same Google account rotates binding_id. Keep its
  // undelivered operations, while invalidating snapshots from the old grant.
  const scope=JSON.stringify([owner,driveActor]);
  const key=part=>JSON.stringify([owner,binding,driveActor,part]);
  const memory=new Map();
  return {
    async read(part){
      const entry=memory.get(part)??await transactHere('cache','readonly',table=>table.get(key(part))).catch(()=>null);
      if(entry?.schema!==schema||entry.expires<=Date.now())return;
      memory.set(part,entry);
      return entry.payload;
    },
    async cache(part,payload){
      const entry={schema,expires:Date.now()+cacheLifetime,payload};
      // Large maps and old revision histories still load on demand.
      if(JSON.stringify(payload).length>maxCacheBytes)return;
      memory.set(part,entry);
      await transactHere('cache','readwrite',table=>table.put(entry,key(part))).catch(()=>{});
    },
    async clear(){
      memory.clear();
      await Promise.all(['records','image-index','resources-character','resources-world'].map(part=>
        transactHere('cache','readwrite',table=>table.delete(key(part))).catch(()=>{})));
    },
    async reconnect(){
      const prior=openings.get(dbName);openings.delete(dbName);
      if(prior)await prior.then(db=>db.close()).catch(()=>{});
      return this.pending();
    },
    async abandon(){
      check();
      const next=crypto.randomUUID();
      // Persist the new namespace before abandoning old operations. Never delete another account's database.
      localStorage.setItem(recoveryKey,next);
      if(generation()!==next)throw new Error('無法保存本機復原設定');
      return workspaceStore(owner,binding,driveActor);
    },
    async pending(){
      const entries=await transactHere('operations','readonly',table=>table.index('scope').getAll(scope));
      return entries.sort((a,b)=>a.created-b.created||a.id.localeCompare(b.id));
    },
    coalesce(entry,previous){
      return changeHere(scope,previous,current=>{
        if(!current||current.file||current.error||current.revokePublic||current.visibility||current.tab!==entry.tab||
          entry.row.item.deleted!==current.row.item.deleted)return;
        return {...entry,scope,id:current.id,created:current.created,row:{
          ...entry.row,id:current.id,parents:current.row.parents,
        }};
      });
    },
    reserve(id,file){
      return changeHere(scope,id,current=>current&&{...current,file:current.file??file});
    },
    put(entry){return transactHere('operations','readwrite',table=>table.put({...entry,scope}));},
    remove(id){return transactHere('operations','readwrite',table=>table.delete([scope,id]));},
    purges(){return transactHere('purges','readonly',table=>table.index('scope').getAll(scope));},
    rememberPurge(id){return changeHere(scope,id,current=>current??{scope,id},'purges');},
    putPurge(entry){return transactHere('purges','readwrite',table=>table.put({...entry,scope}));},
    removePurge(id){return transactHere('purges','readwrite',table=>table.delete([scope,id]));},
    channel(){return typeof BroadcastChannel==='function'?new BroadcastChannel('fictio:'+scope):null;},
    lock(action){
      check();const guarded=()=>{check();return action();};
      if(!globalThis.navigator?.locks)return guarded();
      return navigator.locks.request('fictio:'+scope,{mode:'exclusive'},guarded);
    },
  };
}

export function retryAt(attempt,now=Date.now()){
  return now+Math.min(60_000,1000*2**Math.min(attempt,6));
}
