export const MEDIA_LIMIT=32*1024*1024;
export function isPlayableMedia(file){
  return /^(audio|video)\/[a-z0-9][a-z0-9.+-]*$/i.test(file?.mimeType??'');
}
export async function readBoundedMedia(response,mimeType,signal){
  if(!response.ok||!response.body)throw new Error('無法讀取影音內容');
  if(Number(response.headers.get('Content-Length'))>MEDIA_LIMIT){await response.body.cancel();throw new Error('影音檔案超過目前播放上限');}
  const reader=response.body.getReader();
  const chunks=[];let size=0;
  const abort=()=>{void reader.cancel().catch(()=>{});};
  signal?.addEventListener('abort',abort,{once:true});
  try{
    for(;;){
      signal?.throwIfAborted();
      const {value,done}=await reader.read();
      signal?.throwIfAborted();
      if(done)break;
      size+=value.byteLength;
      if(size>MEDIA_LIMIT)throw new Error('影音檔案超過目前播放上限');
      chunks.push(value);
    }
    if(!size)throw new Error('影音檔案沒有內容');
    return new Blob(chunks,{type:mimeType});
  }finally{
    signal?.removeEventListener('abort',abort);
    await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}
