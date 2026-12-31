import {validEnvironmentReference,verifyEnvironmentBlob} from '../src/features/worldMap/environmentAttachment.mjs';
import {isPlayableMedia,readBoundedMedia,MEDIA_LIMIT,STREAM_CHUNK,readMediaChunk} from './media-playback.mjs';
import {ImageBlobCache,imageCacheKey} from './image-display.mjs';
import {imageDiagnostic as diag,imageDiagnosticError as diagError} from './image-diagnostics.mjs';
import { validRevision, revision, workCoverId } from './model.mjs';
import {wordCount} from './novel-editor.mjs';
import {createImageIndex,createImageAsset,validateImageIndex,findExactRelink,relinkImageAsset,markImageMissing,updateImageFingerprint,isAuthorizedLibraryImage,sha256Hex} from './image-library.mjs';

const drive = 'https://www.googleapis.com/drive/v3/';
const upload = 'https://www.googleapis.com/upload/drive/v3/';
const folderType = 'application/vnd.google-apps.folder';
const validDriveId = value => typeof value==='string' && /^[A-Za-z0-9_-]{1,256}$/.test(value);
const metadata = 'id,name,mimeType,parents,resourceKey,webViewLink,version,sha256Checksum,appProperties,capabilities(canEdit,canDelete)';
const quote = value => "'" + String(value).replaceAll('\\','\\\\').replaceAll("'","\\'") + "'";

export class DriveConnectionError extends Error {
  constructor(code,message) {
    super(message);
    this.code=code;
  }
}

const recordQuery="appProperties has { key = 'fictioRecord' and value = '1' }";
const indexQuery="appProperties has { key = 'fictioRecordIndex' and value = '1' }";
const indexLimit=800_000;
const verifiedDelete=Symbol('verifiedDelete');

function summarizeRevision({schema,id,parents,savedAt,item}) {
  const coverId=workCoverId(item);
  const file=item.assets.find(asset=>asset.id===coverId);
  const assets=file?[Object.fromEntries(['id','name','mimeType','resourceKey']
    .filter(key=>Object.hasOwn(file,key)).map(key=>[key,file[key]]))]:[];
  const details=Object.fromEntries(['id','kind','parent','title','deleted','purged','purgePending',
    'templateCategory','templateSourceId','templateSourceVersionId','migrationSourceId','sort_order'].filter(key=>Object.hasOwn(item,key))
    .map(key=>[key,item[key]]));
  if(item.kind==='chapter')details.words=wordCount(item.body);
  return {schema,id,parents,savedAt,item:{...details,body:'',assets,fields:[],links:item.links},
    ...(file?{coverId:file.id}:{}),...(item.project?{hasProject:true}:{})};
}

function revisionDescription(row){
  const description=JSON.stringify(summarizeRevision(row));
  return description.length<=16_384?{description}:{};
}

function parseIndexSummary(value){
  if(!validRevision(value)||typeof value.savedAt!=='string'||!Number.isFinite(Date.parse(value.savedAt)))return null;
  if(value.item.body!==''||value.item.fields.length||value.item.assets.length>1)return null;
  return value;
}

export class Drive {
  #recordCache=new Map();
  #recordsInFlight;
  #indexInFlight;
  #indexDeadline;
  #legacyIndex;
  #recordRequests=new Map();
  #thumbnailRequests=new Map();
  #thumbnailCache=new ImageBlobCache();
  #imageLibraryRequests=new Map();
  #imageIndexCache=new Map();
  #imageReferenceRequests=new Map();
  #token;
  #expires;
  #loadAccess;
  #accessRequest;
  #active=true;
  #validateBinding;
  #workspaceCache;
  #indexedRows;
  #changeCursor;
  #indexWrites=new Map();
  #recordReads=new AbortController();
  constructor(token,seconds=3600,loadAccess,validateBinding) {
    this.#token=token;
    this.#expires=Date.now()+seconds*1000;
    this.#loadAccess=loadAccess;
    this.#validateBinding=validateBinding;
  }
  resumeAccess({token,expiresAt}){
    if(this.#active&&!this.#accessRequest){
      this.#token=token;
      this.#expires=expiresAt;
    }
  }
  get changeCursor(){return this.#changeCursor;}
  resetChangeCursor(){this.#changeCursor=undefined;}
  useWorkspaceCache(store,rows,cursor){
    if(typeof cursor==='string'&&rows.every(row=>row.storageFileId)){
      this.#changeCursor=cursor;
      this.#indexedRows=new Map(rows.map(row=>[row.storageFileId,row]));
    }
    this.#workspaceCache=store;
    for(const row of rows)if(!row.indexOnly&&row.storageFileId&&row.storageVersion)
      this.#recordCache.set(row.storageFileId,{version:row.storageVersion,row});
  }
  get inactive(){return !this.#active;}
  invalidate() {
    this.#active=false;this.#token='';this.#expires=0;
    this.#recordReads.abort();
    this.#recordCache.clear();this.#legacyIndex=undefined;this.#thumbnailCache.clear();this.#imageIndexCache.clear();
  }
  async #access(rejectedToken) {
    if(!this.#active)throw new DriveConnectionError('binding_changed','Google Drive 綁定已變更');
    if(this.#token && Date.now()+30_000<this.#expires &&
      (rejectedToken===undefined || this.#token!==rejectedToken))return this.#token;
    if(!this.#loadAccess){
      if(this.#token&&Date.now()<this.#expires&&rejectedToken===undefined)return this.#token;
      throw new DriveConnectionError('reauthorize','Google Drive 授權已失效');
    }
    this.#accessRequest ??= this.#loadAccess(rejectedToken).then(({token,expiresAt})=>{
      if(!this.#active)throw new DriveConnectionError('binding_changed','Google Drive 綁定已變更');
      this.#token=token;
      this.#expires=expiresAt;
      return token;
    }).finally(()=>{this.#accessRequest=undefined;});
    return this.#accessRequest;
  }
  async request(path,{params,body,method='GET',base=drive,resource,format='json',headers:extraHeaders={},signal,[verifiedDelete]:bindingChecked=false}={}) {
    if(method==='GET'&&this.#indexDeadline){signal=signal?AbortSignal.any([signal,this.#indexDeadline]):this.#indexDeadline;}
    if(signal?.aborted)throw new DriveConnectionError('network','Drive 作品索引讀取逾時，請重試');
    const url = new URL(path,base);
    url.search = new URLSearchParams(params ?? {});
    const headers = {...extraHeaders};
    if (resource?.resourceKey) headers['X-Goog-Drive-Resource-Keys'] = resource.id+'/'+resource.resourceKey;
    if(method!=='GET'&&!bindingChecked)await this.#validateBinding?.();
    let token=await this.#access();
    let refreshed=false;
    for (let attempt = 0; ; attempt += 1) {
      if(!this.#active)throw new DriveConnectionError('binding_changed','Google Drive 綁定已變更');
      headers.Authorization='Bearer '+token;
      let response;
      try {
        response = await fetch(url,{method,headers,body,cache:'no-store',signal:AbortSignal.any([this.#recordReads.signal,AbortSignal.timeout(30_000),...(signal?[signal]:[])])});
      } catch {
        if(signal?.aborted){if(this.#indexDeadline?.aborted)throw new DriveConnectionError('network','Drive 作品索引讀取逾時，請重試');signal.throwIfAborted();}
        if(!this.#active)throw new DriveConnectionError('binding_changed','Google Drive 綁定已變更');
        if (method === 'GET' && attempt < 2 && globalThis.navigator?.onLine !== false) {
          await this.waitBeforeRetry(attempt);
          continue;
        }
        throw new DriveConnectionError('network','無法連線至 Google Drive，請檢查網路後重試');
      }
      if(!this.#active)throw new DriveConnectionError('binding_changed','Google Drive 綁定已變更');
      if (response.ok) return response.status === 204 ? undefined : format==='response' ? response : response[format]();
      if (response.status === 401) {
        if(refreshed)throw new DriveConnectionError('permission','Google Drive 拒絕新權杖，請確認服務與授權範圍');
        token=await this.#access(token);
        refreshed=true;
        continue;
      }
      if (response.status === 409) throw Object.assign(new Error('Drive 檔案識別碼已存在'),{status:409});
      if (response.status === 412) throw Object.assign(new Error('雲端圖片索引已在其他裝置變更，請重新載入'),{status:412,code:'revision_conflict'});
      if (response.status === 404) throw Object.assign(new Error('檔案已移除或尚未授權，請透過 Google Picker 重新選取'),{status:404});
      const detail = await response.json().catch(()=>null);
      const reasons = detail?.error?.errors?.map(({reason})=>reason) ?? [];
      if (reasons.includes('storageQuotaExceeded')) throw new Error('Google Drive 容量不足，請釋出空間後重試');
      const limited = response.status === 429 ||
        reasons.some(reason=>['rateLimitExceeded','userRateLimitExceeded'].includes(reason));
      if (method === 'GET' && attempt < 2 && (limited || response.status >= 500)) {
        const retryAfter = response.headers.get('Retry-After');
        const delay = retryAfter === null ? 0 : /^\d+$/.test(retryAfter)
          ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now();
        if (!(delay > 5000)) {
          await this.waitBeforeRetry(attempt, delay);
          continue;
        }
      }
      if (limited || response.status>=500) throw new DriveConnectionError('network','Google Drive 暫時無法回應，已保留綁定');
      if (response.status === 403) throw new DriveConnectionError('permission','Google Drive 拒絕此操作，請確認檔案權限');
      throw Object.assign(new Error('Google Drive 操作失敗（'+response.status+'）'),{status:response.status});
    }
  }
  async waitBeforeRetry(attempt, retryAfter = 0) {
    const backoff = 250 * 2 ** attempt + Math.random() * 150;
    await new Promise(resolve=>setTimeout(resolve,Math.max(backoff,retryAfter || 0)));

  }
  async share(publication,operation,slug,details) {
    let token;
    try { token=await this.#access(); }
    catch(error){
      if(operation!=='revoke' || error.code==='binding_changed')throw error;
      return publication(operation,slug,details);
    }
    return publication(operation,slug,{...details,driveToken:token});
  }
  async list(q,space='drive',fields=metadata,pageSize=100) {
    let pageToken;
    const result = [];
    do {
      const response = await this.request('files',{params:{
        q:q+(space==='drive'?' and trashed = false':''), spaces:space, pageSize,
        fields:'nextPageToken,files('+fields+')', ...(pageToken ? {pageToken} : {}),
      }});
      result.push(...(response.files ?? []));
      pageToken = response.nextPageToken;
    } while (pageToken);
    return result;
  }
  async create(meta,content,{signal}={}) {
    const boundary = 'fictio-'+crypto.randomUUID();
    const parts = ['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',JSON.stringify(meta)];
    if (content) parts.push('\r\n--'+boundary+'\r\nContent-Type: '+content.type+'\r\n\r\n',content);
    parts.push('\r\n--'+boundary+'--\r\n');
    return this.request('files',{base:upload,method:'POST',params:{uploadType:'multipart',fields:metadata},
      signal,body:new Blob(parts,{type:'multipart/related; boundary='+boundary})});
  }
  async identity() {
    const profile = await this.request('about',{params:{fields:'user(permissionId,displayName,emailAddress)'}});
    if (!profile.user?.permissionId) throw new Error('無法確認目前的 Drive 帳號');
    return profile.user;
  }
  async #imageIndexFile(scope){
    const rows=await this.list("appProperties has { key = 'fictioImageIndex' and value = '1' } and appProperties has { key = 'fictioOwner' and value = "+quote(scope.ownerId)+" } and appProperties has { key = 'fictioDrive' and value = "+quote(scope.driveId)+" }",'appDataFolder','id,version,appProperties');
    if(rows.length>1)throw Object.assign(new Error('圖片索引出現多個同版本來源，請重新載入以保護跨裝置資料'),{code:'index_conflict'});
    return rows[0]??null;
  }
  async #readImageIndex(scope,{requireEtag=false,signal}={}){
    const file=await this.#imageIndexFile(scope);
    if(!file)return {index:null,file:null,etag:null};
    const key=JSON.stringify([scope.ownerId,scope.driveId,scope.rootFolderId??null]);
    const cached=this.#imageIndexCache.get(key)??await this.#workspaceCache?.read('image-index');
    const cacheScope={...scope,rootFolderId:scope.rootFolderId??cached?.index?.rootFolderId};
    if((!requireEtag||cached?.etag)&&file.version&&cached?.file.id===file.id&&cached.file.version===file.version&&validateImageIndex(cached.index,cacheScope))
      return structuredClone(cached);
    const response=await this.request('files/'+encodeURIComponent(file.id),{params:{alt:'media'},format:'response',signal});
    const parsed=await response.json().catch(()=>null);
    const binding={ownerId:scope.ownerId,driveId:scope.driveId,rootFolderId:scope.rootFolderId??parsed?.rootFolderId};
    const index=validateImageIndex(parsed,binding);
    if(!index)throw new Error('圖片索引格式或帳號綁定不符，已停止讀取以保護素材引用');
    const value={index,file,etag:response.headers.get('ETag')};
     diag('索引讀取','成功',{count:index.assets.length,etag:!!value.etag,status:response.status});
    if(file.version&&!this.inactive){
      if(this.#imageIndexCache.size>=8)this.#imageIndexCache.delete(this.#imageIndexCache.keys().next().value);
      this.#imageIndexCache.set(key,structuredClone(value));
      void this.#workspaceCache?.cache('image-index',value);
    }
    return value;
  }
  async #writeImageIndex(scope,index,{file,etag}={}){
    const content=new Blob([JSON.stringify(index)],{type:'application/json'});
    const meta={name:'FICTIO 圖片集索引.json',parents:['appDataFolder'],
      appProperties:{fictioImageIndex:'1',fictioOwner:scope.ownerId,fictioDrive:scope.driveId}};
    if(file){
      diag('索引安全寫入','開始',{etag:!!etag,count:index.assets.length});
       if(!etag)throw Object.assign(new Error('無法取得圖片索引的安全寫入版本，已保留原索引；請稍後重試'),{code:'index_etag_missing'});
      return this.request('files/'+encodeURIComponent(file.id),{base:upload,method:'PATCH',
        params:{uploadType:'media',fields:'id,version'},headers:{'If-Match':etag},body:content});
    }
    return this.create(meta,content);
  }
  openImageLibrary(options={}){
    const {ownerId,driveId,confirmRecreate=false}=options;
    const key=[ownerId,driveId,confirmRecreate?'recreate':'normal'].join(':');
    if(this.#imageLibraryRequests.has(key))return this.#imageLibraryRequests.get(key);
    const task=this.#openImageLibrary(options).finally(()=>this.#imageLibraryRequests.delete(key));
    this.#imageLibraryRequests.set(key,task);
    return task;
  }
  async #openImageLibrary({ownerId,driveId,confirmRecreate=false}={}){
    if(!validDriveId(ownerId)||!validDriveId(driveId))throw new Error('請先確認 ORDO 與 Google Drive 帳號');
    const stored=await this.#readImageIndex({ownerId,driveId});
    if(stored.file){
      const rootId=stored.index.rootFolderId;
      try{
        const root=await this.request('files/'+encodeURIComponent(rootId),{params:{fields:metadata+',trashed'}});
        if(root.trashed)return {state:'trashed',root,index:stored.index};
        return {state:'ready',root,index:stored.index};
      }catch(error){
        if(error.status!==404)throw error;
        if(!confirmRecreate)return {state:'missing',rootFolderId:rootId,index:stored.index};
        const marker=crypto.randomUUID();
        const root=await this.create({name:'FICTIO素材集',mimeType:folderType,parents:['root'],
          appProperties:{fictioImageLibraryRoot:'1',fictioImageRootMarker:marker,fictioOwner:ownerId,fictioDrive:driveId}});
        const nextScope={ownerId,driveId,rootFolderId:root.id};
        const next=createImageIndex(nextScope,{revision:stored.index.revision+1,
          assets:stored.index.assets.map(asset=>({...asset,state:'missing'}))});
        await this.#writeImageIndex(nextScope,next,{file:stored.file,etag:stored.etag});
        return {state:'ready',root,index:next};
      }
    }
    const markerQuery="appProperties has { key = 'fictioImageLibraryRoot' and value = '1' } and appProperties has { key = 'fictioOwner' and value = "+quote(ownerId)+" } and appProperties has { key = 'fictioDrive' and value = "+quote(driveId)+" }";
    const roots=await this.list(markerQuery,'drive',metadata);
    if(roots.length>1)throw new Error('發現多個 FICTIO 素材集根資料夾，請先確認資料夾位置');
    let root=roots[0];
    if(!root){
      const sameName=await this.list("mimeType = "+quote(folderType)+" and (name = "+quote('FICTIO素材集')+" or name = "+quote('FICTIO圖片集')+") and 'root' in parents",'drive',metadata);
      if(sameName.length)throw new Error('雲端硬碟已有同名資料夾，請先在 Google Drive 確認位置；FICTIO 不會接管它');
      const marker=crypto.randomUUID();
      root=await this.create({name:'FICTIO素材集',mimeType:folderType,parents:['root'],
        appProperties:{fictioImageLibraryRoot:'1',fictioImageRootMarker:marker,fictioOwner:ownerId,fictioDrive:driveId}});
    }
    const scope={ownerId,driveId,rootFolderId:root.id};
    const index=createImageIndex(scope);
    return {state:'ready',root,index};
  }
  async saveImageLibraryIndex({scope,index,expectedRevision,signal}={}){
    const binding={ownerId:scope?.ownerId,driveId:scope?.driveId,rootFolderId:scope?.rootFolderId};
    const current=await this.#readImageIndex(binding,{requireEtag:true,signal});
    if(current.index.revision!==expectedRevision)throw Object.assign(new Error('圖片索引已在其他裝置更新，請重新載入'),{code:'revision_conflict'});
    const valid=validateImageIndex(index,binding);
    if(!valid)throw new Error('圖片索引與目前帳號或素材集不符');
    const next={...valid,revision:expectedRevision+1};
    signal?.throwIfAborted();
    const file=await this.#writeImageIndex(binding,next,{file:current.file,etag:current.etag});
    return {index:next,fileId:file.id,version:file.version};
  }
  async #imageFingerprint(file){
    if(/^[a-f0-9]{64}$/i.test(file?.sha256Checksum??''))return file.sha256Checksum.toLowerCase();
    const bytes=await this.original(file).then(blob=>blob.arrayBuffer());
    return sha256Hex(bytes);
  }
  async reconcileImageLibrary({scope,parentFolderId=scope.rootFolderId,signal}={}){
    await this.verifyImageSetFolder(parentFolderId,scope.rootFolderId);
    const entries=await this.children(parentFolderId);
    const opened=await this.openImageLibrary(scope);
    if(opened.state!=='ready'||opened.root.id!==scope.rootFolderId)throw new Error('素材集根資料夾已變更');
    const known=new Map(opened.index.assets.map(asset=>[asset.fileId,asset]));
    const assets=entries.filter(file=>isAuthorizedLibraryImage(file,{rootFolderId:scope.rootFolderId,ancestorIds:[scope.rootFolderId],pickerAuthorized:true})&&file.parents?.includes(parentFolderId))
      .map(file=>({...(known.get(file.id)??{}),assetId:known.get(file.id)?.assetId??file.id,fileId:file.id,size:file.size,state:'active'}));
    diag('Drive 資料夾清單','成功',{count:entries.length,indexed:known.size,candidates:assets.length});
    return {entries,assets};
  }
  async addImageReferences({scope,files=[],signal}={}){
    signal?.throwIfAborted();
    const opened=await this.openImageLibrary(scope);
    if(opened.state!=='ready'||opened.root.id!==scope.rootFolderId)throw new Error('目前素材集根資料夾已變更，請重新載入');
    if(!Array.isArray(files)||files.some(file=>file?.pickerAuthorized!==true))throw new Error('請先使用 FICTIO 素材集選擇器授權圖片');
    const legacy=new Map(opened.index.assets.map(asset=>[asset.fileId,asset]));
    const result=[];
    for(let offset=0;offset<files.length;offset+=4){
      signal?.throwIfAborted();
      const verified=await Promise.all(files.slice(offset,offset+4).map(file=>this.verifyImageSetSelection(file,scope.rootFolderId,{signal})));
      for(const file of verified){
        const assetId=legacy.get(file.id)?.assetId??file.id;
        result.push({...file,id:assetId,assetId,fileId:file.id});
      }
    }
    diag('素材直接引用建立','成功',{count:result.length});
    return result;
  }
  async addImageReference(options={}) {
    return (await this.addImageReferences({...options,files:[options.file]}))[0]??null;
  }
  async pickImageLibraryImages(key,scope) {
    const opened=await this.openImageLibrary(scope);
    if(opened.state!=='ready')return opened;
    const files=await this.pick(key,{rootFolderId:opened.root.id});
    return {state:'ready',root:opened.root,files:await this.addImageReferences({
      scope:{...scope,rootFolderId:opened.root.id},files})};
  }
  async verifyImageSetFolder(folderId,rootFolderId) {
    if(!validDriveId(folderId)||!validDriveId(rootFolderId))throw new Error('FICTIO 素材集資料夾識別無效');
    const queue=[folderId],visited=new Set();let target;
    for(let depth=0;depth<32&&queue.length;depth++){
      const current=queue.shift();
      if(visited.has(current))continue;
      visited.add(current);
      if(visited.size>64)throw new Error('無法安全確認資料夾歸屬，請回到素材集根目錄');
      const folder=await this.request('files/'+encodeURIComponent(current),{
        params:{fields:'id,mimeType,parents,trashed'}});
      if(folder.trashed||folder.mimeType!==folderType)throw new Error('只能在 FICTIO 素材集內的資料夾上傳');
      if(current===folderId)target=folder;
      if(folder.id===rootFolderId)return target;
      queue.push(...(folder.parents??[]));
    }
    throw new Error('只能在 FICTIO 素材集及其下層資料夾上傳');
  }
  async uploadImageLibraryImages(files,scope,{parentFolderId=scope.rootFolderId,signal,onProgress=()=>{}}={}) {
    const check=()=>signal?.throwIfAborted();
    const started=performance.now();let stageStarted=started,lastStage;
    const report=event=>{const now=performance.now();if(lastStage!==event.stage){stageStarted=now;lastStage=event.stage;}onProgress({...event,elapsedMs:Math.round(now-started),stageElapsedMs:Math.round(now-stageStarted)});};
    check();report({stage:'verify'});
    const opened=await this.openImageLibrary(scope);
    check();
    if(opened.state!=='ready')return opened;
    if(opened.root.id!==scope.rootFolderId)throw new Error('素材集根資料夾已變更');
    if(!Array.isArray(files))throw new TypeError('上傳圖片清單無效');
    await this.verifyImageSetFolder(parentFolderId,opened.root.id);
    check();
    const uploaded=[];let completed=0;
    report({stage:'upload',completed,total:files.length});
    for(let offset=0;offset<files.length;offset+=4){
      check();
      uploaded.push(...await Promise.all(files.slice(offset,offset+4).map(async file=>{
        const result=await this.upload(file,parentFolderId,{signal});
        report({stage:'upload',completed:++completed,total:files.length});return result;
      })));
    }
    check();report({stage:'index'});
    const referenced=await this.addImageReferences({
      scope:{...scope,rootFolderId:opened.root.id},files:uploaded.map(file=>({id:file.id,resourceKey:file.resourceKey,pickerAuthorized:true})),signal});
    check();report({stage:'complete'});
    return {state:'ready',root:opened.root,files:referenced};
  }
  async uploadImageLibraryImage(file,scope,options) {
    const result=await this.uploadImageLibraryImages([file],scope,options);
    return result.state==='ready'?{...result,file:result.files[0]}:result;
  }
  async relinkImageReference({scope,assetId,file}={}){
    const opened=await this.openImageLibrary(scope);
    if(opened.state!=='ready'||opened.root.id!==scope.rootFolderId)throw new Error('目前素材集根資料夾已變更，請重新載入');
    if(file?.pickerAuthorized!==true)throw new Error('請先使用 FICTIO 素材集選擇器授權這張圖片');
    const verified=await this.verifyImageSetSelection(file,scope.rootFolderId);
    const sha=await this.#imageFingerprint(verified);
    const current=await this.#readImageIndex(scope);
    const match=assetId?{assetId}:findExactRelink(current.index,{scope,sha256:sha,fileId:verified.id,authorized:true});
    if(!match.assetId)return match;
    const next=relinkImageAsset(current.index,{scope,assetId:match.assetId,fileId:verified.id,sha256:sha,authorized:true,expectedRevision:current.index.revision});
    await this.saveImageLibraryIndex({scope,index:next,expectedRevision:current.index.revision});
    return {kind:'relinked',assetId:match.assetId,fileId:verified.id};
  }
  async markImageReferenceMissing({scope,assetId,fileId}={}){
    const current=await this.#readImageIndex(scope);
    const asset=current.index.assets.find(row=>row.assetId===assetId);
    if(!asset||asset.state==='missing'||(fileId&&asset.fileId!==fileId))return current.index;
    const next=markImageMissing(current.index,assetId,{scope,expectedRevision:current.index.revision});
    if(next!==current.index)await this.saveImageLibraryIndex({scope,index:next,expectedRevision:current.index.revision});
    return next;
  }
  async folder(name,parent) {
    return this.create({name,mimeType:folderType,parents:[parent]});
  }
  async readImageAsset(file){
    if(!file?.libraryAssetId||!file.libraryScope)throw new Error('圖片缺少 FICTIO 素材集引用');
    const result=await this.readImageReference({scope:file.libraryScope,assetId:file.libraryAssetId,resourceKey:file.resourceKey});
    if(result.state!=='ready')throw new Error('這張圖片目前無法讀取；原引用已保留，可稍後重試或重新連結');
    return this.original(result.file);
  }
  cachedImageThumbnail(file){
    if(this.inactive||!file?.libraryAssetId||!file.libraryScope||Date.now()>=this.#expires)return null;
    return this.#thumbnailCache.get(imageCacheKey(file))?.blob??null;
  }
  readImageThumbnail(file,{withStatus=false}={}){
    if(!file?.libraryAssetId||!file.libraryScope)
      return Promise.resolve(withStatus?{state:'unavailable',blob:null}:null);
    const key=imageCacheKey(file);
    let task=this.#thumbnailRequests.get(key);
    if(!task){
      task=this.readImageReference({scope:file.libraryScope,assetId:file.libraryAssetId,resourceKey:file.resourceKey})
        .then(async result=>{
          if(result.state!=='ready'){this.#thumbnailCache.delete(key);diag('圖片引用讀取','無法使用');return {state:result.state,blob:null};}
          const image=result.file;
          const version=image.version&&JSON.stringify([image.fileId,image.version]);
          const cached=this.#thumbnailCache.get(key,{fresh:false});
          let blob=version&&cached?.version===version?cached.blob:null;
          if(!blob)blob=await this.thumbnail(image).catch(error=>{diagError('縮圖下載',error);return null;});
          if(!blob){diag('原圖下載','開始');blob=await this.original(image);diag('原圖下載','成功',{bytes:blob.size});}
          if(this.inactive)throw new DriveConnectionError('binding_changed','Google Drive 綁定已變更');
          if(blob)this.#thumbnailCache.set(key,blob,version);
          return {state:result.state,blob};
        })
        .catch(error=>{if(['permission','reauthorize','session','binding_changed'].includes(error.code))this.#thumbnailCache.clear();diagError('圖片下載',error);throw error;})
        .finally(()=>this.#thumbnailRequests.delete(key));
      this.#thumbnailRequests.set(key,task);
    }
    return withStatus?task:task.then(result=>result.blob);
  }
  children(parent) {
    return this.list(quote(parent)+' in parents','drive',metadata+',size');
  }
  records() {
    if(this.#recordsInFlight)return this.#recordsInFlight;
    const operation=this.readRecords().finally(()=>{this.#recordsInFlight=undefined;});
    this.#recordsInFlight=operation;
    return operation;
  }
  async readRecords() {
    const files=await this.list(recordQuery,'appDataFolder','id,version');
    const result=await this.readRevisionBatch(files,file=>this.loadRevision(file.id,file.version));
    const live=new Set(files.map(file=>file.id));
    for(const id of this.#recordCache.keys())if(!live.has(id))this.#recordCache.delete(id);
    return result;
  }
  async readRevisionBatch(rows, action) {
    const result=[];
    for(let index=0;index<rows.length;index+=8){
      result.push(...await Promise.all(rows.slice(index,index+8).map(action)));
    }
    if(this.inactive)throw new DriveConnectionError('binding_changed','Google Drive 綁定已變更');
    return result;
  }
  loadRevision(fileId,version) {
    const cached=this.#recordCache.get(fileId);
    if(version&&cached?.version===version)return Promise.resolve(cached.row);
    const key=fileId+':'+(version??'');
    if(this.#recordRequests.has(key))return this.#recordRequests.get(key);
    const task=(async()=>{
      const value=await this.request('files/'+encodeURIComponent(fileId),{params:{alt:'media'}});
      if(!validRevision(value))throw new Error('雲端有無法辨識的創作資料，請先匯出備份');
      if(this.inactive)throw new DriveConnectionError('binding_changed','Google Drive 綁定已變更');
      const row={...value,storageFileId:fileId,storageVersion:version};
      if(version)this.#recordCache.set(fileId,{version,row});
      return row;
    })().finally(()=>this.#recordRequests.delete(key));
    this.#recordRequests.set(key,task);
    return task;
  }
  recordIndex(){
    if(this.#indexInFlight)return this.#indexInFlight;
    this.#indexWrites.clear();
    this.#indexDeadline=AbortSignal.timeout(45_000);
    const task=this.readRecordIndex().then(rows=>{
      if(!this.#indexWrites.size)return rows;
      for(const [file,row] of this.#indexWrites){
        if(row)this.#indexedRows.set(file,row);
        else this.#indexedRows.delete(file);
      }
      return [...this.#indexedRows.values()];
    }).finally(()=>{this.#indexInFlight=undefined;this.#indexDeadline=undefined;});
    this.#indexInFlight=task;
    return task;
  }
  async readRecordIndex(){
    if(this.#changeCursor){
      try{return await this.#readRecordChanges();}
      catch(error){
        if(![400,403,404,410,422].includes(error.status)&&error.code!=='permission')throw error;
        this.#changeCursor=undefined;
      }
    }
    // Capture the cursor before the snapshot. Later changes can be replayed
    // without a gap, even when they arrive during the listing.
    let cursor;
    if(this.#workspaceCache){
      try{
        const response=await this.request('changes/startPageToken',{params:{fields:'startPageToken'}});
        if(typeof response?.startPageToken==='string')cursor=response.startPageToken;
      }catch(error){
        if(['reauthorize','binding_changed','session'].includes(error.code))throw error;
      }
    }
    const rows=await this.#readRecordSnapshot();
    this.#changeCursor=cursor;
    this.#indexedRows=new Map(rows.map(row=>[row.storageFileId,row]));
    return rows;
  }
  async #readRecordChanges(){
    const next=new Map(this.#indexedRows);
    const changes=new Map();
    let pageToken=this.#changeCursor,newStartPageToken;
    while(pageToken){
      const page=await this.request('changes',{params:{pageToken,spaces:'appDataFolder',pageSize:1000,includeRemoved:true,
        fields:'nextPageToken,newStartPageToken,changes(fileId,removed,file(id,version,description,appProperties,trashed))'}});
      for(const change of page.changes??[])changes.set(change.fileId,change);
      pageToken=page.nextPageToken;
      newStartPageToken=page.newStartPageToken;
    }
    if(typeof newStartPageToken!=='string')throw Object.assign(new Error('Drive 變更紀錄已失效'),{status:410});
    const updates=[];
    for(const [id,{removed,file}] of changes){
      if(removed||file?.trashed||file?.appProperties?.fictioRecord!=='1'){
        next.delete(id);
        this.#recordCache.delete(id);
      }else if(!file.version||file.version!==next.get(id)?.storageVersion)updates.push(file);
    }
    const changed=await this.readRevisionBatch(updates,async file=>{
      const cached=this.#recordCache.get(file.id);
      if(file.version&&cached?.version===file.version)return cached.row;
      let summary;
      if(file.description?.length<=16_384){
        try{summary=parseIndexSummary(JSON.parse(file.description));}catch{}
      }
      if(summary?.id!==file.appProperties?.fictioRevision||summary?.item.id!==file.appProperties?.fictioItem)
        return this.loadRevision(file.id,file.version);
      return {...summary,item:{...summary.item,indexOnly:true},storageFileId:file.id,storageVersion:file.version,indexOnly:true};
    });
    for(const row of changed)next.set(row.storageFileId,row);
    this.#indexedRows=next;
    this.#changeCursor=newStartPageToken;
    return [...next.values()];
  }
  async #readRecordSnapshot(){
    const files=await this.list('('+recordQuery+' or '+indexQuery+')','appDataFolder','id,version,description,appProperties',1000);
    const revisions=files.filter(file=>file.appProperties?.fictioRecord==='1');
    const indexFile=files.filter(file=>file.appProperties?.fictioRecordIndex==='1').sort((a,b)=>a.id.localeCompare(b.id))[0];
    const summaries=new Map(revisions.map(file=>{
      let summary;
      if(file.description?.length<=16_384){
        try{summary=parseIndexSummary(JSON.parse(file.description));}catch{}
      }
      if(summary?.id!==file.appProperties?.fictioRevision||summary?.item.id!==file.appProperties?.fictioItem)summary=null;
      return [file.id,summary];
    }));
    const needsLegacy=revisions.some(file=>!summaries.get(file.id)&&
      !(file.version&&this.#recordCache.get(file.id)?.version===file.version));
    if(!indexFile)this.#legacyIndex=undefined;
    if(needsLegacy&&indexFile&&(this.#legacyIndex?.id!==indexFile.id||this.#legacyIndex?.version!==indexFile.version)){
      try{
        const stored=await this.request('files/'+encodeURIComponent(indexFile.id),{params:{alt:'media'}});
        const entries=stored?.schema===1&&Array.isArray(stored.entries)?stored.entries:[];
        this.#legacyIndex={version:indexFile.version,id:indexFile.id,entries:new Map(entries
          .filter(entry=>typeof entry?.id==='string'&&typeof entry.version==='string'&&parseIndexSummary(entry.summary))
          .map(entry=>[entry.id,entry]))};
      }catch(error){
        if(error instanceof DriveConnectionError && error.code!=='network')throw error;
        this.#legacyIndex=undefined;
      }
    }
    const legacy=this.#legacyIndex?.entries??new Map(),rebuild=new Map();
    const rows=await this.readRevisionBatch(revisions,async file=>{
      const cached=this.#recordCache.get(file.id);
      if(file.version&&cached?.version===file.version)return cached.row;
      let summary=summaries.get(file.id);
      if(!summary){
        const prior=legacy.get(file.id);
        if(prior&&prior.version===file.version){summary=prior.summary;rebuild.set(file.id,prior);}
        else{
          const row=await this.loadRevision(file.id,file.version);
          if(file.version)rebuild.set(file.id,{id:file.id,version:file.version,summary:summarizeRevision(row)});
          return row;
        }
      }
      return {...summary,item:{...summary.item,indexOnly:true},storageFileId:file.id,storageVersion:file.version,indexOnly:true};
    });
    const live=new Map(revisions.map(file=>[file.id,file.version]));
    for(const id of this.#recordCache.keys())if(!live.has(id))this.#recordCache.delete(id);
    const entries=new Map([...legacy].filter(([id,entry])=>live.get(id)===entry.version));
    for(const [id,entry] of rebuild)entries.set(id,entry);
    const indexIsCurrent=!indexFile||(this.#legacyIndex?.id===indexFile.id&&this.#legacyIndex?.version===indexFile.version);
    if(needsLegacy&&indexIsCurrent&&([...entries].some(([id,entry])=>legacy.get(id)!==entry)||entries.size!==legacy.size)){
      const content=new Blob([JSON.stringify({schema:1,entries:[...entries.values()]})],{type:'application/json'});
      if(content.size<=indexLimit){
        try{
          const file=indexFile
            ? await this.request('files/'+encodeURIComponent(indexFile.id),{base:upload,method:'PATCH',params:{uploadType:'media',fields:'id,version'},body:content})
            : await this.create({name:'FICTIO 作品索引.json',parents:['appDataFolder'],appProperties:{fictioRecordIndex:'1'}},content);
          if(file?.id)this.#legacyIndex={id:file.id,version:file.version,entries};
        }catch(error){if(error instanceof DriveConnectionError && error.code!=='network')throw error;}
      }
    }
    return rows;
  }
  async mapEnvironmentFiles(itemId,reference){
    if(typeof itemId!=='string'||!itemId||itemId.length>120||!validEnvironmentReference(reference))throw new Error('地圖環境附件識別無效');
    const query="appProperties has { key = 'fictioMapEnvironment' and value = '1' } and appProperties has { key = 'fictioItem' and value = "+quote(itemId)+" } and appProperties has { key = 'fictioDigest' and value = "+quote(reference.sha256)+" }";
    const files=await this.list(query,'appDataFolder','id,size,appProperties');
    return files.filter(f=>validDriveId(f.id)&&f.appProperties?.fictioMapEnvironment==='1'&&f.appProperties?.fictioItem===itemId&&f.appProperties?.fictioDigest===reference.sha256&&Number(f.size)===reference.bytes);
  }
  async readMapEnvironment(itemId,reference){
    const files=await this.mapEnvironmentFiles(itemId,reference);
    for(const file of files){
      try{
        const response=await this.request('files/'+encodeURIComponent(file.id),{params:{alt:'media'},format:'response'});
        const reader=response.body.getReader(),parts=[];let size=0;
        try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>reference.bytes)throw new Error('地圖環境附件大小不符');parts.push(value);}}
        finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
        const blob=new Blob(parts);await verifyEnvironmentBlob(reference,blob);return blob;
      }catch(error){if(error instanceof DriveConnectionError)throw error;}
    }
    return null;
  }
  async saveMapEnvironment(itemId,reference,blob){
    await verifyEnvironmentBlob(reference,blob);
    if(await this.readMapEnvironment(itemId,reference))return;
    const file=await this.create({name:'map-environment-v1-'+reference.sha256+'.gz',parents:['appDataFolder'],
      appProperties:{fictioMapEnvironment:'1',fictioItem:itemId,fictioDigest:reference.sha256}},
      new Blob([blob],{type:'application/gzip'}));
    if(!file?.id)throw new Error('無法確認地圖環境附件已儲存');
  }
  async reserveRevisionFiles(count=1) {
    const response=await this.request('files/generateIds',{params:{count,space:'appDataFolder',type:'files'}});
    if(response.ids?.length!==count)throw new Error('無法取得版本的 Drive 檔案識別碼');
    return response.ids;
  }
  async reserveRevisionFile() {
    return (await this.reserveRevisionFiles())[0];
  }
  async save(item,parents,pending = revision(item,parents),reservedId) {
    // Reserved IDs remain stable across retries, including after a successful create
    // whose response never reached the client. Legacy callers keep revision lookup.
    let file;
    if(!reservedId){
      const existing=await this.list("appProperties has { key = 'fictioRevision' and value = "+quote(pending.id)+' }','appDataFolder');
      file=existing[0];
    }
    if (!file) {
      try {
        file = await this.create({
          ...(reservedId ? {id:reservedId} : {}),
          name:pending.id+'.json',parents:['appDataFolder'],
          ...revisionDescription(pending),
          appProperties:{fictioRecord:'1',fictioRevision:pending.id,fictioItem:item.id},
        },new Blob([JSON.stringify(pending)],{type:'application/json'}));
      } catch(error) {
        if (!reservedId || error.status!==409) throw error;
        file=await this.request('files/'+encodeURIComponent(reservedId),{params:{fields:metadata}});
        if (file.appProperties?.fictioRevision!==pending.id || file.appProperties?.fictioItem!==item.id) throw error;
      }
    }
    if (!file?.id) throw new Error('無法確認版本已寫入 Google Drive');
    const row={...pending,storageFileId:file.id,...(file.version?{storageVersion:file.version}:{})};
    if(file.version)this.#recordCache.set(file.id,{version:file.version,row});
    this.#indexedRows?.set(file.id,row);
    if(this.#indexInFlight)this.#indexWrites.set(file.id,row);
    return row;
  }
  async deleteRevisions(rows){
    await this.#validateBinding?.();
    return Promise.allSettled(rows.map(row=>this.deleteRevision(row,verifiedDelete)));
  }
  async deleteRevision(row, verification) {
    if (!row?.storageFileId) throw new Error('找不到創作資料的 Drive 檔案識別碼');
    try{await this.request('files/'+encodeURIComponent(row.storageFileId),{method:'DELETE',[verifiedDelete]:verification===verifiedDelete});}
    catch(error){if(error.status!==404)throw error;}
    this.#recordCache.delete(row.storageFileId);
    this.#indexedRows?.delete(row.storageFileId);
    if(this.#indexInFlight)this.#indexWrites.set(row.storageFileId,null);
  }
  upload(file,parent,options) {
    if (!/^image\/(png|jpeg|gif|webp|avif|bmp|tiff|heic|heif)$/.test(file.type)) throw new Error('請選擇支援的點陣圖片');
    return this.create({name:file.name,parents:[parent],appProperties:{}},file,options);
  }
  async thumbnail(file) {
    if(!file.thumbnailLink)return null;
    const url=new URL(file.thumbnailLink);
    if(url.protocol!=='https:'||url.username||url.password||url.port||
      url.hostname!=='lh3.googleusercontent.com')return null;
    const response=await fetch(url,{headers:{Authorization:'Bearer '+await this.#access()},
      redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(5000)});
    if(!response.ok||!response.headers.get('Content-Type')?.startsWith('image/'))return null;
    return response.blob();
  }
  original(file) {
    const fileId=file?.fileId??file?.id;
    if(!validDriveId(fileId))throw new Error('找不到圖片的 Drive 識別資料');
    return this.request('files/'+encodeURIComponent(fileId),{params:{alt:'media'},
      resource:{...file,id:fileId},format:'blob'});
  }
  readImageReference(options={}){
    const {scope,assetId,resourceKey}=options;
    const key=[scope?.ownerId,scope?.driveId,scope?.rootFolderId,assetId,resourceKey].join(':');
    if(this.#imageReferenceRequests.has(key))return this.#imageReferenceRequests.get(key);
    const task=this.#readImageReference(options).finally(()=>this.#imageReferenceRequests.delete(key));
    this.#imageReferenceRequests.set(key,task);
    return task;
  }
  async #readImageReference({scope,assetId,resourceKey}={}) {
    const opened=await this.openImageLibrary(scope);
    if(opened.state!=='ready')
      return {state:opened.state==='trashed'?'trashed':'unavailable',asset:opened.index?.assets.find(row=>row.assetId===assetId)??null};
    // A work stores a stable Asset ID across an explicitly confirmed root replacement.
    scope={ownerId:scope.ownerId,driveId:scope.driveId,rootFolderId:opened.root.id};
    const legacy=opened.index.assets.find(row=>row.assetId===assetId);
    if(!validDriveId(assetId))return {state:'missing',asset:null};
    const fileId=legacy?.fileId??assetId;
    try{
      const file=await this.verifyImageSetSelection({id:fileId,resourceKey,pickerAuthorized:true},scope.rootFolderId);
      const asset=createImageAsset(file,{scope,assetId,ancestorIds:file.ancestorIds,pickerAuthorized:true});
      return {state:'ready',asset,file:{...file,id:assetId,fileId:file.id,assetId}};
    }catch(error){
      if(error.code==='image_trashed')return {state:'missing',asset:legacy?{...legacy,state:'missing'}:null};
      if(error.status===404||error.status===403||error.code==='permission'||error.code==='image_scope')
        return {state:legacy?.state==='missing'?'missing':'unavailable',asset:legacy??null};
      throw error;
    }
  }
  async verifyImageSetSelection(selected,rootFolderId,{signal,media=false}={}) {
    signal?.throwIfAborted();
    if(!rootFolderId||!selected?.id)throw new Error('請先開啟已綁定的 FICTIO 素材集');
    const file=await this.request('files/'+encodeURIComponent(selected.id),{
      params:{fields:'id,name,mimeType,parents,trashed,resourceKey,sha256Checksum,size,version,webViewLink,thumbnailLink'},
      resource:selected,signal,
    });
    if(file.trashed)throw Object.assign(new Error('圖片已移至 Google Drive 垃圾桶'),{code:'image_trashed'});
    const ancestorIds=new Set(),visited=new Set();
    let queue=[...(file.parents??[])],inside=false;
    for(let depth=0;depth<32&&queue.length;depth++){
      const next=[];
      for(const parentId of queue){
        if(parentId===rootFolderId){inside=true;break;}
        if(visited.has(parentId))continue;
        visited.add(parentId);ancestorIds.add(parentId);
        if(visited.size>64)throw new Error('無法安全確認素材集資料夾歸屬，請重新選取圖片');
        let parent;
        try{
          parent=await this.request('files/'+encodeURIComponent(parentId),{
            params:{fields:'id,mimeType,parents,trashed'},resource:selected,signal,
          });
        }catch{
          signal?.throwIfAborted();
          throw new Error('只能選取 FICTIO 素材集及其下層已授權的圖片；無法確認這張圖片的資料夾歸屬');
        }
        if(parent.trashed||parent.mimeType!==folderType)continue;
        next.push(...(parent.parents??[]));
      }
      if(inside)break;
      queue=next;
    }
    if(!inside||!(media?isPlayableMedia(file):isAuthorizedLibraryImage(file,{rootFolderId,ancestorIds:[...ancestorIds,rootFolderId],pickerAuthorized:true})))
      throw Object.assign(new Error('只能選取 FICTIO 素材集及其下層已授權的圖片'),{code:'image_scope'});
    return {...file,ancestorIds:[...ancestorIds,rootFolderId],pickerAuthorized:true};
  }
  async preparePlayableMedia(selected,scope,{signal}={}){
    const opened=await this.openImageLibrary(scope);
    if(opened.state!=='ready'||opened.root.id!==scope.rootFolderId)throw new Error('素材集根資料夾已變更');
    const file=await this.verifyImageSetSelection(selected,scope.rootFolderId,{signal,media:true});
    if(!isPlayableMedia(file)||!Number.isSafeInteger(Number(file.size))||Number(file.size)<=0)throw new Error('影音檔案大小無效');
    return file;
  }
  async readPlayableMediaChunk(file,scope,start,end,{signal}={}){
    const size=Number(file.size);
    if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||end>=size||end-start+1>STREAM_CHUNK)throw new Error('影音讀取範圍無效');
    const latest=await this.preparePlayableMedia(file,scope,{signal});
    if(latest.version!==file.version||Number(latest.size)!==size)throw new Error('影音檔案已變更，請重新播放');
    const response=await this.request('files/'+encodeURIComponent(file.id),{params:{alt:'media'},resource:latest,format:'response',headers:{Range:'bytes='+start+'-'+end},signal});
    return readMediaChunk(response,start,end,size,signal);
  }
  async readPlayableMedia(selected,scope,{signal}={}){
    const opened=await this.openImageLibrary(scope);
    if(opened.state!=='ready'||opened.root.id!==scope.rootFolderId)throw new Error('素材集根資料夾已變更');
    const file=await this.verifyImageSetSelection(selected,scope.rootFolderId,{signal,media:true});
    if(!isPlayableMedia(file)||!Number.isSafeInteger(Number(file.size))||Number(file.size)<=0||Number(file.size)>MEDIA_LIMIT)throw new Error('目前僅支援 32 MiB 以下的影音檔案');
    const response=await this.request('files/'+encodeURIComponent(file.id),{params:{alt:'media'},resource:file,format:'response',signal});
    return {file,blob:await readBoundedMedia(response,file.mimeType,signal)};
  }
  async uploadPlayableMedia(file,scope,parentFolderId,{signal}={}){
    if(!isPlayableMedia({mimeType:file.type})||file.size<=0||file.size>MEDIA_LIMIT)throw new Error('請選擇 32 MiB 以下的音訊或影片');
    const opened=await this.openImageLibrary(scope);
    if(opened.state!=='ready'||opened.root.id!==scope.rootFolderId)throw new Error('素材集根資料夾已變更');
    await this.verifyImageSetFolder(parentFolderId,scope.rootFolderId);
    return this.create({name:file.name,parents:[parentFolderId],appProperties:{}},file,{signal});
  }
  async pick(key,{rootFolderId,media=false,single=false}={}) {
    diag('Google Picker','開始');
    await this.#validateBinding?.();
    const token=await this.#access();
    return new Promise((resolve,reject) => {
      if (!key || !globalThis.gapi) return reject(new Error('Google Picker 尚未設定完成'));
      if(rootFolderId&&!validDriveId(rootFolderId))return reject(new Error('素材集尚未完成綁定'));
      gapi.load('picker',{callback:() => {
        const p = google.picker;
        const view=new p.DocsView(media?p.ViewId.DOCS:p.ViewId.DOCS_IMAGES).setIncludeFolders(true).setSelectFolderEnabled(false);
        if(rootFolderId)view.setParent(rootFolderId);
        const builder=new p.PickerBuilder().setAppId('160395590924').setDeveloperKey(key).setOAuthToken(token).addView(view);
        if(!single)builder.enableFeature(p.Feature.MULTISELECT_ENABLED);
        builder.setCallback(async result => {
            if (result.action === p.Action.PICKED) {
              try{
                const selected=result.docs.map(({id,name,mimeType,resourceKey})=>({id,name,mimeType,resourceKey}));
                 diag('Picker 選取回傳','成功',{count:selected.length});
                if(!rootFolderId){resolve(selected);return;}
                const verified=[];
                for(let offset=0;offset<selected.length;offset+=4){
                  verified.push(...await Promise.all(selected.slice(offset,offset+4).map(file=>this.verifyImageSetSelection(file,rootFolderId,{media}))));
                }
                resolve(verified);
              }catch(error){diagError('Picker 檔案驗證',error);reject(error);}
            }
            if (result.action === p.Action.CANCEL){diag('Picker','取消');resolve([]);}
          }).build().setVisible(true);
      },onerror:() => reject(new Error('Google Picker 載入失敗')),timeout:10000,ontimeout:() => reject(new Error('Google Picker 載入逾時'))});
    });
  }
}

