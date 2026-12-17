import test from 'node:test';
import assert from 'node:assert/strict';
import {isPlayableMedia,readBoundedMedia,MEDIA_LIMIT,parseMediaRange,readMediaChunk,STREAM_CHUNK} from './media-playback.mjs';
test('audio and video only',()=>{assert.equal(isPlayableMedia({mimeType:'audio/mpeg'}),true);assert.equal(isPlayableMedia({mimeType:'video/mp4'}),true);assert.equal(isPlayableMedia({mimeType:'image/png'}),false);assert.equal(isPlayableMedia({mimeType:'application/vnd.google-apps.shortcut'}),false);});
test('bounded read preserves bytes and media type',async()=>{const blob=await readBoundedMedia(new Response(new Uint8Array([1,2,3])),'audio/mpeg');assert.equal(blob.size,3);assert.equal(blob.type,'audio/mpeg');});
test('oversized declared length rejected',async()=>{await assert.rejects(readBoundedMedia(new Response('x',{headers:{'Content-Length':String(MEDIA_LIMIT+1)}}),'video/mp4'),/上限/);});
test('cancelled read rejected',async()=>{const c=new AbortController();c.abort();await assert.rejects(readBoundedMedia(new Response('x'),'audio/mpeg',c.signal));});

test('native range requests including suffix and open-ended ranges',()=>{
 assert.deepEqual(parseMediaRange('bytes=0-1',100),{start:0,end:1,partial:true});
 assert.deepEqual(parseMediaRange('bytes=90-',100),{start:90,end:99,partial:true});
 assert.deepEqual(parseMediaRange('bytes=-10',100),{start:90,end:99,partial:true});
 assert.equal(parseMediaRange('bytes=100-',100),null);
 assert.equal(parseMediaRange('bytes=0-1,4-5',100),null);
 assert.deepEqual(parseMediaRange(null,100),{start:0,end:99,partial:false});
});
test('validates range response and refuses ignored ranges',async()=>{
 const headers={'Content-Range':'bytes 5-6/100'};
 assert.equal((await readMediaChunk(new Response(new Uint8Array([1,2]),{status:206,headers}),5,6,100)).byteLength,2);
 await assert.rejects(readMediaChunk(new Response('ignored'),0,1,100),/分段/);
 await assert.rejects(readMediaChunk(new Response('abc',{status:206,headers}),5,6,100),/上限/);
});

import {normalizeMusicSource} from './media-playback.mjs';
test('private music references retain only validated metadata',()=>{const source={fileId:'file',rootFolderId:'root',driveId:'drive',name:'song.mp4',mimeType:'video/mp4',resourceKey:'key',token:'secret'};assert.deepEqual(normalizeMusicSource(source),{fileId:'file',rootFolderId:'root',driveId:'drive',name:'song.mp4',mimeType:'video/mp4',resourceKey:'key'});assert.equal(normalizeMusicSource({...source,mimeType:'image/png'}),null);assert.equal(normalizeMusicSource({...source,fileId:'https://bad'}),null);});
