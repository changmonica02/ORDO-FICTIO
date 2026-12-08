import {createPublicKey, randomUUID, verify} from 'node:crypto';
import {characterDataForItem,snapshotCharacterTemplate} from '../product/character-data.mjs';

const issuer = 'https://ekwljqtenrmrijlmscnv.supabase.co/auth/v1';
const writer = 'https://nfhhrrszncltxiuwyxty.supabase.co/rest/v1/rpc/manage_public_character_card';
const slugPattern = /^[a-z0-9-]{12,80}$/;
const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
let cachedKeys;

function decode(segment) {
  return JSON.parse(Buffer.from(segment, 'base64url').toString('utf8'));
}

async function signingKey(kid) {
  const now = Date.now();
  if (!cachedKeys || cachedKeys.expires < now) {
    const response = await fetch(issuer + '/.well-known/jwks.json', {signal: AbortSignal.timeout(5000)});
    if (!response.ok) throw new Error('Central signing keys unavailable');
    const {keys} = await response.json();
    cachedKeys = {keys, expires: now + 60_000};
  }
  const jwk = cachedKeys.keys.find(key => key.kid === kid &&
    key.kty === 'EC' && key.crv === 'P-256' && key.alg === 'ES256');
  return jwk ? createPublicKey({key: jwk, format: 'jwk'}) : null;
}

export async function verifiedOwner(token, publicKey) {
  const parts = token.split('.');
  if (token.length > 8192 || parts.length !== 3 || parts.some(part => !/^[\w-]+$/.test(part))) return null;
  let header, claims;
  try {
    header = decode(parts[0]);
    claims = decode(parts[1]);
  } catch {
    return null;
  }
  const now = Math.floor(Date.now() / 1000);
  if (header?.alg !== 'ES256' || typeof header.kid !== 'string' ||
      claims?.iss !== issuer || claims.aud !== 'authenticated' ||
      claims.role !== 'authenticated' || !Number.isInteger(claims.exp) ||
      claims.exp <= now || (claims.nbf !== undefined && (!Number.isInteger(claims.nbf) || claims.nbf > now)) ||
      typeof claims.sub !== 'string' || !uuidPattern.test(claims.sub)) return null;
  const key = await signingKey(header.kid);
  if (!key || !verify('sha256', Buffer.from(parts.slice(0, 2).join('.')),
    {key, dsaEncoding: 'ieee-p1363'}, Buffer.from(parts[2], 'base64url'))) return null;
  const response = await fetch(issuer + '/user', {
    headers: {apikey: publicKey, Authorization: 'Bearer ' + token},
    signal: AbortSignal.timeout(5000),
  });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error('Central Auth unavailable');
  return (await response.json()).id === claims.sub ? claims.sub : null;
}

const filePattern = /^[A-Za-z0-9_-]{1,256}$/;
const allowedImage = /^image\/(png|jpeg|gif|webp|avif|bmp|tiff|heic|heif)$/;
class ShareError extends Error {
  constructor(code, status = 409) {
    super(code);
    this.status = status;
  }
}

export function publicSnapshot(card) {
  if (typeof card?.title !== 'string' || typeof card.body !== 'string' ||
      !Array.isArray(card.fields) || card.fields.length > 200 ||
      !card.fields.every(field => typeof field?.label === 'string' && typeof field.value === 'string') ||
      !Array.isArray(card.assets) || card.assets.length > 40 ||
      !card.assets.every(file => typeof file?.id === 'string' && filePattern.test(file.id) &&
        typeof file.fileId === 'string' && filePattern.test(file.fileId) &&
        (file.resourceKey == null || typeof file.resourceKey === 'string' && filePattern.test(file.resourceKey)))) return null;

  const assets=new Map(card.assets.map(({id,fileId,resourceKey})=>[id,{id,fileId,resourceKey}]));
  if (!card.character_data) {
    const cover=assets.has(card.coverAssetId)?[assets.get(card.coverAssetId)]:[];
    return {title:card.title,body:card.body,
      fields:card.fields.map(({label,value})=>({label,value})),assets:cover};
  }

  const data=characterDataForItem(card);
  const snapshot=snapshotCharacterTemplate(data);
  const visibleAssets=new Set(),visibleFields=new Set(),visibleTables=new Set();
  const basic=data.basic??{};
  snapshot.isTemplate=false;
  const avatarAssetId=snapshot.basicBlock?.enabled!==false&&assets.has(basic.avatarAssetId)?basic.avatarAssetId:null;
  if(avatarAssetId)visibleAssets.add(avatarAssetId);
  if(assets.has(card.coverAssetId))visibleAssets.add(card.coverAssetId);
  snapshot.basic={
    name:typeof basic.name==='string'?basic.name:card.title,
    age:typeof basic.age==='number'||typeof basic.age==='string'?basic.age:'',
    gender:typeof basic.gender==='string'?basic.gender:'',
    race:typeof basic.race==='string'?basic.race:'',
    ...(avatarAssetId?{avatarAssetId}:{}),
  };
  if(snapshot.basicBlock)snapshot.basicBlock={id:snapshot.basicBlock.id,enabled:snapshot.basicBlock.enabled!==false};
  function redact(block, original) {
    if(block.type==='gallery'||block.type==='image'){
      block.galleryAssetIds=(original.galleryAssetIds??[]).filter(id=>assets.has(id));
      for(const id of block.galleryAssetIds)visibleAssets.add(id);
    }
    if(block.richTextFieldId)visibleFields.add(block.richTextFieldId);
    if(block.tableId)visibleTables.add(block.tableId);
    for(const value of Object.values(block).filter(Array.isArray)){
      for(const entry of value){
        if(!entry||typeof entry!=='object')continue;
        for(const [key,id] of Object.entries(entry)){
          if(key==='fieldId'||key.endsWith('FieldId'))visibleFields.add(id);
          if(key==='cells')for(const cellId of Object.values(id))visibleFields.add(cellId);
        }
      }
    }
    block.contents?.forEach((child,index)=>redact(child,original.contents[index]));
  }
  snapshot.sections.forEach((section,index)=>redact(section,data.sections[index]));
  const sourceTabs=new Map(data.tabs.map(tab=>[tab.id,tab]));
  snapshot.tabs.forEach(tab=>tab.sections.forEach((section,index)=>redact(section,sourceTabs.get(tab.id).sections[index])));
  snapshot.tableCollections=Object.fromEntries(Object.entries(snapshot.tableCollections??{}).filter(([id])=>visibleTables.has(id)));
  for(const collection of Object.values(snapshot.tableCollections)){
    for(const row of collection.statistics??[])for(const id of Object.values(row.cells??{}))visibleFields.add(id);
  }
  snapshot.fieldDefinitions=Object.fromEntries([...visibleFields].filter(id=>data.fieldDefinitions?.[id]).map(id=>{
    const definition=data.fieldDefinitions[id];
    const keys=['id','label','type','max','unit','left','right','tableId','rowId','columnId','orphaned'];
    return [id,Object.fromEntries(keys.filter(key=>Object.hasOwn(definition,key)).map(key=>[key,definition[key]]))];
  }));
  snapshot.fieldValues=Object.fromEntries(Object.keys(snapshot.fieldDefinitions).flatMap(id=>{
    const value=data.fieldValues?.[id];
    if(snapshot.fieldDefinitions[id].type==='image'){
      if(!assets.has(value))return [];
      visibleAssets.add(value);
    }
    return typeof value==='string'||typeof value==='boolean'||typeof value==='number'&&Number.isFinite(value)?[[id,value]]:[];
  }));
  if(data.wardrobe&&data.wardrobePage!==false){
    const outfitOrder=Array.isArray(data.wardrobe.order)?data.wardrobe.order:[];
    const outfits=(data.wardrobe.outfits??[]).filter(outfit=>outfit&&typeof outfit.id==='string')
      .map(outfit=>{
        const assetIds=(outfit.assetIds??[]).filter(id=>assets.has(id));
        assetIds.forEach(id=>visibleAssets.add(id));
        const coverAssetId=assetIds.includes(outfit.coverAssetId)?outfit.coverAssetId:null;
        return {id:outfit.id,name:typeof outfit.name==='string'?outfit.name:'套裝',
          assetIds,coverAssetId,notes:typeof outfit.notes==='string'?outfit.notes:''};
      }).sort((a,b)=>{
        const ai=outfitOrder.indexOf(a.id),bi=outfitOrder.indexOf(b.id);
        return (ai<0?outfitOrder.length:ai)-(bi<0?outfitOrder.length:bi);
      });
    snapshot.wardrobe={outfits,selectedOutfitId:outfits.some(outfit=>outfit.id===data.wardrobe.selectedOutfitId)
      ?data.wardrobe.selectedOutfitId:outfits[0]?.id??null};
  }else delete snapshot.wardrobe;
  return {id:card.id,title:card.title,body:'',fields:[],character_data:snapshot,assets:[...visibleAssets].map(id=>assets.get(id))};
}

function driveClient(token, fetcher = fetch) {
  return async (path,{params = {}, method = 'GET', body, resourceKey, file} = {}) => {
    const url = new URL('https://www.googleapis.com/drive/v3/'+path);
    url.search = new URLSearchParams(params);
    const headers = {Authorization:'Bearer '+token};
    if (resourceKey) headers['X-Goog-Drive-Resource-Keys'] = file+'/'+resourceKey;
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetcher(url,{method,headers,body:body && JSON.stringify(body),signal:AbortSignal.timeout(4000)});
    if (response.status === 401) throw new ShareError('drive_session',401);
    if (response.status === 404) throw new ShareError('drive_missing');
    if (!response.ok) throw new ShareError('drive_permission');
    return response.status === 204 ? null : response.json();
  };
}

const isPublic = permission => permission.type === 'anyone' && ['reader','commenter','writer'].includes(permission.role);
async function listedPermissions(drive, file, resourceKey) {
  let pageToken;
  const permissions = [];
  for (let page = 0; page < 8; page += 1) {
    const result = await drive('files/'+file+'/permissions',{file,resourceKey,params:{
      supportsAllDrives:true, fields:'nextPageToken,permissions(id,type,role,allowFileDiscovery,permissionDetails(inherited))',
      ...(pageToken ? {pageToken} : {}),
    }});
    permissions.push(...(result.permissions ?? []));
    pageToken = result.nextPageToken;
    if (!pageToken) return permissions;
  }
  throw new ShareError('drive_permission');
}

const folderType='application/vnd.google-apps.folder';

function imageSetScope(drive,rootId,ownerId,driveId) {
  const folders=new Map();
  const folder=async id=>{
    if(!filePattern.test(id??''))throw new ShareError('drive_invalid_folder');
    if(!folders.has(id))folders.set(id,drive('files/'+id,{file:id,params:{supportsAllDrives:true,
      fields:'id,mimeType,trashed,parents,appProperties,resourceKey,ownedByMe,capabilities(canShare)'}}));
    const result=await folders.get(id);
    if(result.trashed||result.mimeType!==folderType)throw new ShareError('drive_invalid_folder');
    return result;
  };
  return {
    async root(){
      const root=await folder(rootId);
      const props=root.appProperties??{};
      if(root.ownedByMe!==true||props.fictioImageLibraryRoot!=='1'||
        props.fictioOwner!==ownerId||props.fictioDrive!==driveId)throw new ShareError('drive_invalid_folder');
      return root;
    },
    async contains(parents){
      if(!Array.isArray(parents)||parents.length!==1)return false;
      let id=parents[0];const visited=new Set();
      for(let depth=0;depth<32;depth++){
        if(id===rootId)return true;
        if(visited.has(id))return false;
        visited.add(id);
        const entry=await folder(id);
        if(entry.parents?.length!==1)return false;
        id=entry.parents[0];
      }
      return false;
    },
  };
}

async function authorizedImageIndex(drive,ownerId,driveId,rootId,files){
  const query="appProperties has { key = 'fictioImageIndex' and value = '1' } and appProperties has { key = 'fictioOwner' and value = '"+ownerId+"' } and appProperties has { key = 'fictioDrive' and value = '"+driveId+"' }";
  const matches=await drive('files',{params:{q:query,spaces:'appDataFolder',pageSize:10,
    fields:'files(id,appProperties)'}});
  if(!Array.isArray(matches.files)||matches.files.length!==1)throw new ShareError('drive_index');
  const index=await drive('files/'+matches.files[0].id,{params:{alt:'media'}});
  if(index?.schema!==1||index.ownerId!==ownerId||index.driveId!==driveId||
    index.rootFolderId!==rootId||!Array.isArray(index.assets))throw new ShareError('drive_index');
  const byAsset=new Map(index.assets.filter(asset=>asset?.state==='active'&&
    typeof asset.assetId==='string'&&filePattern.test(asset.assetId)&&
    typeof asset.fileId==='string'&&filePattern.test(asset.fileId)).map(asset=>[asset.assetId,asset]));
  for(const selected of files){
    const indexed=byAsset.get(selected.id);
    if(!indexed||indexed.fileId!==selected.fileId)throw new ShareError('drive_invalid_image');
  }
}

async function verifyImage(drive,file,scope){
  const driveId=file.fileId;
  const live=await drive('files/'+driveId,{file:driveId,resourceKey:file.resourceKey,params:{
    supportsAllDrives:true,fields:'id,name,mimeType,trashed,parents,resourceKey',
  }});
  if(live.trashed||!allowedImage.test(live.mimeType)||!await scope.contains(live.parents))
    throw new ShareError('drive_invalid_image');
  return {...live,id:file.id,assetId:file.id,fileId:driveId,
    sourceResourceKey:live.resourceKey??file.resourceKey};
}

async function publicationFolder(drive,{parent,name,properties,allowCreate}){
  const pairs=Object.entries(properties).map(([key,value])=>"appProperties has { key = '"+key+"' and value = '"+value+"' }").join(' and ');
  const query="mimeType = '"+folderType+"' and '"+parent+"' in parents and "+pairs;
  const found=await drive('files',{params:{q:query,pageSize:10,supportsAllDrives:true,
    fields:'files(id,name,mimeType,parents,appProperties,ownedByMe,trashed)'}});
  if(!Array.isArray(found.files)||found.files.length>1)throw new ShareError('drive_invalid_folder');
  if(found.files.length===1){
    const existing=found.files[0];
    if(existing.trashed||existing.ownedByMe!==true||existing.parents?.length!==1||existing.parents[0]!==parent||
      Object.entries(properties).some(([key,value])=>existing.appProperties?.[key]!==value))
      throw new ShareError('drive_invalid_folder');
    return existing;
  }
  if(!allowCreate)throw new ShareError('drive_publication_folder');
  const made=await drive('files',{method:'POST',params:{supportsAllDrives:true,fields:'id,name,mimeType,parents,appProperties,ownedByMe'},
    body:{name,mimeType:folderType,parents:[parent],appProperties:properties}});
  if(!made?.id||made.mimeType!==folderType||made.parents?.length!==1||made.parents[0]!==parent||
    Object.entries(properties).some(([key,value])=>made.appProperties?.[key]!==value))
    throw new ShareError('drive_invalid_folder');
  return made;
}

async function publicationFolders(drive,{ownerId,driveId,slug,allowCreate}){
  const root=await publicationFolder(drive,{parent:'root',name:'FICTIO公開副本',
    properties:{fictioPublicationRoot:'1',fictioOwner:ownerId,fictioDrive:driveId},allowCreate});
  const card=await publicationFolder(drive,{parent:root.id,name:'角色卡-'+slug,
    properties:{fictioPublicationCard:slug,fictioOwner:ownerId,fictioDrive:driveId},allowCreate});
  return {root,card};
}

async function sharePublicationImage(drive,rpc,actor,file,allowCreate){
  const fileId=file.fileId,resourceKey=file.resourceKey;
  const permissions=await listedPermissions(drive,fileId,resourceKey);
  const known=await rpc('permission',{file:fileId});
  if(permissions.some(isPublic)||known?.origin!=='creating'||!allowCreate||!file.capabilities?.canShare)
    throw new ShareError('drive_permission');
  const grant=await drive('files/'+fileId+'/permissions',{method:'POST',file:fileId,resourceKey,
    params:{supportsAllDrives:true,fields:'id,type,role,allowFileDiscovery'},
    body:{type:'anyone',role:'reader',allowFileDiscovery:false}});
  if(!grant.id||grant.type!=='anyone'||grant.role!=='reader'||grant.allowFileDiscovery===true)
    throw new ShareError('drive_permission');
  if(!await rpc('confirm_image',{file:fileId,origin:'created',permissionId:grant.id}))
    throw new ShareError('drive_permission');
}

async function copyPublicationImage(drive,source,folder,{ownerId,driveId,slug,rpc,actor}){
  const copy=await drive('files/'+source.fileId+'/copy',{method:'POST',file:source.fileId,
    resourceKey:source.sourceResourceKey,params:{supportsAllDrives:true,fields:
      'id,name,mimeType,parents,resourceKey,appProperties,ownedByMe,capabilities(canShare)'},
    body:{name:source.name,parents:[folder.id],appProperties:{fictioPublicationCopy:'1',
      fictioOwner:ownerId,fictioDrive:driveId,fictioCard:slug,fictioAsset:source.id}}});
  if(!copy?.id||copy.mimeType!==source.mimeType||copy.parents?.length!==1||copy.parents[0]!==folder.id||
    copy.appProperties?.fictioPublicationCopy!=='1'||copy.appProperties?.fictioOwner!==ownerId||
    copy.appProperties?.fictioDrive!==driveId||copy.appProperties?.fictioCard!==slug||
    copy.appProperties?.fictioAsset!==source.id)throw new ShareError('drive_publication_copy');
  if(!await rpc('start_image',{file:copy.id,driveActor:actor,resourceKey:copy.resourceKey,origin:'creating'})){
    await drive('files/'+copy.id,{method:'DELETE',file:copy.id,params:{supportsAllDrives:true}}).catch(()=>{});
    throw new ShareError('drive_permission');
  }
  return {...copy,id:source.id,assetId:source.id,fileId:copy.id,sourceFileId:source.fileId};
}

async function anonymousImage(file,fetcher){
  const url=new URL('https://drive.google.com/uc');
  url.search=new URLSearchParams({id:file.fileId,export:'view',
    ...(file.resourceKey?{resourcekey:file.resourceKey}:{})});
  const response=await fetcher(url,{headers:{Range:'bytes=0-0'},signal:AbortSignal.timeout(5000)});
  const visible=response.ok&&allowedImage.test(response.headers.get('content-type')?.split(';')[0]);
  await response.body?.cancel();
  if(!visible)throw new ShareError('drive_anonymous_read');
  return {id:file.id,fileId:file.fileId,name:file.name,mimeType:file.mimeType,url:url.href};
}

async function collectBatches(items,action,deadline){
  const collected=[];
  for(let offset=0;offset<items.length;offset+=5){
    if(Date.now()>=deadline)throw new ShareError('busy');
    const batch=await Promise.allSettled(items.slice(offset,offset+5).map(action));
    const failure=batch.find(result=>result.status==='rejected');
    if(failure)throw failure.reason;
    collected.push(...batch.map(result=>result.value));
  }
  return collected;
}

async function cleanupImages(drive,rpc,actor,ownerId,deadline) {
  for (const record of await rpc('cleanup',{driveActor:actor})) {
    if (Date.now() >= deadline) return;
    const {file_id:file,resource_key:resourceKey,permission_id:permissionId,origin} = record;
    try {
      const permissions = await listedPermissions(drive,file,resourceKey);
      const grant = permissions.find(permission=>permission.id === permissionId);
      if (origin === 'created' && grant) {
        if (grant.type !== 'anyone' || grant.role !== 'reader' || grant.allowFileDiscovery ||
            grant.permissionDetails?.some(detail=>detail.inherited)) continue;
        await drive('files/'+file+'/permissions/'+encodeURIComponent(permissionId),{
          method:'DELETE',file,resourceKey,params:{supportsAllDrives:true},
        });
      }
      const remaining=await listedPermissions(drive,file,resourceKey);
      if(remaining.some(isPublic)){
        if(origin==='creating')await rpc('confirm_image',{file,origin:'uncertain'});
        continue;
      }
      let live;
      try{
        live=await drive('files/'+file,{file,resourceKey,params:{supportsAllDrives:true,
          fields:'id,mimeType,parents,appProperties,ownedByMe,trashed'}});
      }catch(error){
        if(error instanceof ShareError&&error.status===404){await rpc('forget_image',{file});continue;}
        throw error;
      }
      const props=live.appProperties??{};
      if(props.fictioPublicationCopy==='1'&&props.fictioOwner===ownerId&&
        props.fictioDrive===actor&&live.ownedByMe===true&&live.mimeType!==folderType&&
        live.parents?.length===1){
        const parent=await drive('files/'+live.parents[0],{file:live.parents[0],params:{
          supportsAllDrives:true,fields:'id,mimeType,parents,appProperties,ownedByMe,trashed'}});
        const parentProps=parent.appProperties??{};
        if(parent.trashed||parent.mimeType!==folderType||parent.ownedByMe!==true||
          parentProps.fictioPublicationCard!==props.fictioCard||parentProps.fictioOwner!==ownerId||
          parentProps.fictioDrive!==actor||parent.parents?.length!==1)continue;
        const root=await drive('files/'+parent.parents[0],{file:parent.parents[0],params:{
          supportsAllDrives:true,fields:'id,mimeType,parents,appProperties,ownedByMe,trashed'}});
        const rootProps=root.appProperties??{};
        if(root.trashed||root.mimeType!==folderType||root.ownedByMe!==true||
          rootProps.fictioPublicationRoot!=='1'||rootProps.fictioOwner!==ownerId||
          rootProps.fictioDrive!==actor)continue;
        await drive('files/'+file,{method:'DELETE',file,params:{supportsAllDrives:true}});
      }else if(origin==='creating'){
        await rpc('confirm_image',{file,origin:'uncertain'});
        continue;
      }
      await rpc('forget_image',{file});
    } catch {
      // Keep inaccessible copies in the registry so permission cleanup can retry safely.
    }
  }
}

export async function publication({operation,slug,body,rpc,drive,ownerId,fetcher=fetch}) {
  if (operation === 'status') return rpc('status',{slug});
  if (operation === 'verify_drive') {
    if (!drive) throw new ShareError('drive_session',401);
    if (slug !== ownerId) throw new ShareError('input',400);
    const profile=(await drive('about',{params:{fields:'user(permissionId,displayName,emailAddress)'}})).user;
    if (!profile?.permissionId) throw new ShareError('drive_session',401);
    // The current database contract requires a lease even for a binding read.
    if (await rpc('acquire',{}) !== true) throw new ShareError('busy');
    try {
      if (await rpc('verify_drive',{driveActor:profile.permissionId}) !== true) throw new ShareError('drive_binding');
      return {ok:true,profile};
    } finally {
      await rpc('release',{}).catch(()=>{});
    }
  }
  const deadline = Date.now() + 35_000;
  if (await rpc('acquire',{}) !== true) throw new ShareError('busy');
  let actor, retainedImages;
  try {
    const state = await rpc('status',{slug});
    const binding = ['bind_drive','unbind_drive'].includes(operation);
    if (state.ownerConflict || (!binding && operation !== 'cleanup' && state.generation !== body.generation))
      throw new ShareError('card_state');
    if (operation === 'update' && !state.published) throw new ShareError('card_state');
    if (operation === 'revoke') {
      retainedImages = await rpc('revoke_notice',{slug});
      if (await rpc('write',{slug,generation:body.generation,snapshot:null}) !== true)
        throw new ShareError('card_state');
    }
    if (drive) {
      actor = (await drive('about',{params:{fields:'user(permissionId)'}})).user?.permissionId;
      if (!actor) throw new ShareError('drive_session',401);
      if (binding) {
        if (await rpc(operation,{driveActor:actor}) !== true) {
          actor=undefined;
          throw new ShareError('drive_binding');
        }
        return {ok:true};
      }
      if (await rpc('verify_drive',{driveActor:actor}) !== true) {
        actor=undefined;
        throw new ShareError('drive_binding');
      }
      await cleanupImages(drive,rpc,actor,ownerId,deadline);
    }
    if (binding) throw new ShareError('drive_session',401);
    if (operation === 'publish' || operation === 'update') {
      if (!actor) throw new ShareError('drive_session',401);
      if(body.ownerId!==ownerId||!filePattern.test(body.imageSetRootFolderId??''))
        throw new ShareError('drive_invalid_folder');
      const {cardFile,revision} = body;
      const saved = await drive('files/'+cardFile,{params:{alt:'media'}});
      if (saved?.id !== revision || saved.item?.id !== slug || saved.item.kind !== 'character' || saved.item.deleted)
        throw new ShareError('card_revision');
      let snapshot;
      try {snapshot=publicSnapshot(saved.item);} catch {throw new ShareError('snapshot',400);}
      if (!snapshot || Buffer.byteLength(JSON.stringify(snapshot)) > 256_000)
        throw new ShareError('snapshot',400);
      const scope=imageSetScope(drive,body.imageSetRootFolderId,ownerId,actor);
      await scope.root();
      await authorizedImageIndex(drive,ownerId,actor,body.imageSetRootFolderId,snapshot.assets);
      const sourceImages=await collectBatches(snapshot.assets,file=>verifyImage(drive,file,scope),deadline);
      const {card:publicationCard}=await publicationFolders(drive,{ownerId,driveId:actor,slug,allowCreate:body.allowCreate===true});
      const copies=[];
      for(let offset=0;offset<sourceImages.length;offset+=3){
        if(Date.now()>=deadline)throw new ShareError('busy');
        const batch=await Promise.all(sourceImages.slice(offset,offset+3).map(async source=>{
          const copy=await copyPublicationImage(drive,source,publicationCard,{ownerId,driveId:actor,slug,rpc,actor});
          await sharePublicationImage(drive,rpc,actor,copy,body.allowCreate===true);
          return anonymousImage(copy,fetcher);
        }));
        copies.push(...batch);
      }
      const wardrobe=snapshot.character_data?.wardrobe;
      const published={...snapshot,assets:copies};
      if(wardrobe&&Array.isArray(wardrobe.outfits)){
        const allowed=new Set(copies.map(image=>image.id));
        published.character_data={...snapshot.character_data,wardrobe:{
          ...wardrobe,
          outfits:wardrobe.outfits.map(outfit=>({...outfit,
            assetIds:(outfit.assetIds??[]).filter(id=>allowed.has(id)),
            coverAssetId:allowed.has(outfit.coverAssetId)?outfit.coverAssetId:null,
          })),
        }};
      }
      if(Buffer.byteLength(JSON.stringify(published))>256_000)throw new ShareError('snapshot',400);
      const persisted=await rpc('write',{slug,revision,generation:body.generation,snapshot:published,
        files:copies.map(image=>image.fileId)});
      if (persisted !== true) throw new ShareError('card_state');
      await cleanupImages(drive,rpc,actor,ownerId,deadline);
    }
    return {...await rpc('status',{slug}),retainedImages};
  } catch (error) {
    if (actor) await cleanupImages(drive,rpc,actor,ownerId,deadline).catch(()=>{});
    if (operation === 'revoke' && error instanceof ShareError && error.message.startsWith('drive_'))
      return {...await rpc('status',{slug}),retainedImages};
    throw error;
  } finally {
    await rpc('release',{}).catch(()=>{});
  }
}

export function previewWriterHeaders(env) {
  if (env.VERCEL_ENV !== 'preview') return null;
  const key = env.FICTIO_SUPABASE_SECRET_KEY;
  if (key) {
    if (!key.startsWith('sb_secret_')) return null;
    return {apikey:key,'Content-Type':'application/json'};
  }
  const legacy = env.FICTIO_SUPABASE_SERVICE_ROLE_KEY;
  if (!legacy) return null;
  return {apikey:legacy,Authorization:'Bearer '+legacy,'Content-Type':'application/json'};
}

export default async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow','POST');
    return res.status(405).json({error:'method'});
  }
  const centralKey = process.env.FICTIO_ORDO_SUPABASE_PUBLISHABLE_KEY;
  const writerHeaders = previewWriterHeaders(process.env);
  if (!centralKey) return res.status(503).json({error:'unavailable'});
  if (!writerHeaders) return req.body?.operation === 'status'
    ? res.status(200).json({unconfigured:true}) : res.status(503).json({error:'unavailable'});
  const token = /^Bearer ([^\s]+)$/.exec(req.headers.authorization ?? '')?.[1];
  if (!token) return res.status(401).json({error:'session'});
  const body = req.body ?? {};
  const {slug,operation,driveToken} = body;
  if (typeof slug !== 'string' || !slugPattern.test(slug) ||
      !['status','publish','update','revoke','cleanup','bind_drive','verify_drive','unbind_drive'].includes(operation) ||
      (!['status','cleanup','bind_drive','verify_drive','unbind_drive'].includes(operation) && (!Number.isSafeInteger(body.generation) || body.generation < 0)) ||
      (['publish','update'].includes(operation) && !(filePattern.test(body.cardFile ?? '') && filePattern.test(body.imageSetRootFolderId ?? '') &&
        uuidPattern.test(body.ownerId ?? '') && uuidPattern.test(body.revision ?? ''))) ||
      (driveToken !== undefined && (typeof driveToken !== 'string' || !/^[A-Za-z0-9._~-]{1,4096}$/.test(driveToken)))) {
    return res.status(400).json({error:'input'});
  }
  try {
    const owner = await verifiedOwner(token,centralKey);
    if (!owner) return res.status(401).json({error:'session'});
    const lease = randomUUID();
    const rpc = async (action,args) => {
      const response = await fetch(writer,{
        method:'POST',headers:writerHeaders,
        body:JSON.stringify({action,central_owner:owner,lease_id:lease,args}),signal:AbortSignal.timeout(4000),
      });
      if (!response.ok) throw new ShareError('unavailable',503);
      return response.json();
    };
    if(['publish','update'].includes(operation)&&body.ownerId!==owner)return res.status(400).json({error:'input'});
    const result = await publication({operation,slug,body,rpc,ownerId:owner,drive:driveToken ? driveClient(driveToken) : null});
    return res.status(200).json(result);
  } catch (error) {
    return res.status(error instanceof ShareError ? error.status : 503)
      .json({error:error instanceof ShareError ? error.message : 'unavailable'});
  }
}
