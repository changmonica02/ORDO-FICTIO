export const MEDIA_LIMIT=32*1024*1024;
export function isPlayableMedia(file){
  return /^(audio|video)\/[a-z0-9][a-z0-9.+-]*$/i.test(file?.mimeType??'');
}
export async function readBoundedMedia(response,mimeType,signal,limit=MEDIA_LIMIT){
  if(!response.ok||!response.body)throw new Error('無法讀取影音內容');
  if(Number(response.headers.get('Content-Length'))>limit){await response.body.cancel();throw new Error('影音檔案超過目前播放上限');}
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
      if(size>limit)throw new Error('影音檔案超過目前播放上限');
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

export const STREAM_CHUNK=1024*1024;
export function parseMediaRange(header,size){
  if(!Number.isSafeInteger(size)||size<=0)return null;
  if(!header)return {start:0,end:size-1,partial:false};
  const match=/^bytes=(\d*)-(\d*)$/.exec(header);
  if(!match||(!match[1]&&!match[2]))return null;
  let start,end;
  if(!match[1]){
    const suffix=Number(match[2]);if(!Number.isSafeInteger(suffix)||suffix<=0)return null;
    start=Math.max(0,size-suffix);end=size-1;
  }else{
    start=Number(match[1]);end=match[2]?Number(match[2]):size-1;
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>=size||end<start)return null;
    end=Math.min(end,size-1);
  }
  return {start,end,partial:true};
}
export async function readMediaChunk(response,start,end,size,signal){
  const expected=end-start+1;
  if(expected<=0||expected>STREAM_CHUNK||response.status!==206||
    response.headers.get('Content-Range')!==`bytes ${start}-${end}/${size}`){
    await response.body?.cancel().catch(()=>{});throw new Error('Drive 未回傳正確的分段資料');
  }
  const blob=await readBoundedMedia(response,'application/octet-stream',signal,expected);
  if(blob.size!==expected)throw new Error('影音分段長度不符');
  return blob.arrayBuffer();
}

export function normalizeMusicSource(value){
 const valid=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,256}$/.test(id);
 if(!value||!valid(value.fileId)||!valid(value.rootFolderId)||!valid(value.driveId)||!isPlayableMedia(value))return null;
 return {fileId:value.fileId,rootFolderId:value.rootFolderId,driveId:value.driveId,name:String(value.name??'').slice(0,512),mimeType:value.mimeType,...(valid(value.resourceKey)?{resourceKey:value.resourceKey}:{})};
}
