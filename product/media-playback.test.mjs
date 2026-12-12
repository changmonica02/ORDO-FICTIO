import test from 'node:test';
import assert from 'node:assert/strict';
import {isPlayableMedia,readBoundedMedia,MEDIA_LIMIT} from './media-playback.mjs';
test('audio and video only',()=>{assert.equal(isPlayableMedia({mimeType:'audio/mpeg'}),true);assert.equal(isPlayableMedia({mimeType:'video/mp4'}),true);assert.equal(isPlayableMedia({mimeType:'image/png'}),false);assert.equal(isPlayableMedia({mimeType:'application/vnd.google-apps.shortcut'}),false);});
test('bounded read preserves bytes and media type',async()=>{const blob=await readBoundedMedia(new Response(new Uint8Array([1,2,3])),'audio/mpeg');assert.equal(blob.size,3);assert.equal(blob.type,'audio/mpeg');});
test('oversized declared length rejected',async()=>{await assert.rejects(readBoundedMedia(new Response('x',{headers:{'Content-Length':String(MEDIA_LIMIT+1)}}),'video/mp4'),/上限/);});
test('cancelled read rejected',async()=>{const c=new AbortController();c.abort();await assert.rejects(readBoundedMedia(new Response('x'),'audio/mpeg',c.signal));});
