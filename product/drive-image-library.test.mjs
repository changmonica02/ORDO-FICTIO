import test from 'node:test';
import assert from 'node:assert/strict';
import {Drive} from './drive.mjs';

const root='library-root';
async function withFiles(files,run){
 const original=globalThis.fetch;
 globalThis.fetch=async input=>{
  const match=new URL(input).pathname.match(/\/files\/([^/]+)$/);
  const id=decodeURIComponent(match?.[1]??'');
  const value=Object.values(files).find(file=>file.id===id);
  return value?new Response(JSON.stringify(value),{status:200,headers:{'Content-Type':'application/json'}}):
    new Response(JSON.stringify({error:{message:'not found'}}),{status:404,headers:{'Content-Type':'application/json'}});
 };
 try{return await run();}finally{globalThis.fetch=original;}
}
test('404 while reading an image stays unavailable and preserves its reference',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async()=>new Response(JSON.stringify({error:{message:'not found'}}),{status:404,headers:{'Content-Type':'application/json'}});
 const asset={assetId:'asset',fileId:'image',name:'portrait.png',mimeType:'image/png',sha256:'a'.repeat(64),state:'active'};
 const client=new Drive('token');
 client.openImageLibrary=async()=>({state:'ready',root:{id:root},index:{assets:[asset]}});
 try{
  const result=await client.readImageReference({scope:{ownerId:'ordo',driveId:'drive',rootFolderId:root},assetId:'asset'});
  assert.equal(result.state,'unavailable');
  assert.equal(result.asset.state,'active');
 }finally{globalThis.fetch=original;}
});
test('Picker selection under the image-set root is accepted',async()=>{
 await withFiles({'image-1':{id:'image-1',name:'portrait.png',mimeType:'image/png',parents:[root],sha256Checksum:'a'.repeat(64),size:'12',trashed:false}},async()=>{
  const result=await new Drive('token').verifyImageSetSelection({id:'image-1'},root);
  assert.equal(result.id,'image-1');assert.equal(result.pickerAuthorized,true);
  assert.deepEqual(result.ancestorIds,[root]);
 });
});
test('uploads are limited to the bound image set and descendant folders',async()=>{
 await withFiles({
  [root]:{id:root,mimeType:'application/vnd.google-apps.folder',parents:['drive-root'],trashed:false},
  'subfolder':{id:'subfolder',mimeType:'application/vnd.google-apps.folder',parents:[root],trashed:false},
  foreign:{id:'foreign',mimeType:'application/vnd.google-apps.folder',parents:['other-root'],trashed:false},
  'other-root':{id:'other-root',mimeType:'application/vnd.google-apps.folder',parents:['drive-root'],trashed:false},
  'drive-root':{id:'drive-root',mimeType:'application/vnd.google-apps.folder',parents:[],trashed:false},
 },async()=>{
  const client=new Drive('token');
  assert.equal((await client.verifyImageSetFolder('subfolder',root)).id,'subfolder');
  await assert.rejects(client.verifyImageSetFolder('foreign',root),/只能在 FICTIO 素材集/);
 });
});
test('nested image ancestry is checked one folder at a time',async()=>{
 await withFiles({
  image:{id:'image',name:'scene.webp',mimeType:'image/webp',parents:['folder-2'],trashed:false},
  'folder-2':{id:'folder-2',mimeType:'application/vnd.google-apps.folder',parents:['folder-1'],trashed:false},
  'folder-1':{id:'folder-1',mimeType:'application/vnd.google-apps.folder',parents:[root],trashed:false},
 },async()=>{
  const result=await new Drive('token').verifyImageSetSelection({id:'image'},root);
  assert.equal(result.id,'image');assert.deepEqual(new Set(result.ancestorIds),new Set(['folder-2','folder-1',root]));
 });
});
test('outside, non-image and trashed picker results are rejected',async()=>{
 await withFiles({
  outside:{id:'outside',name:'x.png',mimeType:'image/png',parents:['foreign'],trashed:false},
  foreign:{id:'foreign',mimeType:'application/vnd.google-apps.folder',parents:['drive-root'],trashed:false},
  text:{id:'text',name:'notes.txt',mimeType:'text/plain',parents:[root],trashed:false},
  removed:{id:'removed',name:'gone.png',mimeType:'image/png',parents:[root],trashed:true},
 },async()=>{
  const drive=new Drive('token');
  await assert.rejects(drive.verifyImageSetSelection({id:'outside'},root),/只能選取 FICTIO 素材集/);
  await assert.rejects(drive.verifyImageSetSelection({id:'text'},root),/只能選取 FICTIO 素材集/);
  await assert.rejects(drive.verifyImageSetSelection({id:'removed'},root),/圖片已移至 Google Drive 垃圾桶/);
 });
});

test('concurrent reads of the same Asset ID share one Drive verification request',async()=>{
 const original=globalThis.fetch;let requests=0;
 globalThis.fetch=async()=>{requests++;await Promise.resolve();return new Response(JSON.stringify({error:{message:'not found'}}),{status:404,headers:{'Content-Type':'application/json'}});};
 const asset={assetId:'asset',fileId:'image',name:'portrait.png',mimeType:'image/png',sha256:'a'.repeat(64),state:'active'};
 const client=new Drive('token');
 client.openImageLibrary=async()=>({state:'ready',root:{id:root},index:{assets:[asset]}});
 try{
  const scope={ownerId:'ordo',driveId:'drive',rootFolderId:root};
  const results=await Promise.all([
   client.readImageReference({scope,assetId:'asset'}),
   client.readImageReference({scope,assetId:'asset'}),
  ]);
  assert.equal(requests,1);
  assert.deepEqual(results.map(result=>result.state),['unavailable','unavailable']);
 }finally{globalThis.fetch=original;}
});

test('image-set subfolders are ordinary user folders without legacy asset ownership tags',async()=>{
 const client=new Drive('token');let created;
 client.create=async(meta)=>{created=meta;return {id:'subfolder'};};
 await client.folder('人物','library-root');
 assert.deepEqual(created,{name:'人物',mimeType:'application/vnd.google-apps.folder',parents:['library-root']});
});

test('an old work resolves its stable Asset ID through the rebuilt image root',async()=>{
 const checksum='a'.repeat(64);
 await withFiles({restored:{id:'restored',name:'portrait.png',mimeType:'image/png',parents:[root],sha256Checksum:checksum}},async()=>{
  const client=new Drive('token');
  const asset={assetId:'asset',fileId:'restored',state:'active',sha256:checksum};
  client.openImageLibrary=async()=>({state:'ready',root:{id:root},index:{assets:[asset]}});
  const scope={ownerId:'ordo',driveId:'drive',rootFolderId:'retired-root'};
  const result=await client.readImageReference({scope,assetId:'asset'});
  assert.equal(result.state,'ready');
  assert.equal(result.file.id,'asset');
  assert.equal(result.file.fileId,'restored');
 });
});

test('concurrent missing previews share one reference check and expose the same state',async()=>{
 const client=new Drive('token');
 let checks=0;
 client.readImageReference=async()=>{
  checks++;
  await Promise.resolve();
  return {state:'missing'};
 };
 const file={libraryAssetId:'asset',libraryScope:{ownerId:'ordo',driveId:'drive',rootFolderId:root}};
 const [left,right]=await Promise.all([
  client.readImageThumbnail(file,{withStatus:true}),
  client.readImageThumbnail(file,{withStatus:true}),
 ]);
 assert.equal(checks,1);
 assert.deepEqual(left,{state:'missing',blob:null});
 assert.deepEqual(right,left);
});

test('thumbnail failure falls back to the authorized original',async()=>{
 const client=new Drive('token');
 const blob=new Blob(['image'],{type:'image/png'});
 client.readImageReference=async()=>({state:'ready',file:{fileId:'image'}});
 client.thumbnail=async()=>{throw new Error('thumbnail unavailable');};
 client.original=async()=>blob;
 const result=await client.readImageThumbnail({libraryAssetId:'asset',libraryScope:{ownerId:'ordo',driveId:'drive',rootFolderId:root}},{withStatus:true});
 assert.equal(result.blob,blob);
});
test('reconciliation only registers accessible unindexed images in the bound folder',async()=>{
 const client=new Drive('token');
 const scope={ownerId:'ordo',driveId:'drive',rootFolderId:root};
 client.verifyImageSetFolder=async()=>({id:root});
 client.children=async()=>[{id:'known',mimeType:'image/png',parents:[root]},{id:'new',mimeType:'image/png',parents:[root]},{id:'text',mimeType:'text/plain',parents:[root]}];
 client.openImageLibrary=async()=>({state:'ready',root:{id:root},index:{assets:[{fileId:'known',assetId:'existing'}]}});
 client.addImageReferences=async()=>{throw new Error('listing must not register images');};
 const result=await client.reconcileImageLibrary({scope});
 assert.deepEqual(result.assets.map(a=>a.assetId),['existing','new']);
});

test('new Picker references use File ID with no centralized write',async()=>{
 const client=new Drive('token'),scope={ownerId:'ordo',driveId:'drive',rootFolderId:root};
 client.openImageLibrary=async()=>({state:'ready',root:{id:root},index:{assets:[]}});
 client.verifyImageSetSelection=async file=>({...file,name:'x.png',mimeType:'image/png',parents:[root],ancestorIds:[root]});
 client.saveImageLibraryIndex=async()=>{throw new Error('unexpected index write');};
 const files=await client.addImageReferences({scope,files:[{id:'direct-file',pickerAuthorized:true}]});
 assert.equal(files[0].assetId,'direct-file');assert.equal(files[0].fileId,'direct-file');
 const result=await client.readImageReference({scope,assetId:'direct-file'});
 assert.equal(result.state,'ready');assert.equal(result.file.fileId,'direct-file');
});
