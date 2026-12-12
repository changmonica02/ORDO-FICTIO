const sha256Pattern=/^[a-f0-9]{64}$/i;
const fileIdPattern=/^[A-Za-z0-9_-]{1,256}$/;
const newId=()=>globalThis.crypto?.randomUUID?.()??`asset-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
function scopeOf(scope){
  for(const key of ['ownerId','driveId','rootFolderId'])if(typeof scope?.[key]!=='string'||!scope[key].trim())throw new TypeError(`缺少素材集綁定識別：${key}`);
  return {ownerId:scope.ownerId,driveId:scope.driveId,rootFolderId:scope.rootFolderId};
}
const sameScope=(a,b)=>a?.ownerId===b.ownerId&&a?.driveId===b.driveId&&a?.rootFolderId===b.rootFolderId;
const validId=value=>typeof value==='string'&&fileIdPattern.test(value);
const validHash=value=>typeof value==='string'&&sha256Pattern.test(value);
export function createImageIndex(scope,{revision=0,assets=[]}={}){
  if(!Number.isSafeInteger(revision)||revision<0||!Array.isArray(assets))throw new TypeError('圖片索引格式無效');
  return {schema:1,...scopeOf(scope),revision,assets:assets.map(asset=>({...asset}))};
}
export function validateImageIndex(index,scope){
  const binding=scopeOf(scope);
  if(!index||index.schema!==1||!sameScope(index,binding)||!Number.isSafeInteger(index.revision)||index.revision<0||!Array.isArray(index.assets))return null;
  const seen=new Set(),assets=[];
  for(const asset of index.assets){
    if(!asset||typeof asset.assetId!=='string'||!asset.assetId||seen.has(asset.assetId)||!validId(asset.fileId)||(asset.driveVersion!=null&&typeof asset.driveVersion!=='string')||
       typeof asset.name!=='string'||!asset.mimeType?.startsWith('image/')||(asset.sha256!=null&&!validHash(asset.sha256))||
       !['active','missing'].includes(asset.state))return null;
    seen.add(asset.assetId);assets.push({...asset,sha256:asset.sha256?.toLowerCase()??null});
  }
  return {...binding,schema:1,revision:index.revision,assets};
}
export function isAuthorizedLibraryImage(file,{rootFolderId,ancestorIds=[],pickerAuthorized=false}={}){
  if(!pickerAuthorized||!validId(file?.id)||file.trashed||file.mimeType==='application/vnd.google-apps.shortcut'||!file.mimeType?.startsWith('image/'))return false;
  return file.id!==rootFolderId&&new Set([...(file.parents??[]),...ancestorIds]).has(rootFolderId);
}
export function createImageAsset(file,{scope,ancestorIds=[],pickerAuthorized=false,assetId=newId()}={}){
  const binding=scopeOf(scope);
  if(!isAuthorizedLibraryImage(file,{rootFolderId:binding.rootFolderId,ancestorIds,pickerAuthorized}))throw new Error('只能加入已授權且位於 FICTIO 素材集內的圖片');
  if(!validId(assetId))throw new TypeError('圖片識別資料無效');
  return {assetId,fileId:file.id,name:String(file.name??''),mimeType:file.mimeType,
    ...(Number.isFinite(file.size)?{size:file.size}:{}),...(typeof file.version==='string'?{driveVersion:file.version}:{}),sha256:validHash(file.sha256Checksum)?file.sha256Checksum.toLowerCase():null,state:'active'};
}
export async function sha256Hex(bytes){
  if(!(bytes instanceof ArrayBuffer)&&!ArrayBuffer.isView(bytes))throw new TypeError('SHA-256 需要檔案位元組');
  if(!globalThis.crypto?.subtle)throw new Error('此環境不支援 SHA-256');
  const data=bytes instanceof ArrayBuffer?bytes:bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  const digest=await globalThis.crypto.subtle.digest('SHA-256',data);
  return [...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
}
export function findExactRelink(index,{scope,sha256,fileId,authorized=false}={}){
  const binding=scopeOf(scope),valid=validateImageIndex(index,binding);
  if(!valid||!authorized||!validHash(sha256)||!validId(fileId))return {kind:'none'};
  const matches=valid.assets.filter(asset=>asset.state==='missing'&&asset.sha256===sha256.toLowerCase());
  if(matches.length!==1)return matches.length?{kind:'ambiguous',assetIds:matches.map(asset=>asset.assetId)}:{kind:'none'};
  return {kind:'relink',assetId:matches[0].assetId,fileId};
}
export function relinkImageAsset(index,{scope,assetId,fileId,sha256,authorized=false,expectedRevision}={}){
  const binding=scopeOf(scope),valid=validateImageIndex(index,binding);
  if(!valid)throw new Error('圖片索引與目前帳號或素材集不符');
  if(valid.revision!==expectedRevision)throw Object.assign(new Error('圖片索引已在其他裝置更新，請重新載入後重試'),{code:'revision_conflict'});
  if(!authorized||!validHash(sha256)||!validId(fileId))throw new Error('重新連結前須確認圖片授權、歸屬及 SHA-256');
  const target=valid.assets.find(asset=>asset.assetId===assetId&&asset.state==='missing'&&asset.sha256===sha256.toLowerCase());
  if(!target)throw new Error('此圖片與所選引用的 SHA-256 不完全相同，無法重新連結');
  return {...valid,revision:valid.revision+1,assets:valid.assets.map(asset=>asset.assetId===assetId?{...asset,fileId,state:'active'}:asset)};
}
export function updateImageFingerprint(index,{scope,assetId,sha256,driveVersion,expectedRevision}={}){
  const binding=scopeOf(scope),valid=validateImageIndex(index,binding);
  if(!valid)throw new Error('圖片索引與目前帳號或素材集不符');
  if(valid.revision!==expectedRevision)throw Object.assign(new Error('圖片索引已在其他裝置更新，請重新載入後重試'),{code:'revision_conflict'});
  if(!validHash(sha256))throw new Error('圖片指紋必須為 SHA-256');
  const target=valid.assets.find(asset=>asset.assetId===assetId&&asset.state==='active');
  if(!target)throw new Error('找不到仍有效的圖片引用');
  const nextVersion=typeof driveVersion==='string'?driveVersion:target.driveVersion;
  if(target.sha256===sha256.toLowerCase()&&target.driveVersion===nextVersion)return valid;
  return {...valid,revision:valid.revision+1,assets:valid.assets.map(asset=>asset.assetId===assetId?
    {...asset,sha256:sha256.toLowerCase(),...(nextVersion?{driveVersion:nextVersion}:{})}:asset)};
}
export function markImageMissing(index,assetId,{scope,expectedRevision}={}){
  const binding=scopeOf(scope),valid=validateImageIndex(index,binding);
  if(!valid)throw new Error('圖片索引與目前帳號或素材集不符');
  if(valid.revision!==expectedRevision)throw Object.assign(new Error('圖片索引已在其他裝置更新，請重新載入後重試'),{code:'revision_conflict'});
  if(!valid.assets.some(asset=>asset.assetId===assetId))return valid;
  return {...valid,revision:valid.revision+1,assets:valid.assets.map(asset=>asset.assetId===assetId?{...asset,state:'missing'}:asset)};
}
