const sources=new Map();
let registration;
function onMessage(event){
  const data=event.data,port=event.ports?.[0];
  if(data?.type!=='fictio-media-v1'||!port)return;
  const source=sources.get(data.id);
  const reply=(value,transfer=[])=>{try{port.postMessage(value,transfer);}finally{port.close();}};
  if(!source||source.signal?.aborted||source.client.inactive){reply({error:true});return;}
  void(async()=>{
    try{
      if(data.op==='info'){reply({size:Number(source.file.size),mimeType:source.file.mimeType});return;}
      if(data.op!=='chunk')throw new Error('Invalid media operation');
      const bytes=await source.client.readPlayableMediaChunk(source.file,source.scope,data.start,data.end,{signal:source.signal});
      if(source.signal?.aborted||source.client.inactive||sources.get(data.id)!==source)throw new Error('Media session closed');
      reply({bytes},[bytes]);
    }catch{reply({error:true});}
  })();
}
export async function openMediaStream(client,entry,scope,{signal}={}){
  if(!navigator.serviceWorker||!globalThis.isSecureContext)throw new Error('此瀏覽器不支援私人影音串流');
  const file=await client.preparePlayableMedia(entry,scope,{signal});
  if(!registration){
    navigator.serviceWorker.removeEventListener('message',onMessage);
    navigator.serviceWorker.addEventListener('message',onMessage);
    registration=navigator.serviceWorker.register('/media-stream-worker.mjs',{scope:'/',type:'module'}).catch(error=>{registration=undefined;throw error;});
  }
  await registration;
  if(!navigator.serviceWorker.controller){
    await new Promise((resolve,reject)=>{
      const finish=()=>{clearTimeout(timer);navigator.serviceWorker.removeEventListener('controllerchange',change);signal?.removeEventListener('abort',abort);};
      const change=()=>{if(navigator.serviceWorker.controller){finish();resolve();}};
      const abort=()=>{finish();reject(new Error('播放已取消'));};
      const timer=setTimeout(()=>{finish();reject(new Error('串流服務尚未就緒'));},5000);
      navigator.serviceWorker.addEventListener('controllerchange',change);signal?.addEventListener('abort',abort,{once:true});change();
      if(signal?.aborted)abort();
    });
  }
  signal?.throwIfAborted();
  if(client.inactive)throw new Error('Drive 帳號已變更');
  const id=crypto.randomUUID();
  const close=()=>{sources.delete(id);signal?.removeEventListener('abort',close);};
  sources.set(id,{client,file,scope,signal});
  signal?.addEventListener('abort',close,{once:true});
  return {url:'/__fictio_media/'+id,close};
}
