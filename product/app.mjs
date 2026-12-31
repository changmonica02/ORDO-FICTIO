import {buildNoteExample} from './note-example.mjs';
import {isCardWork} from './model.mjs';
import {normalizeMusicSource} from './media-playback.mjs';
import {openMediaStream} from './media-stream-client.mjs';
import {isPlayableMedia} from './media-playback.mjs';
import {ImageUrls,imageCacheKey} from './image-display.mjs';
import {imageDiagnostic as diag,imageDiagnosticError as diagError,imageDiagnosticText,subscribeImageDiagnostics,clearImageDiagnostics} from './image-diagnostics.mjs';
import config from './config.mjs';
import {createElement,createRef} from 'react';
import {flushSync} from 'react-dom';
import {createRoot} from 'react-dom/client';
import ModalDialog from '../src/components/ModalDialog.tsx';
import {renderToStaticMarkup} from 'react-dom/server.browser';
import FeatureIcon from '../src/components/FeatureIcon.tsx';
import SharedWorkspaceHeader, {WorkspaceSaveStatus} from '../src/components/SharedWorkspaceHeader.tsx';
import {Drive,DriveConnectionError} from './drive.mjs';
import {account} from './account.mjs';
import {createActionMenu,closeActionMenu} from './action-menu.mjs';
import {dialogHeader,outlinedField,searchField,segmentedControl,choiceContent,overviewHeading as createOverviewHeading,overviewToolbar as createOverviewToolbar,overviewPage as createOverviewPage,overviewCard as createOverviewCard,overviewStatus as createOverviewStatus} from './interface.mjs';
import {createCreativeDataAccess} from './data-access.mjs';
import {characterDataForItem,withCharacterData,snapshotCharacterTemplate,instantiateCharacterTemplate,worldDataForItem,remapWorkAssets} from './character-data.mjs';
import {renderCharacterEditor} from './character-editor.mjs';
import {readCharacterGridStyle} from './character-grid.mjs';
import {characterPages} from './character-pages.mjs';
import {characterHierarchy} from './character-blocks.mjs';
import {builtInCharacterData,characterTemplateOptions} from './character-templates.mjs';
import {instantiateBoundCharacter,updateBoundCharacter,summarizeCharacterTemplateUpdate} from './character-template-update.mjs';
import {createResourceDraftAutosave} from './resource-draft.mjs';
import {reserveResourceDownload} from './resource-download.mjs';
import {normalizeNovelSettings,orderedNovelChapters,chapterNeighbors,wordCount,parseNovelBody,novelReaderStyle,isSupportedNovelCover,novelCoverAsset} from './novel-editor.mjs';
import {requestMap,drawMap,normalizeMapView} from './map.mjs';
import {workspaceStore,retryAt} from './workspace-store.mjs';
import {purgeLevels} from './purge.mjs';
import {kinds,createItem,revision,heads,validRevision,cloneSubtree,remapWorldMapBlocks,workCoverId} from './model.mjs';

const app = document.querySelector('#app');
const status = document.querySelector('#status');
const notification = document.querySelector('#notification');
const navToggle=document.querySelector('#navigation-toggle');
const accountToggle=document.querySelector('#account-menu-toggle');
const accountMenu=document.querySelector('#account-menu');
const shell=document.querySelector('.shell');
const narrowNav=matchMedia('(max-width: 850px)');
const iconTemplates=new Map();
function icon(node,feature){
  let template=iconTemplates.get(feature);
  if(!template){
    template=document.createElement('template');
    template.innerHTML=renderToStaticMarkup(createElement(FeatureIcon,{feature,size:17}));
    iconTemplates.set(feature,template);
  }
  node.prepend(template.content.cloneNode(true));
  return node;
}
icon(navToggle,'menu');
icon(accountToggle,'person');
for(const link of shell.querySelectorAll('#site-navigation a')){
  if(link.classList.contains('nav-brand'))continue;
  const page=link.hash.slice(1);
  icon(link,({templates:'privateTemplate',template:'creative',assets:'folder'})[page]??page);
}
let workListOpen, mapSetup, quickCreate, lastWorkspace;
const characterRecents=new Map();
let characterSaveFailure;
const browserStates=new Map();
function setNavigation(open){
  shell.dataset.navOpen=String(open);
  navToggle.setAttribute('aria-expanded',String(open));
  app.querySelector('.work-navigation-toggle')?.setAttribute('aria-expanded',String(open));
}
setNavigation(!narrowNav.matches);
navToggle.addEventListener('click',()=>setNavigation(shell.dataset.navOpen!=='true'));
narrowNav.addEventListener('change',event=>setNavigation(!event.matches&&!app.querySelector('.workspace[data-editing="true"]')));
const siteNavigation=document.querySelector('#site-navigation');
const navBackdrop=document.createElement('button');
navBackdrop.type='button';
navBackdrop.className='site-nav-backdrop';
navBackdrop.setAttribute('aria-label','關閉主導覽');
navBackdrop.tabIndex=-1;
navBackdrop.addEventListener('click',()=>{setNavigation(false);(app.querySelector('.work-navigation-toggle')??navToggle).focus({preventScroll:true});});
siteNavigation.after(navBackdrop);
siteNavigation.addEventListener('click',event=>{
  if(event.target.closest('a')&&(narrowNav.matches||app.querySelector('.character-workspace-shell')))setNavigation(false);
});
siteNavigation.addEventListener('keydown',event=>{
  if(event.key!=='Escape')return;
  const trigger=app.querySelector('.work-navigation-toggle')??navToggle;
  event.preventDefault();setNavigation(false);trigger.focus();
});
function setAccountMenu(open){
  if(accountMenu.hidden===!open)return;
  accountMenu.hidden=!open;
  accountToggle.setAttribute('aria-expanded',String(open));
}
const closeAccountMenu=()=>setAccountMenu(false);
accountToggle.addEventListener('click',()=>setAccountMenu(accountMenu.hidden));
accountMenu.querySelector('a').addEventListener('click',closeAccountMenu);
document.addEventListener('pointerdown',event=>{
  if(!accountMenu.contains(event.target)&&!accountToggle.contains(event.target))closeAccountMenu();
},{capture:true});
document.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||accountMenu.hidden)return;
  event.preventDefault();
  closeAccountMenu();
  accountToggle.focus({preventScroll:true});
});
window.addEventListener('resize',closeAccountMenu);
window.visualViewport?.addEventListener('resize',closeAccountMenu);
const publicInfoLinks=[['/about/','產品介紹'],['/privacy/','隱私權政策'],['/terms/','服務條款'],['/help/','使用說明與常見問題'],['/data-deletion/','帳號與資料刪除說明'],['/licenses/','第三方授權聲明']];
const labels = {character:'角色卡',note:'筆記',presentation:'簡報',novel:'小說',world:'世界觀',template:'創作資源庫',templates:'私人模板',assets:'FICTIO素材集',trash:'垃圾桶'};
let drive, dataAccess, profile, records = [], selected, draft, timer, pending, query = '', mode = location.hash.startsWith('#novel/')?'read':'edit';
let user, workspaceLoading, refreshInFlight, lastRefresh=-Infinity;
let store, syncChannel, queue=[], syncing, retryTimer, cacheTimer;
let staging, queueStorageError=false, workspaceVerified=false, pendingRecovery=false, storageRecovery=false;
const workspaceTab=crypto.randomUUID();
const activePurges=new Map();
const purgeFailures=new Map();
const remoteChanges=new Map();
const hasWrites=()=>Boolean(queue.length||draft||syncing||activePurges.size||purgeFailures.size);
let driveBinding, driveState=account.enabled?'initializing':'disconnected', driveAttempt;
const driveMessages={
  localcache:'正在讀取此裝置的快取與待同步資料…', initializing:'正在確認 ORDO 帳號', restoring:'正在恢復 Google Drive 連線…', syncing:'正在讀取 Drive 作品索引…',
  connected:'Google Drive 連線正常', disconnected:'Google Drive 尚未綁定',
  reauthorize:'原 Google Drive 的授權已失效', network:'Google Drive 暫時無法連線，已保留原有設定',
  permission:'Google Drive 權限不足', configuration:'Google Drive 部署設定不完整',
  oauth_client:'Google 拒絕 FICTIO 的 OAuth 用戶端憑證', database:'Drive 綁定服務暫時無法使用',
  oauth_authorization:'Google 無法完成這次授權',
  session:'請登入 ORDO 以讀取 Drive 綁定',
};
const driveIssues=new Set(['reauthorize','network','permission','configuration','oauth_client','database','oauth_authorization','session']);
function setDriveState(value){
  driveState=value;
  const indicator=document.querySelector('#drive-indicator');
  indicator.textContent=driveMessages[value];
  const needsAttention=driveIssues.has(value);
  indicator.toggleAttribute('data-issue',needsAttention);
  accountToggle.toggleAttribute('data-drive-issue',needsAttention);
  showSyncSummary();
  if(value==='connected'&&status.dataset.source==='drive')say('');
  window.dispatchEvent(new CustomEvent('fictio-drive-state',{detail:value}));
}
function showSyncSummary(){
  const failed=queue.filter(entry=>entry.error);
  const waiting=queue.length+Number(Boolean(draft));
  const state=failed.length||purgeFailures.size||queueStorageError?'error':syncing||activePurges.size?'saving':waiting?'dirty':'';
  accountToggle.dataset.syncState=state;
  accountToggle.setAttribute('aria-label','帳號與雲端狀態'+
    (driveIssues.has(driveState)?'，Drive 需要處理':state==='error'?'，同步需要處理':state==='saving'?'，同步中':state==='dirty'?'，等待同步':''));
  document.querySelector('#sync-indicator').textContent=queueStorageError
    ?pendingRecovery?'本機待同步資料無法讀取；可重試復原或捨棄本機資料後重新載入雲端。':'本機暫存異常，請保持分頁開啟並確認雲端儲存成功。'
    :failed.length?'有 '+failed.length+' 項待重試：'+failed[0].error
    :purgeFailures.size?'有 '+purgeFailures.size+' 項永久刪除待重試'
    :state==='saving'?'同步中'+(waiting?'・'+waiting+' 項待同步':'')
    :waiting?waiting+' 項待同步':'';
  const details=document.querySelector('#sync-items');
  details.replaceChildren(...[...queue.slice(0,5).map(entry=>entry.row.item.title||'未命名作品'),
    ...[...activePurges.values()]].map(title=>el('li',title)));
  details.hidden=!details.childElementCount;
  document.querySelector('#sync-export').hidden=!failed.length;
  document.querySelector('#sync-retry').hidden=!waiting&&!queueStorageError&&!purgeFailures.size;
  const recovery=document.querySelector('#sync-recover');recovery.hidden=!pendingRecovery;recovery.disabled=storageRecovery;
}
document.querySelector('#sync-export').onclick=()=>{
  download('fictio-pending-drafts.json',{schema:1,revisions:queue.filter(entry=>entry.error).map(entry=>entry.row)});
};
document.querySelector('#sync-retry').onclick=async()=>{
  try{
    if(pendingRecovery){await connectDrive();return;}
    if(purgeFailures.size)await permanentlyDeleteWorks([...purgeFailures.keys()],{silent:true});
    await flushRemote({retry:true});
  }catch(error){handleDriveError(error);}
};
document.querySelector('#sync-recover').onclick=async()=>{
  if(!pendingRecovery||storageRecovery||!store||!drive||!workspaceVerified)return;
  if(staging||syncing||activePurges.size||activeResourceDraft?.hasChanges()||document.querySelector('dialog[open]')){notify('請先關閉編輯視窗並結束目前的儲存操作，再復原本機資料');return;}
  if(!confirm('確定捨棄此裝置、此帳號尚未同步的資料？已儲存至 Google Drive 的作品與帳號綁定不會受到影響。請先確認其他 FICTIO 分頁已關閉。'))return;
  storageRecovery=true;showSyncSummary();
  const previous=store,client=drive;
  try{
    clearTimeout(timer);clearTimeout(retryTimer);clearTimeout(cacheTimer);
    const next=await previous.lock(()=>previous.abandon());
    if(store!==previous||drive!==client)return;
    syncChannel?.close();store=next;queue=[];draft=pending=undefined;purgeFailures.clear();
    const key=draftKey();try{if(key)for(const name of Object.keys(sessionStorage))if(name===key||name.startsWith(key+':'))sessionStorage.removeItem(name);}catch{}
    characterSaveFailure=undefined;lastWorkspace=undefined;selected=undefined;
    syncChannel=next.channel();if(syncChannel)syncChannel.onmessage=event=>void onWorkspaceChange(next,event.data);
    client.useWorkspaceCache(next,[]);
    workspaceVerified=false;
    await refresh({full:true});
    if(store!==next||drive!==client)return;
    const durable=await next.pending().catch(()=>null);
    pendingRecovery=false;queueStorageError=durable===null;
    setDriveState('connected');
    location.hash='home';render();
    notify(durable===null?'已重新載入雲端作品；本機暫存仍不可用，請確認每次雲端儲存':'已捨棄本機未同步資料並重新載入雲端作品');
  }catch(error){say('本機資料復原未完成：'+error.message);}
  finally{storageRecovery=false;showSyncSummary();}
};
function driveFailure(error){
  if(error.code==='binding_changed'){
    clearDriveWorkspace();
    driveBinding=undefined;
    driveAttempt=undefined;
    void connectDrive();
  }else if(Object.hasOwn(driveMessages,error.code)){
    if(['reauthorize','session'].includes(error.code)&&drive){
      if(hasWrites())notify('尚未同步的修改已保留。重新連結原帳號後可繼續同步。');
      clearDriveWorkspace();
    }
    setDriveState(error.code);
  }
  preserveDraft();
  say(error.message,'drive');
}
let mapWorkspace;
let accountGeneration = 0;
let sortOrder = 'updated';
const draftKey=()=>profile && 'fictio-draft:'+(user ? user.id+':' : '')+profile.permissionId;
function mapCheckpoint(kind,id){
  const scope=draftKey();
  const key=scope&&scope+':map-'+kind+':'+id;
  return {
    load(){
      try{return key?JSON.parse(sessionStorage.getItem(key)):null;}catch{return null;}
    },
    save(value){
      if(!key)return;
      try{sessionStorage.setItem(key,JSON.stringify(value));}
      catch{throw new Error('瀏覽器無法暫存地圖草稿，請在離開前儲存。');}
    },
    clear(){try{if(key)sessionStorage.removeItem(key);}catch{}},
  };
}
function preserveDraft() {
  const key=draftKey();
  if(!key) return;
  try {if(draft) sessionStorage.setItem(key,JSON.stringify({draft,pending:pending && {row:pending.row,file:pending.file,includesDraft:pending.snapshot===draft}}));else sessionStorage.removeItem(key);}
  catch {if(draft) say('此瀏覽器無法暫存草稿，請在關閉前儲存');}
}
function say(message,source=''){
  status.textContent=message;
  status.dataset.source=source;
}
let notificationTimer;
function notify(message){
  clearTimeout(notificationTimer);
  notification.textContent=message;
  if(message)notificationTimer=setTimeout(()=>{notification.textContent='';},4000);
}
const saveStatusKind=message=>({'同步失敗':'error','同步中':'saving','待同步':'dirty'}[message]??'saved');
function showSaveState(id, message, {announce = false} = {}){
  if(message==='同步失敗')characterSaveFailure=id;
  else if(characterSaveFailure===id)characterSaveFailure=undefined;
  const local=app.querySelector('[data-work-sync]');
  if(local?.dataset.workSync===id){
    const retry=local.parentElement.querySelector('.work-save-retry');
    if(retry){
      retry.hidden=!['待同步','同步失敗'].includes(message);
      retry.textContent=message==='同步失敗'?'重試儲存':'立即儲存';
    }
    if(local.textContent!==message)local.textContent=message;
    local.dataset.state=saveStatusKind(message);
    if(announce&&message==='同步失敗')local.setAttribute('title','請查看帳號面板');
    else if(message!=='同步失敗')local.removeAttribute('title');
  }
  showSyncSummary();
}
function el(tag, text, props = {}) {
  const node = document.createElement(tag);
  if (text !== null) node.textContent = text;
  Object.assign(node,props);
  return node;
}
function button(text, action, primary=false) {
  const node = el('button',text,{type:'button',className:primary?'primary':''});
  node.onclick = async () => {
    node.disabled = true;
    const menu=node.closest('.work-actions-menu');
    try {
      await action();
      closeActionMenu(menu);
    } catch(error) { handleDriveError(error); }
    finally { node.disabled = false; }
  };
  return node;
}
const actionMenu=(label,options)=>createActionMenu(label,{...options,icon});
function actionItem(label,feature,action,{danger=false}={}){
  const control=icon(button(label,action),feature);
  if(danger)control.dataset.danger='true';
  return control;
}
function group(...nodes) {
  const node = el('div',null,{className:'row'});
  node.append(...nodes);
  return node;
}
function loadSavedMap(project,host,renderDrawing,{restore=()=>{},ready=()=>{}}={}){
  const message=el('p','正在讀取世界地圖…',{role:'status'});
  let retry;
  const load=async()=>{
    retry.hidden=true;
    message.textContent='正在讀取世界地圖…';
    try{
      const result=await requestMap('load',project,progress=>{
        if(message.isConnected)message.textContent='正在載入地圖資料 '+Math.round(progress.fraction*100)+'%';
      },{onPreview:drawing=>{if(message.isConnected)renderDrawing(drawing);}});
      if(!message.isConnected)return;
      renderDrawing(result.drawing);
      restore(result.drawing);
      ready();
      message.textContent='地圖已載入';
    }catch(error){
      if(!message.isConnected)return;
      message.textContent='無法載入世界地圖：'+error.message;
      retry.hidden=false;
    }
  };
  retry=button('重試載入地圖',load);
  host.append(message,retry);
  queueMicrotask(()=>{if(message.isConnected)void load();});
}

function panel(...nodes) {
  const node = el('section',null,{className:'panel'});
  node.append(...nodes);
  return node;
}
function input(title,value,change,tag='input') {
  const field = el(tag,null,{value});
  field.oninput = () => change(field.value);
  return outlinedField(title,field);
}
function route() { return location.hash.slice(1).split('/')[0] || 'home'; }
function saveWorkIndex(){
  clearTimeout(cacheTimer);
  const scope=store;
  if(!scope)return;
  cacheTimer=setTimeout(()=>{if(scope===store)void scope.cache('records',{rows:records,cursor:drive?.changeCursor});},50);
}
let indexedRecords, indexedQueue, recordsByItem;
function recordIndex(){
  if(indexedRecords!==records||indexedQueue!==queue){
    recordsByItem=new Map();
    const seen=new Set();
    for(const row of [...records,...queue.filter(entry=>!entry.blocked).map(entry=>entry.row)]){
      if(seen.has(row.id))continue;
      seen.add(row.id);
      if(!recordsByItem.has(row.item.id))recordsByItem.set(row.item.id,[]);
      recordsByItem.get(row.item.id).push(row);
    }
    indexedRecords=records;
    indexedQueue=queue;
  }
  return recordsByItem;
}
function versions(id) { return recordIndex().get(id)??[]; }
function current(id) { return heads(versions(id)); }
async function loadVisibilityRevision(row,access){
  const parent=row.parents[0];
  const source=records.find(prior=>prior.id===parent)??queue.find(prior=>prior.id===parent)?.row;
  if(!source)throw new Error('原始作品版本已變更，請重新整理');
  const base=source.indexOnly?(source.storageFileId
    ?await access.readRevision(source.storageFileId,source.storageVersion)
    :await loadVisibilityRevision(source,access)):source;
  if(base.id!==parent||base.item.id!==row.item.id)throw new Error('作品索引與原始版本不符');
  const {indexOnly,...full}=row;
  return {...full,item:{...base.item,deleted:row.item.deleted}};
}
async function loadRevisionDetails(rows){
  const access=dataAccess;
  const details=[];
  for(let offset=0;offset<rows.length;offset+=8){
    details.push(...await Promise.all(rows.slice(offset,offset+8).map(async row=>{
      if(!row.indexOnly)return row;
      if(!row.storageFileId)return loadVisibilityRevision(row,access);
      const full=await access.readRevision(row.storageFileId,row.storageVersion);
      if(full.id!==row.id||full.item.id!==row.item.id||
        full.savedAt!==row.savedAt||JSON.stringify(full.parents)!==JSON.stringify(row.parents))
        throw new Error('作品索引與原始版本不符，請重新整理後再開啟。');
      return full;
    })));
  }
  if(access!==dataAccess)throw new Error('Drive 連線已變更，請重新操作');
  const byFile=new Map(details.filter(row=>row.storageFileId).map(row=>[row.storageFileId,row]));
  const pendingDetails=new Map(details.filter(row=>!row.storageFileId).map(row=>[row.id,row]));
  if(pendingDetails.size)queue=queue.map(entry=>pendingDetails.has(entry.id)?{...entry,row:pendingDetails.get(entry.id)}:entry);
  records=records.map(row=>{
    const full=byFile.get(row.storageFileId);
    return row.indexOnly&&full?.storageVersion===row.storageVersion?full:row;
  });
  saveWorkIndex();
  return details;
}
function selectedWorkRows(id,activeId=id){
  const item=current(id)[0]?.item;
  if(!item)return [];
  const root=['chapter','map'].includes(item.kind)?item.parent:item.id;
  const chapters=current(root)[0]?.item.kind==='novel'
    ?items('chapter').filter(entry=>entry.parent===root&&entry.indexOnly&&entry.words===undefined).map(entry=>entry.id)
    :[];
  return [...new Set([root,activeId,...chapters])].flatMap(current);
}
function chapterWordCount(chapter){
  return chapter.indexOnly&&Number.isInteger(chapter.words)?chapter.words:wordCount(chapter.body);
}
async function completeBackup(){
  const access=dataAccess;
  const full=await access.listRevisions();
  if(access!==dataAccess)throw new Error('Drive 連線已變更，請重新操作');
  return full;
}
function items(kind) {
  return [...recordIndex().values()].map(rows=>heads(rows)[0].item)
    .filter(item=>!item.purged&&(!kind||item.kind===kind));
}
function download(name, object) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(object,null,2)],{type:'application/json'}));
  el('a',null,{href:url,download:name}).click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}
function clearDriveWorkspace(){
  preserveDraft();
  clearTimeout(timer);
  clearTimeout(retryTimer);
  clearTimeout(cacheTimer);
  syncChannel?.close();
  void store?.clear();
  syncChannel=store=staging=syncing=undefined;
  queue=[];
  queueStorageError=false;
  pendingRecovery=false;
  workspaceVerified=false;
  activePurges.clear();
  purgeFailures.clear();
  remoteChanges.clear();
  lastRefresh=-Infinity;
  accountGeneration++;
  for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
  stopMaterialPlayback();
  imageUrls.clearOwner(drive);
  drive?.invalidate();
  drive=dataAccess=profile=selected=draft=pending=undefined;
  workspaceLoading=false;
  records=[];
  query='';
  lastWorkspace=mapSetup=quickCreate=characterSaveFailure=undefined;
  browserStates.clear();
  characterRecents.clear();
}
function applyBinding(next){
  if(driveBinding?.id!==next?.id && (drive || profile))clearDriveWorkspace();
  driveBinding=next;
  if(!drive)profile=next?.profile;
}
async function beginDriveAuthorization(intent){
  if(!user)throw new DriveConnectionError('session',driveMessages.session);
  const owner=user.id;
  if(intent==='switch'&&!confirm('確定更換 Google Drive 帳號？更換後會開啟新帳號中的作品和素材集。原帳號的雲端檔案會保留。'))return;
  await mapWorkspace?.flush();
  if(intent!=='reauthorize')await flushRemote();
  else await flush();
  if(owner!==user?.id)return;
  const {url}=await account.drive('begin',owner,{intent});
  location.assign(url);
}
async function removeDriveBinding(){
  if(!confirm('確定解除 Google Drive 綁定？所有裝置都會中斷 Drive 連線。雲端檔案會保留。'))return;
  await mapWorkspace?.flush();
  await flushRemote();
  const owner=user?.id;
  await account.drive('remove',owner,{bindingId:driveBinding?.id});
  if(user?.id!==owner)return;
  applyBinding(null);
  setDriveState('disconnected');
  render();
  notify('已解除 Google Drive 綁定');
}
async function reconnect(){
  if(!user){if(route()!=='settings')location.hash='settings';return;}
  if(driveState==='reauthorize')return beginDriveAuthorization('reauthorize');
  if(driveState==='disconnected'&&driveBinding===null)return beginDriveAuthorization('bind');
  const owner=user.id;
  await connectDrive();
  if(user?.id===owner&&driveState==='connected')notify('Google Drive 已恢復連線');
}
async function renewDriveAccess(client,owner,binding,rejectedToken){
  for(let attempt=0;;attempt++){
    try {
      return (await account.drive('token',owner,{bindingId:binding,rejectedToken})).access;
    } catch(error) {
      if(error.code!=='waiting'||attempt>=6)throw error;
      await client.waitBeforeRetry(Math.min(attempt,2));
    }
  }
}
function connectDrive(prefetched){
  if(!user)return Promise.resolve();
  if(driveAttempt)return driveAttempt;
  const owner=user.id;
  const changedAccount=()=>user?.id!==owner || driveAttempt!==task;
  if(!drive){setDriveState('restoring');if(route()==='settings')render();}
  const task=(async()=>{
    try{
      let session;
      for(let attempt=0;;attempt++){
        try{session=await (attempt===0&&prefetched?prefetched():account.drive('session',owner));break;}
        catch(error){
          if(error.code!=='waiting'||attempt>=6||changedAccount())throw error;
          await new Promise(resolve=>setTimeout(resolve,400+200*attempt));
        }
      }
      if(changedAccount())return;
      const {binding,access:credentials}=session;
      applyBinding(binding);
      if(!binding){setDriveState('disconnected');render();return;}
      if(drive){
        if(pendingRecovery){
          const recovered=await store.reconnect().catch(()=>null);
          if(changedAccount())return;
          if(recovered){await reloadQueue(store,recovered);pendingRecovery=false;queueStorageError=false;}
        }
        drive.resumeAccess(credentials);
        const changed=await refresh();
        if(changedAccount())return;
        setDriveState('connected');
        if(!pendingRecovery){await flush();scheduleSync();void resumePurges(store);}
        if(route()==='settings'||changed&&refreshCanRender())render();
        return;
      }
      const next=new Drive(credentials.token,(credentials.expiresAt-Date.now())/1000,
        rejectedToken=>renewDriveAccess(next,owner,binding.id,rejectedToken),async()=>{
          const {binding:active}=await account.drive('status',owner);
          if(active?.id!==binding.id)throw new DriveConnectionError('binding_changed','Google Drive 綁定已變更');
        });
      const access=createCreativeDataAccess(next);
      const scope=workspaceStore(owner,binding.id,binding.profile.permissionId);
      workspaceLoading=true;
      setDriveState('localcache');if(route()==='settings')render();
      const [cached,operations]=await Promise.all([
        scope.read('records'),scope.pending().catch(()=>null),
      ]);
      if(changedAccount()){next.invalidate();return;}
      const cachedRows=cached?.rows??cached;
      const warm=Array.isArray(cachedRows)&&cachedRows.every(row=>validRevision(row)&&typeof row.savedAt==='string');
      drive=next;
      dataAccess=access;
      store=scope;
      queue=(operations??[]).filter(entry=>validRevision(entry.row));
      queueStorageError=operations===null;pendingRecovery=operations===null;
      syncChannel=scope.channel();
      if(syncChannel)syncChannel.onmessage=event=>void onWorkspaceChange(scope,event.data);
      if(warm){
        records=cachedRows;
        next.useWorkspaceCache(scope,cachedRows,cached?.cursor);
        workspaceLoading=false;
        recoverDraft();
        setDriveState('connected');
        render();
      }else{
        next.useWorkspaceCache(scope,[]);
        setDriveState('syncing');
        render();
      }
      const changed=await refresh();
      if(changedAccount())return;
      workspaceVerified=true;
      workspaceLoading=false;
      setDriveState('connected');
      if(pendingRecovery)say('雲端已連線；此裝置的本機資料尚未復原，請使用帳號選單重試或捨棄本機未同步資料。','storage');
      if(!warm){
        recoverDraft();
        render();
      }else if(changed&&refreshCanRender())render();
      if(draft&&!pendingRecovery)await flush();
      scheduleSync();
      if(!pendingRecovery)void resumePurges(scope);
    }catch(error){
      if(changedAccount())return;
      workspaceLoading=false;
      if(Object.hasOwn(error,'binding'))applyBinding(error.binding);
      if(error.code==='waiting'){setDriveState('network');say(error.message,'drive');}
      else if(error instanceof DriveConnectionError)driveFailure(error);
      else{setDriveState('network');say(error.message,'drive');}
      if(!workspaceVerified||route()==='settings')render();
    }
  })();
  driveAttempt=task;
  void task.finally(()=>{if(driveAttempt===task)driveAttempt=undefined;});
  return task;
}
function connectionButton(){
  const message=driveMessages[driveState];
  if(['initializing','restoring','localcache','syncing','configuration','oauth_client'].includes(driveState))return el('p',message,{role:'status'});
  const label={network:'檢查 Drive 連線',database:'檢查 Drive 連線',oauth_authorization:'檢查 Drive 連線',
    reauthorize:'重新授權 Drive',permission:'檢查 Drive 權限'};
  return button(user?(label[driveState]??'綁定 Google Drive'):'登入 ORDO',reconnect,true);
}
function recoverDraft() {
  if (profile && !draft) {
    try {
      const recovered=JSON.parse(sessionStorage.getItem(draftKey())??'null');
      const saved=recovered?.draft ?? recovered;
      if(saved?.item && Array.isArray(saved.parents)) {
        draft=saved;
        selected=saved.item.id;
        const attempt=recovered?.pending;
        if(validRevision(attempt?.row) && attempt.row.item.id===saved.item.id) {
          const snapshot=attempt.includesDraft?draft:{...saved,item:attempt.row.item,parents:attempt.row.parents};
          pending={row:attempt.row,file:attempt.file,snapshot};
        }
      }
    } catch {}
  }
}
async function changeAccount(next,prefetched) {
  if ((user?.id ?? null) === (next?.id ?? null)) return;
  const previousOwner=user?.id;
  clearDriveWorkspace();
  driveAttempt=undefined;
  driveBinding=undefined;
  user=next;
  for(const owner of [previousOwner,next?.id])if(owner){
    try{localStorage.removeItem('fictio-drive:'+owner);}catch{}
  }
  say('');
  notify('');
  closeAccountMenu();
  setDriveState(next?'initializing':'disconnected');
  render();
  if(!next)return;
  let bindingConfirmed=false, bindingFailure;
  if(location.hash==='#settings/drive-return'){
    history.replaceState(null,'','#settings');
    try{
      await account.drive('finish',next.id);
      bindingConfirmed=true;
    }catch(error){bindingFailure=error.message;}
  }
  if(user?.id!==next.id)return;
  await connectDrive(bindingConfirmed||bindingFailure?undefined:prefetched);
  if(user?.id!==next.id)return;
  if(bindingConfirmed)notify('Google Drive 綁定已確認');
  if(bindingFailure)say(bindingFailure);
}

function refresh({full=false}={}) {
  if(!drive)return Promise.resolve();
  if(refreshInFlight?.client===drive){
    if(!full||refreshInFlight.full)return refreshInFlight.task;
    const client=drive;
    return refreshInFlight.task.then(()=>client===drive&&refresh({full:true}));
  }
  const client=drive;
  const access=dataAccess;
  if(full)client.resetChangeCursor();
  remoteChanges.clear();
  const task=(async()=>{
    const latest=await access.listRevisionIndex();
    if(client!==drive)return;
    // Apply confirmed mutations that finished while this index request was in flight.
    const retained=new Map(records.filter(row=>!row.indexOnly).map(row=>[row.id,row]));
    const merged=new Map(latest.map(row=>{
      const prior=retained.get(row.id);
      return [row.id,row.indexOnly&&prior?.storageFileId===row.storageFileId&&prior.storageVersion===row.storageVersion?prior:row];
    }));
    for(const [id,row] of remoteChanges){if(row)merged.set(id,row);else merged.delete(id);}
    const next=[...merged.values()];
    const previous=new Map(records.map(row=>[row.id,row]));
    const changed=next.length!==previous.size || next.some(row=>{
      const old=previous.get(row.id);
      return !old || row.storageFileId!==old.storageFileId || row.storageVersion!==old.storageVersion;
    });
    records=next;
    if(changed&&selected&&current(selected).length>1&&!app.querySelector('[data-version-conflict]')){
      const notice=el('div',null,{className:'notice'});
      notice.dataset.versionConflict='';
      const itemId=selected;
      notice.append(el('span','目前作品有來自其他裝置的版本。'),button('查看版本',()=>showHistory(itemId)));
      app.prepend(notice);
    }
    lastRefresh=performance.now();
    workspaceVerified=true;
    saveWorkIndex();
    return changed;
  })().finally(()=>{if(refreshInFlight?.task===task)refreshInFlight=undefined;});
  refreshInFlight={client,task,full};
  return task;
}
function assertWorkWritable(item){
  if(item.purged)return;
  if(current(item.id)[0]?.item.purged)throw new Error('此作品已永久刪除。未儲存的草稿仍在此分頁。');
  const seen=new Set([item.id]);
  let parentId=item.parent;
  while(parentId&&!seen.has(parentId)){
    seen.add(parentId);
    const parent=current(parentId)[0]?.item;
    if(!parent||parent.deleted)throw new Error('上層作品已移出創作清單，請先確認作品狀態。');
    parentId=parent.parent;
  }
}
function edit(item,parents=current(item.id).map(row => row.id),onSave,{revokePublic=false,visibility=false}={}) {
  if(pendingRecovery||storageRecovery)throw new Error('請先在帳號選單復原或確認捨棄本機待同步資料，再編輯作品');
  if(item.indexOnly&&!visibility)throw new Error('請先重新開啟作品以讀取最新內容');
  if (draft && draft.item.id !== item.id) throw new Error('請先儲存目前的草稿');
  draft = {item:structuredClone(item),parents,onSave,revokePublic,visibility};
  selected = item.id;
  showSaveState(item.id,'待同步',{announce:true});
  preserveDraft();
  clearTimeout(timer);
  timer=setTimeout(()=>void flush().catch(handleDriveError),0);
}
function refreshCanRender(){
  return !selected&&!draft&&!document.querySelector('dialog[open], .work-actions-menu:popover-open')
    &&!app.contains(document.activeElement)&&['home','character','note','presentation','world','novel','templates','trash'].includes(route());
}
async function reloadQueue(scope,entries){
  const durable=new Set(entries.map(entry=>entry.id));
  const acknowledged=new Set(records.map(row=>row.id));
  if(queue.some(entry=>!durable.has(entry.id)&&!acknowledged.has(entry.id)))await refresh();
  if(scope===store)queue=entries;
}
async function onWorkspaceChange(scope,reason){
  if(scope!==store||!workspaceVerified||pendingRecovery||storageRecovery)return;
  try{
    if(reason==='saved')await refresh();
    await staging;
    const entries=await scope.pending();
    if(scope!==store)return;
    await reloadQueue(scope,entries);
    if(scope!==store)return;
    showSyncSummary();
    if(refreshCanRender())render();
    scheduleSync();
  }catch(error){if(scope===store)handleDriveError(error);}
}
function acceptRemote(row){
  records=[...records.filter(prior=>prior.id!==row.id),row];
  remoteChanges.set(row.id,row);
  saveWorkIndex();
}
function deleteRemote(rows){
  const removed=new Set(rows.map(row=>row.id));
  for(const id of removed)remoteChanges.set(id,null);
  records=records.filter(row=>!removed.has(row.id));
  saveWorkIndex();
}
function scheduleSync(){
  clearTimeout(retryTimer);
  if(syncing||queueStorageError||!workspaceVerified||!drive||navigator.onLine===false||driveIssues.has(driveState))return;
  const ready=queue.filter(entry=>!entry.blocked&&!queue.some(prior=>prior.id!==entry.id&&
    (entry.row.parents.includes(prior.id)||prior.row.item.id===entry.row.item.parent)));
  if(!ready.length)return;
  const time=Math.min(...ready.map(entry=>Math.max(entry.retryAt??0,entry.readyAt??0)));
  retryTimer=setTimeout(()=>void drainQueue().catch(handleDriveError),Math.max(0,time-Date.now()));
}
async function flush(){
  clearTimeout(timer);
  if(staging)await staging;
  if(!draft)return;
  if(pendingRecovery){preserveDraft();throw new Error('尚未讀取待同步資料，請先重新檢查連線');}
  const scope=store;
  const snapshot=draft;
  const attempt=pending??{snapshot,row:{
    ...revision(snapshot.item,snapshot.parents),
    ...(snapshot.item.indexOnly?{indexOnly:true}:{}),
  }};
  let staged={id:attempt.row.id,row:attempt.row,created:Date.now(),readyAt:Date.now()+750,tab:workspaceTab,file:attempt.file,
    ...(attempt.snapshot.revokePublic?{revokePublic:true}:{}),
    ...(attempt.snapshot.visibility?{visibility:true}:{})};
  const task=(async()=>{
    if(!scope)throw new Error('請連結 Google Drive 後再儲存');
    try{
      const prior=staged.row.parents.length===1&&staged.row.parents[0];
      const merged=prior&&!staged.file&&!staged.revokePublic&&!staged.visibility&&await scope.coalesce(staged,prior);
      if(merged)staged=merged;
      else await scope.put(staged);
      queueStorageError=false;
    }catch{
      if(scope!==store)return;
      queueStorageError=true;
      showSyncSummary();
      // With no durable store, keep the draft and use confirmed online saving.
      pending=attempt;
      await drainQueue();
      if(!workspaceVerified||navigator.onLine===false)throw new Error('瀏覽器無法暫存草稿，請恢復連線後儲存');
      const access=dataAccess;
      assertWorkWritable(attempt.row.item);
      attempt.file??=await access.reserveRevision();
      preserveDraft();
      if(scope!==store)return;
      const row=await writeQueued({...staged,file:attempt.file,revoked:attempt.revoked},access);
      if(scope!==store)return;
      acceptRemote(row);
      if(row.item.kind==='character'&&!row.item.deleted)void syncPublicRevision(row,scope).catch(error=>{
        if(scope===store)say('作品已儲存，公開內容同步失敗。'+error.message);
      });
    }
    if(scope!==store)return;
    const durable=await scope.pending().catch(()=>null);
    if(scope!==store)return;
    if(durable){
      try{await reloadQueue(scope,durable);}catch{if(scope===store)queue=[...queue.filter(entry=>entry.id!==staged.id),staged];}
    }
    // The worker in another tab may have already acknowledged this entry.
    if(!queueStorageError&&!queue.some(entry=>entry.id===staged.id)&&!records.some(row=>row.id===staged.id))await refresh();
    if(scope!==store)return;
    if(draft===attempt.snapshot)draft=null;
    else if(draft?.item.id===staged.row.item.id)draft.parents=[staged.id];
    pending=null;
    attempt.snapshot.onSave?.(records.find(row=>row.id===staged.id)??staged.row);
    preserveDraft();
    showSaveState(staged.row.item.id,queue.some(entry=>entry.id===staged.id)||draft?.item.id===staged.row.item.id?'待同步':'已儲存');
    syncChannel?.postMessage('queued');
  })();
  staging=task;
  try{await task;}finally{if(staging===task)staging=undefined;}
  if(scope===store&&draft)return flush();
  scheduleSync();
}
async function syncPublicRevision(row,scope){
  if(scope!==store||!user)return;
  const state=await shareStatus(row.item.id);
  if(scope!==store||!state.published||state.revision===row.id)return;
  const confirmed=versions(row.item.id).filter(version=>version.storageFileId);
  if(heads(confirmed).length!==1){
    say('作品版本需要確認，公開內容尚未更新');
    return;
  }
  const byId=new Map(confirmed.map(version=>[version.id,version]));
  const parents=new Set(row.parents);
  for(const parent of parents){
    if(parent===state.revision){
      const result=await writeShare('update',row,state);
      if(!result||result.cleanupPending)throw Object.assign(new Error('公開內容的圖片權限尚待處理'),{code:'busy'});
      return;
    }
    for(const previous of byId.get(parent)?.parents??[])parents.add(previous);
  }
  say('公開內容版本已變更，請在角色卡確認版本');
}

async function writeQueued(entry,access){
  const scope=store;
  if(entry.visibility&&entry.row.item.deleted){
    await refresh();
    if(scope!==store||access!==dataAccess)throw new DriveConnectionError('binding_changed','Google Drive 綁定已變更');
    const priorRows=records.filter(prior=>prior.item.id===entry.row.item.id);
    const row=priorRows.find(prior=>prior.id===entry.row.parents[0]);
    const alreadySaved=priorRows.find(prior=>prior.id===entry.id);
    if(alreadySaved)return alreadySaved;
    const parents=new Set(entry.row.parents);
    if(!row||heads(priorRows).some(prior=>prior.item.purged||!parents.has(prior.id)))
      throw Object.assign(new Error('作品有新的雲端版本，請重新整理後再次移至垃圾桶'),{code:'revision_conflict'});
    if(entry.revokePublic&&user)await ensurePrivate(row,access);
  }else if(entry.revokePublic&&user){
    const row=records.find(row=>row.id===entry.row.parents[0]);
    if(!row||heads(records.filter(prior=>prior.item.id===row.item.id)).some(prior=>prior.id!==row.id&&prior.id!==entry.id))
      throw Object.assign(new Error('作品版本已變更，請先確認版本'),{code:'revision_conflict'});
    await ensurePrivate(row,access);
  }
  if(scope!==store||access!==dataAccess)throw new DriveConnectionError('binding_changed','Google Drive 綁定已變更');
  const row=entry.visibility&&entry.row.indexOnly?await loadVisibilityRevision(entry.row,access):entry.row;
  if(scope!==store||access!==dataAccess)throw new DriveConnectionError('binding_changed','Google Drive 綁定已變更');
  return access.saveRevision(row.item,row.parents,row,entry.file);
}
function drainQueue({retry=false}={}){
  if(syncing)return syncing;
  const scope=store,access=dataAccess;
  if(!scope||pendingRecovery||!workspaceVerified||navigator.onLine===false)return Promise.resolve();
  const task=scope.lock(async()=>{
    if(scope!==store)return;
    const loaded=await scope.pending().catch(()=>null);
    if(!loaded||scope!==store)return;
    await reloadQueue(scope,loaded);
    if(scope!==store||!queue.length)return;
    if(performance.now()-lastRefresh>10000)await refresh();
    if(scope!==store)return;
    const files=[];
    const unreserved=loaded.filter(entry=>!entry.file&&(retry||(!entry.blocked&&entry.readyAt<=Date.now()&&
      (entry.retryAt??0)<=Date.now())));
    if(unreserved.length>1)files.push(...await access.reserveRevisions(Math.min(unreserved.length,20)));
    for(let entry of loaded){
      if(scope!==store)break;
      if(!retry&&(entry.blocked||entry.retryAt>Date.now()||entry.readyAt>Date.now()))continue;
      if(queue.some(prior=>prior.id!==entry.id&&
        (entry.row.parents.includes(prior.id)||prior.row.item.id===entry.row.item.parent||
         (prior.row.item.id===entry.row.item.id&&loaded.findIndex(row=>row.id===prior.id)<loaded.findIndex(row=>row.id===entry.id)))))continue;
      const item=entry.row.item;
      try{
        const previous=heads(records.filter(row=>row.item.id===item.id));
        if(previous[0]?.item.purged&&!item.purged)throw Object.assign(new Error('此作品已永久刪除，未同步的修改仍保存在此裝置'),{code:'revision_conflict'});
        assertWorkWritable(item);
        if(!entry.file){
          const reserved=files.shift()??await access.reserveRevision();
          const latest=await scope.reserve(entry.id,reserved);
          if(!latest)continue;
          entry=latest;
        }
        if(scope!==store)break;
        showSaveState(item.id,'同步中');
        let saved;
        if(entry.acknowledged){
          const known=records.find(row=>row.id===entry.id);
          if(!known)throw Object.assign(new Error('雲端作品版本已移除，請確認目前的版本'),{code:'revision_conflict'});
          [saved]=await loadRevisionDetails([known]);
        }else{
          saved=await writeQueued(entry,access);
          if(scope!==store)break;
          acceptRemote(saved);
        }
        if(item.kind==='character'&&!item.deleted&&!loaded.some(next=>next.row.item.id===item.id&&next.revokePublic)){
          if(!entry.acknowledged){
            entry={...entry,acknowledged:true};
            await scope.put(entry);
          }
          await syncPublicRevision(saved,scope);
        }
        if(scope!==store)break;
        await scope.remove(entry.id);
        if(scope!==store)break;
        queue=queue.filter(prior=>prior.id!==entry.id);
        showSaveState(item.id,queue.some(prior=>prior.row.item.id===item.id)?'待同步':'已儲存');
        syncChannel?.postMessage('saved');
      }catch(error){
        if(scope!==store)break;
        const transient=['network','waiting','busy','unavailable','publication_unavailable'].includes(error.code)||error instanceof TypeError;
        const attempts=(entry.attempts??0)+1;
        const blocked=!transient||attempts>=6;
        const failed={...entry,error:error.message,attempts,blocked,retryAt:retryAt(attempts)};
        await scope.put(failed);
        if(scope!==store)break;
        queue=queue.map(prior=>prior.id===entry.id?failed:prior);
        showSaveState(item.id,'同步失敗');
        syncChannel?.postMessage('failed');
        if(error instanceof DriveConnectionError&&error.code!=='network'){handleDriveError(error);break;}
      }
    }
  }).catch(error=>{
    if(scope!==store)return;
    if(error instanceof DriveConnectionError)handleDriveError(error);
    else {
      queueStorageError=true;
      showSyncSummary();
      throw error;
    }
  }).finally(()=>{
    if(syncing===task)syncing=undefined;
    if(scope===store){showSyncSummary();scheduleSync();}
  });
  syncing=task;
  showSyncSummary();
  return task;
}
async function flushRemote({retry=true}={}){
  await flush();
  if(!hasWrites())return;
  await drainQueue({retry});
  if(hasWrites())throw new Error('仍有未同步的修改，請在帳號面板重試。');
}
function leaveWorld() {
  mapSetup=selected=undefined;
  render();
}

async function ensurePrivate(row,access){
  if(row.item.kind!=='character'||!user)return;
  const id=row.item.id;
  const state=await shareStatus(id);
  if(access!==dataAccess)throw new DriveConnectionError('binding_changed','Google Drive 綁定已變更');
  const result=state.published?await writeShare('revoke',row,state)
    :state.cleanupPending?await writeShare('cleanup',row,state):null;
  if(result?.cleanupPending)throw Object.assign(new Error('公開網址已關閉，圖片撤權仍待完成'),{code:'busy'});
}
async function moveWorkToTrash(id) {
  if(!confirm('要將此項目移至垃圾桶嗎？'))return;
  const access=dataAccess;
  await mapWorkspace?.flush();
  await flush();
  const rows=current(id);
  if(!rows.length)throw new Error('找不到作品，請重新整理');
  if(rows.some(row=>row.item.purged))throw new Error('此作品已開始永久刪除');
  if(rows.every(row=>row.item.deleted)){render();return;}
  if(rows.length>1&&!confirm('此作品有多個版本。將全部移至垃圾桶，並以最新未刪除版本作為還原內容？原始版本仍會保留。'))return;
  const row=rows.find(row=>!row.item.deleted);
  if(access!==dataAccess)throw new DriveConnectionError('binding_changed','Google Drive 綁定已變更');
  const item=row.item;
  edit({...item,deleted:true},[row.id,...rows.filter(other=>other.id!==row.id).map(other=>other.id)],undefined,{revokePublic:item.kind==='character',visibility:true});
  await flush();
  if(access!==dataAccess)return;
  selected=undefined;
  if(item.kind==='novel')showNovelRoute(null,{replace:true});
  else if(item.kind==='chapter')showNovelRoute(current(item.parent)[0]?.item,{replace:true});
  else if(isCardWork(item.kind)&&route()===item.kind&&location.hash.includes('/')){
    history.replaceState(null,'','#'+item.kind);render();
  }else render();
}
async function purgeWork(id,access,scope,intent){
  const verify=()=>{
    if(access!==dataAccess)throw new DriveConnectionError('binding_changed','Google Drive 綁定已變更');
  };
  const rows=heads(records.filter(row=>row.item.id===id));
  if(rows.length!==1||!rows[0].item.deleted)throw new Error('請先確認垃圾桶版本已同步');
  let [row]=rows;
  const finalized=row.item.purged&&!row.item.purgePending;
  const saveMarker=async (phase,makeMarker)=>{
    if(!intent[phase]){
      intent={...intent,[phase]:{file:await access.reserveRevision(),row:makeMarker()}};
      verify();
      if(!queueStorageError)await scope.putPurge(intent);
    }
    const {file,row:marker}=intent[phase];
    verify();
    const saved=await access.saveRevision(marker.item,marker.parents,marker,file);
    verify();
    acceptRemote(saved);
    return saved;
  };
  if(!row.item.purged){
    if(intent.pending&&intent.pending.row.parents[0]!==row.id){
      await scope.removePurge(id);
      throw new Error('垃圾桶版本已變更，請重新確認永久刪除');
    }
    await ensurePrivate(row,access);
    verify();
    row=await saveMarker('pending',()=>revision({...createItem(row.item.kind,row.item.parent),id,
      title:row.item.title,deleted:true,purged:true,purgePending:true},[row.id]));
  }
  for(const level of purgeLevels(records,id,row.id)){
    for(let offset=0;offset<level.length;offset+=4){
      verify();
      const batch=level.slice(offset,offset+4);
      const results=await access.deleteRevisions(batch);
      verify();
      deleteRemote(batch.filter((_,index)=>results[index].status==='fulfilled'));
      const failure=results.find(result=>result.status==='rejected');
      if(failure)throw failure.reason;
    }
  }
  // Save the final tombstone before removing the pending one. The final tombstone
  // prevents old clients and delayed edits from recreating this work.
  if(!finalized){
    await saveMarker('complete',()=>revision({...row.item,title:'',purgePending:false},[row.id]));
    await access.deleteRevision(row);
    verify();
    deleteRemote([row]);
  }
}
async function resumePurges(scope){
  if(!scope||scope!==store||pendingRecovery||storageRecovery)return;
  const saved=await scope.purges().catch(()=>[]);
  if(scope!==store)return;
  const ids=new Set(saved.map(intent=>intent.id));
  for(const row of records){
    if(row.item.purgePending)ids.add(row.item.id);
  }
  const remaining=[...ids].filter(id=>!activePurges.has(id)&&!purgeFailures.has(id));
  if(remaining.length)await permanentlyDeleteWorks(remaining,{silent:true}).catch(handleDriveError);
}
async function permanentlyDeleteWorks(ids,{silent=false}={}){
  const access=dataAccess,scope=store;
  await flush();
  if(!scope||scope!==store)return;
  // Sync reversible changes first so purge never operates on a provisional trash entry.
  if(queue.some(entry=>ids.includes(entry.row.item.id)))await drainQueue({retry:true});
  if(queue.some(entry=>ids.includes(entry.row.item.id)))throw new Error('請先同步要永久刪除的項目');
  if(ids.some(id=>activePurges.has(id)))return;
  for(const id of ids){
    const item=current(id)[0]?.item;
    activePurges.set(id,item?.title||'永久刪除');
    purgeFailures.delete(id);
  }
  showSyncSummary();
  if(route()==='trash')render();
  const results=await (async()=>{
    if(!queueStorageError)await Promise.all(ids.map(id=>scope.rememberPurge(id)));
    return scope.lock(async()=>{
    if(scope!==store)return [];
    await refresh({full:true});
    const known=new Map((await scope.purges().catch(()=>[])).map(intent=>[intent.id,intent]));
    const process=async id=>{
      const intent=known.get(id)??{id};
      if(!queueStorageError)await scope.putPurge(intent);
      await purgeWork(id,access,scope,intent);
      if(!queueStorageError)await scope.removePurge(id);
    };
    const results=[];
    for(let offset=0;offset<ids.length;offset+=2){
      results.push(...await Promise.allSettled(ids.slice(offset,offset+2).map(process)));
    }
    return results;
    });
  })().catch(error=>ids.map(()=>({status:'rejected',reason:error})));
  if(scope!==store)return;
  for(const [index,id] of ids.entries()){
    activePurges.delete(id);
    if(results[index]?.status==='rejected')purgeFailures.set(id,results[index].reason.message);
  }
  showSyncSummary();
  syncChannel?.postMessage('saved');
  if(route()==='trash')render();
  const failed=results.filter(result=>result.status==='rejected');
  if(failed.length)throw new Error(failed.length+' 項永久刪除待重試。'+failed[0].reason.message);
  if(!silent&&ids.length>1)say('已清空此次確認的垃圾桶項目');
}
async function permanentlyDeleteWork(id){
  if(!confirm('永久刪除此項目、其子項目及所有歷史版本？FICTIO 素材集內的原圖會保留。'))return;
  await permanentlyDeleteWorks([id]);
}
async function switchItem(id,{skipMapFlush=false}={}) {
  if(!skipMapFlush)await mapWorkspace?.flush();
  await flush();
  if(mapSetup?.id!==id)mapSetup=undefined;
  selected = id;
  mode = 'edit';
  render();
}
function showCharacterRoute(id,kind='character'){
  const from=route()===kind&&location.hash.includes('/')
    ?history.state?.characterOrigin??('#'+kind):location.hash||'#home';
  const target='#'+kind+'/'+encodeURIComponent(id);
  if(target!==location.hash){
    if(route()===kind&&location.hash.includes('/'))history.replaceState({characterOrigin:from},'',target);
    else history.pushState({characterOrigin:from},'',target);
  }
  const owner=user?.id??profile?.id;
  if(owner){
    const recent=characterRecents.get(owner)??[];
    characterRecents.set(owner,[id,...recent.filter(entry=>entry!==id)].slice(0,5));
  }
  workListOpen=false;
  selected=id;
  mode='edit';
  render();
}
function showNovelRoute(item,{replace=false,fromOverview=false}={}) {
  const target=item ? '#novel/'+item.id : '#novel';
  if(location.hash!==target){
    const state=fromOverview ? {novelOverview:item.parent} : null;
    if(replace)history.replaceState(state,'',target);
    else history.pushState(state,'',target);
  }
  selected=item?.id;
  render();
}
function linkedItem(item, type) {
  if (item.kind==='chapter') return type.kind==='novel' && type.id===item.parent;
  return !type.deleted && type.id!==item.id && ['character','world','novel','map','note','presentation'].includes(type.kind);
}
const imageUrls=new ImageUrls();
const imageUrlObserver=new MutationObserver(()=>imageUrls.sweep());
imageUrlObserver.observe(document.body,{childList:true,subtree:true});
const visibleThumbnails=[];
let activeThumbnails=0;
function startThumbnails(){
  while(activeThumbnails<4&&visibleThumbnails.length){
    const request=visibleThumbnails.shift();
    if(!request.image.isConnected||request.client!==drive||request.client.inactive)continue;
    activeThumbnails++;
    void request.read().then(({state,blob})=>{
      const {image,client,file}=request;
      if(client!==drive||client.inactive||!image.isConnected||image.dataset.assetId!==file.id)return;
      if(!blob){
        imageUrls.clearKey(client,imageCacheKey(file));
        const placeholder=el('span',state==='missing'?'圖片已遺失':'圖片暫時無法讀取',{className:'asset-empty-thumbnail'});
        image.replaceWith(placeholder);
        if(state==='missing')request.onMissing?.(placeholder);
        return;
      }
      showThumbnail(image,blob,client,file);
    }).catch(error=>{
      diagError('圖片顯示',error);
      const {image,client,file}=request;
      if(!image.isConnected||client!==drive||client.inactive||image.dataset.assetId!==file.id)return;
      if(['reauthorize','session','binding_changed'].includes(error.code)){imageUrls.clearOwner(client);handleDriveError(error);}
      else if(error.code==='permission')imageUrls.clearOwner(client);
      if(!imageUrls.has(image))image.replaceWith(el('span','圖片讀取失敗',{className:'asset-empty-thumbnail'}));
    }).finally(()=>{activeThumbnails--;startThumbnails();});
  }
}
function showThumbnail(image,blob,client,file){
  image.onload=()=>diag('圖片解碼','成功');
  image.onerror=()=>{
    imageUrls.release(image,{clear:true});diag('圖片解碼','失敗');
    if(image.isConnected)image.replaceWith(el('span','圖片解碼失敗',{className:'asset-empty-thumbnail'}));
  };
  imageUrls.attach(image,blob,client,imageCacheKey(file));
}
const thumbnailObserver=new IntersectionObserver(entries=>{
  for(const {isIntersecting,target} of entries){
    if(!isIntersecting)continue;
    thumbnailObserver.unobserve(target);
    const request=thumbnailRequests.get(target);
    thumbnailRequests.delete(target);
    if(request)visibleThumbnails.push(request);
  }
  startThumbnails();
},{rootMargin:'100px'});
const thumbnailRequests=new WeakMap();
function addImageRelinkControl(image,file){
  if(!image.isConnected||image.nextElementSibling?.classList.contains('image-relink-action'))return;
  if(file.fileId&&file.libraryAssetId===file.fileId){image.after(el('small','原圖已遺失，請使用元件的替換圖片功能。'));return;}
  const control=button('重新連結圖片',async()=>{
    const access=dataAccess;
    const scope=await openSharedImageLibrary(access);
    if(!scope||access!==dataAccess)return;
    const files=await access.selectExternalImages(config.pickerKey,{rootFolderId:scope.rootFolderId});
    if(!files.length||access!==dataAccess)return;
    if(files.length!==1)throw new Error('請選取一張位於 FICTIO 素材集的圖片');
    const result=await access.relinkImageReference({scope,assetId:file.libraryAssetId,file:files[0]});
    if(result.kind!=='relinked')throw new Error('SHA-256 不相符，原圖片引用維持空值');
    render();
  });
  control.classList.add('image-relink-action');
  image.after(control);
}
function imageIndexProbeButton(){
  return button('索引安全寫入測試',async()=>{
        if(!user||!driveBinding?.id)throw new Error('請先確認 ORDO 與 Google Drive 綁定');
        if(!confirm('建立獨立的暫時 JSON 檔案，測試後清除；不修改正式圖片索引。確定執行？'))return;
        const owner=user.id,bindingId=driveBinding.id;
        const resultView=dialog('索引安全寫入測試');
        const resultText=el('textarea',null,{readOnly:true,rows:14,ariaLabel:'索引測試結果'});resultText.style.width='100%';resultText.value='正在執行測試…';
        resultView.append(resultText,button('複製結果',async()=>navigator.clipboard.writeText(resultText.value)));
        try{const result=await account.drive('image_index_probe',owner,{bindingId});if(user?.id!==owner||driveBinding?.id!==bindingId){resultText.value='帳號綁定已變更，請重新測試。';return;}resultText.value=JSON.stringify(result,null,2);}
        catch(error){resultText.value='測試未完成：'+error.message;}
      });
}
function imageDiagnosticsButton(){
  return button('圖片診斷',()=>{
    const view=dialog('圖片匯入診斷');
    const output=el('textarea',null,{readOnly:true,rows:12,ariaLabel:'圖片診斷紀錄'});
    output.style.width='100%';
    const refresh=()=>{output.value=imageDiagnosticText()||'尚無紀錄';};
    const unsubscribe=subscribeImageDiagnostics(refresh);
    view.addEventListener('close',unsubscribe,{once:true});
    view.append(el('p','只記錄操作階段、數量及安全錯誤代碼；不含圖片、帳號或權杖。'),output,group(
      button('複製紀錄',async()=>{await navigator.clipboard.writeText(output.value);say('已複製圖片診斷紀錄');}),
      button('清除紀錄',clearImageDiagnostics),imageIndexProbeButton()));
    refresh();
  });
}
function characterPhotoPreview(image,file,item,publicReader=false,canEdit=false){
  image.dataset.assetId=file.id;
  if(image.classList.contains('gallery-image')||image.classList.contains('character-basic-photo')){
    image.tabIndex=0;
    image.setAttribute('role','button');
    image.setAttribute('aria-label','放大 '+(file.name??'角色圖片'));
    const enlarge=()=>{
      if(!publicReader){void preview(file,item).catch(error=>say(error.message));return;}
      if(!file.url)return;
      const view=dialog(file.name??'角色圖片');
      view.append(el('img',null,{src:file.url,alt:file.name??'角色圖片',referrerPolicy:'no-referrer'}));
    };
    image.characterEnlarge=enlarge;
    image.onclick=enlarge;
    image.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();enlarge();}};
  }
  if(publicReader){if(file.url)image.src=file.url;return;}
  const client=drive,access=dataAccess;
  if(!access){image.hidden=true;return;}
  const cached=client?.cachedImageThumbnail(file);
  if(cached)showThumbnail(image,cached,client,file);
  thumbnailRequests.set(image,{image,client,file,read:()=>access.readImageThumbnail(file,{withStatus:true}),
    onMissing:canEdit?placeholder=>addImageRelinkControl(placeholder,file):undefined});
  thumbnailObserver.observe(image);
}
function readCharacter(card,publicReader=false,toolbar) {
  const item={...card,kind:card.kind??'character'};
  const profile=characterDataForItem(item);
  const view=renderCharacterEditor(item,profile,{mode:'read',toolbar,icon,
    onMusicPlayback:publicReader?undefined:characterMusicPlayback,
    onWardrobe:item.kind==='character'?(publicReader?()=>publicWardrobe(card):()=>privateWardrobe(item,'read')):undefined,
    onAssetPreview:(image,file)=>characterPhotoPreview(image,file,item,publicReader,!publicReader&&mode!=='read')});
  if(toolbar)return view;
  const wrapper=panel(view);
  if(publicReader)wrapper.classList.add('public-character-panel');
  return wrapper;
}
function wardrobeLayout(outfits, gallery, controls=[]) {
  const stage=el('div',null,{className:'wardrobe-stage',ariaLabel:'立繪預留區'});
  const materials=el('details',null,{className:'wardrobe-materials',open:true});
  materials.append(el('summary','套裝素材'),...controls,gallery);
  const host=el('section',null,{className:'wardrobe-layout',ariaLabel:'衣櫃'});
  host.append(stage,outfits,materials);
  return host;
}
function publicWardrobe(card) {
  const outfits=el('div',null,{className:'wardrobe-outfits',ariaLabel:'套裝'});
  const gallery=el('div',null,{className:'wardrobe-gallery'});
  const all=card.wardrobe??[];
  const show=selected=>{
    outfits.replaceChildren(...all.map(outfit=>{
      const choose=button(outfit.name,()=>show(outfit));
      const cover=outfit.images.find(file=>file.id===outfit.coverId)??outfit.images[0];
      if(cover)choose.prepend(el('img',null,{src:cover.url,alt:'',loading:'lazy',referrerPolicy:'no-referrer'}));
      choose.setAttribute('aria-pressed',String(outfit.id===selected?.id));
      return choose;
    }));
    gallery.replaceChildren(...(selected?.images??[]).map(file=>{
      const image=el('img',null,{src:file.url,alt:file.name,loading:'lazy',referrerPolicy:'no-referrer'});
      const zoom=button('放大 '+file.name,()=>{
        const modal=dialog(file.name);
        modal.append(el('img',null,{src:file.url,alt:file.name,referrerPolicy:'no-referrer'}),
          el('a','檢視原圖',{href:file.url,target:'_blank',rel:'noopener noreferrer'}));
      });
      zoom.prepend(image);
      return zoom;
    }));
    if(!selected?.images.length)gallery.append(el('p','此套裝沒有可查看的圖片'));
  };
  if(!all.length)outfits.append(el('p','尚未建立套裝'));
  else show(all.find(outfit=>outfit.id===card.selectedOutfitId)??all[0]);
  const content=el('div',null,{className:'wardrobe-workspace'});
  const view=el('div',null,{className:'character-wardrobe'});
  view.append(wardrobeLayout(outfits,gallery));
  content.append(view);
  return content;
}
function privateWardrobe(item,mode,onSave){
  const host=el('div',null,{className:'wardrobe-workspace'});
  queueMicrotask(()=>{if(host.isConnected)void openCharacterWardrobe(item,host,mode,onSave);});
  return host;
}
function readWorld(item){
  const map=item.project?item:items('map').find(candidate=>candidate.parent===item.id&&!candidate.deleted&&candidate.project);
  const host=el('section');
  if(!map){host.append(el('p','此世界觀沒有已儲存的地圖。'));return host;}
  const canvas=el('canvas',null,{width:960,height:480,ariaLabel:'世界地圖預覽'});
  host.append(canvas);
  loadSavedMap(map.project,host,drawing=>drawMap(canvas,drawing,{
    ...map.mapDisplay,human:map.project.humanGeography,view:normalizeMapView(map.mapDisplay?.view),
  }));
  return host;
}

async function openSharedImageLibrary(access=dataAccess,{includeIndex=false}={}){
  if(!user||!profile?.permissionId)throw new Error('請先登入 ORDO 並確認已綁定 Google Drive');
  const binding={ownerId:user.id,driveId:profile.permissionId};
  let opened=await access.openImageLibrary(binding);
  if(opened.state==='missing'){
    if(!confirm('找不到原本綁定的 FICTIO 素材集。確認原資料夾已遺失後，是否建立新的素材集？既有圖片引用會保留為空值。'))return null;
    opened=await access.openImageLibrary({...binding,confirmRecreate:true});
  }
  if(opened.state==='trashed')throw new Error('FICTIO 素材集目前在 Google Drive 垃圾桶；請先在 Drive 還原資料夾後重試');
  if(opened.state!=='ready'||!opened.root?.id)throw new Error('無法確認 FICTIO 素材集狀態，請稍後重試');
  return {...binding,rootFolderId:opened.root.id,...(includeIndex?{index:opened.index}: {})};
}
function libraryAsset(file,scope){
  const {ownerId,driveId,rootFolderId}=scope;
  return {...file,libraryAssetId:file.assetId,libraryScope:{ownerId,driveId,rootFolderId}};
}

async function selectLibraryImages(access,{single=false,accept=()=>true}={}){
  const client=drive;
  let scope;
  const modal=dialog(single?'選擇一張圖片':'選擇圖片');
  modal.classList.add('image-library-picker');
  const index=new Map();
  const selected=new Set();
  const results=el('div',null,{className:'asset-gallery'});
  const status=el('p',null,{role:'status',className:'image-library-status'});
  const locationLabel=el('p','素材集',{className:'image-library-location'});
  let path=[],entries=[],term='',grid=true,busy=false,authorizing=false,uploadController;
  return new Promise((resolve,reject)=>{
    modal.addEventListener('close',()=>{uploadController?.abort();if(!authorizing)resolve([]);},{once:true});
    const connected=()=>modal.open&&client===drive&&access===dataAccess;
    const finish=files=>{resolve(connected()?files:[]);modal.close();};
    const use=async ids=>{
      if(busy||!connected())return;
      busy=true;
      try{
        const files=[];
        for(let offset=0;offset<ids.length;offset+=4){
          const batch=await Promise.all(ids.slice(offset,offset+4).map(assetId=>{const row=[...index.values()].find(asset=>asset.assetId===assetId);const entry=entries.find(file=>file.id===row?.fileId);return access.readImageReference({scope,assetId,resourceKey:entry?.resourceKey});}));
          for(const result of batch){
            if(result.state!=='ready'||!result.file.ancestorIds.includes(scope.rootFolderId)||!accept(result.file))
              throw new Error('有圖片已無法選用，請重新選擇。');
            files.push(libraryAsset(result.file,scope));
          }
        }
        finish(files);
      }catch(error){if(connected())status.textContent=error.message;}
      finally{busy=false;}
    };
    const submit=button('加入已選圖片',()=>use([...selected]),true);
    submit.disabled=true;
    const redraw=()=>{
      results.dataset.view=grid?'grid':'list';
      results.replaceChildren();
      for(const entry of entries){
        if(!entry.name.toLocaleLowerCase('zh-TW').includes(term))continue;
        if(entry.mimeType==='application/vnd.google-apps.folder'){
          results.append(icon(button(entry.name,()=>load([...path,entry])),'folder'));
          continue;
        }
        const asset=index.get(entry.id);
        if(!asset||!accept({...entry,size:entry.size??asset.size}))continue;
        const file=libraryAsset({...entry,id:asset.assetId,assetId:asset.assetId,fileId:entry.id},scope);
        const choose=button(file.name,()=>{
          if(single)return use([file.id]);
          if(busy)return;
          if(selected.has(file.id))selected.delete(file.id);else selected.add(file.id);
          choose.setAttribute('aria-pressed',String(selected.has(file.id)));
          submit.disabled=!selected.size;
          status.textContent='已選擇 '+selected.size+' 張圖片';
        });
        choose.classList.add('asset-thumbnail');
        if(!single)choose.setAttribute('aria-pressed',String(selected.has(file.id)));
        if(grid){
          const image=el('img',null,{alt:''});
          choose.prepend(image);
          characterPhotoPreview(image,file);
        }
        results.append(choose);
      }
      if(scope&&!results.childNodes.length)results.append(el('p',term?'沒有符合搜尋的項目':'這個資料夾目前沒有可選圖片'));
    };
    const up=button('上一層',()=>load(path.slice(0,-1)));
    up.disabled=true;
    const load=async next=>{
      if(busy)return;
      busy=true;
      status.textContent='正在載入素材集…';
      const destination=next.at(-1)?.id??scope.rootFolderId;
      try{
        await access.verifyImageSetFolder(destination,scope.rootFolderId);
        const repaired=await access.reconcileImageLibrary({scope,parentFolderId:destination});
        const rows=repaired.entries;
        if(!connected())return;
        index.clear();for(const asset of repaired.assets)index.set(asset.fileId,asset);
        path=next;
        locationLabel.textContent=['素材集',...path.map(folder=>folder.name)].join(' ／ ');
        up.disabled=!path.length;
        entries=rows;
        redraw();
        status.textContent=selected.size?'已選擇 '+selected.size+' 張圖片':'';
      }catch(error){if(connected())status.textContent=error.message;}
      finally{busy=false;}
    };
    const search=el('input',null,{type:'search',ariaLabel:'搜尋目前資料夾',placeholder:'搜尋目前資料夾'});
    search.oninput=()=>{term=search.value.trim().toLocaleLowerCase('zh-TW');redraw();};
    const view=segmentedControl('圖片檢視',[
      ['grid','縮圖檢視','overview'],['list','清單檢視','list'],
    ],'grid',value=>{grid=value==='grid';redraw();},{icon});
    const picker=button('使用 Google Picker 授權圖片',async()=>{
      if(!connected()||busy)return;
      authorizing=true;
      modal.close();
      try{
        const result=await access.pickImageLibraryImages(config.pickerKey,scope);
        if(client!==drive||access!==dataAccess){resolve([]);return;}
        if(result.state!=='ready')throw new Error('FICTIO 素材集尚未就緒');
        if(!result.files.length){resolve([]);return;}
        if((single&&result.files.length!==1)||result.files.some(file=>!accept(file)))
          throw new Error('選取的圖片不符合此欄位的格式或數量要求');
        resolve(result.files.map(file=>libraryAsset(file,scope)));
      }catch(error){diagError('圖片選取',error);reject(error);}
    });
    picker.textContent='從 Drive 加入';icon(picker,'drive');
    const upload=el('input',null,{type:'file',accept:'image/png,image/jpeg,image/webp,image/avif,image/gif',multiple:!single,hidden:true});
    const uploadButton=button('上傳圖片',()=>upload.click());icon(uploadButton,'upload');
    const progress=el('progress',null,{hidden:true});
    const cancelUpload=button('取消上傳',()=>uploadController?.abort());cancelUpload.hidden=true;
    upload.onchange=async()=>{
      if(!connected()||busy||!upload.files.length)return;
      uploadController=new AbortController();progress.hidden=false;cancelUpload.hidden=false;uploadButton.disabled=picker.disabled=true;
      busy=true;status.textContent='正在上傳圖片…';
      try{const result=await access.uploadImageLibraryImages([...upload.files],scope,{parentFolderId:path.at(-1)?.id??scope.rootFolderId,signal:uploadController.signal,onProgress:({stage,completed,total})=>{if(!connected())return;status.textContent=stage==='verify'?'正在確認素材集…':stage==='upload'?`已上傳 ${completed} / ${total} 張圖片`:stage==='index'?'正在建立圖片引用…':'圖片處理完成';if(stage==='upload'&&total){progress.max=total;progress.value=completed;}else progress.removeAttribute('value');}});if(!connected())return;if(result.state!=='ready')throw new Error('FICTIO 素材集尚未就緒');const files=result.files.map(file=>libraryAsset(file,scope));if((single&&files.length!==1)||files.some(file=>!accept(file)))throw new Error('圖片不符合格式或數量要求');finish(files);}
      catch(error){if(connected())status.textContent=uploadController.signal.aborted?'已取消；已傳至 Drive 的圖片仍會保留。':error.message;}
      finally{busy=false;upload.value='';progress.hidden=true;cancelUpload.hidden=true;uploadButton.disabled=picker.disabled=false;uploadController=undefined;}
    };
    const tools=group(icon(up,'closeSidebar'),view,uploadButton,picker,upload,imageDiagnosticsButton());
    tools.classList.add('image-library-toolbar');
    const content=el('div',null,{className:'image-library-content'});
    content.append(status,progress,cancelUpload,results);
    modal.append(tools,locationLabel,searchField(search,{icon}),content);
    if(!single){
      const footer=group(button('取消',()=>modal.close()),submit);
      footer.classList.add('interface-dialog-footer');modal.append(footer);
    }
    const retry=button('重新載入',()=>initialize());
    retry.hidden=true;content.prepend(retry);
    async function initialize(){
      if(busy||!connected())return;
      busy=true;retry.hidden=true;uploadButton.disabled=picker.disabled=search.disabled=true;
      status.textContent='正在載入素材集…';results.replaceChildren();
      try{
        scope=await openSharedImageLibrary(access,{includeIndex:true});
        if(!connected())return;
        if(!scope){modal.close();return;}
        index.clear();for(const asset of scope.index?.assets??[])index.set(asset.fileId,asset);
        busy=false;uploadButton.disabled=picker.disabled=search.disabled=false;
        await load([]);
        if(connected()&&status.textContent&&!selected.size)retry.hidden=false;
      }catch(error){if(connected()){status.textContent=error.message;retry.hidden=false;}}
      finally{busy=false;}
    }
    void initialize();
  });
}

async function openCharacterWardrobe(item,host,editorMode,onSave){
  const view=el('div',null,{className:'character-wardrobe'});
  host.replaceChildren(view);
  const client=drive,access=dataAccess,editable=editorMode!=='read';
  const visible=()=>view.isConnected&&client===drive&&client&&!client.inactive;
  const load=async()=>{
    if(!client||client.inactive){
      view.replaceChildren(wardrobeLayout(el('div',null,{className:'wardrobe-outfits'}),
        el('p','請確認 Google Drive 連線以載入衣櫃。'),[connectionButton()]));
      return;
    }
    try{
      const rows=await loadRevisionDetails(current(item.id)),row=rows[0];
      if(!row||row.item.deleted)throw new Error('找不到目前角色卡版本');
      const displayedItem=draft?.item.id===item.id?draft.item:row.item;
      const character=characterDataForItem(displayedItem),wardrobe=character.wardrobe??{};
      const outfits=(wardrobe.outfits??[]).map(outfit=>({...outfit,assetIds:Array.isArray(outfit.assetIds)?outfit.assetIds:[]}));
      let selectedId=editable?wardrobe.selectedOutfitId:host.dataset.selectedOutfit??wardrobe.selectedOutfitId;
      if(!outfits.some(outfit=>outfit.id===selectedId))selectedId=outfits[0]?.id??null;
      const assets=new Map((displayedItem.assets??[]).map(file=>[file.id,file]));
      const save=async(nextOutfits=outfits,nextSelected=selectedId,added=[])=>{
        if(!editable)throw new Error('目前為檢視模式');
        await flush();
        const fresh=await loadRevisionDetails(current(item.id));
        if(!visible()||fresh.length!==1||fresh[0].item.deleted)throw new Error('請先確認角色卡版本');
        const source=fresh[0].item,data=characterDataForItem(source);
        if(JSON.stringify(data.wardrobe?.outfits??[])!==JSON.stringify(wardrobe.outfits??[]))
          throw new Error('套裝內容已變更，請重新開啟衣櫃');
        const nextAssets=[...new Map([...(source.assets??[]),...added].map(file=>[file.id,file])).values()];
        const nextData={...data,wardrobe:{...data.wardrobe,outfits:nextOutfits,selectedOutfitId:nextSelected}};
        edit(withCharacterData({...source,assets:nextAssets},nextData),[fresh[0].id],onSave);
        await flush();
        await load();
      };
      const outfitList=el('div',null,{className:'wardrobe-outfits',ariaLabel:'套裝'});
      const gallery=el('div',null,{className:'wardrobe-gallery'});
      const selected=outfits.find(outfit=>outfit.id===selectedId);
      for(const [index,outfit] of outfits.entries()){
        const card=el('div',null,{className:'wardrobe-outfit'});
        const choose=button(outfit.name||'未命名套裝',()=>{
          if(outfit.id===selectedId)return;
          if(editable){
            const rows=current(item.id);
            if(rows.length!==1||rows[0].id!==row.id||draft&&draft.item.id!==item.id)
              throw new Error('角色卡已更新，請重新開啟衣櫃');
            const source=draft?.item??displayedItem;
            const data=characterDataForItem(source);
            if(!data.wardrobe?.outfits?.some(entry=>entry.id===outfit.id))return;
            edit(withCharacterData(source,{...data,wardrobe:{...data.wardrobe,selectedOutfitId:outfit.id}}),
              draft?.parents??[row.id],onSave);
          }else host.dataset.selectedOutfit=outfit.id;
          return load();
        });
        const cover=assets.get(outfit.coverAssetId)||assets.get(outfit.assetIds[0]);
        if(cover){
          const image=el('img',null,{alt:'',loading:'lazy'});
          choose.prepend(image);
          characterPhotoPreview(image,cover,item);
        }
        choose.setAttribute('aria-pressed',String(outfit.id===selectedId));card.append(choose);
        if(editable){
          const {menu,actions}=actionMenu((outfit.name||'套裝')+'的更多操作',
            {compact:true,className:'wardrobe-outfit-actions'});
          actions.append(actionItem('重新命名','rename',async()=>{
            const name=prompt('套裝名稱',outfit.name)?.trim();if(!name||name===outfit.name)return;
            if(outfits.some(value=>value.id!==outfit.id&&value.name?.toLocaleLowerCase('zh-TW')===name.toLocaleLowerCase('zh-TW')))
              throw new Error('此套裝名稱已存在');
            await save(outfits.map(value=>value.id===outfit.id?{...value,name}:value));
          }));
          if(index>0)actions.append(actionItem('上移','up',async()=>{
            const next=[...outfits];[next[index-1],next[index]]=[next[index],next[index-1]];await save(next);
          }));
          if(index<outfits.length-1)actions.append(actionItem('下移','down',async()=>{
            const next=[...outfits];[next[index],next[index+1]]=[next[index+1],next[index]];await save(next);
          }));
          actions.append(actionItem('移除套裝','delete',async()=>{
            if(!confirm('移除此角色卡中的套裝及其圖片引用？Google Drive 原圖會保留。'))return;
            const next=outfits.filter(value=>value.id!==outfit.id);
            await save(next,selectedId===outfit.id?next[0]?.id??null:selectedId);
          },{danger:true}));
          card.append(menu);
        }
        outfitList.append(card);
      }
      if(!outfits.length)outfitList.append(el('p','尚未建立套裝'));
      const images=(selected?.assetIds??[]).map(id=>assets.get(id)).filter(Boolean);
      for(const file of images){
        const card=el('div',null,{className:'wardrobe-image'}),image=el('img',null,{alt:file.name,loading:'lazy'});
        card.append(image,el('p',file.name),button('檢視原圖',()=>preview(file,item)));
        characterPhotoPreview(image,file,item,false,editable);
        if(editable)card.append(button('設為封面',()=>save(outfits.map(value=>value.id===selected.id?{...value,coverAssetId:file.id}:value))),
          button('移除這套裝的引用',()=>save(outfits.map(value=>value.id===selected.id?
            {...value,assetIds:value.assetIds.filter(id=>id!==file.id)}:value))));
        gallery.append(card);
      }
      if(selected&&!images.length)gallery.append(el('p','此套裝尚無圖片'));
      if(selected&&editable){
        const label=el('label','套裝備註'),notes=el('textarea');
        notes.value=selected.notes??'';
        notes.onchange=()=>void save(outfits.map(value=>value.id===selected.id?{...value,notes:notes.value}:value)).catch(handleDriveError);
        label.append(notes);
        gallery.prepend(label);
      }else if(selected?.notes)gallery.prepend(el('p',selected.notes));
      const controls=[];
      if(editable){
        controls.push(button(outfits.length?'新增套裝':'建立第一套套裝',async()=>{
          const name=prompt('輸入套裝名稱','新套裝')?.trim();if(!name)return;
          if(outfits.some(value=>value.name?.toLocaleLowerCase('zh-TW')===name.toLocaleLowerCase('zh-TW')))
            throw new Error('此套裝名稱已存在');
          const created={id:crypto.randomUUID(),name,assetIds:[],coverAssetId:null,notes:''};
          await save([...outfits,created],created.id);
        },true));
        if(selected){
          controls.push(button('從 FICTIO 素材集選取',async()=>{
            const added=await selectLibraryImages(access);
            if(!added.length||!visible())return;
            const ids=[...new Set([...selected.assetIds,...added.map(file=>file.id)])];
            await save(outfits.map(value=>value.id===selected.id?{...value,assetIds:ids}:value),selected.id,added);
          }));
          const upload=el('input',null,{type:'file',accept:'image/*',multiple:true});
          const uploadLabel=el('label','從裝置上傳圖片');uploadLabel.append(upload);controls.push(uploadLabel);
          upload.onchange=()=>void (async()=>{
            try{
              const scope=await openSharedImageLibrary(access);if(!scope)return;
              const result=await access.uploadImageLibraryImages([...upload.files],scope);
              if(result.state!=='ready')throw new Error('FICTIO 素材集尚未就緒');
              const added=result.files.map(file=>({...file,libraryAssetId:file.assetId,libraryScope:scope}));
              const ids=[...new Set([...selected.assetIds,...added.map(file=>file.id)])];
              await save(outfits.map(value=>value.id===selected.id?{...value,assetIds:ids}:value),selected.id,added);
            }catch(error){say(error.message);}finally{upload.value='';}
          })();
        }
      }
      view.replaceChildren(wardrobeLayout(outfitList,gallery,controls));
    }catch(error){
      view.replaceChildren(wardrobeLayout(el('div',null,{className:'wardrobe-outfits'}),
        el('p',error.message,{role:'alert'}),[button('重試載入衣櫃',load)]));
    }
  };
  await load();
}
function novelReader(item,settings){
  const article=el('article',null,{className:'novel-reading'});
  const style=novelReaderStyle(settings),indent=style.textIndent;delete style.textIndent;Object.assign(article.style,style);
  article.style.whiteSpace='pre-wrap';
  for(const paragraph of parseNovelBody(item.body??'')){
    const block=el(paragraph.type==='paragraph'?'p':paragraph.type,null);
    if(paragraph.type==='paragraph')block.style.textIndent=indent;
    for(const segment of paragraph.segments){
      if(segment.type==='text')block.append(document.createTextNode(segment.text));
      else{const mark=el(segment.type);mark.textContent=segment.text;block.append(mark);}
    }
    article.append(block);
  }
  if(settings.showWordCount)article.append(el('small',wordCount(item.body??'')+' 字'));
  return article;
}
function novelBodyEditor(label,value,change){
  const section=el('section',null,{className:'novel-body-editor'});
  section.append(el('h3',label));
  const textarea=el('textarea',null,{value,ariaLabel:label});
  const toolbar=group();
  const insert=(before,after='')=>{
    const start=textarea.selectionStart,end=textarea.selectionEnd,selection=textarea.value.slice(start,end);
    textarea.setRangeText(before+selection+after,start,end,'end');
    const innerStart=start+before.length;
    textarea.setSelectionRange(innerStart,innerStart+selection.length);
    change(textarea.value);textarea.focus();
  };
  for(const [name,before,after] of [['粗體','**','**'],['斜體','*','*']])toolbar.append(button(name,()=>insert(before,after)));
  for(const level of [1,2])toolbar.append(button('標題 '+level,()=>{
    const start=textarea.selectionStart;
    const lineStart=start===0?0:textarea.value.lastIndexOf('\n',start-1)+1;
    const nextLine=textarea.value.indexOf('\n',start);
    const lineEnd=nextLine<0?textarea.value.length:nextLine;
    const line=textarea.value.slice(lineStart,lineEnd).replace(/^#{1,2}\s*/,'');
    textarea.setRangeText('#'.repeat(level)+' '+line,lineStart,lineEnd,'select');
    change(textarea.value);textarea.focus();
  }));
  textarea.oninput=()=>change(textarea.value);
  section.append(toolbar,textarea);
  return section;
}

function accountLogin() {
  const form=el('form');
  const email=el('input',null,{type:'email',required:true,autocomplete:'username',ariaLabel:'電子郵件'});
  const password=el('input',null,{type:'password',required:true,autocomplete:'current-password',ariaLabel:'密碼'});
  const submit=el('button','以電子郵件登入',{type:'submit'});
  form.append(email,password,submit);
  form.onsubmit=async event=>{
    event.preventDefault();
    submit.disabled=true;
    try {
      await changeAccount(await account.signInWithPassword(email.value.trim(),password.value));
    } catch(error) {
      say(error.message);
    } finally {
      password.value='';
      submit.disabled=false;
    }
  };
  const login=group(button('使用 Google 登入',()=>account.signIn(),true),form);
  const legal=el('nav',null,{className:'account-info-links','aria-label':'登入相關資訊'});
  for(const [href,label] of publicInfoLinks.slice(1,3))legal.append(el('a',label,{href}));
  login.append(legal);
  return login;
}

async function shareStatus(id) {
  const owner = user?.id;
  if (!owner) throw new Error('請先登入 ORDO');
  const state = await account.share('status',id,{expectedOwner:owner});
  if (user?.id !== owner) throw new Error('ORDO 帳號已變更');
  return state;
}

async function writeShare(operation,row,state,{allowCreate=false}={}) {
  const id=row.item.id,owner=user?.id,client=drive,access=dataAccess;
  let imageSetRootFolderId;
  if(operation==='publish'||operation==='update'){
    if(!access)throw new Error('請先連結 Google Drive');
    const scope=await openSharedImageLibrary(access);
    if(!scope)return;
    if(owner!==user?.id||client!==drive||access!==dataAccess)throw new Error('帳號已切換，請重新操作');
    imageSetRootFolderId=scope.rootFolderId;
  }
  const details={expectedOwner:owner,generation:state.generation,cardFile:row.storageFileId,
    revision:row.id,allowCreate,imageSetRootFolderId,ownerId:owner};
  return client?access.sharePublication(account.share,operation,id,details):account.share(operation,id,details);
}

async function publicationPanel(host,id) {
  if(!user)return;
  const progress=el('p','正在讀取分享狀態…',{role:'status'});
  host.append(progress);
  try {
    const state=await shareStatus(id);
    if(!host.isConnected||!host.open)return;
    const row=()=>current(id)[0];
    progress.textContent=state.published?'角色卡已公開':'角色卡為私人';
    const controls=group();controls.classList.add('interface-dialog-footer');
    host.append(controls);
    if (state.published) controls.append(el('a','開啟公開角色卡',{href:'#share/'+id,target:'_blank',rel:'noopener'}));
    controls.append(button(state.published?'同步公開內容':'公開角色卡',async()=>{
      await flushRemote();
      await refresh();
      if (current(id).length!==1) throw new Error('請先處理角色卡版本衝突');
      await loadRevisionDetails(current(id));
      if (!confirm('公開整張角色卡？角色卡內容與卡面引用圖片會公開；FICTIO 會建立獨立發布副本，不會公開素材集或原始圖片。')) return;
      await writeShare(state.published?'update':'publish',row(),await shareStatus(id),{allowCreate:true});
      host.close();render();
    },true));
    if (state.published) controls.append(actionItem('取消公開','share',async()=>{
      if (!confirm('關閉公開網址並撤回 FICTIO 建立的素材分享權限？您在 Google Drive 自行建立的共用會保留。')) return;
      const result=await writeShare('revoke',row(),await shareStatus(id));
      say(result.cleanupPending?'公開網址已關閉，部分圖片權限仍待處理':
        result.retainedImages?'公開網址已關閉。Drive 既有共用權限仍可能讓圖片或資料夾被讀取。':'已取消公開');
      host.close();render();
    },{danger:true}));
    if (state.cleanupPending) controls.append(button('重試清理圖片權限',async()=>{
      const result=await writeShare('cleanup',row(),await shareStatus(id));
      say(result.cleanupPending?'部分圖片權限仍待處理，請確認原 Drive 帳號及分享設定':'圖片權限已清理');
      render();
    }));
  } catch(error) {
    if(host.isConnected){progress.classList.add('interface-error');progress.textContent=error.message;}
  }
}

let activeResourceDraft;

function openResourceDraft(resource, owner, reload) {
 const draft=resource.draft;
 const field=resource.category==='world'?'world_data':'character_data';
 const key='fictio:resource-draft:'+owner+':'+resource.id;
 let savedLocally;
 try{savedLocally=JSON.parse(sessionStorage.getItem(key));}catch{}
 let manifest=draft.manifest;
 if(savedLocally?.revision===draft.revision&&savedLocally.manifest?.category===resource.category)
  manifest=savedLocally.manifest;
 // Keep a stale local revision available for export, without sending it against a newer server revision.
 const stale=Boolean(savedLocally&&savedLocally.revision!==draft.revision);
 const editorItem={...createItem('template'),id:resource.id,title:manifest.title,
  templateCategory:resource.category,character_data:manifest.payload[field]??manifest.payload};
 const structure=characterDataForItem(editorItem);
 const modal=dialog('編輯未發布草稿');
 modal.classList.add('resource-draft-editor');
 const status=el('p','正在編輯未發布草稿',{role:'status'});
 const retry=button('重試儲存',()=>autosave.flush());
 retry.hidden=true;
 const autosave=createResourceDraftAutosave(draft,{
  write:(revision, snapshot)=>account.resource('save_draft',{
   resource_id:resource.id,base_version_id:draft.base_version_id,expected_revision:revision,manifest:snapshot,
  },{expectedOwner:owner}),
  change:(phase, snapshot)=>{
   const messages={dirty:'有尚未儲存的修改',saving:'正在儲存草稿…',saved:'草稿已儲存',failed:'草稿尚未儲存'};
   status.textContent=messages[phase];
   retry.hidden=phase!=='failed';
   try {
    if(phase==='saved')sessionStorage.removeItem(key);
    else sessionStorage.setItem(key,JSON.stringify(snapshot));
   } catch{}
  },
  failure:error=>{status.textContent='草稿尚未儲存。'+error.message;},
 });
 activeResourceDraft=autosave;
 const close=async()=>{
  try{await autosave.flush();modal.close();}
  catch(error){status.textContent='草稿尚未儲存。'+error.message;}
 };
 modal.querySelector('button').onclick=close;
 modal.addEventListener('cancel',event=>{event.preventDefault();void close();});
 modal.addEventListener('close',()=>{
  if(activeResourceDraft===autosave)activeResourceDraft=undefined;
  if(user?.id===owner)void reload();
 },{once:true});
 const update=changes=>{
  manifest={...manifest,...changes};
  autosave.update(manifest);
 };
 const title=input('投稿名稱',manifest.title,title=>update({title}));
 title.querySelector('input').maxLength=120;
 const summary=input('投稿簡介',manifest.summary,summary=>update({summary}),'textarea');
 summary.querySelector('textarea').maxLength=1000;
 const updateStructure=data=>update({payload:{[field]:snapshotCharacterTemplate(data)}});
 const content=renderCharacterEditor(editorItem,structure,{icon,mode:'layout',onChange:updateStructure,onSave:async data=>{
  updateStructure(data);
  await autosave.flush();
 }});
 modal.append(status,retry);
 if(stale){
  status.textContent='此裝置有未儲存的舊草稿，請先下載或捨棄，再編輯雲端版本。';
  modal.append(button('下載此裝置的草稿',()=>download(resource.id+'-draft.json',savedLocally.manifest)),
   button('捨棄此裝置的舊草稿',()=>{
    if(!confirm('捨棄此裝置尚未儲存的修改？'))return;
    try{sessionStorage.removeItem(key);}catch{}
    modal.close();openResourceDraft(resource,owner,reload);
   }));
  return;
 }
 modal.append(title,summary,content,button('儲存並關閉',close,true));
 if(savedLocally?.revision===draft.revision)autosave.update(manifest);
}

let resourceCategory='character',resourceFilter='all',resourceQuery='';
// DOM adapter for NEXUS TemplateStructurePreview.
function resourceStructure(data){
  const sections=items=>{
    const list=el('ul',null);
    for(const item of items??[]){
      const row=el('li',null);
      row.append(el('span',item.title+' '),el('small',item.type));
      if(item.contents?.length)row.append(sections(item.contents));
      const columns=item.columns??item.tableColumns;
      if(columns?.length){const names=el('ul',null);
        for(const column of columns)names.append(el('li',column.label+' · '+column.type));
        row.append(names);
      }
      list.append(row);
    }
    return list;
  };
  return group(sections(data.sections),...(data.tabs??[]).map(tab=>panel(el('h3',tab.title),sections(tab.sections))));
}

function showResourceStructure(title,payload,category){
  const data=category==='world'?payload?.world_data:payload?.character_data;
  if(!data||!Array.isArray(data.sections))throw new Error('此版本缺少可預覽的模板結構');
  const modal=dialog(title);
  modal.append(resourceStructure(data));
}

function resourceLibrary(){
 const resourceId=location.hash.split('/')[1];
 const resourceOwner=user?.id;
 let offset=0,requestNumber=0,administrator=false;
 const host=el('div',null,{className:'resource-library-content'});
 const category=el('select',null,{ariaLabel:'資源類別'});
 category.append(el('option','角色卡模板',{value:'character'}),el('option','世界觀模板',{value:'world'}));category.value=resourceCategory;
 const filter=el('select',null,{ariaLabel:'投稿篩選'});
 filter.append(el('option','全部',{value:'all'}),el('option','官方',{value:'official'}),el('option','投稿',{value:'submissions'}));filter.value=resourceFilter;
 const search=el('input',null,{type:'search',placeholder:'搜尋名稱、說明或作者',value:resourceQuery,ariaLabel:'搜尋資源',maxLength:120});
 const list=el('div',null,{className:'stack list'});
 const own=el('div',null,{className:'stack list'});
 const navigation=group();
 const moreMenu=actionMenu('更多操作',{compact:true,className:'resource-library-more'});
 const more=moreMenu.menu,managementActions=moreMenu.actions;
 host.append(...(resourceId?[el('a','返回公開資源清單',{href:'#template'})]:[]),list,navigation,own);
 const myButton=actionItem(resourceOwner?'管理我的投稿':'登入後管理投稿','documents',async()=>{
  if(!user){app.append(panel(el('h2','登入 ORDO'),accountLogin()));return;}
  await loadOwn();
 });
 managementActions.append(myButton);
 category.onchange=()=>{resourceCategory=category.value;offset=0;void loadResources();};
 filter.onchange=()=>{resourceFilter=filter.value;offset=0;void loadResources();};
 search.oninput=()=>{resourceQuery=search.value;};
 search.onkeydown=event=>{if(event.key==='Enter'){offset=0;void loadResources();}};
 if(resourceOwner)managementActions.append(actionItem('我的檢舉紀錄','flag',()=>{
  const modal=dialog('我的檢舉紀錄');
  const entries=el('div');
  modal.append(entries);
  const reasons={copyright:'著作權',safety:'安全',spam:'垃圾內容',other:'其他'};
  const statuses={open:'待處理',resolved:'已處理',dismissed:'未採納'};
  const load=async(offset=0)=>{
   entries.replaceChildren(el('p','正在讀取檢舉紀錄…',{role:'status'}));
   try{
    const result=await account.resource('my_reports',{offset},{expectedOwner:resourceOwner});
    if(!modal.open||user?.id!==resourceOwner)return;
    const content=result.entries.map(report=>{
     const heading=el('h3',report.resource?.title??'投稿已無法查看');
     if(report.resource?.status==='published'){
      const link=el('a',report.resource.title,{href:'#template/'+report.resource_id});
      link.addEventListener('click',()=>modal.close());
      heading.replaceChildren(link);
     }
     return panel(heading,el('p',(reasons[report.reason]??report.reason)+'・'+(statuses[report.state]??report.state)),
      el('p','送出於 '+new Date(report.created_at).toLocaleString('zh-TW')),
      ...(report.details?[el('p',report.details)]:[]),
      ...(report.resolved_at?[el('p','處理於 '+new Date(report.resolved_at).toLocaleString('zh-TW'))]:[]));
    });
    entries.replaceChildren(...(content.length?content:[el('p','目前沒有檢舉紀錄')]),
     ...(offset?[button('上一頁',()=>load(offset-24))]:[]),
     ...(result.hasMore&&offset<9976?[button('下一頁',()=>load(offset+24))]:[]));
   }catch(error){
    if(modal.open)entries.replaceChildren(el('p',error.message,{role:'alert'}),button('重試',()=>load(offset)));
   }
  };
  void load();
 }));
 if(resourceOwner)void account.resource('admin_status',{}, {expectedOwner:resourceOwner}).then(result=>{
  if(!host.isConnected||!result?.admin)return;
  administrator=true;
  managementActions.append(button('管理檢舉',async()=>{
   const reports=await account.resource('admin_reports',{}, {expectedOwner:resourceOwner});
   const modal=dialog('待處理的檢舉');
   const reasons={copyright:'著作權',safety:'安全',spam:'垃圾內容',other:'其他'};
   if(!reports.length)modal.append(el('p','目前沒有待處理的檢舉'));
   for(const report of reports){
    const entry=panel(el('a',report.title,{href:'#template/'+report.resource_id}),el('p',reasons[report.reason]??report.reason));
    entry.querySelector('a').addEventListener('click',()=>modal.close());
    if(report.details)entry.append(el('p',report.details));
    for(const [label,dismiss] of [['標記已處理',false],['駁回',true]])entry.append(button(label,async()=>{
     await account.resource('admin_resolve_report',{report_id:report.id,dismiss},{expectedOwner:resourceOwner});
     entry.remove();
    }));
    entry.append(button('下架投稿',async()=>{
     if(!confirm('下架此投稿並結束相關檢舉？'))return;
     await account.resource('admin_takedown',{resource_id:report.resource_id},{expectedOwner:resourceOwner});
     modal.close();await loadResources();
    }));
    modal.append(entry);
   }
  }));
  void loadResources();
 }).catch(()=>{});
 async function loadResources(){
  const request=++requestNumber;
  const scope=store;
  const params=resourceId?{id:resourceId}:{category:resourceCategory,filter:resourceFilter,q:resourceQuery,offset};
  const cachePart=!resourceId&&!params.offset&&!params.q&&params.filter==='all'?'resources-'+params.category:null;
  list.replaceChildren(createOverviewStatus('loading','載入資源…'));navigation.replaceChildren();
  const present=rows=>{
   if(!list.isConnected||request!==requestNumber||scope!==store)return;
   navigation.replaceChildren();
   if(!resourceId&&offset>0)navigation.append(button('上一頁',()=>{offset=Math.max(0,offset-24);return loadResources();}));
   if(!resourceId&&rows.length===24&&offset<9976)navigation.append(button('下一頁',()=>{offset+=24;return loadResources();}));
   list.replaceChildren(...(rows.length?rows.map(row=>{
    const title=el('h3');
    title.append(el('a',row.title+(row.official?'・官方':''),{href:'#template/'+row.id}));
    const card=panel(title,
      el('p',(row.category==='character'?'角色卡':'世界觀')+'・作者 '+row.author_name+'・v'+row.version_number+'・下載 '+row.download_count+' 次'),
      el('p',row.summary||'沒有補充說明'),el('p','包含 '+row.structure_preview.sections+' 個區塊、'+row.structure_preview.tabs+' 個分頁'));
    card.append(button('預覽模板結構',async()=>{
      const preview=await account.resourcePreview(row.id);
      if(list.isConnected)showResourceStructure(preview.title+' · v'+preview.version_number,preview.payload,preview.category);
    }));
    if(row.source_resource_id)card.append(group(el('span','改編來源'),el('a',row.source_author_name||'原始投稿',{href:'#template/'+row.source_resource_id})));
    if(administrator)card.append(button(row.official?'取消官方標記':'標示為官方',async()=>{
     await account.resource('admin_official',{resource_id:row.id,official:!row.official},{expectedOwner:resourceOwner});
     await loadResources();
    }));
    const matches=items('template').filter(item=>item.templateSourceId===row.id);
    const matching=matches.find(item=>!item.deleted);
    if(!matching&&matches.some(item=>item.deleted)){
      card.append(el('p','這份私人模板已移至垃圾桶。'),el('a','前往垃圾桶還原',{href:'#trash'}));
    }
    if(matching&&matching.templateSourceVersionId!==row.latest_version_id){
      card.append(button('手動更新私人模板至 v'+row.version_number,async()=>{
       if(!drive)throw new Error('請先連結 Google Drive');
       if(!resourceOwner)throw new Error('請先登入 ORDO 帳號');
       if(!confirm('以最新發布版本取代這份私人模板？既有角色卡不會變更。'))return;
       await flush();
       const result=await account.resource('download',{resource_id:row.id,request_id:crypto.randomUUID()},{expectedOwner:user?.id});
       if(!list.isConnected)return;
       const [local]=await loadRevisionDetails(current(matching.id));
       if(!local||local.item.deleted)throw new Error('找不到私人模板');
       const data=row.category==='world'?result.payload.world_data:result.payload.character_data;
       if(!data)throw new Error('此資源的資料格式與模板種類不符');
       edit({...local.item,character_data:structuredClone(data),templateSourceSnapshot:structuredClone(data),templateSourceVersionId:result.version_id,templateSourceVersionNumber:result.version_number,templateCategory:row.category},[local.id]);
       await flush();say('私人模板已手動更新；已建立的角色卡或世界觀不會變更');render();
      }));
    }else if(!matches.length){
     card.append(button(drive?'下載為私人模板':'連結 Drive 後下載',async()=>{
      if(!user)throw new Error('請先登入 ORDO 帳號');
      if(!drive){await reconnect();return;}
      await flush();
      const client=drive,owner=user?.id;
      await refresh();
      if(client!==drive||owner!==user?.id||!list.isConnected)return;
      const existing=items('template').find(item=>item.templateSourceId===row.id);
      if(existing){
        if(existing.deleted)throw new Error('私人模板已在垃圾桶，請從垃圾桶還原');
        selected=existing.id;location.hash='templates';return;
      }
      const key=draftKey()+':resource-download:'+row.id;
      const receipt=reserveResourceDownload(sessionStorage,key);
      const result=await account.resource('download',{resource_id:row.id,request_id:receipt.requestId},{expectedOwner:owner});
      if(client!==drive||owner!==user?.id||!list.isConnected)return;
      const sourceData=row.category==='world'?result.payload.world_data:result.payload.character_data;
      if(!sourceData)throw new Error('資源缺少相符的模板結構');
      const item=createItem('template');
      item.id=receipt.itemId;
      item.title=row.title;item.templateCategory=row.category;
      item.templateSourceId=row.id;item.templateSourceVersionId=result.version_id;item.templateSourceVersionNumber=result.version_number;
      item.character_data=structuredClone(sourceData);item.templateSourceSnapshot=structuredClone(sourceData);
      edit(item,[]);await flush();
      try{sessionStorage.removeItem(key);}catch{}
      selected=item.id;location.hash='templates';say('已建立獨立私人模板副本');
     },true));
    }
    if(user)card.append(button('檢舉投稿',async()=>{
     const modal=dialog('檢舉投稿');
     const reason=el('select',null,{ariaLabel:'檢舉原因'});
     for(const [value,label] of [['copyright','著作權'],['safety','安全'],['spam','垃圾內容'],['other','其他']])
      reason.append(el('option',label,{value}));
     const details=el('textarea',null,{ariaLabel:'補充說明',maxLength:2000});
     modal.append(reason,details,button('送出檢舉',async()=>{
      await account.resource('report',{resource_id:row.id,reason:reason.value,details:details.value},{expectedOwner:resourceOwner});
      modal.close();say('檢舉已送出');
     },true));
    }));
    return card;
   }):[createOverviewStatus('empty','目前沒有符合條件的創作資源',{icon,detail:'試著調整搜尋條件'})]));
  };
  const remote=account.resourceList(params).then(rows=>({rows}),error=>({error}));
  const cached=cachePart&&await scope?.read(cachePart);
  if(Array.isArray(cached))present(cached);
  const {rows,error}=await remote;
  if(request!==requestNumber||scope!==store||!list.isConnected)return;
  if(error){
   if(!Array.isArray(cached))list.replaceChildren(createOverviewStatus('error',error.message,{action:button('重試',loadResources)}));
   else list.append(createOverviewStatus('error','資源清單暫時無法更新',{action:button('重新整理資源',loadResources)}));
   return;
  }
  present(rows);
  if(cachePart)void scope?.cache(cachePart,rows);
 }
 async function loadOwn(){
  own.replaceChildren(el('p','載入投稿…'));
  try{
   const ownResources=await account.resource('my_resources',{}, {expectedOwner:resourceOwner});
   if(!own.isConnected)return;
   own.replaceChildren(el('h3','我的投稿'),...(ownResources.length?ownResources.map(resource=>{
    const card=panel(el('h3',resource.title+'・v'+(resource.version_number??0)),
      el('p',(resource.category==='character'?'角色卡':'世界觀')+'・'+resource.status+'・下載 '+resource.download_count+' 次'),
      el('p',resource.summary||'沒有補充說明'));
    if(resource.status!=='takedown'){
     const local=items('template').find(item=>!item.deleted&&item.templateSourceId===resource.id);
     card.append(button(resource.remix_allowed?'停用公開改編':'允許公開改編',async()=>{
      await account.resource('set_remix',{resource_id:resource.id,allowed:!resource.remix_allowed},{expectedOwner:resourceOwner});
      await loadOwn();void loadResources();
     }));
     card.append(button('建立版本草稿',async()=>{
      const versions=await account.resource('history',{resource_id:resource.id},{expectedOwner:resourceOwner});
      const modal=dialog('建立版本草稿');
      const base=el('select',null,{ariaLabel:'草稿來源'});
      if(local)base.append(el('option','目前的私人模板',{value:'local'}));
      for(const version of versions)base.append(el('option','已發布的 v'+version.version_number,{value:version.id}));
      const title=el('input',null,{ariaLabel:'投稿名稱',value:resource.title,maxLength:120});
      const summary=el('textarea',null,{ariaLabel:'投稿簡介',value:resource.summary,maxLength:1000});
      modal.append(base,button('預覽所選模板結構',async()=>{
       if(base.value==='local'&&local){
        const [localRow]=await loadRevisionDetails(current(local.id));
        const item=localRow?.item;
        if(!item||item.deleted)throw new Error('找不到私人模板');
        const data=snapshotCharacterTemplate(characterDataForItem(item));
        showResourceStructure('私人模板結構',resource.category==='world'?{world_data:data}:{character_data:data},resource.category);
        return;
       }
       const version=versions.find(row=>row.id===base.value);
       if(version)showResourceStructure('預覽 v'+version.version_number,version.payload,resource.category);
      }),title,summary,button(resource.draft?'取代草稿':'建立草稿',async()=>{
       if(resource.draft&&!confirm('取代現有的未發布草稿？'))return;
       const version=versions.find(row=>row.id===base.value);
       let payload=version?.payload;
       if(base.value==='local'&&local){
        await flush();
        const [localRow]=await loadRevisionDetails(current(local.id));
        const item=localRow?.item;
        if(!item||item.deleted)throw new Error('找不到私人模板');
        const content=snapshotCharacterTemplate(characterDataForItem(item));
        payload=resource.category==='world'?{world_data:content}:{character_data:content};
       }
       if(!payload||!title.value.trim())throw new Error('請選擇有效版本並填寫投稿名稱');
       const manifest={category:resource.category,title:title.value.trim(),summary:summary.value,remix_allowed:resource.remix_allowed,payload};
       await account.resource('save_draft',{resource_id:resource.id,base_version_id:version?.id??resource.latest_version_id,manifest,
        ...(resource.draft?{expected_revision:resource.draft.revision}:{})},{expectedOwner:resourceOwner});
       modal.close();await loadOwn();say('草稿已儲存，公開版本維持原狀');
      },true));
     }));
     if(resource.draft)card.append(el('p','未發布草稿・'+resource.draft.manifest.title),
      button('編輯草稿',()=>openResourceDraft(resource,resourceOwner,loadOwn)),
      button('發布新版',async()=>{
       if(!confirm('發布此草稿為新版？'))return;
       await account.resource('publish_draft',{resource_id:resource.id,expected_revision:resource.draft.revision},{expectedOwner:resourceOwner});
       say('新版已發布');await loadOwn();void loadResources();
      },true),
      button('捨棄草稿',async()=>{
       if(!confirm('捨棄目前未發布草稿？'))return;
       await account.resource('discard_draft',{resource_id:resource.id,expected_revision:resource.draft.revision},{expectedOwner:resourceOwner});
       say('草稿已捨棄');await loadOwn();
      }));
    }
    if(resource.status==='published')card.append(button('下架投稿',async()=>{
      if(!confirm('下架後投稿將不再出現在公開清單，之後仍可重新上架。'))return;
      await account.resource('withdraw',{resource_id:resource.id},{expectedOwner:user.id});await loadOwn();loadResources();
     }));
    else if(resource.status==='withdrawn')card.append(button('重新上架',async()=>{
      await account.resource('republish',{resource_id:resource.id},{expectedOwner:user.id});await loadOwn();loadResources();
     }));
    card.append(button('永久刪除投稿',async()=>{
     if(!confirm('永久刪除投稿及所有歷史版本？此動作無法復原。'))return;
     if(!confirm('再次確認：永久刪除此投稿及全部公開版本？'))return;
     await account.resource('delete',{resource_id:resource.id,confirmed:true},{expectedOwner:user.id});say('投稿與歷史版本已刪除');await loadOwn();loadResources();
    }));
    return card;
   }):[el('p','尚無投稿')]));
  }catch(error){own.replaceChildren(el('p',error.message));}
 }
 if(resourceId){
  host.classList.add('panel');
  app.append(host);
 }else{
  const toolbar=createOverviewToolbar({primary:[category,filter]});
  app.append(createOverviewPage('創作資源庫',{action:more,search:searchField(search,{icon}),toolbar,content:host,className:'resource-library-overview'}));
 }
 void loadResources();
}

function workCover(item){
  const cover=el('span',null,{className:'work-cover'});
  const indexedCover=current(item.id)[0]?.coverId;
  const asset=indexedCover?item.assets.find(file=>file.id===indexedCover):item.kind==='novel'?novelCoverAsset(item):
    item.assets.find(file=>file.id===workCoverId(item));
  const file=asset&&item.indexOnly&&user&&profile?.permissionId
    ? {...asset,libraryAssetId:asset.id,libraryScope:{ownerId:user.id,driveId:profile.permissionId}}
    : asset;
  if(file){
    const image=el('img',null,{alt:'',loading:'lazy'});
    cover.append(image);
    characterPhotoPreview(image,file,item);
  }else icon(cover,({character:'person',note:'note',presentation:'presentation',world:'world',novel:'novel',template:'folder'})[item.kind]??'documents');
  return cover;
}
function editor(k) {
  const browse=browserStates.get(k)??{query:'',scroll:0,view:'grid',sort:'updated',lastId:null};
  browserStates.set(k,browse);
  query=browse.query;
  const selectedItem=draft?.item.id===selected?draft?.item:current(selected)[0]?.item;
  const world=mapSetup?.id===selected?mapSetup
    :selectedItem?.kind==='world'?selectedItem
    :selectedItem?.kind==='map'?current(selectedItem.parent)[0]?.item:null;
  const worldMaps=world&&!world.deleted?items('map').filter(item=>item.parent===world.id&&!item.deleted):[];
  const active=k==='world'&&world&&!world.deleted
    ?worldMaps.find(map=>map.id===selected)??(world.project?world:worldMaps.find(map=>map.project||current(map.id)[0]?.hasProject)??worldMaps[0]??world)
    :selectedItem;
  const updateSearch=value=>{
    browse.query=query=value;
    browse.scroll=0;
    showItems();
  };
  const overviewSearch=el('input',null,{type:'search',ariaLabel:'搜尋'+(k==='template'?'私人模板':kinds[k]),placeholder:'搜尋'+(k==='template'?'私人模板':kinds[k]),value:query});
  overviewSearch.oninput=()=>updateSearch(overviewSearch.value);
  const search=searchField(overviewSearch,{icon});
  const newEntry = async (kind,parent = null,templateId) => {
    await flush();
    const item = createItem(kind,parent);
    item.title = '未命名'+kinds[kind];
    if(kind==='character'&&templateId) item.character_data=builtInCharacterData(templateId,item.id,item.title);
    if(kind==='note'&&templateId==='example'){item.title='數學筆記｜元件展示';item.character_data=withCharacterData(item,buildNoteExample(item.id)).character_data;}
    if(kind==='world'){mapSetup=item;selected=item.id;}
    else edit(item,[]);
    mode = 'edit';
    if(kind==='novel')showNovelRoute(item);
    else if(isCardWork(kind))showCharacterRoute(item.id,kind);
    else render();
  };
  const duplicateItem = async source => {
    await flush();
    const included=new Set([source.id]),childrenByParent=new Map();
    for(const item of items()){
      if(item.deleted||!item.parent)continue;
      if(!childrenByParent.has(item.parent))childrenByParent.set(item.parent,[]);
      childrenByParent.get(item.parent).push(item.id);
    }
    for(const id of included)for(const child of childrenByParent.get(id)??[])included.add(child);
    await loadRevisionDetails([...included].flatMap(current));
    const snapshot=items(),ids=new Map();
    const originals=new Map(snapshot.map(item=>[item.id,item]));
    const copies=cloneSubtree(snapshot,source.id,ids);
    const sources=new Map([...ids].map(([id,copyId])=>[copyId,originals.get(id)]));
    await saveCopiedWorks(copies.map(item=>revision(item,[])),sources);
    selected=copies[0].id;
    mode='edit';
    say('已建立獨立創作副本；圖片沿用共用素材集引用');
    if(copies[0].kind==='novel')showNovelRoute(copies[0]);
    else if(isCardWork(copies[0].kind))showCharacterRoute(copies[0].id,copies[0].kind);
    else render();
  };
  const rows = entries => entries.map(item=>{
    const open=button(null,async()=>{
      browse.lastId=item.id;
      workListOpen=false;
      if(isCardWork(item.kind)){await flush();showCharacterRoute(item.id,item.kind);return;}
      if(item.kind!=='novel'){
        await switchItem(item.id);return;
      }
      await flush();
      mode='read';
      showNovelRoute(item,{replace:active?.kind==='novel'});
    });
    if(isCardWork(k))open.setAttribute('aria-label',item.title);
    open.classList.add('work-list-link');
    if(browse.lastId===item.id)open.dataset.lastOpened='true';
    if(item.id===active?.id)open.setAttribute('aria-current','true');
    const {menu:more,actions}=actionMenu(item.title+'的更多操作',{compact:true,className:'work-list-more'});
    actions.append(actionItem('複製','copy',()=>duplicateItem(item)),
      actionItem('重新命名','rename',async()=>{
        const title=prompt('作品名稱',item.title)?.trim();
        if(!title||title===item.title)return;
        await flush();
        const heads=await loadRevisionDetails(current(item.id));
        if(heads.length!==1||heads[0].item.deleted)throw new Error('請先確認作品版本');
        const source=heads[0].item;
        const renamed=isCardWork(source.kind)
          ?withCharacterData({...source,title},{...characterDataForItem(source),basic:{...characterDataForItem(source).basic,name:title}})
          :{...source,title};
        const previous=selected;
        edit(renamed,[heads[0].id]);await flush();
        selected=previous;render();
      }),...(isCardWork(item.kind)?[actionItem('設定作品封面','image',()=>editCharacterCover(item.id))]:[]),
      actionItem('移至垃圾桶','delete',()=>moveWorkToTrash(item.id),{danger:true}));
    return createOverviewCard({open,cover:workCover(item),title:item.title,
      date:new Date(current(item.id)[0].savedAt).toLocaleDateString('zh-TW'),more});
  });
  const list=el('div',null,{className:'list work-browser-items'});
  list.dataset.view=browse.view;
  const viewChoice=segmentedControl('檢視方式',[['grid','網格','overview'],['list','清單','list']],browse.view,value=>{browse.view=value;list.dataset.view=value;},{icon});
  const sort=el('select',null,{className:'work-overview-sort',ariaLabel:'排列依據'});
  sort.append(el('option','最近編輯',{value:'updated'}),el('option','名稱',{value:'title'}));
  sort.value=browse.sort??'updated';
  sort.onchange=()=>{browse.sort=sort.value;showItems();};
  const category=el('select',null,{ariaLabel:'模板分類'});
  for(const [value,label] of [['','全部分類'],['character','角色卡'],['world','世界觀']])category.append(el('option',label,{value}));
  category.value=browse.category??'';
  category.onchange=()=>{browse.category=category.value;showItems();};
  const toolbar=createOverviewToolbar({primary:[sort,...(k==='template'?[category]:[])],view:viewChoice});
  let listRendered=false;
  function showItems() {
    listRendered=true;
    const matches=items(k).filter(item=>!item.deleted &&
      (k!=='template'||!browse.category||(item.templateCategory??'character')===browse.category) && item.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
    const factor=browse.sort==='title'?1:-1;
    matches.sort((a,b)=>factor*(browse.sort==='title' ? a.title.localeCompare(b.title,'zh-TW') :
      current(a.id)[0].savedAt.localeCompare(current(b.id)[0].savedAt)));
    const empty=createOverviewStatus('empty',query?'找不到符合搜尋的作品':'尚無'+kinds[k],
      !query&&k==='character'&&characterCreate?{action:button('建立第一張角色卡',characterCreate)}:{});
    list.replaceChildren(...(matches.length?rows(matches):[empty]));
  }
  const left=el('section',null,{className:'work-overview shared-overview'});
  const overviewHeadingNode=createOverviewHeading(k==='template'?'私人模板':kinds[k]);
  left.append(overviewHeadingNode,search,toolbar,list);
  let characterCreate;
  if (k==='template') {
    left.setAttribute('aria-label','私人模板清單');
  } else {
    const create=()=>{
      if(k==='note'){const modal=dialog('建立筆記');modal.append(button('建立空白筆記',async()=>{await newEntry('note');modal.close();},true),el('h3','範例展示'),el('p','以現有元件製作的數學筆記，建立後可自由編輯。不是模板，也不會影響其他筆記。'),button('建立範例筆記',async()=>{await newEntry('note',null,'example');modal.close();}));return;}
      if(k!=='character')return newEntry(k);
      const modal=dialog('建立角色卡');
      const description=el('p','從單一空白頁開始，自行加入所需內容。');
      const blank=button('建立空白角色卡',async()=>{
        await newEntry('character',null,'blank');
        modal.close();
      },true);
      const system=el('div',null,{className:'character-template-choices'});
      const privateList=el('div',null,{className:'character-template-choices'});
      const preview = el('div',null,{className:'character-template-preview','aria-live':'polite'});
      const choose=(title,read,create)=>button(title,async()=>{
        const data=await read();
        if(!modal.open)return;
        const pages=characterPages(data);
        const list=el('ul');
        for(const page of pages){
          const labels=characterHierarchy(page.id==='base'?data.sections:page.sections)
            .map(section=>section.title).filter(Boolean).slice(0,4);
          list.append(el('li',page.title+(labels.length?' · '+labels.join('、'):'')));
        }
        preview.replaceChildren(el('h3',title),list,button('使用此模板建立',async()=>{
          await create();modal.close();
        },true));
      });
      for(const [id,title] of characterTemplateOptions.filter(([id])=>id!=='blank')){
        system.append(choose(title,()=>builtInCharacterData(id,'preview',''),()=>newEntry('character',null,id)));
      }
      for(const template of items('template').filter(item=>!item.deleted&&item.templateCategory!=='world')){
        const read=async()=>{
          const [row]=await loadRevisionDetails(current(template.id));
          if(!row||row.item.deleted)throw new Error('找不到私人模板');
          return row.item;
        };
        privateList.append(choose(template.title,async()=>characterDataForItem(await read()),async()=>{
          await flush();
          const source=await read();
          if(!modal.open)return;
          const character=createItem('character');
          character.title='未命名角色卡';
          edit(instantiateBoundCharacter(character,source),[]);
          showCharacterRoute(character.id);
        }));
      }
      modal.append(description,blank,el('h3','系統模板'),system,
        el('h3','私人模板'),privateList.children.length?privateList:el('p','目前沒有私人角色卡模板。'),preview);
    };
    if(k==='character'){
      characterCreate=create;
      const add=icon(button('建立',create,true),'add');add.classList.add('work-overview-add');overviewHeadingNode.append(add);
    }else if(k!=='template'){
      const add=icon(button('建立',create,true),'add');add.classList.add('work-overview-add');overviewHeadingNode.append(add);
    }
    if(quickCreate===k){
      quickCreate=undefined;
      queueMicrotask(()=>void Promise.resolve().then(create).catch(error=>say(error.message)));
    }
  }
  const right=panel();
  const editing=Boolean(active&&!active.deleted&&(active.kind===k||
    (k==='novel'&&active.kind==='chapter')||(k==='world'&&world&&!world.deleted&&active.kind==='map')));
  const workspaceKey=editing?k+'/'+active.id:null;
  if(workspaceKey!==lastWorkspace){
    workListOpen=false;
    setNavigation(!editing&&!narrowNav.matches);
    lastWorkspace=workspaceKey;
  }
  const workspace = el('div',null,{className:'workspace'});
  if(isCardWork(k))workspace.classList.add(editing?'character-workspace-shell':'character-overview-shell');
  if(k==='novel'){
    workspace.classList.add('novel-workspace');
    if(editing)workspace.classList.add('novel-workspace-open');
  }
  workspace.dataset.editing=String(editing);
  const toggleWorkList=open=>{
    workListOpen=open;
    if(open&&!listRendered)showItems();
    left.hidden=!open;
    workspace.dataset.listOpen=String(open);
    sidebarButton.setAttribute('aria-expanded',String(open));
    if(open)closeWorkList.focus({preventScroll:true});
    else sidebarButton.focus({preventScroll:true});
  };
  const sidebarButton=button('切換作品',()=>toggleWorkList(left.hidden));
  const closeWorkList=button('收合作品清單',()=>toggleWorkList(false));
  if(editing&&k!=='world'&&!isCardWork(k)){
    closeWorkList.className='work-list-close';
    left.prepend(closeWorkList);
    left.addEventListener('keydown',event=>{
      if(event.key==='Escape'&&workListOpen){event.preventDefault();toggleWorkList(false);}
    });
  }
  sidebarButton.className='work-list-toggle';
  left.id='work-list';
  left.classList.add('work-list');
  right.classList.add('work-main');
  sidebarButton.setAttribute('aria-controls',left.id);
  const listOpen=!editing||!isCardWork(k)&&workListOpen===true;
  if(listOpen)showItems();
  const leave=async()=>{
    await mapWorkspace?.flush();
    await flush();
    selected=undefined;
    if(k==='novel')showNovelRoute(null,{replace:true});
    else if(isCardWork(k)){
      if(history.state?.characterOrigin)history.back();
      else location.hash=k;
    }else render();
  };
  const editorTemplate=document.createElement('template');
  editorTemplate.innerHTML=renderToStaticMarkup(createElement(SharedWorkspaceHeader,{title:active?.title??'',backLabel:'返回作品清單'}));
  const editorBar=editorTemplate.content.firstElementChild;
  const editorCenter=editorBar.querySelector('.shared-workspace-center');
  const editorTools=editorBar.querySelector('.shared-workspace-actions');
  editorTools.classList.add('work-editor-tools');
  if(editing&&k!=='world'){
    const back=button('返回作品清單',leave);
    back.classList.add('shared-workspace-back');
    back.textContent='';back.setAttribute('aria-label','返回作品清單');back.title='返回作品清單';icon(back,'closeSidebar');
    editorBar.querySelector('.shared-workspace-back')?.replaceWith(back);
    editorBar.querySelector('.shared-workspace-title').textContent=active?.title??'';
    right.prepend(editorBar);
    const size=new ResizeObserver(()=>{
      if(!editorBar.isConnected){size.disconnect();return;}
      right.style.setProperty('--work-editor-bottom',Math.ceil(editorBar.getBoundingClientRect().bottom)+'px');
    });
    size.observe(editorBar);
  }
  if(!editing){
    requestAnimationFrame(()=>{if(left.isConnected)window.scrollTo(0,browse.scroll);});
  }
  left.hidden=!listOpen;
  workspace.dataset.listOpen=String(listOpen);
  sidebarButton.setAttribute('aria-expanded',String(listOpen));
  if(editing)sidebarButton.setAttribute('aria-label','切換作品');
  workspace.append(...(editing&&isCardWork(k)?[right]:[left,right]));
  if(!editing){
    right.hidden=true;
    app.append(workspace);
    return;
  }
  const needed=selectedWorkRows(selected,active.id).filter(row=>row.indexOnly);
  if(needed.length){
    const message=el('p','正在讀取作品…',{role:'status'});
    const read=async()=>{
      try{
        await loadRevisionDetails(needed);
        if(message.isConnected)render();
      }catch(error){
        if(message.isConnected){
          message.textContent=error.message;
          right.append(button('重新讀取',async()=>{await refresh();render();}));
          handleDriveError(error);
        }
      }
    };
    right.append(message);
    app.append(workspace);
    void read();
    return;
  }
  const branches = current(active.id);
  // Keep the revision the user actually saw as the edit base across background refreshes.
  let displayedRevision = branches[0];
  const acceptSave = row => { displayedRevision=row; };
  if(draft?.item.id===active.id) draft.onSave=acceptSave;
  const latest = () => draft?.item.id === active.id ? draft.item : displayedRevision?.item ?? (mapSetup?.id===active.id?mapSetup:active);
  const update = changes => {
    if(mapSetup?.id===active.id&&!changes.project&&!draft){mapSetup={...mapSetup,...changes};return;}
    const parents=draft?.item.id===active.id ? draft.parents : displayedRevision ? [displayedRevision.id] : [];
    edit({...latest(),...changes},parents,acceptSave);
    if(changes.project&&mapSetup?.id===active.id)mapSetup=undefined;
  };
  const changeCharacter=(data,rename)=>{
    const item=latest();
    const changes={character_data:withCharacterData(item,{...data,wardrobe:characterDataForItem(item).wardrobe}).character_data};
    update({...changes,...(rename?{title:data.basic.name}:{})});
    if(rename)editorBar.querySelector('.shared-workspace-title').textContent=data.basic.name;
  };
  const pickImages = async (replaced,{uploads,category,single=false,source}={}) => {
    const client=drive;
    const access=dataAccess;
    let images;
    if(uploads){
      const scope=await openSharedImageLibrary(access);
      if(!scope||client!==drive||!right.isConnected)return;
      const result=await access.uploadImageLibraryImages(uploads,scope);
      if(result.state!=='ready')throw new Error('FICTIO 素材集尚未就緒，圖片未建立引用');
      images=result.files.map(file=>libraryAsset(file,scope));
    }else if(source==='drive'){
      const scope=await openSharedImageLibrary(access);
      if(!scope||client!==drive||!right.isConnected)return;
      const result=await access.pickImageLibraryImages(config.pickerKey,scope);
      if(result.state!=='ready')throw new Error('FICTIO 素材集尚未就緒');
      images=result.files.map(file=>libraryAsset(file,scope));
    }else images=await selectLibraryImages(access,{single:Boolean(replaced||single)});
    if(!images.length){diag('作品素材加入','無選取');return;}
     if(client!==drive||!right.isConnected){diag('作品素材加入','中止');throw new Error('編輯介面或帳號已變更，圖片仍保留於雲端，請重新選取。');}
    if((replaced||single)&&images.length!==1)throw new Error('替換圖片時請選取一張圖片');
    let state;
    if(k==='character'&&user){
      try{state=await shareStatus(active.id);}
      catch{
        if(!confirm('目前無法確認角色卡的分享狀態。若角色卡已公開，日後同步時也會公開選取的圖片。要繼續嗎？'))return;
      }
    }
    if (client!==drive || !right.isConnected){diag('作品素材加入','中止');throw new Error('編輯介面或帳號已變更，請重新選取圖片。');}
    if (state?.published && !confirm('這張角色卡已公開。繼續後，持有連結的人可查看這次選取的圖片。')) return;
    const before=latest().assets;
    const after=replaced ? before.map(file=>file.id===replaced ? images[0] : file) : [...before,...images];
    update({assets:[...new Map(after.map(file=>[file.id,file])).values()]});
     diag('作品素材引用','已排入儲存',{count:images.length});
    if (state?.published) preserveDraft();
    return images;
  };
  if (branches.length>1) {
    const notice=el('p','有多個裝置儲存了不同版本。選擇一個版本合併；其他內容仍可在歷史中查看。',{className:'notice'});
    notice.dataset.versionConflict='';
    right.append(notice,
      group(...branches.map(row=>button('採用 '+new Date(row.savedAt).toLocaleString('zh-TW'),async()=>{
        await flush();
        edit(row.item,current(active.id).map(head=>head.id));
        await flush();
        render();
      }))));
  }
  if(k==='world'){
    const host=el('div',null,{className:'world-map-workspace'});
    right.prepend(host);
    const generation=accountGeneration;
    const close=leaveWorld;
    const mapRevisionsBeforeImageChanges=new Set();
    const worldImages=async()=>{
      const access=dataAccess;
      const connected=()=>host.isConnected&&generation===accountGeneration&&access===dataAccess;
      await mapWorkspace?.flush();
      await flush();
      if(!connected())return;
      const [row]=await loadRevisionDetails(current(world.id));
      if(!connected())return;
      if(!row||row.item.deleted||current(world.id).length!==1)throw new Error('請先確認世界觀版本');
      let displayed=row;
      const modal=dialog('世界觀參考圖片');
      const list=el('div',null,{className:'asset-gallery'});
      const save=async change=>{
        await mapWorkspace?.flush();
        await flush();
        if(!connected())return;
        const heads=current(world.id);
        if(heads.length!==1||heads[0].id!==displayed.id)
          throw new Error('世界觀版本已更新，請重新開啟參考圖片');
        const next={...displayed.item,assets:change(displayed.item.assets)};
        const sameWork=active.id===world.id;
        if(sameWork)mapRevisionsBeforeImageChanges.add(displayed.id);
        edit(next,[displayed.id],sameWork?acceptSave:undefined);
        selected=active.id;
        await flush();
        displayed=current(world.id)[0];
        if(modal.open)show();
      };
      const show=()=>{
        list.replaceChildren(...displayed.item.assets.map(file=>{
          const entry=panel();
          const image=el('img',null,{alt:'',loading:'lazy'});
          const open=button(file.name,()=>preview(file,displayed.item));
          open.classList.add('asset-thumbnail');
          open.prepend(image);
          entry.append(open,button('移除引用',()=>save(assets=>assets.filter(asset=>asset.id!==file.id))));
          characterPhotoPreview(image,file,displayed.item,false,true);
          return entry;
        }));
        if(!displayed.item.assets.length)list.append(el('p','尚未加入參考圖片'));
      };
      const add=files=>save(assets=>[...new Map([...assets,...files].map(file=>[file.id,file])).values()]);
      const pick=button('從 FICTIO 素材集選取',async()=>{
        modal.close();
        const files=await selectLibraryImages(access);
        if(files.length&&connected())await add(files);
        if(connected())await worldImages();
      });
      const upload=el('input',null,{type:'file',accept:'image/*',multiple:true});
      const uploadLabel=el('label','從裝置上傳圖片');
      uploadLabel.append(upload);
      upload.onchange=()=>void (async()=>{
        try{
          const scope=await openSharedImageLibrary(access);
          if(!scope||!connected()||!modal.open)return;
          const result=await access.uploadImageLibraryImages([...upload.files],scope);
          if(result.state!=='ready')throw new Error('FICTIO 素材集尚未就緒');
          if(connected()&&modal.open)await add(result.files.map(file=>libraryAsset(file,scope)));
        }catch(error){handleDriveError(error);}
        finally{upload.value='';}
      })();
      modal.append(group(pick,uploadLabel),list);
      show();
    };
    void import('../src/components/FictioWorldMap.tsx').then(({mountWorldMap})=>{
      if(!host.isConnected||generation!==accountGeneration)return;
      mapWorkspace=mountWorldMap(host,{
        item:latest(),revision:displayedRevision?.id??'',
        driveState,onReconnect:()=>void reconnect().catch(handleDriveError),
        onHistory:()=>showHistory(active.id),
        onWorldImages:()=>void worldImages().catch(handleDriveError),
        maps:[...(world.project?[world]:[]),...worldMaps],
        onTrash:()=>moveWorkToTrash(world.id).catch(handleDriveError),
        onExportWorld:()=>void loadRevisionDetails(records.filter(row=>
          row.item.id===world.id||row.item.parent===world.id)).then(revisions=>
          download(world.title+'-世界觀.json',{schema:1,revisions})).catch(handleDriveError),
        onSelect:id=>switchItem(id),
        checkpoint:mapCheckpoint('workspace',active.id),
        previousHeight:mapCheckpoint('height',active.id),
        previousRivers:mapCheckpoint('rivers',active.id),
        onClose:close,onError:handleDriveError,
        attachmentScope:JSON.stringify([user?.id,profile?.permissionId,active.id]),
        async readEnvironment(ref){
          if(generation!==accountGeneration||!host.isConnected)throw new Error('地圖工作區已變更');
          return dataAccess.readMapEnvironment(active.id,ref);
        },
        async saveEnvironment(ref,blob){
          if(generation!==accountGeneration||!host.isConnected)throw new Error('地圖工作區已變更');
          await dataAccess.saveMapEnvironment(active.id,ref,blob);
        },
        async onSave(project,base,title){
          if(generation!==accountGeneration||!host.isConnected)throw new Error('地圖工作區已變更');
          await flush();
          await refresh();
          const currentVersions=await loadRevisionDetails(current(active.id));
          const [head]=currentVersions;
          if(head&&currentVersions.length===1&&head.item.title===title&&
             JSON.stringify(head.item.project)===JSON.stringify(project))return head.id;
          const sameMapWithNewImages=head?.id===displayedRevision?.id&&mapRevisionsBeforeImageChanges.has(base);
          if(currentVersions.length>1||((head?.id??'')!==base&&!sameMapWithNewImages))
            throw new Error('地圖版本已更新，請從版本紀錄確認變更');
          update({project,title});
          await flush();
          mapRevisionsBeforeImageChanges.clear();
          return displayedRevision.id;
        },
      });
    }).catch(error=>{
      if(!host.isConnected)return;
      host.append(el('p',error.message,{role:'alert'}),button('重試載入地圖',render));
    });

    app.append(workspace);
    return;
  }
  const isCharacterEditor=isCardWork(active.kind)||active.kind==='template';
  let characterEditor;
  if(isCharacterEditor){
    const message=draft?.item.id===active.id
      ?(syncing?'同步中':characterSaveFailure===active.id?'同步失敗':'待同步'):queue.some(entry=>entry.row.item.id===active.id)?(characterSaveFailure===active.id?'同步失敗':'待同步'):'已儲存';
    const statusTemplate=document.createElement('template');
    statusTemplate.innerHTML=renderToStaticMarkup(createElement(WorkspaceSaveStatus,{
      state:saveStatusKind(message),label:message,workId:active.id,
      retryLabel:message==='同步失敗'?'重試儲存':message==='待同步'?'立即儲存':'',
    }));
    const sync=statusTemplate.content.firstElementChild;
    const retry=sync.querySelector('.work-save-retry');
    retry.onclick=async()=>{
      retry.disabled=true;
      try{await flushRemote({retry:true});}catch(error){handleDriveError(error);}
      finally{retry.disabled=false;}
    };
    editorCenter.append(sync);
    editorBar.dataset.characterHeader='true';
    const modeButton=button(mode==='read'?'編輯':'檢視',async()=>{
      if(!characterEditor)return;
      await flush();
      if(!right.isConnected)return;
      mode=mode==='read'?'edit':'read';
      characterEditor.setMode(mode==='read'?'read':'use');
      modeButton.textContent=mode==='read'?'編輯':'檢視';
      editorBar.dataset.mode=mode;
    },true);
    modeButton.classList.add('character-mode-button');
    editorBar.dataset.mode=mode;
    editorTools.append(modeButton);
  }
  const {menu:moreActions,actions:manage}=workActions(active);
  if(!isCharacterEditor)editorTools.append(button(mode==='read'?'編輯':'閱讀',async()=>{await flush();mode=mode==='read'?'edit':'read';render();}),
    ...(mode!=='read'?[button('立即儲存',async()=>{await flushRemote({retry:true});await refresh();render();})]:[]));
  if(active.kind==='character'&&user){
    manage.prepend(actionItem('分享','share',()=>{
      const sharing=dialog('角色卡分享');
      void publicationPanel(sharing,active.id);
    }));
  }
  editorTools.append(moreActions);
  function workActions(active){
    const {menu,actions}=actionMenu(active.title+'的更多操作',{compact:isCardWork(active.kind)});
    actions.append(actionItem('重新命名','rename',async()=>{
      const title=prompt('作品名稱',latest().title)?.trim();
      if(!title||title===latest().title)return;
      if(isCardWork(active.kind)){const data=characterDataForItem(latest());changeCharacter({...data,basic:{...data.basic,name:title}},true);}
      else update({title});
      await flush();render();
    }),actionItem('版本紀錄','history',()=>showHistory(active.id)),
      actionItem('複製完整作品','copy',()=>duplicateItem(active)),
      actionItem('移至垃圾桶','delete',()=>moveWorkToTrash(active.id),{danger:true}));
    return {menu,actions};
  }
  if(isCharacterEditor) {
    const structuredData=characterDataForItem(active);
    const openResources=isCardWork(active.kind)?()=>{
      const resources=dialog('圖片與素材');
      resources.classList.add('character-source-dialog');
      const choices=el('div',null,{className:'interface-choices'});
      const browse=button(null,async()=>{
        await flush();
        if(!right.isConnected)return;
        resources.close();location.hash='assets';
      });
      const pick=button(null,async()=>{
        resources.close();
        if(await pickImages())render();
      });
      choices.append(
        choiceContent(browse,'開啟 FICTIO 素材集','瀏覽資料夾、上傳及整理共用圖片。','folder',icon),
        choiceContent(pick,'選取參考圖片','把素材集裡的圖檔加入目前的作品素材。','gallery',icon),
      );
      resources.append(choices);
    }:undefined;
    if(openResources){
      manage.prepend(actionItem('素材','folder',openResources));
    }
    characterEditor=renderCharacterEditor(active,structuredData,{icon,
      mode:mode==='layout'?'layout':mode==='read'?'read':'use',
      toolbar:active.templateCategory==='world'?undefined:editorTools,
      onAssetPreview:(image,file)=>characterPhotoPreview(image,file,active,false,mode!=='read'),
      onMusicSource:isCardWork(active.kind)?selectCharacterMusicSource:undefined,
      onMusicPlayback:isCardWork(active.kind)?characterMusicPlayback:undefined,
      onAddImages:isCardWork(active.kind)?(uploads,options)=>pickImages(undefined,{uploads,...options}):undefined,
      onWardrobe:active.kind==='character'?currentMode=>privateWardrobe(latest(),currentMode==='read'?'read':'edit',acceptSave):undefined,
      onChange:changeCharacter,
      onSave:async(data, rename)=>{
        if(!right.isConnected)throw new Error('此編輯畫面已更新，請重新開啟。');
        const visibleId=displayedRevision?.id;
        const currentHeads=current(active.id);
        if(visibleId&&(currentHeads.length!==1||currentHeads[0].id!==visibleId))
          throw new Error('其他裝置已更新此作品，請先比對版本。');
        changeCharacter(data,rename);
        await flush();
      },
    });
    right.append(characterEditor);
    if(isCardWork(active.kind)){
      const gridChoices=[['square','方格網格'],['dot','點陣網格']];
      const gridControls=[];
      const refreshGridChoices=()=>{for(const [value,control] of gridControls){const selected=readCharacterGridStyle()===value;control.setAttribute('aria-pressed',String(selected));control.dataset.gridStyleSelected=String(selected);}};
      for(const [value,label] of gridChoices){const control=actionItem(label,'layout',()=>{characterEditor.setGridStyle(value);refreshGridChoices();});control.dataset.characterGridChoice='true';gridControls.push([value,control]);manage.append(control);}
      refreshGridChoices();
    }
    if(active.templateCategory==='world'){
      editorTools.prepend(button('版面設計',async()=>{await flush();mode='layout';render();}));
    }
    if(isCardWork(active.kind))manage.append(actionItem('設定作品封面','image',()=>editCharacterCover(active.id)));
    if(active.kind==='character'&&active.templateBinding&&user){
      manage.append(actionItem('檢查原模板更新','sync',async()=>{
       await flush();
       const owner=user?.id,client=drive,access=dataAccess;
       const [saved]=current(active.id);
       if(!owner||!saved||saved.item.deleted||current(active.id).length!==1)throw new Error('請先確認角色卡版本');
       const binding=saved.item.templateBinding;
       const [entry]=await account.resourceList({id:binding.resourceId});
       if(!entry||entry.version_number<=binding.versionNumber){say('目前沒有可套用的新版');return;}
       const release=await account.resource('download',{resource_id:binding.resourceId,request_id:crypto.randomUUID()},{expectedOwner:owner});
       if(!right.isConnected||drive!==client||dataAccess!==access||user?.id!==owner)return;
       if(draft||current(active.id).length!==1||current(active.id)[0]?.id!==saved.id)
        throw new Error('角色卡在下載期間已修改，請重新檢查更新');
       if(release.version_id!==entry.latest_version_id)throw new Error('模板版本已變更，請重新確認');
       const prepared=updateBoundCharacter(saved.item,binding.resourceId,release);
       const changes=summarizeCharacterTemplateUpdate(saved.item,prepared);
       const modal=dialog('模板新版差異預覽');
       const message=el('p','',{role:'status'});
       const summary=el('dl',null);
       for(const [key,label] of [['added','新增空白結構'],['retained','移入保留內容'],['renamed','重新命名'],['moved','位置或順序變更'],['changed','欄位或樣式變更'],['removed','移除空結構']]){
         const names=changes[key];
         summary.append(el('dt',label+'（'+names.length+'）'),el('dd',names.length?names.join('、'):'無'));
       }
       let queued=false;
       modal.append(el('p',entry.title+'　v'+binding.versionNumber+' → v'+release.version_number),summary,
         el('p','角色內容與個人修改會保留，可從版本紀錄還原。'),message,
         button('確認套用新版',async()=>{
           try{
             const sameEditor=()=>modal.open&&right.isConnected&&selected===saved.item.id&&drive===client&&dataAccess===access&&user?.id===owner;
             if(!sameEditor())throw new Error('帳號或編輯中的角色卡已切換');
             if(!queued){
               const [latestEntry]=await account.resourceList({id:binding.resourceId});
               await refresh();
               if(!sameEditor()||draft||current(active.id).length!==1||current(active.id)[0]?.id!==saved.id)
                 throw new Error('角色卡已修改，請關閉並重新檢查更新');
               if(latestEntry?.latest_version_id!==release.version_id)throw new Error('模板版本已變更，請關閉並重新預覽');
               edit(prepared,[saved.id]);queued=true;
             }
             await flush();
             if(!sameEditor())return;
             modal.close();say('模板已更新，可從版本紀錄還原');render();
           }catch(error){message.textContent=error.message;}
         },true));
      }));
    }
    if(active.kind==='character') manage.append(actionItem('儲存為私人模板','save',async()=>{
      await flush();
      const source=current(active.id)[0].item;
      const template=createItem('template');
      template.title=source.title+'模板';
      const data=characterDataForItem(source);
      const selection=dialog('儲存為私人模板');
      const fields=el('fieldset');
      fields.append(el('legend','選取要保留的預設內容'));
      const choices=new Map();
      for(const [id,definition] of Object.entries(data.fieldDefinitions??{})){
        const value=data.fieldValues?.[id];
        if(definition.orphaned||['formula','image'].includes(definition.type)||value==null||value==='')continue;
        const control=el('input',null,{type:'checkbox'});
        const label=el('label');
        label.append(control,document.createTextNode(definition.label+' · '+String(value).slice(0,140)));
        fields.append(label);
        choices.set(id,control);
      }
      if(!choices.size)fields.append(el('p','目前沒有可保留的欄位值。'));
      selection.append(fields,button('建立私人模板',async()=>{
        if(!right.isConnected)throw new Error('請重新開啟角色卡以儲存模板');
        await flush();
        template.character_data=snapshotCharacterTemplate(data,{defaultFields:[...choices]
          .filter(([,control])=>control.checked).map(([id])=>id)});
        edit(template,[]);
        await flush();
        selection.close();
        location.hash='templates';
      },true));
    }));
    if(active.kind==='template')right.append(button(active.templateCategory==='world'?'以此模板建立世界觀':'以此模板建立角色卡',async()=>{
      await flush();
      const source=current(active.id)[0].item;
      if(source.templateCategory==='world'){
       const world=createItem('world');world.title='未命名世界觀';
       world.world_data=instantiateCharacterTemplate(characterDataForItem(source),world.id);
       world.world_data.basic.name=world.title;edit(world,[]);await flush();location.hash='world';
      }else{
       const character=createItem('character');character.title='未命名角色卡';
       edit(instantiateBoundCharacter(character,source),[]);await flush();showCharacterRoute(character.id);
      }
    },true));
    if(active.kind==='template'&&user)right.append(button('投稿至創作資源庫',async()=>{
      await flush();
      const row=current(active.id)[0];if(!row)throw new Error('請先儲存私人模板');
      const source=row.item,category=source.templateCategory==='world'?'world':'character';
      const clean=snapshotCharacterTemplate(characterDataForItem(source));
      const summary=prompt('資源簡介（選填）','')??'';
      if(summary.length>1000)throw new Error('簡介最多 1000 字');
      const remixAllowed=confirm('允許其他作者以此發布版本為基礎公開改編？選「取消」會維持預設禁止改編。');
      if(!confirm('投稿將立即公開，之後可透過草稿發布新版本；確定繼續？'))return;
      const payload=category==='world'?{world_data:clean}:{character_data:clean};
      const result=await account.resource('publish_new',{id:crypto.randomUUID(),category,title:source.title,summary,
       author_name:user.user_metadata?.full_name??user.user_metadata?.name??'ORDO 使用者',remix_allowed:remixAllowed,payload,
       ...(source.templateSourceId&&source.templateSourceVersionId?{source_resource_id:source.templateSourceId,source_version_id:source.templateSourceVersionId}:{})},
       {expectedOwner:user.id});
      edit({...source,templateSourceId:result.resource.id,templateSourceVersionId:result.version.id,
        templateSourceVersionNumber:result.version.version_number},[row.id]);await flush();say('投稿已立即公開');render();
    },true));
    manage.append(...manage.querySelectorAll('[data-danger]'));
  } else if(active.kind==='novel'||active.kind==='chapter') {
    const novel=active.kind==='novel'?active:current(active.parent)[0]?.item;
    if(!novel||novel.deleted){right.append(el('p','找不到所屬小說'));app.append(workspace);return;}
    const openChapter=async chapter=>{
      await flush();
      const switching=active.kind==='chapter';
      const fromOverview=!switching||history.state?.novelOverview===novel.id;
      showNovelRoute(chapter,{replace:switching,fromOverview});
    };
    const settings=normalizeNovelSettings(novel.novel_settings);
    const chapters=orderedNovelChapters(novel,items('chapter'));
    let savingSettings=false;
    const persistSettings=async changes=>{
      savingSettings=true;
      try{
        await flush();
        const row=current(novel.id)[0];
        if(!row||row.item.deleted)throw new Error('小說已不存在');
        const savedSettings=normalizeNovelSettings(row.item.novel_settings);
        edit({...row.item,novel_settings:{...savedSettings,...changes}},[row.id]);
        await flush();
        if(right.isConnected)render();
      }finally{savingSettings=false;}
    };
    const settingsPanel=()=>{
      const detail=el('details',null,{className:'novel-settings'});
      detail.open=!settings.settingsCollapsed;
      detail.append(el('summary','閱讀設定'));
      const choice=(label,key,values)=>{
        const control=el('select',null,{ariaLabel:label});
        for(const [value,name] of values)control.append(el('option',name,{value}));
        control.value=String(settings[key]);
        control.onchange=()=>void persistSettings({settingsCollapsed:false,[key]:key==='fontSize'||key==='lineHeight'?Number(control.value):control.value}).catch(error=>say(error.message));
        const wrap=el('label',label);wrap.append(control);detail.append(wrap);
      };
      choice('主題','theme',[['parchment','羊皮紙'],['cream','奶油'],['eye_care','護眼'],['dark','深色'],['pure_white','極簡純白']]);
      choice('字型','fontFamily',[['serif','襯線'],['sans','無襯線'],['kai','楷體']]);
      choice('字級','fontSize',[14,16,18,20,22,24,26].map(value=>[String(value),value+' px']));
      choice('行距','lineHeight',[1.6,1.8,2,2.2,2.4].map(value=>[String(value),value+' 倍']));
      for(const [key,label] of [['paragraphIndent','首行縮排'],['showWordCount','顯示字數'],['tocExpanded','展開目錄']]){
        const wrap=el('label',label);const control=el('input',null,{type:'checkbox',checked:settings[key]});
        control.onchange=()=>void persistSettings({settingsCollapsed:false,[key]:control.checked}).catch(error=>say(error.message));
        wrap.append(control);detail.append(wrap);
      }
      detail.ontoggle=()=>{
        if(detail.isConnected&&!savingSettings&&detail.open!==!settings.settingsCollapsed)
          void persistSettings({settingsCollapsed:!detail.open}).catch(error=>say(error.message));
      };
      return detail;
    };
    if(active.kind==='novel'){
      const savedCover=novelCoverAsset(active,settings);
      const coverPreview=el('img',null,{className:'novel-cover',alt:(active.title||'小說')+'封面'});
      if(savedCover){characterPhotoPreview(coverPreview,savedCover,active);right.append(coverPreview);}
      if(mode==='read'){
        right.append(panel(el('h3','作品概述'),el('p',settings.synopsis||'尚未填寫概述',{className:'preview'})));
        if(settings.chaptersEnabled){
          right.append(el('p',chapters.length+' 章'+(settings.showWordCount?'，共 '+chapters.reduce((sum,item)=>sum+chapterWordCount(item),0)+' 字':'')));
          const toc=el('details',null,{className:'novel-toc'});
          toc.open=settings.tocExpanded;
          toc.append(el('summary','章節目錄'));
          const chapterList=container=>{
            for(const chapter of chapters)container.append(group(button(chapter.title,async()=>{
              await openChapter(chapter);
              if(container.tagName==='DIALOG')container.close();
            }),...(settings.showWordCount?[el('span',chapterWordCount(chapter)+' 字')]:[])));
          };
          chapterList(toc);
          toc.ontoggle=()=>{
            if(toc.isConnected&&!savingSettings&&toc.open!==settings.tocExpanded)
              void persistSettings({tocExpanded:toc.open}).catch(error=>say(error.message));
          };
          const mobileToc=button('開啟章節目錄',()=>{
            const modal=dialog('章節目錄');
            modal.classList.add('novel-mobile-toc-dialog');
            chapterList(modal);
          });
          mobileToc.classList.add('novel-mobile-toc');
          right.append(toc,mobileToc);
        }else{
          right.append(el('p','單篇正文'),novelReader(active,settings));
        }
        right.append(settingsPanel());
      }else{
        right.append(input('小說名稱',active.title,title=>update({title})),
          input('作品概述',settings.synopsis,value=>update({novel_settings:{...settings,synopsis:value}}),'textarea'));
        const coverSelect=el('select',null,{ariaLabel:'小說封面'});
        coverSelect.append(el('option','不設定封面',{value:''}));
        for(const image of (latest().assets??[]).filter(file=>['image/png','image/jpeg','image/webp'].includes(file.mimeType)))
          coverSelect.append(el('option',image.name||'圖片',{value:image.id}));
        coverSelect.value=settings.coverAssetId??'';
        coverSelect.onchange=()=>update({novel_settings:{...normalizeNovelSettings(latest().novel_settings),coverAssetId:coverSelect.value}});
        const coverLabel=el('label','作品封面',{className:'novel-cover-control'});coverLabel.append(coverSelect);
        const coverFile=el('input',null,{type:'file',accept:'image/png,image/jpeg,image/webp'});
        coverFile.onchange=()=>{void (async()=>{
          const file=coverFile.files?.[0];if(!file)return;
          if(!isSupportedNovelCover(file)){say('封面請使用 PNG、JPEG 或 WebP，且檔案須不超過 3 MB。');coverFile.value='';return;}
          try{
            await flush();
            const client=drive,scope=await openSharedImageLibrary(dataAccess);
            if(!scope)return;
            const result=await dataAccess.uploadImageLibraryImages([file],scope);
            if(result.state!=='ready'||!result.files[0])throw new Error('FICTIO 素材集尚未就緒');
            const saved={...result.files[0],libraryAssetId:result.files[0].assetId,libraryScope:scope};
            if(client!==drive||!right.isConnected)return;
            const currentItem=latest();
            edit({...currentItem,assets:[...new Map([...(currentItem.assets??[]),saved].map(asset=>[asset.id,asset])).values()],
              novel_settings:{...normalizeNovelSettings(currentItem.novel_settings),coverAssetId:saved.id}},current(currentItem.id).map(row=>row.id));
            await flush();render();
          }catch(error){say(error.message)}finally{coverFile.value='';}
        })()};
        const coverUpload=el('label','上傳封面（PNG／JPEG／WebP，最多 3 MB）',{className:'novel-cover-control'});coverUpload.append(coverFile);
        const chooseCover=button('從 FICTIO 素材集選取封面',async()=>{
          const client=drive;
          const [file]=await selectLibraryImages(dataAccess,{single:true,accept:image=>
            isSupportedNovelCover({type:image.mimeType,size:Number(image.size)})});
          if(!file||client!==drive||!right.isConnected)return;
          const item=latest();
          const assets=[...new Map([...item.assets,file].map(asset=>[asset.id,asset])).values()];
          update({assets,novel_settings:{...normalizeNovelSettings(item.novel_settings),coverAssetId:file.id}});
          await flush();
          render();
        });
        right.append(coverLabel,group(chooseCover,coverUpload));
        if(settings.chaptersEnabled){
          right.append(el('p',chapters.length+' 章'+(settings.showWordCount?' · '+chapters.reduce((sum,item)=>sum+chapterWordCount(item),0)+' 字':'')));
          for(let index=0;index<chapters.length;index++){
            const chapter=chapters[index];
            const controls=[button(chapter.title,()=>openChapter(chapter))];
            if(index>0)controls.push(button('上移',async()=>{const ids=chapters.map(item=>item.id);[ids[index-1],ids[index]]=[ids[index],ids[index-1]];await persistSettings({chapterOrder:ids});}));
            if(index<chapters.length-1)controls.push(button('下移',async()=>{const ids=chapters.map(item=>item.id);[ids[index+1],ids[index]]=[ids[index],ids[index+1]];await persistSettings({chapterOrder:ids});}));
            controls.push(button('重新命名',async()=>{const title=prompt('章節名稱',chapter.title)?.trim();if(!title)return;await flush();
              const rows=await loadRevisionDetails(current(chapter.id));
              if(!right.isConnected||rows.length!==1||rows[0].item.deleted)throw new Error('請先確認章節版本');
              edit({...rows[0].item,title},[rows[0].id]);await flush();render();}));
            controls.push(button('移至垃圾桶',()=>moveWorkToTrash(chapter.id)));
            right.append(group(...controls));
          }
          right.append(button('新增章節',async()=>{
            await flush();
            const chapter=createItem('chapter',novel.id);
            chapter.title='第'+(chapters.length+1)+'章';
            chapter.sort_order=chapters.length;
            edit(chapter,[]);await flush();
            const latest=current(novel.id)[0];
            const order=orderedNovelChapters(latest.item,items('chapter')).map(item=>item.id);
            edit({...latest.item,novel_settings:{...normalizeNovelSettings(latest.item.novel_settings),chapterOrder:order}},[latest.id]);
            await flush();await openChapter(chapter);
          },true));
        }else{
          right.append(novelBodyEditor('小說正文',active.body,body=>update({body})),
            button('啟用章節工作區',async()=>{
              await flush();
              let root=current(novel.id)[0].item;
              let chapter=items('chapter').find(item=>item.parent===root.id&&item.migrationSourceId===root.id&&!item.deleted);
              if(!chapter){
                chapter=createItem('chapter',root.id);chapter.title='第1章';chapter.body=root.body;chapter.migrationSourceId=root.id;chapter.sort_order=0;
                edit(chapter,[]);await flush();chapter=current(chapter.id)[0].item;
              }
              const latest=current(root.id)[0];
              edit({...latest.item,body:'',novel_settings:{...normalizeNovelSettings(latest.item.novel_settings),chaptersEnabled:true,chapterOrder:[chapter.id]}},[latest.id]);
              await flush();await openChapter(chapter);
            },true));
        }
      }
    }else{
      const index=chapters.findIndex(item=>item.id===active.id);
      const {previous,next}=chapterNeighbors(chapters,active.id);
      const chapterNavigation=()=>{
        const select=el('select',null,{ariaLabel:'選擇章節'});
        select.append(...chapters.map(chapter=>el('option',chapter.title||'未命名章節',{value:chapter.id})));
        select.value=active.id;
        select.onchange=()=>{
          const target=chapters.find(chapter=>chapter.id===select.value);
          if(target)void openChapter(target).catch(error=>{select.value=active.id;say(error.message);});
        };
        const previousButton=previous?button('上一章',()=>openChapter(previous)):el('button','上一章',{disabled:true,type:'button'});
        const nextButton=next?button('下一章',()=>openChapter(next)):el('button','下一章',{disabled:true,type:'button'});
        return group(previousButton,select,nextButton);
      };
      right.append(button('返回小說總覽',async()=>{
        await flush();
        if(history.state?.novelOverview===novel.id)history.back();
        else showNovelRoute(novel,{replace:true});
      }),chapterNavigation());
      if(mode==='read'){
        right.append(novelReader(active,settings),chapterNavigation(),settingsPanel());
      }else{
        right.append(input('章節名稱',active.title,title=>update({title})),
          novelBodyEditor('章節正文',active.body,body=>update({body})),chapterNavigation());
      }
      if(index<0)right.append(el('p','此章節尚未列入目錄，請回小說總覽檢查章節排序。'));
    }
  } else if(mode==='read') {
    right.append(el('h2',active.title),el('p',active.body,{className:'preview'}));
  } else {
    right.append(input('標題',active.title,title=>update({title})));
    if(k!=='template') right.append(input(active.kind==='entry'?'條目內容':'正文',active.body,body=>update({body}),'textarea'));
    if (k==='character' || k==='template') {
      right.append(el('h3','自訂欄位'));
      active.fields.forEach(field=>{
        const change = values => update({fields:latest().fields.map(other=>other.id===field.id?{...other,...values}:other)});
        right.append(group(input('欄位名稱',field.label,label=>change({label})),...(k==='character'?[input('角色資料',field.value,value=>change({value}))]:[]),
          button('移除欄位',()=>{update({fields:latest().fields.filter(other=>other.id!==field.id)});render();})));
      });
      right.append(button('新增欄位',()=>{update({fields:[...latest().fields,{id:crypto.randomUUID(),label:'',value:''}]});render();}));
    }
    if (k==='character') right.append(button('儲存為私人模板',async()=>{
      await flush();
      const source=current(active.id)[0].item;
      const template=createItem('template');
      template.title=source.title+'模板';
      template.fields=source.fields.map(({label})=>({id:crypto.randomUUID(),label,value:''}));
      edit(template,[]);
      await flush();
      location.hash='templates';
    }));
    if (k==='template') right.append(button('以此模板建立角色卡',async()=>{
      await flush();
      const source=current(active.id)[0].item;
      const character=createItem('character');
      character.title='未命名角色卡';
      character.fields=source.fields.map(({label})=>({id:crypto.randomUUID(),label,value:''}));
      edit(character,[]);
      await flush();
      showCharacterRoute(character.id);
    },true));
    const related = k==='template'?[]:items().filter(candidate=>linkedItem(active,candidate));
    if (related.length) {
      const select=el('select',null,{'ariaLabel':'關聯創作'});
      select.append(...related.map(candidate=>el('option',candidate.title,{value:candidate.id})));
      right.append(group(select,button('建立關聯',()=>{update({links:[...new Set([...latest().links,select.value])]});render();})));
    }
    if(k!=='template'&&active.kind!=='map') right.append(button('開啟 FICTIO 素材集',async()=>{
      await flush();
      const item=current(active.id)[0]?.item;
      if (!item || item.deleted) throw new Error('請先儲存作品');
      location.hash='assets';
    }),button('從 FICTIO 素材集選取圖片',async()=>{if(await pickImages())render();}));
  }
  for (const id of active.links) {
    const linked = current(id)[0]?.item;
    if (linked && !linked.deleted) right.append(el('p','關聯　'+linked.title));
  }
  for (const file of isCardWork(active.kind)?[]:active.assets) {
    right.append(group(button(file.name,()=>preview(file,active)),...(mode==='edit'?[button('替換圖片',async()=>{if(await pickImages(file.id))render();}),button('移除引用',()=>{
      update({assets:latest().assets.filter(other=>other.id!==file.id)});render();
    })]:[])));
  }
  if (active.parent && active.kind!=='chapter') right.append(button(mapSetup?.id===active.id?'取消並返回世界觀':'返回作品',()=>switchItem(active.parent)));
  app.append(workspace);
}
function dialog(title) {
  const host=el('div');
  const ref=createRef();
  document.body.append(host);
  const root=createRoot(host);
  const dismiss=()=>ref.current?.close();
  flushSync(()=>root.render(createElement(ModalDialog,{dialogRef:ref,onDismiss:dismiss,'aria-label':title})));
  const modal=ref.current;
  modal.classList.add('interface-dialog');
  modal.append(dialogHeader(title,dismiss,{icon}));
  modal.addEventListener('close',()=>{root.unmount();host.remove();},{once:true});
  return modal;
}
function showHistory(id) {
  const modal=dialog('版本紀錄');
  for (const row of versions(id).slice().sort((a,b)=>b.savedAt.localeCompare(a.savedAt))) {
    modal.append(group(el('span',row.item.title+'　'+new Date(row.savedAt).toLocaleString('zh-TW')),button('檢視',async()=>{
      const [full]=await loadRevisionDetails([row]);
      if(!modal.isConnected)return;
      const detail=dialog(full.item.title);
      if(isCardWork(full.item.kind))detail.append(readCharacter(full.item));
      else if(full.item.kind==='world')detail.append(readWorld(full.item));
      else detail.append(el('p',full.item.body,{className:'preview'}));
      detail.append(button('還原為新版本',async()=>{
        await flush();await refresh();edit(full.item,current(id).map(head=>head.id));
        await flush();detail.close();modal.close();render();
      }));
    })));
  }
}
async function preview(file,item) {
  const access=dataAccess;
  if(!access)throw new Error('請先連結 Google Drive');
  const blob=file.libraryAssetId||item?await access.readImageAsset(file):await access.readAsset(file);
  if(access!==dataAccess)return;
  if (!/^image\/(png|jpeg|gif|webp|avif|bmp|tiff|heic|heif)$/.test(blob.type)) throw new Error('無法預覽此圖片格式');
  const url=URL.createObjectURL(blob);
  const modal=dialog(file.name);
  modal.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});
  const image=el('img',null,{src:url,alt:file.name});
  image.onerror=()=>say('瀏覽器無法解碼這個圖片格式');
  modal.append(image,group(el('a','下載原始圖片',{href:url,download:file.name})));
}
const imageLibraryNavigation=new WeakMap();
let materialPlayback;
const notifyMusicState=()=>document.dispatchEvent(new Event('fictio-music-state'));
async function selectCharacterMusicSource(upload){
  const client=drive,access=dataAccess;
  if(!client||!access)throw new Error('請先連結 Google Drive');
  const scope=await openSharedImageLibrary(access);
  if(!scope||client!==drive)return null;
  let file;
  if(upload)file=await client.uploadPlayableMedia(upload,scope,scope.rootFolderId);
  else{
    const files=await client.pick(config.pickerKey,{rootFolderId:scope.rootFolderId,media:true,single:true});
    if(!files.length)return null;
    if(files.length!==1)throw new Error('請選取單一音源');
    file=files[0];
  }
  if(client!==drive||client.inactive)throw new Error('Drive 帳號已變更');
  file=await client.preparePlayableMedia(file,scope);
  if(client!==drive||client.inactive)throw new Error('Drive 帳號已變更');
  return normalizeMusicSource({...file,fileId:file.id,rootFolderId:scope.rootFolderId,driveId:scope.driveId});
}
let musicRequest=0;
function characterMusicPlayback({action,track,label,options}){
  const key=track?.id,source=normalizeMusicSource(track?.mediaSource),active=materialPlayback;
  const matches=active&&active.client===drive&&active.trackKey===key&&active.fileId===source?.fileId;
  if(action==='get')return matches?active.audio:null;
  if(action==='stop'){stopMaterialPlayback();return;}
  if(!source||!drive)throw new Error('請先設定音源並連結 Google Drive');
  if(matches&&active.audio.src){if(active.audio.paused)return active.audio.play();active.audio.pause();return;}
  const client=drive,access=dataAccess,request=++musicRequest;
  return (async()=>{
    const scope=await openSharedImageLibrary(access);
    if(request!==musicRequest)return;
    if(!scope||client!==drive||source.driveId!==scope.driveId||source.rootFolderId!==scope.rootFolderId)throw new Error('音源不屬於目前素材集，請重新選取');
    await playMaterial({id:source.fileId,resourceKey:source.resourceKey,name:label||source.name},scope,client,{trackKey:key,volume:options?.volume});
  })();
}
function stopMaterialPlayback(){
  musicRequest++;
  const active=materialPlayback;
  materialPlayback=undefined;
  if(!active)return;
  active.controller.abort();
  active.audio.pause();
  active.audio.removeAttribute('src');
  active.audio.load();
  active.stream?.close();
  if(active.url)URL.revokeObjectURL(active.url);
  active.panel.remove();
  notifyMusicState();
}
async function playMaterial(entry,scope,client,{trackKey,volume}={}){
  if(client!==drive||client.inactive)return;
  stopMaterialPlayback();
  const controller=new AbortController();
  const audio=el('audio',null,{controls:true,preload:'metadata'});
  const label=el('span',entry.name);
  const message=el('span','正在讀取音源…');
  message.setAttribute('role','status');
  const close=button('關閉',stopMaterialPlayback);
  const player=el('section',null,{className:'material-player'});
  player.setAttribute('aria-label','純音訊播放器');
  player.append(label,audio,message,close);
  document.body.append(player);
  const active={client,controller,audio,panel:player,url:null,trackKey,fileId:entry.id};
  materialPlayback=active;
  if(Number.isFinite(volume))audio.volume=Math.max(0,Math.min(1,volume/100));
  for(const event of ['play','pause','timeupdate','durationchange','ended','error','volumechange'])audio.addEventListener(event,notifyMusicState,{signal:controller.signal});
  notifyMusicState();
  try{
    try{
      const stream=await openMediaStream(client,entry,scope,{signal:controller.signal});
      if(materialPlayback!==active||client!==drive||client.inactive){stream.close();return;}
      active.stream=stream;
      audio.src=stream.url;
      message.textContent='私人串流播放';
    }catch(error){
      if(controller.signal.aborted)throw error;
      const {blob}=await client.readPlayableMedia(entry,scope,{signal:controller.signal});
      if(materialPlayback!==active||client!==drive||client.inactive)return;
      active.url=URL.createObjectURL(blob);
      audio.src=active.url;
      message.textContent='純音訊播放（完整讀取備援）';
    }
    audio.onerror=()=>{message.textContent='無法播放：請確認網路、授權或影音編碼';};
    try{await audio.play();}catch{if(materialPlayback===active)message.textContent='請按播放鍵開始';}
  }catch(error){
    if(materialPlayback===active)message.textContent=error.message;
  }
}
window.addEventListener('fictio-drive-state',event=>{
  if(['permission','reauthorize','disconnected','session'].includes(event.detail))stopMaterialPlayback();
});
window.addEventListener('pagehide',stopMaterialPlayback);
async function assetsView(){
  let host=panel(el('p','正在開啟 FICTIO 素材集…',{role:'status'}));
  let currentContent=host;
  const diagnostics=group(imageDiagnosticsButton(),imageIndexProbeButton(),el('small','Build：'+(config.buildVersion??'unknown')));
  diagnostics.classList.add('shared-overview-controls');
  diagnostics.dataset.imageTools='true';
  app.append(diagnostics,host);
  try{
    const client=drive,access=dataAccess;
    const scope=await openSharedImageLibrary(access,{includeIndex:true});
    if(!scope||client!==drive||!host.isConnected)return;
    let navigation=imageLibraryNavigation.get(client);
    if(!navigation||navigation.rootFolderId!==scope.rootFolderId){
      navigation={rootFolderId:scope.rootFolderId,path:[],view:'grid',query:''};
      imageLibraryNavigation.set(client,navigation);
    }
    const currentFolder=navigation.path.at(-1);
    const destination=currentFolder?.id??scope.rootFolderId;
    await access.verifyImageSetFolder(destination,scope.rootFolderId);
    const repaired=await access.reconcileImageLibrary({scope,parentFolderId:destination});
    const entries=repaired.entries;
    if(client!==drive||!host.isConnected)return;
    const assetByFile=new Map(repaired.assets.map(asset=>[asset.fileId,asset]));
    const rootButton=icon(button('素材集根目錄',()=>{navigation.path=[];render();}),'home');
    const controls=[rootButton,button('重新整理',render)];
    if(navigation.path.length)controls.unshift(icon(button('上一層',()=>{navigation.path.pop();render();}),'closeSidebar'));
    const addExisting=button('使用 Google Picker 加入既有圖片',async()=>{
      const result=await access.pickImageLibraryImages(config.pickerKey,scope);
      if(result.state!=='ready')throw new Error('FICTIO 素材集尚未就緒');
      say('已授權並加入 '+result.files.length+' 張圖片');render();
    });
    const folderName=el('input',null,{type:'text',maxLength:120,placeholder:'新資料夾名稱',ariaLabel:'新資料夾名稱'});
    const createFolder=button('建立資料夾',async()=>{
      const name=folderName.value.trim();if(!name)return;
      await access.verifyImageSetFolder(destination,scope.rootFolderId);
      await access.createFolder(name,destination);folderName.value='';render();
    });
    const fileInput=el('input',null,{type:'file',accept:'image/*',multiple:true,ariaLabel:'從裝置上傳圖片'});
    fileInput.onchange=()=>void (async()=>{
      try{
        const result=await access.uploadImageLibraryImages([...fileInput.files],scope,{parentFolderId:destination});
        if(result.state!=='ready')throw new Error('FICTIO 素材集尚未就緒');
        say('已新增 '+result.files.length+' 張圖片');render();
      }catch(error){say(error.message);}finally{fileInput.value='';}
    })();
    const uploadLabel=el('label','從裝置上傳');uploadLabel.append(fileInput);
    const addMedia=button('使用 Google Picker 授權影音',async()=>{
      await client.pick(config.pickerKey,{rootFolderId:scope.rootFolderId,media:true});
      if(client===drive)render();
    });
    const mediaInput=el('input',null,{type:'file',accept:'audio/*,video/*',ariaLabel:'上傳音訊或影片'});
    mediaInput.onchange=()=>void(async()=>{
      try{const file=mediaInput.files[0];if(!file)return;
        await client.uploadPlayableMedia(file,scope,destination);
        if(client===drive)render();
      }catch(error){say(error.message);}finally{mediaInput.value='';}
    })();
    const mediaUpload=el('label','上傳音訊或影片（32 MiB 以下）');mediaUpload.append(mediaInput);
    const libraryActions=group(addExisting,addMedia,folderName,createFolder,uploadLabel,mediaUpload);
    const list=el('div',null,{className:'list asset-gallery'});
    const search=input('搜尋目前資料夾',navigation.query,term=>{navigation.query=term;show();});
    const switchView=segmentedControl('檢視方式',[['grid','網格','overview'],['list','清單','list']],navigation.view,value=>{navigation.view=value;show();},{icon});
    const content=el('div',null,{className:'asset-library-content'});
    content.append(libraryActions,el('p',['素材集',...navigation.path.map(folder=>folder.name)].join(' ／ ')),list);
    const page=createOverviewPage('FICTIO素材集',{search:searchField(search,{icon}),
      toolbar:createOverviewToolbar({primary:controls,view:switchView}),content,className:'asset-library-overview'});
    host.replaceWith(page);host=page;currentContent=content;
    page.insertBefore(diagnostics,page.children[1]??null);
    const show=()=>{
      const term=navigation.query.trim();
      list.dataset.view=navigation.view;
      list.replaceChildren();
      const matches=entries.filter(entry=>
        entry.name.toLocaleLowerCase('zh-TW').includes(term.toLocaleLowerCase('zh-TW'))&&
        (entry.mimeType==='application/vnd.google-apps.folder'||assetByFile.has(entry.id)||isPlayableMedia(entry)));
      if(!matches.length)list.append(createOverviewStatus('empty',term?'沒有符合搜尋的項目':'這個資料夾目前沒有素材'));
      for(const entry of matches){
        if(entry.mimeType==='application/vnd.google-apps.folder'){
          list.append(panel(icon(button(entry.name,()=>{navigation.path.push({id:entry.id,name:entry.name});render();}),'folder')));
          continue;
        }
        if(isPlayableMedia(entry)){
          const play=button('播放聲音：'+entry.name,()=>playMaterial(entry,scope,client));
          play.classList.add('asset-thumbnail');list.append(play);continue;
        }
        const asset=assetByFile.get(entry.id);
        const file=libraryAsset({...entry,id:asset.assetId,fileId:entry.id,assetId:asset.assetId},scope);
        const previewButton=button(file.name,()=>preview(file));
        previewButton.classList.add('asset-thumbnail');
        if(navigation.view==='grid'){
          const image=el('img',null,{alt:'',loading:'lazy'});
          previewButton.prepend(image);
          characterPhotoPreview(image,file);
        }
        list.append(previewButton);
      }
    };
    show();
  }catch(error){currentContent.replaceChildren(createOverviewStatus('error',error.message));}
}
async function saveCopiedWorks(rows,sources,{restore=false}={}) {
  const client=drive,access=dataAccess;
  const saved=[],prepared=new Map();
  const ensureCurrent=()=>{
    if(client!==drive||access!==dataAccess)throw new Error('Drive 帳號已切換，請重新操作');
  };
  try{
    for(const row of rows){
      ensureCurrent();
      const item=row.item;
      if(!prepared.has(item.id)){
        const source=sources.get(item.id);
        const files=new Map((source.assets??[]).map(file=>[file.id,file]));
        prepared.set(item.id,{files,outfits:new Map()});
      }
    }
    for(const row of rows){
      ensureCurrent();
      const item=remapWorkAssets(row.item,prepared.get(row.item.id));
      saved.push(await access.saveRevision(item,row.parents,{...row,item}));
    }
    ensureCurrent();
    records=[...records,...saved];
    saveWorkIndex();
  }catch(error){
    const failures=[];
    for(const row of saved.slice().reverse()){
      try{await access.deleteRevision(row);}catch(cleanup){failures.push(cleanup.message);}
    }
    if(failures.length)throw new Error(error.message+'。未能清除失敗的副本紀錄：'+failures.join('、'));
    throw error;
  }
}
function restoreDialog() {
  const view=dialog('從備份還原');
  view.append(el('p','還原會新增獨立的創作副本並保留原有創作。圖片會沿用同一帳號 FICTIO 素材集中的引用；無法讀取的圖片會保留空值與引用，可在素材集重新連結。還原不會複製、移動或刪除私人原圖。'));
  const file=el('input',null,{type:'file',accept:'application/json,.json'});
  view.append(file,button('還原為副本',async()=>{
    await flush();
    if(!file.files.length) throw new Error('請先選取備份檔');
    const data=JSON.parse(await file.files[0].text());
    if(data.schema!==1 || !Array.isArray(data.revisions) || !data.revisions.every(validRevision)) throw new Error('備份格式無法識別');
    const ids=new Map(data.revisions.map(row=>[row.item.id,crypto.randomUUID()]));
    const revisionIds=new Map(data.revisions.map(row=>[row.id,crypto.randomUUID()]));
    const sources=new Map(),copies=[];
    for(const row of new Map(data.revisions.map(row=>[row.id,row])).values()) {
      const item={...row.item,id:ids.get(row.item.id),parent:ids.get(row.item.parent)??null,
        links:row.item.links.flatMap(id=>ids.has(id)?[ids.get(id)]:[])};
      if(item.kind==='world'&&item.world_data)item.world_data=remapWorldMapBlocks(worldDataForItem(row.item),ids);
      if(item.kind==='novel'&&Array.isArray(item.novel_settings?.chapterOrder))
        item.novel_settings={...item.novel_settings,chapterOrder:item.novel_settings.chapterOrder.flatMap(id=>ids.has(id)?[ids.get(id)]:[])};
      if(item.kind==='chapter'&&item.migrationSourceId)item.migrationSourceId=ids.get(item.migrationSourceId)??null;
      const copy={...row,id:revisionIds.get(row.id),item,parents:row.parents.flatMap(id=>revisionIds.has(id)?[revisionIds.get(id)]:[])};
      copies.push(copy);
      const existing=sources.get(item.id);
      const assets=new Map([...(existing?.assets??[]),...row.item.assets].map(file=>[file.id,file]));
      sources.set(item.id,{...row.item,assets:[...assets.values()]});
    }
    await saveCopiedWorks(copies,sources,{restore:true});
    view.close();say('備份已還原為獨立副本');render();
  },true));
}
async function editCharacterCover(id){
  const client=drive;
  const access=dataAccess;
  await flush();
  const [row,...conflicts]=await loadRevisionDetails(current(id));
  if(!row||conflicts.length||row.item.deleted||client!==drive)throw new Error('請先確認角色卡版本');
  const item=row.item;
  const modal=dialog('設定'+kinds[item.kind]+'封面');
  const select=el('select',null,{ariaLabel:kinds[item.kind]+'封面'});
  select.append(el('option','未設定封面',{value:''}));
  for(const file of item.assets.filter(file=>file.mimeType?.startsWith('image/')))
    select.append(el('option',file.name,{value:file.id}));
  select.value=workCoverId(item)??'';
  const save=async (coverAssetId,file)=>{
    await flush();
    if(client!==drive||access!==dataAccess)throw new Error('Drive 連線已變更，請重新操作');
    const versions=current(id);
    if(versions.length!==1||versions[0].id!==row.id||versions[0].item.deleted)
      throw new Error('角色卡版本已變更，請重新開啟封面設定');
    const assets=file?[...new Map([...item.assets,file].map(asset=>[asset.id,asset])).values()]:item.assets;
    if(coverAssetId&&!assets.some(asset=>asset.id===coverAssetId))throw new Error('找不到此圖片引用');
    const previous=selected;
    edit({...item,assets,coverAssetId},[row.id]);
    await flush();
    if(client!==drive)return;
    selected=previous;
    if(modal.open)modal.close();
    render();
  };
  modal.append(select,button('從 FICTIO 素材集選取',async()=>{
    modal.close();
    const [file]=await selectLibraryImages(access,{single:true});
    if(file)await save(file.id,file);
  }),button('儲存封面',()=>save(select.value||null),true));
}
let renderedHash;
function render() {
  if(route()==='share'||!drive||(materialPlayback&&materialPlayback.client!==drive))stopMaterialPlayback();
  mapWorkspace?.close();
  mapWorkspace=undefined;
  if(route()==='map'){
    history.replaceState(null,'','#world');
  }
  if(renderedHash!==location.hash){
    closeAccountMenu();
    renderedHash=location.hash;
  }
  const page=route();
  document.querySelector('#ordo-indicator').textContent=user?'ORDO 已登入':driveState==='initializing'?'正在確認 ORDO 帳號':'ORDO 未登入';
  setDriveState(driveState);
  document.body.classList.toggle('public-reader',page==='share');
  if(page==='novel'||isCardWork(page)){
    const id=location.hash.slice(1).split('/')[1];
    selected=id||undefined;
  }
  if(page==='share') {
    app.replaceChildren(el('h1','公開角色卡'),el('p','正在讀取…'));
    const slug=location.hash.split('/')[1]??'';
    void account.publicCard(slug).then(card=>{
      if(location.hash!=='#share/'+slug) return;
      if(!card) {app.replaceChildren(el('h1','這張角色卡目前無法公開瀏覽'));return;}
      app.replaceChildren(readCharacter(card,true));
      for (const file of card.character_data ? [] : card.assets ?? []) {
        app.append(panel(el('img',null,{src:file.url,alt:file.name,loading:'lazy',referrerPolicy:'no-referrer'})));
      }
    }).catch(error=>{
      if(location.hash==='#share/'+slug)app.replaceChildren(el('h1','公開角色卡'),el('p',error.message,{role:'status'}));
    });
    return;
  }
  document.querySelectorAll('header a, nav a').forEach(link=>{
    if(link.hash==='#'+page) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
  });
  app.replaceChildren();
  if(page==='home'){
    const homeBrowse=browserStates.get('home')??{view:'grid',sort:'updated'};
    browserStates.set('home',homeBrowse);
    const recentGrid=el('div',null,{className:'list work-browser-items','data-view':homeBrowse.view});
    const homeViews=segmentedControl('檢視方式',[['grid','網格','overview'],['list','清單','list']],homeBrowse.view,value=>{homeBrowse.view=value;recentGrid.dataset.view=value;},{icon});
    const homeSort=el('select',null,{className:'work-overview-sort',ariaLabel:'排列依據'});
    homeSort.append(el('option','最近編輯',{value:'updated'}),el('option','名稱',{value:'title'}));homeSort.value=homeBrowse.sort;
    const compactSort=el('select',null,{className:'home-compact-sort',ariaLabel:'作品排序'});
    compactSort.append(el('option','最近編輯',{value:'updated'}),el('option','名稱排序',{value:'title'}));compactSort.value=homeBrowse.sort;
    const toolbar=createOverviewToolbar({primary:[homeSort],view:homeViews});
    const renderRecent=()=>{
      const recent=items().filter(item=>!item.deleted&&['character','world','novel','note','presentation'].includes(item.kind));
      const factor=homeBrowse.sort==='title'?1:-1;
      recent.sort((a,b)=>factor*(homeBrowse.sort==='title'?a.title.localeCompare(b.title,'zh-TW'):
        current(a.id)[0].savedAt.localeCompare(current(b.id)[0].savedAt)));
      recentGrid.replaceChildren(...recent.slice(0,8).map(item=>{
        const open=button(null,async()=>{
          if(item.kind==='novel'){await flush();mode='read';history.pushState(null,'','#novel');showNovelRoute(item);}
          else if(isCardWork(item.kind)){await flush();showCharacterRoute(item.id,item.kind);}
          else{await flush();selected=item.id;mode='edit';location.hash=item.kind;}
        });
        open.setAttribute('aria-label',item.title);
        return createOverviewCard({open,cover:workCover(item),title:item.title,date:new Date(current(item.id)[0].savedAt).toLocaleDateString('zh-TW')});
      }));
      if(!recent.length)recentGrid.replaceChildren(createOverviewStatus('empty','尚無最近編輯的作品'));
    };
    homeSort.onchange=()=>{homeBrowse.sort=homeSort.value;compactSort.value=homeBrowse.sort;renderRecent();};
    compactSort.onchange=()=>{homeBrowse.sort=compactSort.value;homeSort.value=homeBrowse.sort;renderRecent();};
    let homePage;
    if(drive){renderRecent();homePage=createOverviewPage('最近編輯',{toolbar,content:recentGrid,className:'home-overview'});}
    else{homePage=createOverviewPage('最近編輯',{toolbar,content:group(el('p','連結 Google Drive 後即可在此管理角色卡、世界觀與小說。'),connectionButton()),className:'home-overview'});}
    if(drive){
      const {menu:addMenu,actions:addActions}=actionMenu('新增作品',{compact:true,className:'home-add-menu'});
      for(const kind of ['character','world','novel','note','presentation'])addActions.append(actionItem('新增'+kinds[kind],kind==='character'?'person':kind,()=>{quickCreate=kind;location.hash=kind;}));
      const addFab=addMenu.querySelector('.work-actions-trigger');addFab.textContent='+';addFab.setAttribute('aria-label','新增作品');addFab.title='新增作品';
      homePage.append(addMenu);
    }
    const homeHeading=homePage.querySelector('.shared-overview-heading');
    homeHeading.append(compactSort);
    const compactViews=segmentedControl('檢視方式',[['grid','網格','overview'],['list','清單','list']],homeBrowse.view,value=>{homeBrowse.view=value;recentGrid.dataset.view=value;homeViews.querySelectorAll('button').forEach((button,index)=>button.setAttribute('aria-pressed',String(index===(value==='grid'?0:1))));},{icon});
    compactViews.classList.add('home-compact-views');homeHeading.append(compactViews);
    app.append(homePage);
    return;
  }
  if (page==='settings') {
    const overview=el('div',null,{className:'settings-page'});
    overview.append(el('h1','帳號與設定'),el('p','管理你的帳號、連線服務及創作資料。',{className:'settings-description'}));
    const section=(title)=>{
      const content=el('div',null,{className:'settings-surface'});
      const block=el('section',null,{className:'settings-section'});
      block.append(el('h2',title),content);overview.append(block);return content;
    };
    const row=(title,description,feature,...actions)=>{
      const item=el('div',null,{className:'settings-row'});
      const copy=el('div',null,{className:'settings-copy'});
      copy.append(el('h3',title));
      if(description)copy.append(el('p',description));
      if(feature){
        const mark=el('span',null,{className:'settings-icon'+(feature==='person'?' settings-avatar':'')});
        if(feature==='google-drive'){
          mark.setAttribute('aria-hidden','true');
          mark.style.width='2.75rem';
          mark.innerHTML='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 87.3 78" width="32" height="29" focusable="false"><path fill="#0066da" d="M6.6 66.85l3.85 6.65a9 9 0 0 0 3.25 3.3L27.45 53H0a9 9 0 0 0 1.2 4.5z"/><path fill="#00ac47" d="M43.65 25L29.9 1.2a9 9 0 0 0-3.25 3.3L1.2 48.5A9 9 0 0 0 0 53h27.45z"/><path fill="#00832d" d="M43.65 25L57.4 1.2A9 9 0 0 0 52.9 0H34.4a9 9 0 0 0-4.5 1.2z"/><path fill="#2684fc" d="M59.85 53h-32.4L13.7 76.8a9 9 0 0 0 4.5 1.2h50.9a9 9 0 0 0 4.5-1.2z"/><path fill="#ea4335" d="M73.6 76.8a9 9 0 0 0 3.25-3.3l9.25-16a9 9 0 0 0 1.2-4.5H59.85z"/><path fill="#ffba00" d="M86.1 48.5L60.65 4.5A9 9 0 0 0 57.4 1.2L43.65 25l16.2 28H87.3a9 9 0 0 0-1.2-4.5z"/></svg>';
        }else icon(mark,feature);
        item.append(mark);
      }
      item.append(copy);
      if(actions.length){const controls=el('div',null,{className:'settings-actions'});controls.append(...actions);item.append(controls);}
      return item;
    };
    const identity=section('帳號');
    if(account.enabled && user) identity.append(row('ORDO 帳號',user.email??'已登入','person',
      button('登出 ORDO',async()=>{await flush();
        if(hasWrites()&&!confirm('尚有操作待同步。登出後可用原帳號在此裝置接續，確定登出？'))return;
        await account.signOut();await changeAccount(null);
      })));
    else {
      identity.append(row('ORDO 帳號',account.enabled?'尚未登入':'中央帳號尚未啟用。','person'));
      if(account.enabled)identity.append(accountLogin());
    }
    const settings=section('連線服務');
    const google=driveBinding?.profile;
    const state=el('span',!user?'尚未登入':({connected:'已連線',reauthorize:'授權失效',initializing:'確認帳號中',restoring:'恢復連線中',localcache:'讀取本機資料中',syncing:'同步中',disconnected:driveBinding===null?'未綁定':'尚未連線'}[driveState]??'需要處理'),{className:'settings-connection',role:'status'});
    state.dataset.state=driveState;
    const driveRow=row('Google Drive',google?(google.emailAddress??google.displayName??'原 Google Drive 帳號'):driveBinding===null?'尚未綁定':!user?'登入後查看綁定帳號':'尚未取得綁定帳號','google-drive',state);
    settings.append(driveRow);
    if(user && !['initializing','restoring','localcache','syncing'].includes(driveState)){
      const actions=[];
      if(driveBinding){
        if(driveState==='reauthorize')actions.push(button('重新授權 Drive',()=>beginDriveAuthorization('reauthorize'),true));
        else if(['network','permission','database','oauth_authorization'].includes(driveState))actions.push(button('檢查 Drive 連線',reconnect));
        if(!['configuration','oauth_client','database'].includes(driveState))actions.push(button('更換綁定帳號',()=>beginDriveAuthorization('switch')));
        const remove=button('解除綁定',removeDriveBinding);remove.classList.add('settings-danger');actions.push(remove);
      }else if(driveState!=='configuration')actions.push(connectionButton());
      const detail=row('管理創作素材與 Drive 存取授權',driveState==='connected'?null:driveMessages[driveState],null,...actions);
      detail.classList.add('settings-drive-detail');settings.append(detail);
    }else settings.append(row(user?driveMessages[driveState]:driveState==='network'?'ORDO 帳號確認失敗，請重試':'登入 ORDO 後可管理 Drive 綁定',null,null,...(!user&&driveState==='network'?[button('重新確認帳號',()=>retryAccountCheck?.(),true)]:[])));
    if(config.drivePreview)settings.append(el('p','此開發預覽使用獨立的 Drive 測試授權。',{className:'settings-environment'}));
    const data=section('資料管理');
    const exportButton=button('匯出創作備份',async()=>{
      await flushRemote();download('fictio-backup.json',{schema:1,revisions:await completeBackup()});
    });
    const restoreButton=button('從備份還原',()=>restoreDialog());
    exportButton.disabled=restoreButton.disabled=!drive;
    data.append(row('匯出創作備份','匯出創作資料與圖片引用，不包含私人原圖','import',exportButton),
      row('從備份還原','從備份新增創作副本，保留原有資料','upload',restoreButton));
    if(!drive)data.append(el('p','連結 Google Drive 後即可使用備份功能。',{className:'settings-environment'}));
    const about=section('關於 FICTIO');
    const aboutLinks=el('nav',null,{className:'settings-links','aria-label':'FICTIO 公開資訊'});
    for(const index of [3,0,1,2,4,5]){
      const [href,label]=publicInfoLinks[index];
      const link=el('a',label,{href});link.append(icon(el('span',null,{className:'settings-chevron'}),'next'));aboutLinks.append(link);
    }
    about.append(aboutLinks);app.append(overview);
    return;
  }
  if(workspaceLoading&&['character','note','presentation','world','novel','templates','trash'].includes(page)){
    app.append(el('p','正在與 Google Drive 核對作品…',{role:'status'}));
    return;
  }
  if (!drive && page==='template') {resourceLibrary();if(!location.hash.split('/')[1])app.append(panel(el('p','連結 Google Drive 後可管理私人模板及下載投稿。'),connectionButton()));return;}
  if (!drive) {app.append(panel(el('p','請先連結 Google Drive 以開啟創作工作區。'),connectionButton()));return;}
  if(page==='trash'){
    const deleted=[...recordIndex().values()].map(rows=>{
      const head=heads(rows)[0].item;
      return head.purged&&!head.purgePending
        ?rows.find(row=>row.item.purgePending)?.item??head:head;
    })
      .filter(item=>item.deleted&&(!item.purged||item.purgePending)
        &&(!item.parent||!current(item.parent)[0]?.item.purged));
    const works=el('section',null,{className:'trash-works'});
    const filter=el('select',null,{ariaLabel:'垃圾桶分類'});
    filter.append(el('option','所有創作項目',{value:''}));
    for(const kind of [...new Set(deleted.map(item=>item.kind))])filter.append(el('option',kinds[kind],{value:kind}));
    const results=el('div',null,{className:'trash-results'});
    const show=()=>{
      const matches=deleted.filter(item=>!filter.value||item.kind===filter.value);
      results.replaceChildren(...(matches.length?matches.map(item=>{
      const revision=current(item.id)[0];
      const parent=item.parent?current(item.parent)[0]?.item:null;
      return panel(el('h3',item.title),el('p',[kinds[item.kind],parent?.title??'創作清單',
        new Date(revision.savedAt).toLocaleString('zh-TW')].join(' · ')),group(...(item.purgePending?[]:[button('預覽',async()=>{
        const [row]=await loadRevisionDetails([revision]);
        if(!results.isConnected)return;
        const full=row.item;
        const view=dialog(full.title);
        if(isCardWork(full.kind))view.append(readCharacter(full));
        else if(full.kind==='world'){
          const child=items('map').find(map=>map.parent===full.id&&!map.deleted);
          if(child)await loadRevisionDetails(current(child.id));
          if(view.isConnected)view.append(readWorld(full));
        }
        else view.append(el('p',full.body||normalizeNovelSettings(full.novel_settings).synopsis||'這個項目沒有正文',{className:'preview'}));
      }),button('還原',async()=>{
        await flush();
        const rows=current(item.id);
        if(rows.length===1&&!rows[0].item.deleted){render();return;}
        if(rows.length!==1)throw new Error('項目狀態已變更，請確認版本');
        const [latest]=rows;
        if(latest.item.purged)throw new Error('此項目已開始永久刪除');
        assertWorkWritable(latest.item);
        edit({...latest.item,deleted:false},[latest.id],undefined,{visibility:true});
        await flush();
        render();
      })]),...(
        activePurges.has(item.id)?[el('span','正在永久刪除',{role:'status'})]:[
          ...(purgeFailures.has(item.id)?[el('p',purgeFailures.get(item.id),{role:'alert'})]:[]),
          button(item.purgePending||purgeFailures.has(item.id)?'重試永久刪除':'永久刪除',()=>permanentlyDeleteWork(item.id)),
        ])));

      }):[el('p',deleted.length?'這個分類沒有創作項目':'垃圾桶沒有創作項目')]));
    };
    filter.onchange=show;
    const moreMenu=actionMenu('垃圾桶更多操作',{compact:true,className:'trash-management-menu'});
    if(deleted.length)moreMenu.actions.append(button('清空垃圾桶',async()=>{
      if(!confirm('永久刪除垃圾桶內所有創作項目、子項目與歷史版本？Google Drive 原圖會保留。'))return;
      const ids=new Set(deleted.map(item=>item.id));
      const roots=deleted.filter(item=>{
        const seen=new Set([item.id]);
        for(let parent=item.parent;parent&&!seen.has(parent);parent=current(parent)[0]?.item.parent){
          if(ids.has(parent))return false;
          seen.add(parent);
        }
        return true;
      });
      await permanentlyDeleteWorks(roots.map(item=>item.id));
    }));
    const content=el('div',null,{className:'trash-overview-content'});content.append(results);
    works.append(createOverviewPage('垃圾桶',{action:deleted.length?moreMenu.menu:null,
      toolbar:createOverviewToolbar({primary:[filter]}),content,className:'trash-overview'}));
    show();
    app.append(works);
  } else if (page==='assets') void assetsView();
  else if(page==='template')resourceLibrary();
  else if(page==='templates')editor('template');
  else if (Object.hasOwn(kinds,page))editor(page);
}
window.addEventListener('scroll',()=>{
  const header=document.querySelector('.site-header');
  const current=window.scrollY;
  const previous=Number(header.dataset.scrollY??0);
  if(narrowNav.matches&&current>72&&current>previous+2)header.dataset.titleHidden='true';
  else if(current<previous-2||current<24)delete header.dataset.titleHidden;
  header.dataset.scrollY=String(current);
  const browse=browserStates.get(route()==='templates'?'template':route());
  if(browse&&document.querySelector('.workspace[data-editing="false"]'))browse.scroll=window.scrollY;
},{passive:true});
window.addEventListener('hashchange',async event=>{
  closeAccountMenu();
  try{
    await mapWorkspace?.flush();
    if(/^#(?:character|note|presentation)\//.test(new URL(event.oldURL).hash))await flush();
  }catch(error){
    history.replaceState(null,'',event.oldURL);handleDriveError(error);return;
  }
  if(isCardWork(route())&&event.oldURL!==event.newURL)mode='edit';
  query='';
  workListOpen=undefined;
  if(narrowNav.matches)setNavigation(false);
  if(route()!=='world'&&mapSetup){if(selected===mapSetup.id)selected=undefined;mapSetup=undefined;}
  render();
});
function handleDriveError(error){
  if(error instanceof DriveConnectionError){
    driveFailure(error);
    if((!drive||route()==='settings') && !['binding_changed','interrupted','cancelled'].includes(error.code))render();
  }
  else say(error.message);
}
let returnedAt=-Infinity,returnCheck;
function refreshOnReturn(){
  if(document.visibilityState!=='visible'||performance.now()-returnedAt<3000||returnCheck)return;
  if(performance.now()-lastRefresh<3000)return;
  returnedAt=performance.now();
  if(!user||route()==='share'||driveAttempt)return;
  const owner=user.id;
  returnCheck=account.drive('status',owner).then(({binding})=>{
    if(user?.id!==owner)return;
    if(!drive || binding?.id!==driveBinding?.id || driveState!=='connected')return connectDrive();
    return refresh();
  }).then(changed=>{
    if(changed&&refreshCanRender())render();
  }).catch(error=>{if(user?.id===owner)handleDriveError(error);}).finally(()=>{returnCheck=undefined;});
}
window.addEventListener('focus',refreshOnReturn);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible') refreshOnReturn();});
window.addEventListener('offline',()=>{
  preserveDraft();
  if(drive)setDriveState('network');
  if (draft) say('網路已中斷，未儲存的修改已保留');
});
window.addEventListener('online',()=>{void connectDrive();void activeResourceDraft?.flush().catch(error=>say(error.message));});
window.addEventListener('beforeunload',event=>{if(draft||staging||activeResourceDraft?.hasChanges()){event.preventDefault();event.returnValue='';}});
let retryAccountCheck;
render();
if (account.enabled) {
  let accountCheck, observedId, authEpoch=0;
  const syncAccount = () => {
    const epoch=authEpoch;
    if(accountCheck?.epoch===epoch)return accountCheck.task;
    const task=(async()=>{
      let next, initial;
      if(location.hash!=='#settings/drive-return'&&route()!=='share'){
        const candidate=await account.sessionUser().catch(()=>null);
        if(epoch!==authEpoch)return;
        if(candidate){
          // The connection API already verifies the ORDO token against the
          // central auth service. A stored user is usable only for that owner.
          initial=await account.drive('session',candidate.id)
            .then(value=>({value,owner:candidate.id}),error=>({error,owner:candidate.id}));
          if(initial.value?.owner===candidate.id)next=candidate;
        }
      }
      next??=await account.user();
      if(epoch!==authEpoch)return;
      if(!next&&!user){setDriveState('disconnected');render();return;}
      return changeAccount(next,initial&&next&&initial.owner===next.id?async()=>{
        if(initial.error)throw initial.error;
        return initial.value;
      }:undefined);
    })().catch(error=>{if(epoch===authEpoch){setDriveState('network');say(error.message,'drive');render();}})
      .finally(()=>{if(accountCheck?.task===task)accountCheck=undefined;});
    accountCheck={epoch,task};
    return task;
  };
  retryAccountCheck=syncAccount;
  account.watch(id=>{
    const previous=observedId;
    observedId=id;
    if(id===null||previous!==undefined&&id!==previous)authEpoch++;
    if(id===null){
      if(user)void changeAccount(null);
      else if(driveState==='initializing'){setDriveState('disconnected');render();}
    }else if(user&&id!==user.id){
      void changeAccount(null).then(syncAccount).catch(error=>say(error.message));
    }else if(!user)void syncAccount();
  });
  void syncAccount();
}

