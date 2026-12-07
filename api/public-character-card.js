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
        (file.resourceKey == null || typeof file.resourceKey === 'string' && filePattern.test(file.resourceKey)))) return null;

  const assets=new Map(card.assets.map(({id,resourceKey})=>[id,{id,resourceKey}]));
  if (!card.character_data) return {
    title:card.title, body:card.body,
    fields:card.fields.map(({label,value})=>({label,value})),
    assets:[...assets.values()],
  };

  const data=characterDataForItem(card);
  const snapshot=snapshotCharacterTemplate(data);
  const visibleAssets=new Set(),visibleFields=new Set(),visibleTables=new Set();
  const basic=data.basic??{};
  snapshot.isTemplate=false;
  const avatarAssetId=snapshot.basicBlock?.enabled!==false&&assets.has(basic.avatarAssetId)?basic.avatarAssetId:null;
  if(avatarAssetId)visibleAssets.add(avatarAssetId);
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
  snapshot.media=Object.fromEntries(['illustrations','misc'].map(category=>{
    const ids=(Array.isArray(data.media?.[category])?data.media[category]:[]).filter(id=>assets.has(id));
    for(const id of ids)visibleAssets.add(id);
    return [category,ids];
  }));
  snapshot.sections.forEach((section,index)=>redact(section,data.sections[index]));
  snapshot.tabs.forEach((tab,index)=>tab.sections.forEach((section,sectionIndex)=>redact(section,data.tabs[index].sections[sectionIndex])));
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

function characterDriveScope(drive,slug) {
  const folders=new Map();
  const key='work-'+slug;
  const folder=async id=>{
    if(!filePattern.test(id??''))throw new ShareError('drive_invalid_folder');
    if(!folders.has(id))folders.set(id,drive('files/'+id,{file:id,params:{
      supportsAllDrives:true,fields:'id,mimeType,trashed,parents,appProperties,resourceKey,ownedByMe,capabilities(canShare)',
    }}));
    const result=await folders.get(id);
    if(result.trashed||result.mimeType!==folderType||result.parents?.length!==1)throw new ShareError('drive_invalid_folder');
    return result;
  };
  return {
    async project(id){
      const project=await folder(id);
      if(project.ownedByMe!==true||project.appProperties?.fictioFolder!==key)throw new ShareError('drive_invalid_folder');
      const category=await folder(project.parents[0]);
      if(!['character-assets','assets'].includes(category.appProperties?.fictioFolder))throw new ShareError('drive_invalid_folder');
      const root=await folder(category.parents[0]);
      if(root.ownedByMe!==true||root.appProperties?.fictioFolder!=='root')throw new ShareError('drive_invalid_folder');
      return {...project,id};
    },
    async contains(project,parents){
      if(parents?.length!==1)return false;
      let id=parents[0];
      for(let depth=0;depth<8;depth++){
        if(id===project.id)return true;
        const entry=await folder(id);
        const tag=entry.appProperties?.fictioFolder;
        if(tag?.startsWith('work-')&&!tag.startsWith(key+':'))return false;
        id=entry.parents[0];
      }
      return false;
    },
  };
}

async function verifyImage(drive,file,contains){
  const {id,resourceKey}=file;
  const live=await drive('files/'+id,{file:id,resourceKey,params:{
    supportsAllDrives:true,fields:'id,name,mimeType,trashed,parents,resourceKey',
  }});
  if(live.trashed||!allowedImage.test(live.mimeType)||!await contains(live.parents))throw new ShareError('drive_invalid_image');
  return {...live,id,resourceKey:live.resourceKey??resourceKey};
}

async function anonymousImage({id,name,mimeType,resourceKey},fetcher){
  const url=new URL('https://drive.google.com/uc');
  url.search=new URLSearchParams({id,export:'view',...(resourceKey?{resourcekey:resourceKey}:{})});
  const response=await fetcher(url,{headers:{Range:'bytes=0-0'},signal:AbortSignal.timeout(5000)});
  const visible=response.ok&&allowedImage.test(response.headers.get('content-type')?.split(';')[0]);
  await response.body?.cancel();
  if(!visible)throw new ShareError('drive_anonymous_read');
  return {id,name,mimeType,url:url.href};
}

async function shareCharacterFolder(drive,rpc,actor,project,allowCreate){
  const {id:file,resourceKey}=project;
  const permissions=await listedPermissions(drive,file,resourceKey);
  const known=await rpc('permission',{file});
  if(permissions.some(isPublic)){
    if(!permissions.some(permission=>permission.type==='anyone'&&permission.role==='reader'))
      throw new ShareError('drive_permission');
    if(!known?.origin&&!await rpc('start_image',{file,driveActor:actor,resourceKey,origin:'external'}))
      throw new ShareError('drive_permission');
    return;
  }
  if(known?.origin||!allowCreate||!project.capabilities?.canShare)throw new ShareError('drive_permission');
  if(!await rpc('start_image',{file,driveActor:actor,resourceKey,origin:'creating'}))throw new ShareError('drive_permission');
  const grant=await drive('files/'+file+'/permissions',{method:'POST',file,resourceKey,
    params:{supportsAllDrives:true,fields:'id,type,role,allowFileDiscovery'},
    body:{type:'anyone',role:'reader',allowFileDiscovery:false}});
  if(!grant.id||grant.type!=='anyone'||grant.role!=='reader'||grant.allowFileDiscovery===true)
    throw new ShareError('drive_permission');
  if(!await rpc('confirm_image',{file,origin:'created',permissionId:grant.id}))throw new ShareError('drive_permission');
}

async function folderChildren(drive,parent,deadline){
  const files=[];
  let pageToken;
  do{
    if(Date.now()>=deadline)throw new ShareError('busy');
    const result=await drive('files',{params:{
      q:"trashed = false and '"+parent+"' in parents",pageSize:100,supportsAllDrives:true,
      fields:'nextPageToken,files(id,name,mimeType,parents,trashed,resourceKey,appProperties)',
      ...(pageToken?{pageToken}:{}),
    }});
    files.push(...(result.files??[]).filter(file=>filePattern.test(file.id??'')&&!file.trashed&&
      file.parents?.length===1&&file.parents[0]===parent));
    pageToken=result.nextPageToken;
  }while(pageToken);
  return files;
}

async function wardrobeContents(drive,project,slug,deadline){
  const closets=(await folderChildren(drive,project.id,deadline)).filter(folder=>folder.mimeType===folderType&&
    folder.appProperties?.fictioFolder==='work-'+slug+':wardrobe');
  if(closets.length>1)throw new ShareError('drive_invalid_folder');
  if(!closets.length)return [];
  const outfits=(await folderChildren(drive,closets[0].id,deadline)).filter(file=>file.mimeType===folderType);
  const result=[];
  for(const {id,name} of outfits){
    const files=(await folderChildren(drive,id,deadline)).filter(file=>allowedImage.test(file.mimeType));
    result.push({id,name,files});
  }
  return result;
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

async function cleanupImages(drive,rpc,actor,deadline) {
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
      } else if (origin !== 'created' && permissions.some(isPublic)) {
        if (origin === 'creating') await rpc('confirm_image',{file,origin:'uncertain'});
        continue;
      }
      await rpc('forget_image',{file});
    } catch {
      // An inaccessible file can still be public. Preserve its record for retry.
    }
  }
}

export async function publication({operation,slug,body,rpc,drive,fetcher=fetch}) {
  if (operation === 'status') return rpc('status',{slug});
  const deadline = Date.now() + 35_000;
  if (await rpc('acquire',{}) !== true) throw new ShareError('busy');
  let actor, retainedImages;
  try {
    const state = await rpc('status',{slug});
    const binding = ['bind_drive','verify_drive','unbind_drive'].includes(operation);
    if (state.ownerConflict || (!binding && operation !== 'cleanup' && state.generation !== body.generation)) throw new ShareError('card_state');
    if (operation === 'update' && !state.published) throw new ShareError('card_state');
    if (operation === 'revoke') {
      retainedImages = await rpc('revoke_notice',{slug});
      if (await rpc('write',{slug,generation:body.generation,snapshot:null}) !== true) throw new ShareError('card_state');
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
      await cleanupImages(drive,rpc,actor,deadline);
    }
    if (binding) throw new ShareError('drive_session',401);
    if (operation === 'publish' || operation === 'update') {
      if (!actor) throw new ShareError('drive_session',401);
      const {cardFile,revision} = body;
      const saved = await drive('files/'+cardFile,{params:{alt:'media'}});
      if (saved?.id !== revision || saved.item?.id !== slug || saved.item.kind !== 'character' || saved.item.deleted) {
        throw new ShareError('card_revision');
      }
      let snapshot;
      try {snapshot=publicSnapshot(saved.item);} catch {throw new ShareError('snapshot',400);}
      if (!snapshot || Buffer.byteLength(JSON.stringify(snapshot)) > 256_000) throw new ShareError('snapshot',400);
      const scope=characterDriveScope(drive,slug);
      const folder=await scope.project(body.projectFolder);
      const liveImages=await collectBatches(snapshot.assets,file=>verifyImage(drive,file,parents=>scope.contains(folder,parents)),deadline);
      await shareCharacterFolder(drive,rpc,actor,folder,body.allowCreate===true);
      const outfits=await wardrobeContents(drive,folder,slug,deadline);
      const images=await collectBatches(liveImages,file=>anonymousImage(file,fetcher),deadline);
      const wardrobeConfig=saved.item.character_data?characterDataForItem(saved.item).wardrobe:null;
      const order=Array.isArray(wardrobeConfig?.order)?wardrobeConfig.order:[];
      const rank=id=>order.includes(id)?order.indexOf(id):order.length;
      const wardrobe=[];
      for(const outfit of outfits.sort((a,b)=>rank(a.id)-rank(b.id))){
        const images=await collectBatches(outfit.files,file=>anonymousImage(file,fetcher),deadline);
        const coverId=wardrobeConfig?.covers?.[outfit.id];
        wardrobe.push({id:outfit.id,name:outfit.name,images,...(images.some(image=>image.id===coverId)?{coverId}:{})});
      }
      const selectedOutfitId=wardrobeConfig?.selectedOutfitFolderId;
      const published={...snapshot,assets:images,...(wardrobe.length?{wardrobe,
        selectedOutfitId:wardrobe.some(outfit=>outfit.id===selectedOutfitId)?selectedOutfitId:wardrobe[0].id}:{})};
      if(Buffer.byteLength(JSON.stringify(published))>256_000)throw new ShareError('snapshot',400);
      // The existing permission registry uses Drive file IDs, including folder IDs.
      // Replacing the old per-image references lets the existing cleanup retire
      // FICTIO-created legacy grants after the new snapshot is committed.
      const persisted=await rpc('write',{slug,revision,generation:body.generation,snapshot:published,files:[folder.id]});
      if (persisted !== true) throw new ShareError('card_state');
      await cleanupImages(drive,rpc,actor,deadline);
    }
    return {...await rpc('status',{slug}),retainedImages};
  } catch (error) {
    if (actor) await cleanupImages(drive,rpc,actor,deadline).catch(()=>{});
    if (operation === 'revoke' && error instanceof ShareError && error.message.startsWith('drive_')) {
      return {...await rpc('status',{slug}),retainedImages};
    }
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
      (['publish','update'].includes(operation) && !(filePattern.test(body.cardFile ?? '') && filePattern.test(body.projectFolder ?? '') && uuidPattern.test(body.revision ?? ''))) ||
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
    const result = await publication({operation,slug,body,rpc,drive:driveToken ? driveClient(driveToken) : null});
    return res.status(200).json(result);
  } catch (error) {
    return res.status(error instanceof ShareError ? error.status : 503)
      .json({error:error instanceof ShareError ? error.message : 'unavailable'});
  }
}
