import test from 'node:test';
import assert from 'node:assert/strict';
import {ImageBlobCache,ImageUrls,imageCacheKey} from './image-display.mjs';
test('thumbnail cache uses bounded LRU and freshness',()=>{
 let now=0;const cache=new ImageBlobCache({maxEntries:2,maxBytes:6,maxItemBytes:4,ttl:10,now:()=>now});
 const blob=new Blob(['abc']);cache.set('a',blob,'1');cache.set('b',blob,'1');
 assert.equal(cache.get('a').blob,blob);cache.set('c',blob,'1');assert.equal(cache.get('b'),null);
 now=11;assert.equal(cache.get('a'),null);assert.equal(cache.get('a',{fresh:false}).blob,blob);
 cache.set('big',new Blob(['12345']),'2');assert.equal(cache.get('big'),null);cache.clear();assert.equal(cache.get('a',{fresh:false}),null);
});
test('shared object URLs survive render replacement and release after last element',()=>{
 let created=0;const revoked=[];const urls=new ImageUrls({create:()=> 'blob:'+ ++created,revoke:v=>revoked.push(v)});
 const node=()=>({isConnected:true,src:'',removeAttribute(){this.src='';}});
 const a=node(),b=node(),owner={},blob=new Blob(['image']);
 urls.attach(a,blob,owner,'key');urls.attach(b,blob,owner,'key');
 assert.equal(a.src,b.src);a.isConnected=false;urls.sweep();assert.deepEqual(revoked,[]);
 urls.clearOwner(owner);assert.equal(b.src,'');assert.deepEqual(revoked,['blob:1']);
});
test('cache keys isolate owner, Drive and resource key',()=>{
 const f={libraryScope:{ownerId:'a',driveId:'b'},libraryAssetId:'c'};
 assert.notEqual(imageCacheKey(f),imageCacheKey({...f,resourceKey:'d'}));
 assert.notEqual(imageCacheKey(f),imageCacheKey({...f,libraryScope:{ownerId:'other',driveId:'b'}}));
});
