import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeEnvironment,decodeEnvironment,verifyEnvironmentBlob,validEnvironmentReference} from '../src/features/worldMap/environmentAttachment.mjs';
import {Drive} from './drive.mjs';

test('versioned environment attachment round trips typed monthly fields and binds exact source',async()=>{
 const result={month:new Float32Array([.121,-5.5,25]),owners:new Int16Array([2,1,0]),rivers:[{id:'a',monthly:[1,2,3]}]};
 const {reference,blob}=await encodeEnvironment('exact-source',result);
 assert.ok(validEnvironmentReference(reference));
 assert.deepEqual(await decodeEnvironment(reference,blob,'exact-source'),result);
 await assert.rejects(decodeEnvironment(reference,blob,'other-source'),/source mismatch/);
 const changed=new Uint8Array(await blob.arrayBuffer());changed[0]^=1;
 await assert.rejects(verifyEnvironmentBlob(reference,new Blob([changed])),/Invalid environment/);
 await assert.rejects(verifyEnvironmentBlob({...reference,version:2},blob),/Invalid environment/);
});
test('Drive attachments use the private appDataFolder, match item and digest, deduplicate immutable files',async()=>{
 const {reference,blob}=await encodeEnvironment('source',{month:[1,2]});
 const drive=new Drive('fixture');let writes=0,stored=false;
 const meta={id:'file-1',size:String(blob.size),appProperties:{fictioMapEnvironment:'1',fictioItem:'map-a',fictioDigest:reference.sha256}};
 drive.list=async(q,space)=>{
  assert.equal(space,'appDataFolder');
  assert.ok(q.includes(reference.sha256));
  return stored?[{...meta,id:'wrong',appProperties:{...meta.appProperties,fictioItem:'map-b'}},meta]:[];
 };
 drive.request=async(path,{format})=>{assert.equal(path,'files/file-1');assert.equal(format,'response');return new Response(blob);};
 drive.create=async(meta,content)=>{
  writes++;assert.deepEqual(meta.parents,['appDataFolder']);assert.equal(meta.appProperties.fictioItem,'map-a');assert.equal(meta.appProperties.fictioDigest,reference.sha256);
  await verifyEnvironmentBlob(reference,content);stored=true;return {id:'file-1'};
 };
 await drive.saveMapEnvironment('map-a',reference,blob);
 await drive.saveMapEnvironment('map-a',reference,blob);
 assert.equal(writes,1);
 assert.equal((await drive.readMapEnvironment('map-a',reference)).size,blob.size);
 assert.equal(await drive.readMapEnvironment('map-b',reference),null);
 drive.request=async()=>new Response(new Blob([new Uint8Array(blob.size)]));
 assert.equal(await drive.readMapEnvironment('map-a',reference),null);
 await assert.rejects(drive.saveMapEnvironment('map-a',reference,new Blob(['bad'])),/Invalid environment/);
 assert.equal(writes,1);
});

test('chunked encoding preserves typed array offsets and legacy version one payloads',async()=>{
 const backing=new Uint8Array(30007);for(let i=0;i<backing.length;i++)backing[i]=i%251;
 const result={month:backing.subarray(3,30006),temperature:new Float32Array([1.25,-3.5])};
 const {reference,blob}=await encodeEnvironment('source',result);
 assert.deepEqual(await decodeEnvironment(reference,blob,'source'),result);
 const raw=JSON.parse(await new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text());
 assert.equal(raw.version,1);assert.equal(raw.result.month.data,Buffer.from(result.month).toString('base64'));
 await assert.rejects(encodeEnvironment('source',{bad:new Float32Array([NaN])}),/Invalid environment array/);
 await assert.rejects(encodeEnvironment('source',{bad:new Uint8Array(2000001)}),/Invalid environment array/);
});
