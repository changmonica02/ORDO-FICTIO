import { validRevision, revision, workCoverId } from './model.mjs';
import {wordCount} from './novel-editor.mjs';

const drive = 'https://www.googleapis.com/drive/v3/';
const upload = 'https://www.googleapis.com/upload/drive/v3/';
const scope = ['drive.appdata','drive.file'].map(name => 'https://www.googleapis.com/auth/'+name);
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

export function authorize({hint}={}) {
  return new Promise((resolve,reject) => {
    const oauth = globalThis.google?.accounts?.oauth2;
    if (!oauth) return reject(new DriveConnectionError('unavailable','Google 授權服務尚未就緒，請稍候重試'));
    oauth.initTokenClient({
      client_id:'160395590924-t1jgbslvon8mcqh6d1obbrhvu6f7ublv.apps.googleusercontent.com',
      scope:scope.join(' '),
      callback(result) {
        if (result.error || !oauth.hasGrantedAllScopes(result,...scope)) {
          reject(new DriveConnectionError('authorization','請授予 FICTIO 檔案與應用程式資料權限'));
        } else resolve(new Drive(result.access_token,Number(result.expires_in)));
      },
      error_callback:() => reject(new DriveConnectionError('authorization','Google 授權視窗已關閉或無法開啟')),
    }).requestAccessToken(hint ? {prompt:'',login_hint:hint} : {prompt:'select_account'});
  });
}

const recordQuery="appProperties has { key = 'fictioRecord' and value = '1' }";
const indexQuery="appProperties has { key = 'fictioRecordIndex' and value = '1' }";
const indexLimit=800_000;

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
  #legacyIndex;
  #recordRequests=new Map();
  #folderRequests=new Map();
  #thumbnailRequests=new Map();
  #thumbnailCache=new Map();
  #token;
  #expires;
  constructor(token,seconds=3600) {
    this.#token = token;
    this.#expires = Date.now() + seconds*1000;
  }
  static restore(session) {
    if (typeof session?.token!=='string' || !session.token || !Number.isFinite(session.expiresAt) ||
        session.expiresAt<=Date.now() || session.expiresAt>Date.now()+3600_000) return null;
    const client=new Drive(session.token);
    client.#expires=session.expiresAt;
    return client;
  }
  get expired() { return Date.now()>=this.#expires; }
  get session() { return {token:this.#token,expiresAt:this.#expires}; }
  invalidate() { this.#expires=0; this.#token=''; this.#recordCache.clear(); this.#legacyIndex=undefined; this.#thumbnailCache.clear(); }
  async request(path,{params,body,method='GET',base=drive,resource,format='json'}={}) {
    const url = new URL(path,base);
    url.search = new URLSearchParams(params ?? {});
    const headers = {Authorization:'Bearer '+this.#token};
    if (resource?.resourceKey) headers['X-Goog-Drive-Resource-Keys'] = resource.id+'/'+resource.resourceKey;
    for (let attempt = 0; ; attempt += 1) {
      if (Date.now() >= this.#expires) throw new DriveConnectionError('expired','Drive 授權已到期，請更新授權');
      let response;
      try {
        response = await fetch(url,{method,headers,body,cache:'no-store',signal:AbortSignal.timeout(30_000)});
      } catch {
        if (method === 'GET' && attempt < 2 && globalThis.navigator?.onLine !== false) {
          await this.waitBeforeRetry(attempt);
          continue;
        }
        throw new DriveConnectionError('network','無法連線至 Google Drive，請檢查網路後重試');
      }
      if (response.ok) return response.status === 204 ? undefined : response[format]();
      if (response.status === 401) {
        this.invalidate();
        throw new DriveConnectionError('revoked','Drive 授權已失效，請重新授權');
      }
      if (response.status === 409) throw Object.assign(new Error('Drive 檔案識別碼已存在'),{status:409});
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
      if (limited) throw new Error('Google Drive 目前限制操作頻率，請稍後重試');
      if (response.status === 403) throw new Error('Google Drive 拒絕此操作，請確認檔案權限或重新授權');
      throw new Error('Google Drive 操作失敗（'+response.status+'）');
    }
  }
  async waitBeforeRetry(attempt, retryAfter = 0) {
    const backoff = 250 * 2 ** attempt + Math.random() * 150;
    await new Promise(resolve=>setTimeout(resolve,Math.max(backoff,retryAfter || 0)));

  }
  async share(publication,operation,slug,details) {
    if (Date.now() >= this.#expires) {
      if (operation === 'revoke') return publication(operation,slug,details);
      throw new DriveConnectionError('expired','Drive 授權已到期，請更新授權');
    }
    return publication(operation,slug,{...details,driveToken:this.#token});
  }
  async inspectPublicImage(file) {
    if (typeof file?.id !== 'string' || !/^[A-Za-z0-9_-]{1,256}$/.test(file.id)) {
      throw new Error('無法辨識圖片檔案');
    }
    const path = 'files/' + file.id;
    const live = await this.request(path, {
      params:{fields:'id,name,mimeType,trashed,resourceKey,capabilities(canShare)',supportsAllDrives:true},
      resource:file,
    });
    if (live.trashed || !live.mimeType?.startsWith('image/')) {
      throw new Error('引用已移除，或檔案不是圖片');
    }
    const resource = {...file,...live};
    let pageToken;
    do {
      const result = await this.request(path + '/permissions', {
        params:{fields:'nextPageToken,permissions(type,role,allowFileDiscovery)',
          supportsAllDrives:true,...(pageToken ? {pageToken} : {})},
        resource,
      });
      if (result.permissions?.some(permission => permission.type === 'anyone' &&
          ['reader','commenter','writer'].includes(permission.role))) {
        return {name:live.name,state:'existing-public'};
      }
      pageToken = result.nextPageToken;
    } while (pageToken);
    return {name:live.name,state:live.capabilities?.canShare ? 'can-request-public' : 'cannot-share'};
  }
  async list(q,space='drive',fields=metadata) {
    let pageToken;
    const result = [];
    do {
      const response = await this.request('files',{params:{
        q:q+(space==='drive'?' and trashed = false':''), spaces:space, pageSize:100,
        fields:'nextPageToken,files('+fields+')', ...(pageToken ? {pageToken} : {}),
      }});
      result.push(...(response.files ?? []));
      pageToken = response.nextPageToken;
    } while (pageToken);
    return result;
  }
  async create(meta,content) {
    const boundary = 'fictio-'+crypto.randomUUID();
    const parts = ['--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n',JSON.stringify(meta)];
    if (content) parts.push('\r\n--'+boundary+'\r\nContent-Type: '+content.type+'\r\n\r\n',content);
    parts.push('\r\n--'+boundary+'--\r\n');
    return this.request('files',{base:upload,method:'POST',params:{uploadType:'multipart',fields:metadata},
      body:new Blob(parts,{type:'multipart/related; boundary='+boundary})});
  }
  async identity() {
    const profile = await this.request('about',{params:{fields:'user(permissionId,displayName,emailAddress)'}});
    if (!profile.user?.permissionId) throw new Error('無法確認目前的 Drive 帳號');
    return profile.user;
  }
  async folder(name,parent,key) {
    if (key) {
      const matches = await this.list('mimeType = '+quote(folderType)+' and '+quote(parent)+' in parents and appProperties has { key = \'fictioFolder\' and value = '+quote(key)+' }');
      if (matches.length > 1) throw new Error('發現重複的 FICTIO 資料夾，請先確認資料夾位置');
      if (matches.length) return matches[0];
    }
    return this.create({name,mimeType:folderType,parents:[parent],appProperties:{fictioFolder:key ?? 'user',...(!key?{fictioAsset:'1'}:{})}});
  }
  async findFolder(name,parent,key) {
    const matches=await this.list('mimeType = '+quote(folderType)+' and '+quote(parent)+' in parents and appProperties has { key = '+quote('fictioFolder')+' and value = '+quote(key)+' }');
    if (matches.length>1) throw new Error('發現重複的 FICTIO 資料夾，請先確認資料夾位置');
    return matches[0] ?? null;
  }
  async workspace() {
    const root = await this.folder('FICTIO','root','root');
    const [characterAssets,worldAssets,novelAssets,legacyAssets,trash]=await this.workspaceFolders(root.id,[
      ['角色素材','character-assets'],['世界觀素材','world-assets'],['小說素材','novel-assets'],
      ['創作素材','assets',false],['垃圾桶','trash'],
    ]);
    const [trashCharacters,trashWorlds,trashAssets]=await this.workspaceFolders(trash.id,[
      ['已刪除角色','trash-characters'],['已刪除世界觀','trash-worlds'],['已刪除素材','trash-assets'],
    ]);
    return {root,assets:root,characterAssets,worldAssets,novelAssets,legacyAssets,trash,trashCharacters,trashWorlds,trashAssets};
  }
  async workspaceFolders(parent,definitions) {
    const children=await this.list('mimeType = '+quote(folderType)+' and '+quote(parent)+' in parents');
    return Promise.all(definitions.map(([name,key,create=true])=>{
      const matches=children.filter(file=>file.appProperties?.fictioFolder===key);
      if(matches.length>1)throw new Error('發現重複的 FICTIO 資料夾，請先確認資料夾位置');
      return matches[0]??(create?this.folder(name,parent,key):null);
    }));
  }
  async renameFolder(folder,name,parent) {
    const nextName=String(name??'').trim();
    if (!folder || folder.mimeType!==folderType || !parent || !nextName) throw new Error('套裝資料夾或名稱無效');
    const path='files/'+encodeURIComponent(folder.id);
    const current=await this.request(path,{params:{fields:metadata},resource:folder});
    if (current.trashed || current.mimeType!==folderType || !current.parents?.includes(parent))
      throw new Error('此資料夾已移出衣櫃，請重新載入');
    return this.request(path,{method:'PATCH',body:new Blob([JSON.stringify({name:nextName})],{type:'application/json'}),
      params:{fields:metadata},resource:current});
  }
  async projectMaterialFolder(item,workspace,{create=false}={}) {
    const key='work-'+item.id;
    const roots=[workspace.characterAssets,workspace.worldAssets,workspace.novelAssets,workspace.legacyAssets,workspace.trashCharacters,workspace.trashWorlds,workspace.trashAssets,workspace.trash].filter(Boolean);
    const parents=roots.map(folder=>quote(folder.id)+' in parents').join(' or ');
    const matches=await this.list('mimeType = '+quote(folderType)+' and ('+parents+') and appProperties has { key = '+quote('fictioFolder')+' and value = '+quote(key)+' }');
    if (matches.length>1) throw new Error('發現重複的作品素材資料夾，請先確認 Google Drive');
    let projectFolder=matches[0] ?? null;
    if (!projectFolder && create) {
      const prefix=({character:'FICTIO角卡-',novel:'FICTIO小說-'})[item.kind] ?? 'FICTIO世界-';
      const parent=item.kind==='character'?workspace.characterAssets.id:item.kind==='novel'?workspace.novelAssets.id:workspace.worldAssets.id;
      projectFolder=await this.folder(prefix+item.title,parent,key);
    }
    if (!projectFolder) return null;
    if (create && item.kind==='character') {
      for (const [name,suffix] of [['衣櫃','wardrobe'],['插圖','illustrations'],['雜圖','misc']]) {
        await this.folder(name,projectFolder.id,key+':'+suffix);
      }
    }
    return projectFolder;
  }
  async activeProjectFolder(item,workspace,options) {
    const folder=await this.projectMaterialFolder(item,workspace,options);
    const roots=[workspace.characterAssets,workspace.worldAssets,workspace.novelAssets,workspace.legacyAssets].filter(Boolean);
    if(!folder || !folder.parents?.some(parent=>roots.some(root=>root.id===parent)))
      throw new Error('找不到使用中的作品素材資料夾，請確認位置或重新匯入');
    return folder;
  }
  async openCharacterMediaFolder(item,workspace,category) {
    const label={illustrations:'插圖',misc:'雜圖'}[category];
    if(item.kind!=='character'||!label)throw new Error('找不到角色素材分類');
    const project=await this.projectMaterialFolder(item,workspace);
    const root=project??await this.projectMaterialFolder(item,workspace,{create:true});
    if(!root?.parents?.some(id=>[workspace.characterAssets.id,workspace.legacyAssets?.id].includes(id)))
      throw new Error('找不到使用中的角色素材資料夾');
    return this.folder(label,root.id,'work-'+item.id+':'+category);
  }
  async openWardrobeFolder(item,workspace,{create=false}={}) {
    const existing=await this.projectMaterialFolder(item,workspace);
    if(!existing&&!create)return {root:null,wardrobe:null};
    const root=existing??await this.projectMaterialFolder(item,workspace,{create:true});
    const allowed=[workspace.characterAssets,workspace.legacyAssets,...(item.deleted?[workspace.trashCharacters,workspace.trash]:[])].filter(Boolean);
    if(!root?.parents?.some(parent=>allowed.some(folder=>folder.id===parent)))
      throw new Error('找不到使用中的角色素材資料夾');
    const key='work-'+item.id+':wardrobe';
    const wardrobe=create?await this.folder('衣櫃',root.id,key):await this.findFolder('衣櫃',root.id,key);
    return {root,wardrobe};
  }
  async verifyProjectImage(file,folder) {
    const inspect=resource=>this.request('files/'+encodeURIComponent(resource.id),{
      params:{fields:'id,name,mimeType,parents,resourceKey,trashed,version,thumbnailLink',supportsAllDrives:true},resource,
    });
    const live=await inspect(file);
    if(live.trashed||!live.mimeType?.startsWith('image/'))throw new Error('原始圖片已移除或格式不受支援');
    const seen=new Set([live.id]);
    const pending=[...(live.parents??[])];
    while(pending.length&&seen.size<128){
      const id=pending.shift();
      if(id===folder.id)return {...live,resourceKey:live.resourceKey??file.resourceKey};
      if(seen.has(id))continue;
      seen.add(id);
      const parent=await inspect({id});
      if(!parent.trashed&&parent.mimeType===folderType)pending.push(...(parent.parents??[]));
    }
    throw new Error('圖片已移出此作品的素材資料夾，請重新匯入');
  }
  async readProjectAsset(file,item,workspace) {
    const folder=item.deleted?await this.projectMaterialFolder(item,workspace):await this.activeProjectFolder(item,workspace);
    if(!folder)throw new Error('找不到對應作品的素材資料夾');
    return this.original(await this.verifyProjectImage(file,folder));
  }
  projectThumbnail(file,item,workspace){
    const key=item.id+':'+item.deleted+':'+file.id;
    if(this.#thumbnailRequests.has(key))return this.#thumbnailRequests.get(key);
    const folderKey=item.id+':'+item.deleted;
    if(!this.#folderRequests.has(folderKey)){
      const lookup=(item.deleted?this.projectMaterialFolder(item,workspace):this.activeProjectFolder(item,workspace))
        .finally(()=>this.#folderRequests.delete(folderKey));
      this.#folderRequests.set(folderKey,lookup);
    }
    const task=(async()=>{
      const folder=await this.#folderRequests.get(folderKey);
      if(!folder)throw new Error('找不到對應作品的素材資料夾');
      const live=await this.verifyProjectImage(file,folder);
      if(this.expired)throw new DriveConnectionError('expired','Drive 授權已到期，請更新授權');
      const prior=this.#thumbnailCache.get(key);
      if(live.version&&prior?.version===live.version)return prior.blob;
      const thumbnail=await this.thumbnail(live).catch(()=>null);
      if(thumbnail){
        if(this.#thumbnailCache.size>=100)this.#thumbnailCache.delete(this.#thumbnailCache.keys().next().value);
        if(!this.expired&&live.version)this.#thumbnailCache.set(key,{version:live.version,blob:thumbnail});
        return thumbnail;
      }
      // Drive may not have generated a thumbnail for a newly uploaded image.
      return this.original(live);
    })().finally(()=>this.#thumbnailRequests.delete(key));
    this.#thumbnailRequests.set(key,task);
    return task;
  }
  async copyProjectImages(source,item,workspace,{allowTrashedSource=false}={}) {
    const files=new Map(),outfits=new Map();
    const sourceFolder=await this.projectMaterialFolder(source,workspace);
    if(!sourceFolder){
      if(source.assets.length)throw new Error('找不到來源作品的素材資料夾，請先重新連結素材');
      return {files,outfits};
    }
    if(!allowTrashedSource)await this.activeProjectFolder(source,workspace);
    // Validate all referenced images before creating the copy's folder.
    const referenced=await Promise.all(source.assets.map(file=>this.verifyProjectImage(file,sourceFolder)));
    const target=await this.activeProjectFolder(item,workspace,{create:true});
    const copyImage=async(file,folder)=>{
      if(!files.has(file.id))files.set(file.id,await this.importProjectImage(file,folder));
    };
    if(source.kind==='character'){
      const wardrobe=await this.findFolder('衣櫃',sourceFolder.id,'work-'+source.id+':wardrobe');
      if(wardrobe){
        const copyWardrobe=await this.findFolder('衣櫃',target.id,'work-'+item.id+':wardrobe');
        for(const outfit of (await this.children(wardrobe.id)).filter(file=>file.mimeType===folderType)){
          const copyOutfit=await this.folder(outfit.name,copyWardrobe.id,'copy-outfit-'+outfit.id);
          outfits.set(outfit.id,copyOutfit.id);
          for(const file of (await this.children(outfit.id)).filter(file=>file.mimeType?.startsWith('image/')))
            await copyImage(await this.verifyProjectImage(file,sourceFolder),copyOutfit);
        }
      }
      for(const [category,label] of [['illustrations','插圖'],['misc','雜圖']]){
        const ids=new Set(source.character_data?.media?.[category]??[]);
        if(!ids.size)continue;
        const destination=await this.findFolder(label,target.id,'work-'+item.id+':'+category);
        if(!destination)throw new Error('找不到副本的'+label+'資料夾');
        for(const file of referenced.filter(file=>ids.has(file.id)))await copyImage(file,destination);
      }
    }
    for(const file of referenced)await copyImage(file,target);
    return {files,outfits};
  }
  async importProjectImage(file,target) {
    const path='files/'+encodeURIComponent(file.id);
    const source=await this.request(path,{resource:file,params:{fields:'id,name,mimeType,parents,resourceKey,trashed'}});
    if (source.trashed || !source.mimeType?.startsWith('image/')) throw new Error('請選取可讀取的圖片');
    if (source.parents?.includes(target.id)) return source;
    return this.request(path+'/copy',{
      method:'POST',resource:file,params:{fields:metadata},
      body:new Blob([JSON.stringify({name:source.name,parents:[target.id],appProperties:{fictioAsset:'1'}})],{type:'application/json'}),
    });
  }
  async relocateProjectFolder(item,workspace,trashed) {
    const folder=await this.projectMaterialFolder(item,workspace);
    if (!folder) return;
    const activeRoots=[workspace.characterAssets,workspace.worldAssets,workspace.novelAssets,workspace.legacyAssets].filter(Boolean).map(root=>root.id);
    const trashRoots=[workspace.trashCharacters,workspace.trashWorlds,workspace.trashAssets,workspace.trash].filter(Boolean).map(root=>root.id);
    const original=folder.appProperties?.fictioOriginalParent;
    const defaultParent=item.kind==='character'?workspace.characterAssets.id:item.kind==='novel'?workspace.novelAssets.id:workspace.worldAssets.id;
    const destination=trashed
      ? item.kind==='character' ? (workspace.trashCharacters??workspace.trash).id : item.kind==='novel' ? (workspace.trashAssets??workspace.trash).id : (workspace.trashWorlds??workspace.trash).id
      : activeRoots.includes(original)?original:defaultParent;
    if (folder.parents?.includes(destination)||(!trashed&&folder.parents?.some(parent=>activeRoots.includes(parent)))) return;
    const source=trashed
      ? folder.parents?.find(parent=>activeRoots.includes(parent))
      : folder.parents?.find(parent=>trashRoots.includes(parent));
    if (!source || !folder.parents?.includes(source)) throw new Error('作品素材資料夾的位置已變更');
    return this.request('files/'+encodeURIComponent(folder.id),{
      method:'PATCH',body:new Blob([JSON.stringify({appProperties:{fictioOriginalParent:trashed?source:null}})],{type:'application/json'}),params:{addParents:destination,removeParents:source,fields:metadata},
    });
  }
  async purgeProjectFolder(item,workspace,{checkOnly=false}={}) {
    const folder=await this.projectMaterialFolder(item,workspace);
    if(!folder)return;
    const roots=[workspace.trash,workspace.trashCharacters,workspace.trashWorlds,workspace.trashAssets]
      .filter(Boolean).map(root=>root.id);
    if(!folder.parents?.some(parent=>roots.includes(parent)))
      throw new Error('請先將作品素材移至 FICTIO 垃圾桶');
    const inspect=async parent=>{
      for(const child of await this.children(parent)){
        if(child.mimeType===folderType&&child.appProperties?.fictioFolder)await inspect(child.id);
        else if(child.appProperties?.fictioAsset!=='1')throw new Error('資料夾包含外部管理的素材，請先在 Google Drive 安置。');
      }
    };
    await inspect(folder.id);
    if(!checkOnly)await this.request('files/'+encodeURIComponent(folder.id),{
      method:'PATCH',body:new Blob(['{"trashed":true}'],{type:'application/json'}),resource:folder,params:{fields:'id,trashed'},
    });
  }
  children(parent) {
    return this.list(quote(parent)+' in parents');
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
    if(this.expired)throw new DriveConnectionError('expired','Drive 授權已到期，請更新授權');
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
      if(this.expired)throw new DriveConnectionError('expired','Drive 授權已到期，請更新授權');
      const row={...value,storageFileId:fileId,storageVersion:version};
      if(version)this.#recordCache.set(fileId,{version,row});
      return row;
    })().finally(()=>this.#recordRequests.delete(key));
    this.#recordRequests.set(key,task);
    return task;
  }
  recordIndex(){
    if(this.#indexInFlight)return this.#indexInFlight;
    const task=this.readRecordIndex().finally(()=>{this.#indexInFlight=undefined;});
    this.#indexInFlight=task;
    return task;
  }
  async readRecordIndex(){
    const files=await this.list('('+recordQuery+' or '+indexQuery+')','appDataFolder','id,version,description,appProperties');
    const revisions=files.filter(file=>file.appProperties?.fictioRecord==='1');
    const indexFile=files.filter(file=>file.appProperties?.fictioRecordIndex==='1').sort((a,b)=>a.id.localeCompare(b.id))[0];
    if(indexFile&&(this.#legacyIndex?.id!==indexFile.id||this.#legacyIndex?.version!==indexFile.version)){
      try{
        const stored=await this.request('files/'+encodeURIComponent(indexFile.id),{params:{alt:'media'}});
        const entries=stored?.schema===1&&Array.isArray(stored.entries)?stored.entries:[];
        this.#legacyIndex={version:indexFile.version,id:indexFile.id,entries:new Map(entries
          .filter(entry=>typeof entry?.id==='string'&&typeof entry.version==='string'&&parseIndexSummary(entry.summary))
          .map(entry=>[entry.id,entry]))};
      }catch(error){
        if(this.expired)throw error;
        this.#legacyIndex=undefined;
      }
    }
    const legacy=this.#legacyIndex?.entries??new Map(),rebuild=new Map();
    const rows=await this.readRevisionBatch(revisions,async file=>{
      const cached=this.#recordCache.get(file.id);
      if(file.version&&cached?.version===file.version)return cached.row;
      let summary;
      if(file.description?.length<=16_384){
        try{summary=parseIndexSummary(JSON.parse(file.description));}catch{}
        if(summary?.id!==file.appProperties?.fictioRevision||summary?.item.id!==file.appProperties?.fictioItem)summary=null;
      }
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
    if([...entries].some(([id,entry])=>legacy.get(id)!==entry)||entries.size!==legacy.size){
      const content=new Blob([JSON.stringify({schema:1,entries:[...entries.values()]})],{type:'application/json'});
      if(content.size<=indexLimit){
        try{
          const file=indexFile
            ? await this.request('files/'+encodeURIComponent(indexFile.id),{base:upload,method:'PATCH',params:{uploadType:'media',fields:'id,version'},body:content})
            : await this.create({name:'FICTIO 作品索引.json',parents:['appDataFolder'],appProperties:{fictioRecordIndex:'1'}},content);
          if(file?.id)this.#legacyIndex={id:file.id,version:file.version,entries};
        }catch(error){if(this.expired)throw error;}
      }
    }
    return rows;
  }
  async reserveRevisionFile() {
    const response = await this.request('files/generateIds',{params:{count:1,space:'appDataFolder',type:'files'}});
    if (!response.ids?.[0]) throw new Error('無法取得版本的 Drive 檔案識別碼');
    return response.ids[0];
  }
  async save(item,parents,pending = revision(item,parents),reservedId) {
    const existing = await this.list('appProperties has { key = \'fictioRevision\' and value = '+quote(pending.id)+' }','appDataFolder');
    let file = existing[0];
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
    return row;
  }
  async deleteRevision(row) {
    if (!row?.storageFileId) throw new Error('找不到創作資料的 Drive 檔案識別碼');
    try{await this.request('files/'+encodeURIComponent(row.storageFileId),{method:'DELETE'});}
    catch(error){if(error.status!==404)throw error;}
    this.#recordCache.delete(row.storageFileId);
  }
  upload(file,parent) {
    if (!/^image\/(png|jpeg|gif|webp|avif|bmp|tiff|heic|heif)$/.test(file.type)) throw new Error('請選擇支援的點陣圖片');
    return this.create({name:file.name,parents:[parent],appProperties:{fictioAsset:'1'}},file);
  }
  wardrobeImages(parent) {
    return this.list(quote(parent)+' in parents','drive',metadata+',thumbnailLink');
  }
  async thumbnail(file) {
    if(!file.thumbnailLink||this.expired)return null;
    const url=new URL(file.thumbnailLink);
    if(url.protocol!=='https:'||url.username||url.password||url.port||
      url.hostname!=='lh3.googleusercontent.com')return null;
    const response=await fetch(url,{headers:{Authorization:'Bearer '+this.#token},
      redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(5000)});
    if(!response.ok||!response.headers.get('Content-Type')?.startsWith('image/'))return null;
    return response.blob();
  }
  original(file) {
    return this.request('files/'+encodeURIComponent(file.id),{params:{alt:'media'},resource:file,format:'blob'});
  }
  patch(file,values,params={}) {
    if (file.appProperties?.fictioAsset !== '1') throw new Error('此圖片由外部資料夾管理，請在 Google Drive 操作');
    return this.request('files/'+encodeURIComponent(file.id),{method:'PATCH',body:new Blob([JSON.stringify(values)],
      {type:'application/json'}),params:{...params,fields:metadata},resource:file});
  }
  move(file,target,values={}) {
    return this.patch(file,values,{addParents:target,removeParents:file.parents?.join(',') ?? ''});
  }
  async verifyImageSetSelection(selected,rootFolderId) {
    if(!rootFolderId||!selected?.id)throw new Error('請先開啟已綁定的 FICTIO 圖片集');
    const file=await this.request('files/'+encodeURIComponent(selected.id),{
      params:{fields:'id,name,mimeType,parents,trashed,resourceKey,sha256Checksum,size,webViewLink,thumbnailLink'},
      resource:selected,
    });
    const ancestorIds=new Set(),visited=new Set();
    let queue=[...(file.parents??[])],inside=false;
    for(let depth=0;depth<32&&queue.length;depth++){
      const next=[];
      for(const parentId of queue){
        if(parentId===rootFolderId){inside=true;break;}
        if(visited.has(parentId))continue;
        visited.add(parentId);ancestorIds.add(parentId);
        if(visited.size>64)throw new Error('無法安全確認圖片集資料夾歸屬，請重新選取圖片');
        let parent;
        try{
          parent=await this.request('files/'+encodeURIComponent(parentId),{
            params:{fields:'id,mimeType,parents,trashed'},resource:selected,
          });
        }catch{
          throw new Error('只能選取 FICTIO 圖片集及其下層已授權的圖片；無法確認這張圖片的資料夾歸屬');
        }
        if(parent.trashed||parent.mimeType!==folderType)continue;
        next.push(...(parent.parents??[]));
      }
      if(inside)break;
      queue=next;
    }
    const {isAuthorizedLibraryImage}=await import('./image-library.mjs');
    if(!inside||!isAuthorizedLibraryImage(file,{rootFolderId,ancestorIds:[...ancestorIds,rootFolderId],pickerAuthorized:true}))
      throw new Error('只能選取 FICTIO 圖片集及其下層已授權的圖片');
    return {...file,ancestorIds:[...ancestorIds,rootFolderId],pickerAuthorized:true};
  }
  pick(key,{rootFolderId}={}) {
    return new Promise((resolve,reject) => {
      if (!key || !globalThis.gapi) return reject(new Error('Google Picker 尚未設定完成'));
      if (Date.now() >= this.#expires) return reject(new Error('請重新連結 Google Drive'));
      if(rootFolderId&&!validDriveId(rootFolderId))return reject(new Error('圖片集尚未完成綁定'));
      gapi.load('picker',{callback:() => {
        const p = google.picker;
        const view=new p.DocsView(p.ViewId.DOCS_IMAGES).setIncludeFolders(true).setSelectFolderEnabled(false);
        if(rootFolderId)view.setParent(rootFolderId);
        new p.PickerBuilder().setAppId('160395590924').setDeveloperKey(key).setOAuthToken(this.#token)
          .addView(view).enableFeature(p.Feature.MULTISELECT_ENABLED)
          .setCallback(async result => {
            if (result.action === p.Action.PICKED) {
              try{
                const selected=result.docs.map(({id,name,mimeType,resourceKey})=>({id,name,mimeType,resourceKey}));
                if(!rootFolderId){resolve(selected);return;}
                const verified=[];
                for(let offset=0;offset<selected.length;offset+=4){
                  verified.push(...await Promise.all(selected.slice(offset,offset+4).map(file=>this.verifyImageSetSelection(file,rootFolderId))));
                }
                resolve(verified);
              }catch(error){reject(error);}
            }
            if (result.action === p.Action.CANCEL) resolve([]);
          }).build().setVisible(true);
      },onerror:() => reject(new Error('Google Picker 載入失敗')),timeout:10000,ontimeout:() => reject(new Error('Google Picker 載入逾時'))});
    });
  }
}

