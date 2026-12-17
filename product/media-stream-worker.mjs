import {parseMediaRange,STREAM_CHUNK} from './media-playback.mjs';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
const prefix='/__fictio_media/';
function ask(client,id,request){
  return new Promise((resolve,reject)=>{
    const channel=new MessageChannel();
    const timer=setTimeout(()=>{channel.port1.close();reject(new Error('Media source timeout'));},35000);
    channel.port1.onmessage=event=>{
      clearTimeout(timer);channel.port1.close();
      if(event.data?.error)reject(new Error('Media source unavailable'));
      else resolve(event.data);
    };
    client.postMessage({type:'fictio-media-v1',id,...request},[channel.port2]);
  });
}
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(url.origin!==self.location.origin||!url.pathname.startsWith(prefix))return;
  event.respondWith((async()=>{
    const id=url.pathname.slice(prefix.length);
    if(!/^[a-f0-9-]{36}$/.test(id)||!event.clientId||!['GET','HEAD'].includes(event.request.method))return new Response(null,{status:404});
    const client=await self.clients.get(event.clientId);
    if(!client)return new Response(null,{status:404});
    let info;
    try{info=await ask(client,id,{op:'info'});}catch{return new Response(null,{status:404});}
    const size=info?.size,mimeType=info?.mimeType;
    if(!Number.isSafeInteger(size)||size<=0||! /^(audio|video)\/[a-z0-9][a-z0-9.+-]*$/i.test(mimeType))return new Response(null,{status:404});
    const range=parseMediaRange(event.request.headers.get('Range'),size);
    const headers={'Accept-Ranges':'bytes','Cache-Control':'no-store','Content-Type':mimeType};
    if(!range)return new Response(null,{status:416,headers:{...headers,'Content-Range':'bytes */'+size}});
    headers['Content-Length']=String(range.end-range.start+1);
    if(range.partial)headers['Content-Range']=`bytes ${range.start}-${range.end}/${size}`;
    let cursor=range.start,cancelled=false;
    const body=event.request.method==='HEAD'?null:new ReadableStream({
      async pull(controller){
        if(cancelled)return;
        if(cursor>range.end){controller.close();return;}
        const end=Math.min(range.end,cursor+STREAM_CHUNK-1);
        try{
          const result=await ask(client,id,{op:'chunk',start:cursor,end});
          if(cancelled)return;
          if(!(result?.bytes instanceof ArrayBuffer)||result.bytes.byteLength!==end-cursor+1)throw new Error('Invalid media chunk');
          controller.enqueue(new Uint8Array(result.bytes));cursor=end+1;
          if(cursor>range.end)controller.close();
        }catch(error){if(!cancelled)controller.error(error);}
      },
      cancel(){cancelled=true;}
    },{highWaterMark:1});
    return new Response(body,{status:range.partial?206:200,headers});
  })());
});
