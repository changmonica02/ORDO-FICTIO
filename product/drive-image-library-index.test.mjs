import test from 'node:test';
import assert from 'node:assert/strict';
import {Drive} from './drive.mjs';

const scope={ownerId:'ordo-owner',driveId:'drive-account'};
const root={id:'library-root',name:'FICTIO素材集',mimeType:'application/vnd.google-apps.folder',parents:['root'],trashed:false};
function response(value,status=200,headers={}){
 return new Response(value===undefined?null:JSON.stringify(value),{status,headers:{'Content-Type':'application/json',...headers}});
}
function multipartMeta(body){
 const text=body;
 const match=text.match(/Content-Type: application\/json; charset=UTF-8\r\n\r\n([\s\S]*?)\r\n--/);
 return match?JSON.parse(match[1]):null;
}
async function setup({rootMissing=false}={}){
 const original=globalThis.fetch;
 const state={rootMissing,index:null,indexFile:null,images:{},rootCreates:0,updates:0,root:{...root}};
 globalThis.fetch=async(input,init={})=>{
  const url=new URL(input),method=init.method??'GET',path=url.pathname;
  if(path.endsWith('/files')&&method==='GET'){
   const spaces=url.searchParams.get('spaces');
   return response({files:spaces==='appDataFolder'&&state.indexFile?[state.indexFile]:spaces==='drive'&&state.rootCreates&&!state.rootMissing&&url.searchParams.get('q').includes('fictioImageLibraryRoot')?[state.root]:[]});
  }
  if(path.endsWith('/files')&&method==='POST'){
   const raw=await init.body.text();
   const meta=multipartMeta(raw);
   if(meta?.name==='FICTIO素材集'){
    state.rootCreates++;state.root={...root,...meta,id:'library-root-'+state.rootCreates};
    return response(state.root);
   }
   state.index=JSON.parse(raw.split('Content-Type: application/json\r\n\r\n').at(-1).split('\r\n--')[0]);
   state.indexFile={id:'index-file',version:'1',appProperties:meta.appProperties};
   return response(state.indexFile);
  }
  const id=decodeURIComponent(path.split('/').at(-1));
  if(method==='GET'&&id==='index-file'&&url.searchParams.get('alt')==='media')
   return response(state.index,200,{ETag:'"index-v1"'});
  if(method==='GET'&&id==='index-file')return response(state.indexFile);
  if(method==='GET'&&id.startsWith('library-root')){
   if(state.rootMissing)return response({error:{message:'missing'}},404);
   return response(state.root);
  }
  if(method==='GET'&&state.images[id])return response(state.images[id]);
  if(method==='PATCH'&&id==='index-file'){
   state.updates++;state.index=JSON.parse(await init.body.text());state.indexFile.version=String(Number(state.indexFile.version)+1);
   return response({id,version:state.indexFile.version});
  }
  return response({error:{message:'not found'}},404);
 };
 return {state,drive:new Drive('token'),close(){globalThis.fetch=original;}};
}
test('first image-library open creates one marked root without writing a centralized index',async()=>{
 const env=await setup();
 try{
  const first=await env.drive.openImageLibrary({...scope});
  assert.equal(first.state,'ready');assert.match(first.root.id,/^library-root/);assert.equal(first.root.name,'FICTIO素材集');
  assert.equal(first.index.rootFolderId,first.root.id);assert.equal(first.index.ownerId,scope.ownerId);assert.equal(env.state.indexFile,null);
  const second=await env.drive.openImageLibrary({...scope});
  assert.equal(second.root.id,first.root.id);assert.equal(env.state.rootCreates,1);
 }finally{env.close();}
});
test('a moved or renamed bound root is found by its stable Drive ID',async()=>{
 const env=await setup();
 try{
  const first=await env.drive.openImageLibrary({...scope});
  env.state.root={...env.state.root,name:'FICTIO圖片集',parents:['another-parent']};
  const legacy=await env.drive.openImageLibrary({...scope});
  assert.equal(legacy.root.id,first.root.id);assert.equal(env.state.rootCreates,1);
  env.state.root={...env.state.root,name:'User renamed it',parents:['another-parent']};
  const next=await env.drive.openImageLibrary({...scope,rootFolderId:first.root.id});
  assert.equal(next.state,'ready');assert.equal(next.root.id,first.root.id);assert.equal(next.root.name,'User renamed it');
  assert.equal(env.state.rootCreates,1);
 }finally{env.close();}
});
test('reading a trashed then restored original keeps its stable reference',async()=>{
 const env=await setup();
 try{
  const opened=await env.drive.openImageLibrary(scope);
  const binding={...scope,rootFolderId:opened.root.id};
  const sha256='a'.repeat(64);
  env.state.index={...opened.index,assets:[]};env.state.indexFile={id:'index-file',version:'1'};
  env.state.index.assets=[{assetId:'asset-1',fileId:'original',name:'x.png',mimeType:'image/png',sha256,state:'active'}];
  env.state.images.original={id:'original',name:'x.png',mimeType:'image/png',
   parents:[opened.root.id],sha256Checksum:sha256,trashed:true};
  assert.equal((await env.drive.readImageReference({scope:binding,assetId:'asset-1'})).state,'missing');
  assert.equal(env.state.index.assets[0].state,'active');assert.equal(env.state.updates,0);
  env.state.images.original.trashed=false;
  const restored=await env.drive.readImageReference({scope:binding,assetId:'asset-1'});
  assert.equal(restored.state,'ready');
  assert.equal(restored.file.id,'asset-1');
  assert.equal(restored.file.fileId,'original');
  assert.equal(env.state.index.assets[0].state,'active');
 }finally{env.close();}
});
test('missing root is not rebuilt until explicitly confirmed and keeps references as missing',async()=>{
 const env=await setup();
 try{
  const first=await env.drive.openImageLibrary({...scope});
  env.state.index={...first.index,assets:[]};env.state.indexFile={id:'index-file',version:'1'};
  env.state.index.assets=[{assetId:'asset-1',fileId:'old-file',name:'x.png',mimeType:'image/png',sha256:'a'.repeat(64),state:'active'}];
  env.state.rootMissing=true;
  const blocked=await env.drive.openImageLibrary({...scope,rootFolderId:first.root.id});
  assert.equal(blocked.state,'missing');assert.equal(env.state.rootCreates,1);
  const restored=await env.drive.openImageLibrary({...scope,rootFolderId:first.root.id,confirmRecreate:true});
  assert.equal(restored.state,'ready');assert.notEqual(restored.root.id,first.root.id);
  assert.equal(restored.index.assets[0].assetId,'asset-1');assert.equal(restored.index.assets[0].state,'missing');
  assert.equal(env.state.updates,1);
 }finally{env.close();}
});
