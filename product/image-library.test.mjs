import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createImageAsset,createImageIndex,findExactRelink,isAuthorizedLibraryImage,markImageMissing,relinkImageAsset,updateImageFingerprint,validateImageIndex,sha256Hex} from './image-library.mjs';
const scope={ownerId:'ordo-a',driveId:'drive-a',rootFolderId:'root-a'};
const sha='a'.repeat(64),file={id:'file-a',name:'portrait.png',mimeType:'image/png',parents:['folder-a'],sha256Checksum:sha};
const index=createImageIndex(scope,{revision:1,assets:[{assetId:'asset-a',fileId:'old-file',name:'portrait.png',mimeType:'image/png',sha256:sha,state:'missing'}]});

test('Picker image must be authorized and beneath the bound root',()=>{
 assert.equal(isAuthorizedLibraryImage(file,{rootFolderId:'root-a',ancestorIds:['root-a'],pickerAuthorized:true}),true);
 assert.equal(isAuthorizedLibraryImage(file,{rootFolderId:'root-a',ancestorIds:['other'],pickerAuthorized:true}),false);
 assert.equal(isAuthorizedLibraryImage(file,{rootFolderId:'root-a',ancestorIds:['root-a']}),false);
 assert.equal(isAuthorizedLibraryImage({...file,mimeType:'application/vnd.google-apps.shortcut'},{rootFolderId:'root-a',ancestorIds:['root-a'],pickerAuthorized:true}),false);
});
test('new stable Asset ID is separate from Drive File ID',()=>{
 const asset=createImageAsset(file,{scope,ancestorIds:['root-a'],pickerAuthorized:true,assetId:'asset-stable'});
 assert.deepEqual(asset,{assetId:'asset-stable',fileId:'file-a',name:'portrait.png',mimeType:'image/png',sha256:sha,state:'active'});
});
test('index cannot cross ORDO, Drive or image-set bindings',()=>{
 assert.equal(validateImageIndex(index,scope).assets.length,1);
 assert.equal(validateImageIndex(index,{...scope,ownerId:'ordo-b'}),null);
 assert.equal(validateImageIndex(index,{...scope,driveId:'drive-b'}),null);
 assert.equal(validateImageIndex(index,{...scope,rootFolderId:'root-b'}),null);
});
test('only a unique exact SHA-256 match relinks a missing asset',()=>{
 assert.deepEqual(findExactRelink(index,{scope,sha256:sha,fileId:'new-file',authorized:true}),{kind:'relink',assetId:'asset-a',fileId:'new-file'});
 assert.deepEqual(findExactRelink(index,{scope,sha256:'b'.repeat(64),fileId:'new-file'}),{kind:'none'});
 assert.deepEqual(findExactRelink(index,{scope,sha256:sha,fileId:'new-file',authorized:false}),{kind:'none'});
 const ambiguous=createImageIndex(scope,{revision:2,assets:[...index.assets,{...index.assets[0],assetId:'asset-b'}]});
 assert.equal(findExactRelink(ambiguous,{scope,sha256:sha,fileId:'new-file',authorized:true}).kind,'ambiguous');
});
test('relink keeps Asset ID, requires current version and advances revision',()=>{
 const next=relinkImageAsset(index,{scope,assetId:'asset-a',fileId:'new-file',sha256:sha,authorized:true,expectedRevision:1});
 assert.equal(next.assets[0].assetId,'asset-a');assert.equal(next.assets[0].fileId,'new-file');assert.equal(next.revision,2);
 assert.throws(()=>relinkImageAsset(index,{scope,assetId:'asset-a',fileId:'new-file',sha256:sha,authorized:true,expectedRevision:0}),{code:'revision_conflict'});
});
test('missing state retains its reference and hash',()=>{
 const next=markImageMissing(index,'asset-a',{scope,expectedRevision:1});
 assert.equal(next.assets[0].state,'missing');assert.equal(next.assets[0].fileId,'old-file');assert.equal(next.assets[0].sha256,sha);
});
test('SHA-256 is calculated from the exact bytes',async()=>{
 const input=new TextEncoder().encode('FICTIO');
 assert.equal(await sha256Hex(input),createHash('sha256').update(input).digest('hex'));
});

test('manual relink can select the intended missing asset when hashes are duplicated',()=>{
 const duplicate=createImageIndex(scope,{revision:2,assets:[...index.assets,{...index.assets[0],assetId:'asset-b'}]});
 const next=relinkImageAsset(duplicate,{scope,assetId:'asset-b',fileId:'new-file',sha256:sha,authorized:true,expectedRevision:2});
 assert.equal(next.assets.find(asset=>asset.assetId==='asset-b').fileId,'new-file');
 assert.equal(next.assets.find(asset=>asset.assetId==='asset-a').state,'missing');
});

test('Drive content changes refresh SHA-256 and version without changing the stable Asset ID',()=>{
 const active=createImageIndex(scope,{revision:4,assets:[{assetId:'stable-asset',fileId:'file-a',name:'portrait.png',mimeType:'image/png',sha256:sha,driveVersion:'7',state:'active'}]});
 const updated=updateImageFingerprint(active,{scope,assetId:'stable-asset',sha256:'b'.repeat(64),driveVersion:'8',expectedRevision:4});
 assert.equal(updated.revision,5);
 assert.equal(updated.assets[0].assetId,'stable-asset');
 assert.equal(updated.assets[0].sha256,'b'.repeat(64));
 assert.equal(updated.assets[0].driveVersion,'8');
 assert.throws(()=>updateImageFingerprint(active,{scope,assetId:'stable-asset',sha256:'b'.repeat(64),expectedRevision:3}),{code:'revision_conflict'});
});
