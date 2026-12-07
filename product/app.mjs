import config from './config.mjs';
import {authorize} from './drive.mjs';
import {account} from './account.mjs';
import {createCreativeDataAccess} from './data-access.mjs';
import {characterDataForItem,withCharacterData,snapshotCharacterTemplate,instantiateCharacterTemplate,worldDataForItem,withWorldData,remapWorkAssets} from './character-data.mjs';
import {renderCharacterEditor} from './character-editor.mjs';
import {builtInCharacterData,characterTemplateOptions} from './character-templates.mjs';
import {instantiateBoundCharacter,updateBoundCharacter,summarizeCharacterTemplateUpdate} from './character-template-update.mjs';
import {createResourceDraftAutosave} from './resource-draft.mjs';
import {reserveResourceDownload} from './resource-download.mjs';
import {normalizeNovelSettings,orderedNovelChapters,chapterNeighbors,wordCount,parseNovelBody,novelReaderStyle,isSupportedNovelCover,novelCoverAsset} from './novel-editor.mjs';
import {applyHeightSession,heightSessionDrawing} from '../src/features/worldMap/heightSession.ts';
import {unwrapRing} from '../src/features/worldMap/globalMapGeometry.ts';
import {patchSessionRiver,deleteSessionRiver,addSessionRiver} from '../src/features/worldMap/riverSession.ts';
import {changeHumanGeography,emptyHuman,humanLayerLabels} from './map-human.mjs';
import {requestMap,drawMap,normalizeMapView,panMapView,zoomMapView,centerMapView,mapLegendItems,availableMapModes} from './map.mjs';
import {kinds,createItem,revision,heads,validRevision,cloneSubtree,remapWorldMapBlocks} from './model.mjs';

const mapOverlays=[['borders','國界'],['names','地名'],['geology','地質疊圖']];

const app = document.querySelector('#app');
const status = document.querySelector('#status');
const navToggle=document.querySelector('#navigation-toggle');
const shell=document.querySelector('.shell');
const narrowNav=matchMedia('(max-width: 850px)');
let workListOpen, mapSetup, quickCreate;
function setNavigation(open){
  shell.dataset.navOpen=String(open);
  navToggle.setAttribute('aria-expanded',String(open));
}
setNavigation(!narrowNav.matches);
navToggle.addEventListener('click',()=>setNavigation(shell.dataset.navOpen!=='true'));
narrowNav.addEventListener('change',event=>setNavigation(!event.matches));
const labels = {character:'角色卡',novel:'小說',world:'世界觀',template:'創作資源庫',templates:'私人模板',assets:'素材管理',trash:'垃圾桶'};
let drive, dataAccess, profile, folders, folder, records = [], selected, draft, timer, saving, pending, query = '', mode = location.hash.startsWith('#novel/')?'read':'edit';
let external = [], user;
const driveConnections = new Map();
const heightSessions = new Map();
window.addEventListener('beforeunload',event=>{
  if([...heightSessions.values()].some(session=>session.value!==session.base)){event.preventDefault();event.returnValue='';}
});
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
      catch{say('瀏覽器無法暫存地圖草稿，請在離開前儲存。');}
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
const say = message => { status.textContent = message; };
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
    try { await action(); } catch(error) { say(error.message); }
    finally { node.disabled = false; }
  };
  return node;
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

function updateMapLegend(host,mode,drawing) {
  const rows=mapLegendItems(mode,drawing.climate?.codes,drawing.natural?.ecosystems);
  host.hidden=!rows.length;
  if(!rows.length){host.replaceChildren();return;}
  const list=el('ul',null,{className:'map-legend-list'});
  for(const row of rows){
    const swatch=el('span',null,{className:'map-legend-swatch'});swatch.style.backgroundColor=row.color;
    const item=el('li',null);item.append(swatch,el('span',row.label));list.append(item);
  }
  host.replaceChildren(el('h3','地圖圖例'),list);
}
function updateMapModeSelect(select,drawing,mode) {
  if(!select)return;
  const options=availableMapModes(drawing);
  select.replaceChildren(...options.map(([value,label])=>el('option',label,{value})));
  select.value=options.some(([value])=>value===mode)?mode:'terrain';
}
function panel(...nodes) {
  const node = el('section',null,{className:'panel'});
  node.append(...nodes);
  return node;
}
function input(title,value,change,tag='input') {
  const label = el('label',title);
  const field = el(tag,null,{value});
  field.oninput = () => change(field.value);
  label.append(field);
  return label;
}
function route() { return location.hash.slice(1).split('/')[0] || 'home'; }
function versions(id) { return records.filter(row => row.item.id === id); }
function current(id) { return heads(versions(id)); }
function items(kind) {
  return [...new Set(records.map(row => row.item.id))].map(id => current(id)[0].item)
    .filter(item => !kind || item.kind === kind);
}
function download(name, object) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(object,null,2)],{type:'application/json'}));
  el('a',null,{href:url,download:name}).click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}
async function connect() {
  if (account.enabled && !user) throw new Error('請先登入 ORDO 帳號');
  const generation = accountGeneration;
  if (!config.drivePreview) throw new Error('中央帳號尚未啟用，請使用有授權的開發預覽');
  while (saving) await saving;
  const next = await authorize();
  const identity = await next.identity();
  if (generation !== accountGeneration) throw new Error('ORDO 帳號已變更，請重新連結');
  const existing = profile ?? driveConnections.get(user?.id)?.profile;
  if (existing && existing.permissionId !== identity.permissionId) {
    throw new Error('請選回原本的 Drive 帳號。切換帳號前請先儲存並中斷連結。');
  }
  for (const [owner,connection] of driveConnections) {
    if (owner!==user?.id && connection.profile.permissionId===identity.permissionId) {
      throw new Error('此 Drive 已在目前工作階段綁定其他 ORDO 帳號');
    }
  }
  if (user) await next.share(account.share,'bind_drive',user.id,{expectedOwner:user.id});
  const access = createCreativeDataAccess(next);
  const [space, latest] = await Promise.all([access.openWorkspace(),access.listRevisions()]);
  if (generation !== accountGeneration) throw new Error('ORDO 帳號已變更，請重新連結');
  drive = next;
  dataAccess = access;
  profile = identity;
  folders = space;
  folder ??= space.assets.id;
  records = latest;
  if (user) driveConnections.set(user.id,{drive,dataAccess,profile,folders});
  recoverDraft();
  say(draft?'已找回尚未儲存的草稿':'已連結 Google Drive');
  render();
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
          const snapshot=attempt.includesDraft ? draft : {item:attempt.row.item,parents:attempt.row.parents};
          pending={row:attempt.row,file:attempt.file,snapshot};
        }
      }
    } catch {}
  }
}
async function changeAccount(next) {
  if ((user?.id ?? null) === (next?.id ?? null)) return;
  preserveDraft();
  clearTimeout(timer);
  const generation=++accountGeneration;
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  heightSessions.clear();
  drive=dataAccess=profile=folders=folder=selected=draft=pending=undefined;
  records=[];external=[];query='';
  user=next;
  say('');
  render();
  const connection=next && driveConnections.get(next.id);
  if (!connection) return;
  const latest=await connection.dataAccess.listRevisions();
  if (generation!==accountGeneration) return;
  ({drive,dataAccess,profile,folders}=connection);
  folder=folders.assets.id;
  records=latest;
  recoverDraft();
  render();
}
async function refresh() {
  if (!drive) return;
  const client = drive;
  const access = dataAccess;
  const latest = await access.listRevisions();
  if (client !== drive || access !== dataAccess) return;
  // Keep a write acknowledged while this read was in flight.
  const merged = new Map([...records,...latest].map(row => [row.id,row]));
  records = [...merged.values()];
  if (selected && !draft && !app.contains(document.activeElement) && !document.querySelector('dialog[open]')) render();
}
function edit(item,parents=current(item.id).map(row => row.id),onSave) {
  if (draft && draft.item.id !== item.id) throw new Error('請先儲存目前的草稿');
  draft = {item:structuredClone(item),parents,onSave};
  selected = item.id;
  say('有尚未儲存的變更');
  preserveDraft();
  clearTimeout(timer);
  timer = setTimeout(() => flush().catch(error => say(error.message)),850);
}
async function flush() {
  clearTimeout(timer);
  while (saving) await saving;
  if (!draft) return;
  const generation = accountGeneration;
  const client = drive;
  if (!client) throw new Error('請連結 Google Drive 後再儲存');
  if (!pending) pending = {snapshot:draft,row:revision(draft.item,draft.parents)};
  const attempt=pending;
  const snapshot=attempt.snapshot;
  say('正在儲存…');
  saving = (async () => {
    attempt.file ??= await dataAccess.reserveRevision();
    if (generation!==accountGeneration || client!==drive) return;
    preserveDraft();
    const row = await dataAccess.saveRevision(snapshot.item,snapshot.parents,attempt.row,attempt.file);
    if (generation!==accountGeneration || client!==drive) return;
    const index=records.findIndex(previous=>previous.id===row.id);
    if (index===-1) records.push(row);
    else records[index]=row;
    snapshot.onSave?.(row);
    if (draft === snapshot) draft = null;
    else if (draft?.item.id === row.item.id) draft.parents = [row.id];
    pending = null;
    preserveDraft();
    say('已儲存至 Google Drive');
    if (user && row.item.kind==='character' && !row.item.deleted) {
      try {
        const state=await shareStatus(row.item.id);
        if (state.published && row.parents.includes(state.revision)) await writeShare('update',row,state);
        else if(state.published && state.revision!==row.id) say('已儲存至 Google Drive，請確認版本後同步公開內容');
      } catch(error) {
        say('已儲存至 Google Drive。'+error.message);
      }
    }
  })();
  try { await saving; } finally { saving = null; }
  if (draft) await flush();
}
async function switchItem(id) {
  await flush();
  if(mapSetup?.id!==id)mapSetup=undefined;
  selected = id;
  mode = 'edit';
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
  return !type.deleted && type.id!==item.id && ['character','world','novel','map'].includes(type.kind);
}
function characterPhotoPreview(image,file,item,publicReader=false){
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
    image.onclick=enlarge;
    image.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();enlarge();}};
  }
  if(publicReader){if(file.url)image.src=file.url;return;}
  const client=drive,access=dataAccess;
  if(!access){image.hidden=true;return;}
  void access.readProjectAsset(file,item,folders).then(blob=>{
    if(client!==drive||!image.isConnected||image.dataset.assetId!==file.id)return;
    const url=URL.createObjectURL(blob);
    image.onload=()=>URL.revokeObjectURL(url);
    image.onerror=()=>URL.revokeObjectURL(url);
    image.src=url;
  }).catch(error=>{
    if(image.isConnected){image.alt=(file.name??'作品圖片')+'（'+error.message+'）';}
  });
}
function readCharacter(card,publicReader=false) {
  const item={...card,kind:card.kind??'character'};
  const profile=characterDataForItem(item);
  return panel(renderCharacterEditor(item,profile,{mode:'read',onWardrobe:publicReader?()=>publicWardrobe(card):()=>privateWardrobe(item,'read'),onAssetPreview:(image,file)=>characterPhotoPreview(image,file,item,publicReader)}));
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
  return wardrobeLayout(outfits,gallery);
}
function privateWardrobe(item,mode,onSave){
  const host=el('div');
  queueMicrotask(()=>{if(host.isConnected)void openCharacterWardrobe(item,host,mode,onSave);});
  return host;
}
function readWorld(item){
  return panel(renderCharacterEditor(item,worldDataForItem(item),{
    mode:'read',
    onAssetPreview:(image,file)=>characterPhotoPreview(image,file,item),
    onWorldMap:({component})=>{
      const host=el('div',null,{className:'world-map-block'});
      const map=items('map').find(candidate=>candidate.id===component.mapId&&candidate.parent===item.id&&!candidate.deleted);
      if(!map?.project){host.append(el('p','世界地圖尚未建立或目前沒有可閱讀的地圖。'));return host;}
      const canvas=el('canvas',null,{width:960,height:480,ariaLabel:'世界地圖預覽'});
      const display={...map.mapDisplay,...component.mapView};
      const options={...display,human:map.project.humanGeography,view:normalizeMapView(display.view)};
      let drawing;
      const redraw=()=>{if(drawing)drawMap(canvas,drawing,options);};
      const controls=group();
      for(const [key,label] of mapOverlays){
        const toggle=el('input',null,{type:'checkbox',checked:Boolean(options[key])});
        const field=el('label',label);field.append(toggle);controls.append(field);
        toggle.onchange=()=>{options[key]=toggle.checked;redraw();};
      }
      host.append(controls,canvas,button('全螢幕檢視地圖',()=>openFullMap(canvas,map.title,
        ()=>options.view,view=>{options.view=view;redraw();})));
      loadSavedMap(map.project,host,value=>{drawing=value;redraw();});
      return host;
    },
  }));
}


async function openCharacterWardrobe(item,host,editorMode,onSave){
  host.querySelector('[data-character-wardrobe]')?.remove();
  const view=panel(el('p','正在讀取角色衣櫃…'));
  view.dataset.characterWardrobe='1';
  host.append(view);
  try{
    await flush();
    const client=drive;
    const root=await dataAccess.projectMaterialFolder(item,folders,{create:editorMode!=='read'});
    if(!root)throw new Error('找不到角色專屬素材資料夾');
    const children=await dataAccess.listAssets(root.id);
    const wardrobe=children.find(file=>file.mimeType==='application/vnd.google-apps.folder'&&
      file.appProperties?.fictioFolder==='work-'+item.id+':wardrobe');
    if(!wardrobe)throw new Error('找不到衣櫃資料夾');
    let outfits=(await dataAccess.listAssets(wardrobe.id))
      .filter(file=>file.mimeType==='application/vnd.google-apps.folder')
      .sort((a,b)=>a.name.localeCompare(b.name,'zh-TW'));
    let profile=characterDataForItem(current(item.id)[0]?.item??item);
    const sortOutfits=()=>{
      const order=profile.wardrobe?.order??[];
      const rank=id=>order.includes(id)?order.indexOf(id):order.length;
      outfits.sort((a,b)=>rank(a.id)-rank(b.id)||a.name.localeCompare(b.name,'zh-TW'));
    };
    sortOutfits();
    let selectedId=profile.wardrobe?.selectedOutfitFolderId;
    if(!outfits.some(folder=>folder.id===selectedId))selectedId=outfits[0]?.id??null;
    const editable=editorMode!=='read';
    let keepMaterialsOpen=true;
    let request=0;
    const saveWardrobe=async changes=>{
      await flush();
      if(client!==drive||!view.isConnected)return;
      const rows=current(item.id);
      if(rows.length!==1||rows[0].item.deleted)throw new Error('請先確認角色卡版本');
      const row=rows[0],data=characterDataForItem(row.item);
      profile={...data,wardrobe:{...data.wardrobe,...changes}};
      edit(withCharacterData(row.item,profile),[row.id],onSave);
      await flush();
    };
    const saveSelection=async id=>{
      selectedId=id;
      if(editable)await saveWardrobe({selectedOutfitFolderId:id});
      await show();
    };
    const show=async()=>{
      if(!view.isConnected||client!==drive)return;
      const generation=++request;
      const outfit=outfits.find(folder=>folder.id===selectedId);
      const foldersWithImages=await Promise.all(outfits.map(async folder=>[folder.id,
        (await dataAccess.listAssets(folder.id)).filter(file=>file.mimeType?.startsWith('image/'))]));
      if(!view.isConnected||client!==drive||generation!==request)return;
      const images=new Map(foldersWithImages),files=images.get(outfit?.id)??[];
      const list=el('div',null,{className:'wardrobe-outfits'});
      for(const folder of outfits){
        const choose=button(folder.name,()=>saveSelection(folder.id));
        const imagesOfOutfit=images.get(folder.id);
        const cover=imagesOfOutfit.find(file=>file.id===profile.wardrobe?.covers?.[folder.id])??imagesOfOutfit[0];
        if(cover){
          const thumbnail=el('img',null,{alt:'',loading:'lazy'});
          characterPhotoPreview(thumbnail,cover,item);
          choose.prepend(thumbnail);
        }
        choose.setAttribute('aria-pressed',String(folder.id===selectedId));
        list.append(choose);
      }
      const gallery=el('div',null,{className:'wardrobe-gallery'});
      for(const file of files){
        const card=el('div',null,{className:'wardrobe-image'});
        const image=el('img',null,{alt:file.name,loading:'lazy'});
        image.onerror=()=>{image.alt=file.name+'（無法預覽）';};
        const open=button('檢視原圖',()=>preview(file,item));
        card.append(image,el('p',file.name),open);gallery.append(card);
        characterPhotoPreview(image,file,item);
        if(editable)card.append(button('設為套裝封面',async()=>{
          await saveWardrobe({covers:{...profile.wardrobe?.covers,[outfit.id]:file.id}});await show();
        }));
      }
      const controls=[];
      if(editable){
        controls.push(button('新增套裝',async()=>{
          const name=prompt('輸入套裝名稱','新套裝')?.trim();
          if(!name)return;
          if(outfits.some(folder=>folder.name.toLocaleLowerCase('zh-TW')===name.toLocaleLowerCase('zh-TW')))
            throw new Error('此套裝名稱已存在');
          const created=await dataAccess.createFolder(name,wardrobe.id);
          outfits=[...outfits,created].sort((a,b)=>a.name.localeCompare(b.name,'zh-TW'));
          await saveSelection(created.id);
        },true));
        if(outfit)controls.push(button('重新命名套裝',async()=>{
          const name=prompt('重新命名套裝',outfit.name)?.trim();
          if(!name||name===outfit.name)return;
          if(outfits.some(folder=>folder.id!==outfit.id&&folder.name.toLocaleLowerCase('zh-TW')===name.toLocaleLowerCase('zh-TW')))
            throw new Error('此套裝名稱已存在');
          const updated=await dataAccess.renameFolder(outfit,name,wardrobe.id);
          outfits=outfits.map(folder=>folder.id===outfit.id?updated:folder)
            .sort((a,b)=>a.name.localeCompare(b.name,'zh-TW'));
          sortOutfits();await show();
        }));
        if(outfit)controls.push(button('新增套裝圖片',async()=>{
          const picked=await dataAccess.selectExternalImages(config.pickerKey);
          if(!picked.length||client!==drive||!view.isConnected)return;
          const published=user?await shareStatus(item.id):null;
          if(published?.published&&!confirm('這張角色卡目前已公開。要將選取的圖片匯入公開的角色素材資料夾嗎？'))return;
          if(client!==drive||!view.isConnected)return;
          const imported=[];
          for(const file of picked)imported.push(await dataAccess.importProjectImage(file,outfit));
          await flush();
          const row=current(item.id)[0],assets=row.item.assets??[];
          edit({...row.item,assets:[...new Map([...assets,...imported].map(file=>[file.id,file])).values()]},[row.id],onSave);
          await flush();await show();
        }));
      }
      const top=el('div',null,{className:'wardrobe-toolbar'});
      if(controls.length)top.append(...controls);
      if(!outfits.length)list.append(el('p','尚未建立套裝'));
      if(!files.length)gallery.append(el('p','此套裝尚無圖片'));
      const materialTools=[];
      if(editable&&outfit){
        const upload=el('input',null,{type:'file',accept:'image/*',multiple:true});
        const uploadLabel=el('label','上傳套裝圖片');uploadLabel.append(upload);
        upload.onchange=()=>void (async()=>{
          try{
            const published=user?await shareStatus(item.id):null;
            if(published?.published&&!confirm('這張角色卡目前已公開。要將選取的圖片上傳至公開的角色素材資料夾嗎？'))return;
            for(const file of Array.from(upload.files??[])){
              if(client!==drive||!view.isConnected)return;
              await dataAccess.uploadAsset(file,outfit.id);
            }
            await saveWardrobe({});await show();
          }catch(error){say(error.message);}
          finally{upload.value='';}
        })();
        materialTools.push(uploadLabel);
        const index=outfits.indexOf(outfit);
        for(const [delta,label] of [[-1,'套裝前移'],[1,'套裝後移']]){
          if(!outfits[index+delta])continue;
          top.append(button(label,async()=>{
            const order=outfits.map(folder=>folder.id);
            [order[index],order[index+delta]]=[order[index+delta],order[index]];
            await saveWardrobe({order});sortOutfits();await show();
          }));
        }
        top.append(button('移至素材垃圾桶',async()=>{
          if(!confirm('將套裝連同圖片移至 FICTIO 素材垃圾桶？'))return;
          const referenced=new Set((current(item.id)[0]?.item.assets??[]).map(file=>file.id));
          const check=async folder=>{
            for(const child of await dataAccess.listAssets(folder)){
              if(referenced.has(child.id))throw new Error('此套裝含有角色卡正在使用的素材，請先移除圖片引用');
              if(child.mimeType==='application/vnd.google-apps.folder')await check(child.id);
            }
          };
          await check(outfit.id);
          if(client!==drive||!view.isConnected)return;
          await dataAccess.moveAsset(outfit,folders.trashAssets?.id??folders.trash.id,
            {appProperties:{originalParent:wardrobe.id,fictioOutfit:'1'}});
          outfits=outfits.filter(value=>value.id!==outfit.id);
          await saveSelection(outfits[Math.min(index,outfits.length-1)]?.id??null);
        }));
      }
      const oldMaterials=view.querySelector('.wardrobe-materials');
      if(oldMaterials)keepMaterialsOpen=oldMaterials.open;
      const layout=wardrobeLayout(list,gallery,materialTools);
      layout.querySelector('.wardrobe-materials').open=keepMaterialsOpen;
      view.replaceChildren(top,layout);
    };
    await show();
  }catch(error){
    view.replaceChildren(el('p',error.message),button('重試載入衣櫃',()=>openCharacterWardrobe(item,host,editorMode,onSave)));
  }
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
  return group(button('使用 Google 登入',()=>account.signIn(),true),form);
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
  let projectFolder;
  if(operation==='publish'||operation==='update'){
    if(!access)throw new Error('請先連結 Google Drive');
    const folder=await access.activeProjectFolder(row.item,folders,{create:allowCreate});
    if(owner!==user?.id||client!==drive||access!==dataAccess)throw new Error('帳號已切換，請重新操作');
    projectFolder=folder.id;
  }
  const details={expectedOwner:owner,generation:state.generation,cardFile:row.storageFileId,revision:row.id,allowCreate,projectFolder};
  return client?access.sharePublication(account.share,operation,id,details):account.share(operation,id,details);
}

async function publicationPanel(host,id) {
  if (!user) return;
  try {
    const state=await shareStatus(id);
    if (!host.isConnected) return;
    const row=()=>current(id)[0];
    host.append(el('p',state.published?'角色卡已公開':'角色卡為私人'));
    if (state.published) host.append(el('a','開啟公開角色卡',{href:'#share/'+id,target:'_blank',rel:'noopener'}));
    host.append(button(state.published?'同步公開內容':'公開角色卡',async()=>{
      await flush();
      await refresh();
      if (current(id).length!==1) throw new Error('請先處理角色卡版本衝突');
      if (!confirm('公開整張角色卡？這張角色卡的 Drive 素材資料夾與其內容（包含未放在卡面上的檔案）會設為知道連結者可查看。')) return;
      await writeShare(state.published?'update':'publish',row(),await shareStatus(id),{allowCreate:true});
      render();
    },true));
    if (state.published) host.append(button('取消公開',async()=>{
      if (!confirm('關閉公開網址並撤回 FICTIO 建立的素材分享權限？您在 Google Drive 自行建立的共用會保留。')) return;
      const result=await writeShare('revoke',row(),await shareStatus(id));
      say(result.cleanupPending?'公開網址已關閉，部分圖片權限仍待處理':
        result.retainedImages?'公開網址已關閉。Drive 既有共用權限仍可能讓圖片或資料夾被讀取。':'已取消公開');
      render();
    }));
    if (state.cleanupPending) host.append(button('重試清理圖片權限',async()=>{
      const result=await writeShare('cleanup',row(),await shareStatus(id));
      say(result.cleanupPending?'部分圖片權限仍待處理，請確認原 Drive 帳號及分享設定':'圖片權限已清理');
      render();
    }));
  } catch(error) {
    if (host.isConnected) host.append(el('p',error.message));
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
 const content=renderCharacterEditor(editorItem,structure,{mode:'layout',onChange:updateStructure,onSave:async data=>{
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
 const host=panel(el('h2','公開創作資源'));
 const category=el('select',null,{ariaLabel:'資源類別'});
 category.append(el('option','角色卡模板',{value:'character'}),el('option','世界觀模板',{value:'world'}));category.value=resourceCategory;
 const filter=el('select',null,{ariaLabel:'投稿篩選'});
 filter.append(el('option','全部',{value:'all'}),el('option','官方',{value:'official'}),el('option','投稿',{value:'submissions'}));filter.value=resourceFilter;
 const search=el('input',null,{type:'search',placeholder:'搜尋名稱、說明或作者',value:resourceQuery,ariaLabel:'搜尋資源',maxLength:120});
 const list=el('div',null,{className:'stack list'});
 const own=el('div',null,{className:'stack list'});
 const controls=group(category,filter,search,button('搜尋',()=>{offset=0;return loadResources();}));
 const navigation=group();
 host.append(resourceId?el('a','返回公開資源清單',{href:'#template'}):controls,list,navigation);
 host.append(el('a','管理私人模板',{href:'#templates'}));
 const myButton=button(resourceOwner?'管理我的投稿':'登入後管理投稿',async()=>{
  if(!user){app.append(panel(el('h2','登入 ORDO'),accountLogin()));return;}
  await loadOwn();
 });
 host.append(myButton,own);
 category.onchange=()=>{resourceCategory=category.value;offset=0;void loadResources();};
 filter.onchange=()=>{resourceFilter=filter.value;offset=0;void loadResources();};
 search.oninput=()=>{resourceQuery=search.value;};
 search.onkeydown=event=>{if(event.key==='Enter'){offset=0;void loadResources();}};
 if(resourceOwner)void account.resource('admin_status',{}, {expectedOwner:resourceOwner}).then(result=>{
  if(!host.isConnected||!result?.admin)return;
  administrator=true;
  host.append(button('管理檢舉',async()=>{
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
  list.replaceChildren(el('p','載入資源…'));navigation.replaceChildren();
  try{
   const rows=await account.resourceList(resourceId?{id:resourceId}:{category:resourceCategory,filter:resourceFilter,q:resourceQuery,offset});
   if(!list.isConnected||request!==requestNumber)return;
   if(!resourceId&&offset>0)navigation.append(button('上一頁',()=>{offset=Math.max(0,offset-24);return loadResources();}));
   if(!resourceId&&rows.length===24&&offset<9976)navigation.append(button('下一頁',()=>{offset+=24;return loadResources();}));
   list.replaceChildren(...(rows.length?rows.map(row=>{
    const title=el('h3');
    title.append(el('a',row.title+(row.official?'・官方':''),{href:'#template/'+row.id}));
    const card=panel(title,
      el('p',(row.category==='character'?'角色卡':'世界觀')+'・作者 '+row.author_name+'・v'+row.version_number+'・下載 '+row.download_count+' 次'),
      el('p',row.summary||'沒有補充說明'),el('p','包含 '+row.structure_preview.sections+' 個區塊、'+row.structure_preview.tabs+' 個分頁'));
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
       const local=current(matching.id)[0];
       if(!local||local.item.deleted)throw new Error('找不到私人模板');
       const data=row.category==='world'?result.payload.world_data:result.payload.character_data;
       if(!data)throw new Error('此資源的資料格式與模板種類不符');
       edit({...local.item,character_data:structuredClone(data),templateSourceSnapshot:structuredClone(data),templateSourceVersionId:result.version_id,templateSourceVersionNumber:result.version_number,templateCategory:row.category},[local.id]);
       await flush();say('私人模板已手動更新；已建立的角色卡或世界觀不會變更');render();
      }));
    }else if(!matches.length){
     card.append(button(drive?'下載為私人模板':'連結 Drive 後下載',async()=>{
      if(!user)throw new Error('請先登入 ORDO 帳號');
      if(!drive){await connect();return;}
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
   }):[el('p','目前沒有符合條件的投稿')]));
  }catch(error){if(request===requestNumber)list.replaceChildren(el('p',error.message));}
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
      modal.append(base,button('預覽所選模板結構',()=>{
       if(base.value==='local'&&local){
        const item=current(local.id)[0]?.item;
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
        const item=current(local.id)[0]?.item;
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
 app.append(host);
 void loadResources();
}

function editor(k) {
  const active = draft && draft.item.id === selected ? draft.item : current(selected)[0]?.item ?? (mapSetup?.id===selected?mapSetup:undefined);
  const search = input('搜尋'+kinds[k],query,value => {
    query=value;
    showItems();
  });
  const newEntry = async (kind,parent = null,templateId) => {
    await flush();
    const item = createItem(kind,parent);
    item.title = '未命名'+kinds[kind];
    if(kind==='character'&&templateId) item.character_data=builtInCharacterData(templateId,item.id,item.title);
    if(kind==='map'){mapSetup=item;selected=item.id;}
    else edit(item,[]);
    mode = 'edit';
    if(kind==='novel')showNovelRoute(item);
    else render();
  };
  const duplicateItem = async source => {
    await flush();
    const snapshot=items(),ids=new Map();
    const originals=new Map(snapshot.map(item=>[item.id,item]));
    const copies=cloneSubtree(snapshot,source.id,ids);
    const sources=new Map([...ids].map(([id,copyId])=>[copyId,originals.get(id)]));
    await saveCopiedWorks(copies.map(item=>revision(item,[])),sources);
    selected=copies[0].id;
    mode='edit';
    say('已建立完整且獨立的副本');
    if(copies[0].kind==='novel')showNovelRoute(copies[0]);
    else render();
  };
  const rows = entries => entries.map(item=>{
    const open=button(item.title,async()=>{
      if(item.kind!=='novel'){
        if(matchMedia('(max-width: 850px)').matches)workListOpen=false;
        await switchItem(item.id);return;
      }
      await flush();
      mode='read';
      showNovelRoute(item,{replace:active?.kind==='novel'});
    });
    open.classList.add('work-list-link');
    if(item.id===active?.id)open.setAttribute('aria-current','true');
    const more=el('details',null,{className:'work-list-more'});
    more.append(el('summary','更多',{ariaLabel:item.title+'的管理操作'}),
      button('複製',()=>duplicateItem(item)),
      button('重新命名',async()=>{
        const title=prompt('作品名稱',item.title)?.trim();
        if(!title||title===item.title)return;
        await flush();
        const heads=current(item.id);
        if(heads.length!==1||heads[0].item.deleted)throw new Error('請先確認作品版本');
        const source=heads[0].item;
        const renamed=source.kind==='character'
          ?withCharacterData({...source,title},{...characterDataForItem(source),basic:{...characterDataForItem(source).basic,name:title}})
          :{...source,title};
        edit(renamed,[heads[0].id]);await flush();render();
      }));
    const row=el('div',null,{className:'work-list-row'});
    row.append(open,more);return row;
  });
  const list = el('div',null,{className:'stack list'});
  const sort = el('select',null,{ariaLabel:'排序'});
  sort.append(el('option','最近更新',{value:'updated'}),el('option','名稱',{value:'title'}));
  sort.value = sortOrder;
  sort.onchange = () => { sortOrder=sort.value; showItems(); };
  function showItems() {
    const matches=items(k).filter(item=>!item.deleted && item.title.toLocaleLowerCase().includes(query.toLocaleLowerCase()));
    matches.sort((a,b)=>sortOrder==='title' ? a.title.localeCompare(b.title,'zh-TW') :
      current(b.id)[0].savedAt.localeCompare(current(a.id)[0].savedAt));
    list.replaceChildren(...(matches.length ? rows(matches) : [el('p',query?'沒有符合的項目':'尚無'+kinds[k])]));
  }
  showItems();
  const left = panel(search,sort,list);
  if (k==='template') {
    left.prepend(el('h2','私人模板清單'));
    left.append(el('p','從角色卡的編輯工作區儲存模板。'));
  } else {
    const create=()=>{
      if(k!=='character')return newEntry(k);
      const modal=dialog('選擇角色卡模板');
      const options=el('select',null,{ariaLabel:'角色卡模板'});
      for(const [id,label] of characterTemplateOptions)options.append(el('option',label,{value:id}));
      modal.append(options,button('建立角色卡',async()=>{
        await newEntry('character',null,options.value);
        if(modal.open)modal.close();
      },true));
    };
    left.insertBefore(group(button('新增'+kinds[k],create,true)),list);
    if(quickCreate===k){
      quickCreate=undefined;
      queueMicrotask(()=>void Promise.resolve().then(create).catch(error=>say(error.message)));
    }
  }
  const right = panel();
  const workspace = el('div',null,{className:'workspace'});
  if(k==='novel'){
    workspace.classList.add('novel-workspace');
    if(active && !active.deleted && ['novel','chapter'].includes(active.kind)){
      workspace.classList.add('novel-workspace-open');
      right.append(button('返回小說清單',async()=>{
        await flush();
        showNovelRoute(null,{replace:true});
      }));
    }
  }
  const sidebarButton=button('作品清單',()=>{
    workListOpen=left.hidden;
    left.hidden=!workListOpen;
    workspace.dataset.listOpen=String(workListOpen);
    sidebarButton.setAttribute('aria-expanded',String(workListOpen));
  });
  sidebarButton.className='work-list-toggle';
  left.id='work-list';
  left.classList.add('work-list');
  right.classList.add('work-main');
  sidebarButton.setAttribute('aria-controls',left.id);
  const listOpen=!active||active.deleted||workListOpen!==false;
  left.hidden=!listOpen;
  workspace.dataset.listOpen=String(listOpen);
  sidebarButton.setAttribute('aria-expanded',String(listOpen));
  if(k!=='novel')app.append(sidebarButton);
  workspace.append(left,right);
  if (!active || active.deleted || (active.kind !== k && active.kind !== (k === 'novel'?'chapter':k==='world'?'entry':k) && !(k==='world'&&active.kind==='map'&&current(active.parent)[0]?.item.kind==='world'))) {
    right.append(el('p',k==='template'?'從清單開啟私人模板。':'從清單開啟'+kinds[k]+'，或新增一個項目。'));
    app.append(workspace);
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
    const changes=active.kind==='world'?{world_data:withWorldData(item,data).world_data}
      : {character_data:withCharacterData(item,{...data,wardrobe:characterDataForItem(item).wardrobe}).character_data};
    update({...changes,...(rename?{title:data.basic.name}:{})});
  };
  const pickImages = async replaced => {
    const client=drive;
    const picked=await dataAccess.selectExternalImages(config.pickerKey);
    if (!picked.length || client!==drive || !right.isConnected) return;
    if (replaced && picked.length!==1) throw new Error('替換圖片時請選取一張圖片');
    const state=k==='character' && user ? await shareStatus(active.id) : null;
    if (client!==drive || !right.isConnected) return;
    if (state?.published && !confirm('這張角色卡已公開。繼續後，持有連結的人可查看這次選取的圖片。')) return;
    const target=await dataAccess.projectMaterialFolder(active,folders,{create:true});
    if (!target.parents?.some(parent=>[folders.characterAssets.id,folders.worldAssets.id,folders.legacyAssets?.id].filter(Boolean).includes(parent))) throw new Error('作品素材資料夾目前無法使用');
    const files=[];
    for (const file of picked) {
      if (client!==drive || !right.isConnected) return;
      files.push(await dataAccess.importProjectImage(file,target));
    }
    if (client!==drive || !right.isConnected) return;
    const before=latest().assets;
    const after=replaced ? before.map(file=>file.id===replaced ? files[0] : file) : [...before,...files];
    update({assets:[...new Map(after.map(file=>[file.id,file])).values()]});
    if (state?.published) {
      preserveDraft();
    }
    render();
  };
  if (branches.length>1) {
    right.append(el('p','有多個裝置儲存了不同版本。選擇一個版本合併；其他內容仍可在歷史中查看。',{className:'notice'}),
      group(...branches.map(row=>button('採用 '+new Date(row.savedAt).toLocaleString('zh-TW'),async()=>{
        await flush();
        edit(row.item,current(active.id).map(head=>head.id));
        await flush();
        render();
      }))));
  }
  const isCharacterEditor=active.kind==='character'||active.kind==='template'||active.kind==='world';
  if(isCharacterEditor){
    const modes=active.kind==='character'?[['edit','編輯模式'],['read','檢視模式']]:[['edit','編輯模式'],['read','檢視模式'],['layout','版面設計']];
    const modeButtons=modes.map(([value,label])=>{
      const control=button(label,async()=>{await flush();mode=value;render();});
      control.setAttribute('aria-pressed',String((mode==='edit'?'edit':mode)===value));
      return control;
    });
    right.append(group(...modeButtons));
  }
  if(!(active.kind==='character'&&mode==='read')&&mapSetup?.id!==active.id)right.append(group(...(isCharacterEditor?[]:[button(mode==='read'?'編輯':'閱讀',async()=>{await flush();mode=mode==='read'?'edit':'read';render();})]),
    button('立即儲存',async()=>{await flush();await refresh();render();}),
    workActions(active)));
  function workActions(active){
    const more=el('details',null,{className:'work-actions'});
    more.append(el('summary','更多操作'),button('版本紀錄',()=>showHistory(active.id)),
      button('複製完整作品',()=>duplicateItem(active)),button('移至垃圾桶',async()=>{
      if (!confirm('將此項目移至垃圾桶？原始圖片會保留。')) return;
      if (active.kind==='character' && user) {
        const state=await shareStatus(active.id);
        if (state.published) await writeShare('revoke',current(active.id)[0],state);
      }
      update({deleted:true});
      await flush();
      try {
        await dataAccess.moveProjectMaterialFolder(active,folders,true);
      } catch (error) {
        say('作品已移至垃圾桶。素材資料夾待處理。'+error.message);
      }
      selected=undefined;
      if(active.kind==='novel')showNovelRoute(null,{replace:true});
      else if(active.kind==='chapter')showNovelRoute(current(active.parent)[0]?.item,{replace:true});
      else render();
    }));
    return more;
  }
  if (active.kind==='character' && user && mode!=='read') {
    const sharing=panel();
    right.append(sharing);
    void publicationPanel(sharing,active.id);
  }
  if (active.kind==='character' && active.assets.length && mode!=='read') {
    right.append(button('檢查公開圖片權限',async()=>{
      const refs=[...new Map(latest().assets.map(file=>[file.id,file])).values()];
      const results=await Promise.all(refs.map(async file=>{
        try {
          const {name,state}=await dataAccess.inspectPublicAsset(file);
          return el('li',name+'：'+({
            'existing-public':'Drive 已有公開權限，匿名讀取仍待確認',
            'can-request-public':'可提出分享設定，圖片目前未確認公開',
            'cannot-share':'目前的 Drive 帳號無法分享此圖',
          })[state]);
        } catch(error) {
          return el('li',file.name+'：'+error.message);
        }
      }));
      const dialog=el('dialog');
      dialog.append(el('h2','公開圖片權限'),el('ul'));
      dialog.lastElementChild.append(...results);
      dialog.append(button('關閉',()=>dialog.close()));
      dialog.addEventListener('close',()=>dialog.remove(),{once:true});
      document.body.append(dialog);
      dialog.showModal();
    }));
  }
  if (mode==='read' && isCharacterEditor) {
    right.append(active.kind==='world'?readWorld(active):readCharacter(active));
  } else if(isCharacterEditor) {
    const structuredData=active.kind==='world'?worldDataForItem(active):characterDataForItem(active);
    if(active.kind==='world'){
      const maps=items('map').filter(item=>item.parent===active.id&&!item.deleted);
      const mapActions=maps.map(map=>button(
        (maps.length===1?'開啟世界地圖工作區':'開啟地圖 · '+map.title),()=>switchItem(map.id),true));
      if(!maps.length)mapActions.push(button('建立世界地圖',async()=>{
        await flush();
        const existing=items('map').find(item=>item.parent===active.id&&!item.deleted);
        if(existing)await switchItem(existing.id);
        else await newEntry('map',active.id);
      },true));
      right.append(group(...mapActions));
    }
    right.append(renderCharacterEditor(active,structuredData,{
      mode:mode==='layout'?'layout':mode==='read'?'read':'use',
      onAssetPreview:(image,file)=>characterPhotoPreview(image,file,active),
      onWardrobe:active.kind==='character'?()=>privateWardrobe(active,'edit',acceptSave):undefined,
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
      onWorldMap:({component,mode:mapMode,onChange})=>{
        const host=el('div',null,{className:'world-map-block'});
        const maps=items('map').filter(item=>item.parent===active.id&&!item.deleted);
        const map=maps.find(item=>item.id===component.mapId);
        if(!map){
          if(mapMode==='read'){
            host.append(el('p','此地圖區塊尚未連結世界地圖。'));
          }else if(maps.length){
            const picker=el('select',null,{ariaLabel:'選取此區塊要顯示的世界地圖'});
            picker.append(el('option','選取世界地圖',{value:''}));
            for(const candidate of maps)picker.append(el('option',candidate.title,{value:candidate.id}));
            host.append(picker,button('連結世界地圖',()=>{
              if(!picker.value)return;
              onChange({...component,mapId:picker.value});
              render();
            },true));
          }else host.append(el('p','請先在世界觀工作區建立主地圖。'));
          return host;
        }
        const canvas=el('canvas',null,{width:960,height:480,ariaLabel:'世界地圖預覽'});
        const legend=el('section',null,{className:'map-legend',ariaLabel:'地圖圖例',hidden:true});
        const display={...map.mapDisplay,...component.mapView};
        host.append(canvas,button('全螢幕檢視地圖',()=>openFullMap(canvas,map.title,()=>view,next=>{view=next;redraw();})));
        let view=normalizeMapView(display.view);
        let currentDrawing,layer;
        const drawOptions={style:display.style??'terrain',mode:display.mode??'terrain',month:display.month??0,view,
          relief:display.relief!==false,rivers:display.rivers!==false,lakes:display.lakes!==false,
          contours:Boolean(display.contours),plates:Boolean(display.plates),boundaries:Boolean(display.boundaries),currents:Boolean(display.currents),humanLayer:display.humanLayer??map.mapDisplay?.humanLayer,
          human:map.project?.humanGeography,borders:Boolean(display.borders),names:Boolean(display.names),geology:Boolean(display.geology)};
        const redraw=()=>{if(currentDrawing){drawOptions.view=view;drawMap(canvas,currentDrawing,drawOptions);updateMapLegend(legend,drawOptions.mode,currentDrawing);}};
        const changeMapView=changes=>{
          Object.assign(display,changes);Object.assign(drawOptions,changes);redraw();
          if(mapMode!=='read')onChange({...component,mapView:{...display}});
        };
        const saveView=()=>changeMapView({view});
        const localPoint=event=>{const rect=canvas.getBoundingClientRect();return[(event.clientX-rect.left)*canvas.width/rect.width,(event.clientY-rect.top)*canvas.height/rect.height];};
        canvas.style.touchAction='pan-y';canvas.style.cursor='grab';
        canvas.addEventListener('wheel',event=>{
          if(!currentDrawing)return;
          event.preventDefault();const [x,y]=localPoint(event);
          view=zoomMapView(view,view.zoom*Math.exp(-event.deltaY*0.0015),x,y,canvas.width,canvas.height);redraw();saveView();
        },{passive:false});
        let pointer,origin,startView;
        canvas.addEventListener('pointerdown',event=>{
          if(event.pointerType==='touch'||event.button!==0||!currentDrawing)return;
          event.preventDefault();pointer=event.pointerId;origin=[event.clientX,event.clientY];startView=view;
          canvas.setPointerCapture(pointer);canvas.style.cursor='grabbing';
        });
        canvas.addEventListener('pointermove',event=>{
          if(pointer!==event.pointerId)return;
          const rect=canvas.getBoundingClientRect();view=panMapView(startView,(event.clientX-origin[0])*canvas.width/rect.width,(event.clientY-origin[1])*canvas.height/rect.height,canvas.width,canvas.height);redraw();
        });
        const endPointer=event=>{if(pointer!==event.pointerId)return;pointer=undefined;canvas.style.cursor='grab';if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);saveView();};
        canvas.addEventListener('pointerup',endPointer);canvas.addEventListener('pointercancel',endPointer);
        let pinch;
        const point=touch=>{const rect=canvas.getBoundingClientRect();return[(touch.clientX-rect.left)*canvas.width/rect.width,(touch.clientY-rect.top)*canvas.height/rect.height];};
        const distance=(a,b)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
        canvas.addEventListener('touchstart',event=>{
          if(event.touches.length!==2||!currentDrawing)return;event.preventDefault();
          const [a,b]=event.touches,pa=point(a),pb=point(b);pinch={view,distance:Math.max(1,distance(a,b)),center:[(pa[0]+pb[0])/2,(pa[1]+pb[1])/2]};
        },{passive:false});
        canvas.addEventListener('touchmove',event=>{
          if(!pinch||event.touches.length!==2)return;event.preventDefault();
          const [a,b]=event.touches,pa=point(a),pb=point(b),center=[(pa[0]+pb[0])/2,(pa[1]+pb[1])/2];
          const anchored=zoomMapView(pinch.view,pinch.view.zoom*distance(a,b)/pinch.distance,pinch.center[0],pinch.center[1],canvas.width,canvas.height);
          view=panMapView(anchored,center[0]-pinch.center[0],center[1]-pinch.center[1],canvas.width,canvas.height);redraw();
        },{passive:false});
        const endPinch=event=>{if(!pinch||event.touches?.length)return;pinch=undefined;saveView();};
        canvas.addEventListener('touchend',endPinch);canvas.addEventListener('touchcancel',endPinch);
        if(mapMode!=='read'&&map.project){
          const controls=el('div',null,{className:'row'});
          layer=el('select',null,{ariaLabel:'顯示方式'});
          layer.onchange=()=>{
            changeMapView({view,mode:layer.value,humanLayer:null});
          };
          controls.append(layer);
          {
            const month=el('input',null,{type:'number',min:1,max:12,value:(display.month??0)+1,ariaLabel:'氣候月份'});
            month.onchange=()=>{if(month.checkValidity()&&month.value)changeMapView({month:month.valueAsNumber-1});};controls.append(month);
          }
          const style=el('select',null,{ariaLabel:'地圖風格'});
          for(const [value,label] of [['terrain','自然地形'],['antique','古典'],['modern','現代'],['nautical','航海'],['blueprint','藍圖'],['night','夜間']])style.append(el('option',label,{value,selected:(display.style??'terrain')===value}));
          style.onchange=()=>changeMapView({style:style.value});
          controls.append(style);
          for(const [key,label] of [['relief','地形色帶'],['rivers','河流'],['lakes','湖泊'],['contours','等高線'],['plates','板塊'],['boundaries','板塊邊界'],['currents','洋流'],...mapOverlays]){
            const control=el('input',null,{type:'checkbox',checked:drawOptions[key],ariaLabel:label});
            const wrap=el('label',label);wrap.append(control);controls.append(wrap);
            control.onchange=()=>changeMapView({[key]:control.checked});
          }
          host.append(controls);
        }
        const details=el('details');
        details.open=Boolean(component.mapView?.detailsExpanded);
        details.append(el('summary','地圖詳細資料'),
          el('p',map.project?'種子碼：'+map.project.settings.seed+'；陸地比例：'+map.project.settings.landPercent+'%。':'地圖專案建立後會顯示詳細資料。'));
        details.ontoggle=()=>{
          if(mapMode==='read')return;
          if(Boolean(component.mapView?.detailsExpanded)!==details.open)
            changeMapView({detailsExpanded:details.open});
        };
        host.append(details,legend);
        if(map.project)loadSavedMap(map.project,host,drawing=>{
          currentDrawing=drawing;
          updateMapModeSelect(layer,{...drawing,human:map.project.humanGeography},drawOptions.mode);
          redraw();
        });
        else host.append(el('p','尚未生成地圖'));
        return host;
      },
    }));
    if(active.kind==='character'||active.kind==='world')right.append(group(button('開啟作品素材資料夾',async()=>{
      await flush();
      const item=current(active.id)[0]?.item;
      if(!item||item.deleted)throw new Error('請先儲存作品');
      const client=drive,target=await dataAccess.projectMaterialFolder(item,folders,{create:true});
      if(client!==drive||!right.isConnected)return;
      if(!target.parents?.some(parent=>[folders.characterAssets.id,folders.worldAssets.id,folders.legacyAssets?.id].filter(Boolean).includes(parent)))throw new Error('素材資料夾目前位於垃圾桶');
      folder=target.id;location.hash='assets';
    }),button('從 Drive 選取參考圖片',()=>pickImages())));
    if(active.kind==='character'&&active.templateBinding&&user){
      right.append(button('檢查原模板更新',async()=>{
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
    if(active.kind==='character') right.append(button('儲存為私人模板',async()=>{
      await flush();
      const source=current(active.id)[0].item;
      const template=createItem('template');
      template.title=source.title+'模板';
      template.character_data=snapshotCharacterTemplate(characterDataForItem(source));
      edit(template,[]);
      await flush();
      location.hash='templates';
    }));
    if(active.kind==='world')right.append(button('儲存為私人世界觀模板',async()=>{
      await flush();
      const source=current(active.id)[0].item;
      const template=createItem('template');
      template.title=source.title+'模板';template.templateCategory='world';
      template.character_data=snapshotCharacterTemplate(worldDataForItem(source));
      edit(template,[]);await flush();location.hash='templates';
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
       edit(instantiateBoundCharacter(character,source),[]);await flush();location.hash='character';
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
      right.append(el('h2',active.title||'未命名小說'));
      const savedCover=novelCoverAsset(active,settings);
      const coverPreview=el('img',null,{className:'novel-cover',alt:(active.title||'小說')+'封面'});
      if(savedCover){characterPhotoPreview(coverPreview,savedCover,active);right.append(coverPreview);}
      if(mode==='read'){
        right.append(panel(el('h3','作品概述'),el('p',settings.synopsis||'尚未填寫概述',{className:'preview'})));
        if(settings.chaptersEnabled){
          right.append(el('p',chapters.length+' 章'+(settings.showWordCount?'，共 '+chapters.reduce((sum,item)=>sum+wordCount(item.body),0)+' 字':'')));
          const toc=el('details',null,{className:'novel-toc'});
          toc.open=settings.tocExpanded;
          toc.append(el('summary','章節目錄'));
          const chapterList=container=>{
            for(const chapter of chapters)container.append(group(button(chapter.title,async()=>{
              await openChapter(chapter);
              if(container.tagName==='DIALOG')container.close();
            }),...(settings.showWordCount?[el('span',wordCount(chapter.body)+' 字')]:[])));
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
            const client=drive,target=await dataAccess.projectMaterialFolder(latest(),folders,{create:true});
            if(!target||!target.parents?.includes(folders.novelAssets.id))throw new Error('小說素材資料夾目前無法使用');
            const saved=await dataAccess.uploadAsset(file,target.id);
            if(client!==drive||!right.isConnected)return;
            const currentItem=latest();
            edit({...currentItem,assets:[...new Map([...(currentItem.assets??[]),saved].map(asset=>[asset.id,asset])).values()],
              novel_settings:{...normalizeNovelSettings(currentItem.novel_settings),coverAssetId:saved.id}},current(currentItem.id).map(row=>row.id));
            await flush();render();
          }catch(error){say(error.message)}finally{coverFile.value='';}
        })()};
        const coverUpload=el('label','上傳封面（PNG／JPEG／WebP，最多 3 MB）',{className:'novel-cover-control'});coverUpload.append(coverFile);
        right.append(coverLabel,coverUpload);
        if(settings.chaptersEnabled){
          right.append(el('p',chapters.length+' 章'+(settings.showWordCount?' · '+chapters.reduce((sum,item)=>sum+wordCount(item.body),0)+' 字':'')));
          for(let index=0;index<chapters.length;index++){
            const chapter=chapters[index];
            const controls=[button(chapter.title,()=>openChapter(chapter))];
            if(index>0)controls.push(button('上移',async()=>{const ids=chapters.map(item=>item.id);[ids[index-1],ids[index]]=[ids[index],ids[index-1]];await persistSettings({chapterOrder:ids});}));
            if(index<chapters.length-1)controls.push(button('下移',async()=>{const ids=chapters.map(item=>item.id);[ids[index+1],ids[index]]=[ids[index],ids[index+1]];await persistSettings({chapterOrder:ids});}));
            controls.push(button('重新命名',async()=>{const title=prompt('章節名稱',chapter.title)?.trim();if(!title)return;await flush();edit({...current(chapter.id)[0].item,title},current(chapter.id).map(row=>row.id));await flush();render();}));
            controls.push(button('刪除',async()=>{
              if(!confirm('刪除此章節？可以從版本紀錄還原。'))return;
              await flush();const row=current(chapter.id)[0];edit({...row.item,deleted:true},[row.id]);await flush();
              await persistSettings({chapterOrder:chapters.filter(item=>item.id!==chapter.id).map(item=>item.id)});
            }));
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
      }),chapterNavigation(),el('h2',active.title||'未命名章節'));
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
      location.hash='character';
    },true));
    const related = k==='template'?[]:items().filter(candidate=>linkedItem(active,candidate));
    if (related.length) {
      const select=el('select',null,{'ariaLabel':'關聯創作'});
      select.append(...related.map(candidate=>el('option',candidate.title,{value:candidate.id})));
      right.append(group(select,button('建立關聯',()=>{update({links:[...new Set([...latest().links,select.value])]});render();})));
    }
    if(k!=='template'&&active.kind!=='map') right.append(button('開啟作品素材資料夾',async()=>{
      await flush();
      const item=current(active.id)[0]?.item;
      if (!item || item.deleted) throw new Error('請先儲存作品');
      const client=drive;
      const target=await dataAccess.projectMaterialFolder(item,folders,{create:true});
      if (client!==drive || !right.isConnected) return;
      if (!target.parents?.some(parent=>[folders.characterAssets.id,folders.worldAssets.id,folders.legacyAssets?.id].filter(Boolean).includes(parent))) throw new Error('素材資料夾目前位於垃圾桶');
      folder=target.id;
      location.hash='assets';
    }),button('從 Drive 選取參考圖片',()=>pickImages()));
  }
  for (const id of active.links) {
    const linked = current(id)[0]?.item;
    if (linked && !linked.deleted) right.append(el('p','關聯　'+linked.title));
  }
  for (const file of active.assets) {
    right.append(group(button(file.name,()=>preview(file,active)),...(mode==='edit'?[button('替換圖片',()=>pickImages(file.id)),button('移除引用',()=>{
      update({assets:latest().assets.filter(other=>other.id!==file.id)});render();
    })]:[])));
  }
  const child = active.kind==='world'?'entry':null;
  if (child) {
    const children=items(child).filter(item=>item.parent===active.id&&!item.deleted);
    right.append(el('h3',kinds[child]),group(...children.map(item=>button(item.title,()=>switchItem(item.id)))));
    if(mode!=='read') right.append(button('新增'+kinds[child],()=>newEntry(child,active.id)));
  }
  if (active.kind==='map') {
    const canvas=el('canvas',null,{width:960,height:480,ariaLabel:'世界地圖'});
    const mapStatus=el('p','',{role:'status'});
    const legend=el('section',null,{className:'map-legend',ariaLabel:'地圖圖例',hidden:true});
    const display=active.mapDisplay??{};
    const drawOptions={style:display.style??'terrain',mode:display.mode??'terrain',month:display.month??0,view:normalizeMapView(display.view),relief:display.relief!==false,
      rivers:display.rivers!==false,lakes:display.lakes!==false,contours:Boolean(display.contours),plates:Boolean(display.plates),boundaries:Boolean(display.boundaries),currents:Boolean(display.currents),humanLayer:display.humanLayer,
      borders:Boolean(display.borders),names:Boolean(display.names),geology:Boolean(display.geology)};
    let currentDrawing,layer,restoreMapHeight,savedMapReady=false,staleHeight=false,recalculating=false,editingHeight=false;
    const heightCheckpoint=mapCheckpoint('height',active.id);
    const heightSession=()=>heightSessions.get(active.id);
    const cacheHeight=session=>{
      if(session.value===session.base){heightCheckpoint.clear();return;}
      const {terrain,environmentTerrain}=session.value.project;
      heightCheckpoint.save({base:session.base.project,terrain,environmentTerrain});
    };
    const hasHeightDraft=()=>staleHeight||Boolean(heightSession());
    const requireCurrentMap=()=>{
      const head=current(active.id);
      if(head.length!==1||head[0].id!==displayedRevision?.id)
        throw new Error('地圖版本已更新，請重新開啟並確認版本');
      return head[0];
    };
    const displayDrawing=drawing=>{
      currentDrawing=drawing;
      updateMapModeSelect(layer,{...drawing,human:latest().project?.humanGeography},drawOptions.mode);
    };
    const redraw=()=>{
      if(!currentDrawing)return;
      const session=heightSession();
      const heightDraft=session&&session.base!==session.value
        ?{before:session.base.project.terrain.heights,after:session.value.project.terrain.heights}:undefined;
      drawMap(canvas,heightDraft?session.value.drawing:currentDrawing,{...drawOptions,heightDraft,
        human:!candidate?latest().project?.humanGeography:undefined});
      updateMapLegend(legend,drawOptions.mode,currentDrawing);
    };
    const setMapDisplay=changes=>{Object.assign(drawOptions,changes);update({mapDisplay:{...latest().mapDisplay,...changes}});redraw();};
    const resetView=button('重設地圖視角',()=>setMapDisplay({view:{zoom:1,x:0,y:0}}));
    const seed=el('input',null,{type:'number',min:0,max:4294967295,ariaLabel:'地圖種子',
      value:active.project?.settings?.seed??crypto.getRandomValues(new Uint32Array(1))[0]});
    const land=el('select',null,{ariaLabel:'星球類型'});
    for(const [value,label] of [[25,'海洋星球（25% 陸地）'],[32,'類地星球（32% 陸地）'],[45,'陸地星球（45% 陸地）']])land.append(el('option',label,{value,selected:Number(value)===Number(active.project?.settings?.landPercent??32)}));
    let candidate;
    const preview=button('預覽陸地分布',async()=>{
      if(recalculating||editingHeight||hasHeightDraft())throw new Error('請先儲存或取消高度編輯');
      if(!seed.checkValidity()||seed.value==='') throw new Error('請輸入有效的地圖種子');
      const settings={seed:seed.valueAsNumber,landPercent:Number(land.value),continentCores:8,gridCells:36002};
      preview.disabled=true;
      try {
        const result=await requestMap('preview',settings,
          progress=>{mapStatus.textContent='正在生成地圖 '+Math.round(progress.fraction*100)+'%';});
        if(!right.isConnected) return;
        candidate=settings;
        displayDrawing(result.drawing);redraw();
        confirmGenerate.hidden=false;
        mapStatus.textContent='陸地分布預覽；確認生成後才會建立地形與自然環境。';
      } finally {preview.disabled=false;}
    });
    const confirmGenerate=button('確認並生成世界地圖',async()=>{
      if(!candidate||recalculating||editingHeight||hasHeightDraft())return;
      if(latest().project&&!confirm('要以新地圖取代目前版本嗎？可從版本紀錄復原。')) return;
      confirmGenerate.disabled=true;
      try {
        const result=await requestMap('generate',candidate,
          progress=>{mapStatus.textContent='正在生成地圖 '+Math.round(progress.fraction*100)+'%';});
        if(!right.isConnected)return;
        displayDrawing(result.drawing);redraw();update({project:result.project});
        await flush();candidate=null;render();
      } finally {confirmGenerate.disabled=false;}
    },true);
    confirmGenerate.hidden=true;
    if(mode==='edit'){
      right.append(group(input('地圖名稱',active.title,title=>update({title})),land,seed),group(preview,confirmGenerate));
      const controls=group();
      layer=el('select',null,{ariaLabel:'顯示方式'});
      const month=el('input',null,{type:'number',min:1,max:12,value:drawOptions.month+1,ariaLabel:'氣候月份'});
      layer.onchange=()=>setMapDisplay({mode:layer.value,humanLayer:null});controls.append(layer);
      month.onchange=()=>{if(month.checkValidity()&&month.value) setMapDisplay({month:month.valueAsNumber-1});};controls.append(month);
      const style=el('select',null,{ariaLabel:'地圖風格'});
      for(const [value,label] of [['terrain','自然地形'],['antique','古典'],['modern','現代'],['nautical','航海'],['blueprint','藍圖'],['night','夜間']])style.append(el('option',label,{value,selected:drawOptions.style===value}));
      style.onchange=()=>setMapDisplay({style:style.value});
      controls.append(style);
      for(const [key,label] of [['relief','地形色帶'],['rivers','河流'],['lakes','湖泊'],['contours','等高線'],['plates','板塊'],['boundaries','板塊邊界'],['currents','洋流'],...mapOverlays]){
        const control=el('input',null,{type:'checkbox',checked:drawOptions[key]});
        const wrap=el('label',label);wrap.append(control);controls.append(wrap);
        control.onchange=()=>setMapDisplay({[key]:control.checked});
      }
      right.append(controls,resetView);
      if(active.project){
        const operation=el('select',null,{ariaLabel:'地圖操作模式'});
        operation.append(el('option','平移與縮放',{value:'browse'}),el('option','編輯高度',{value:'height'}),el('option','編輯人文地理',{value:'human'}));
        const tool=el('select',null,{ariaLabel:'高度工具'});
        for(const [value,label] of [['raise','強制抬升'],['lower','強制降低'],['raiseGradient','漸層抬升'],['lowerGradient','漸層降低'],['smooth','平滑'],['noise','擾動'],['line','直線']])tool.append(el('option',label,{value}));
        const radius=el('input',null,{type:'number',min:1,max:30,step:1,value:5,ariaLabel:'筆刷半徑（度）'});
        const strength=el('input',null,{type:'number',min:0.1,max:100,step:0.1,value:20,ariaLabel:'筆刷強度'});
        const editMode=el('select',null,{ariaLabel:'地形編輯模式'});
        editMode.append(el('option','保留海岸',{value:'preserve'}),el('option','自由變更海陸',{value:'free'}));
        const target=el('select',null,{ariaLabel:'保留模式編輯目標'});
        target.append(el('option','陸地',{value:'land'}),el('option','海洋',{value:'ocean'}));
        const humanControls=panel();
        humanControls.hidden=true;
        let humanLayer=Object.hasOwn(humanLayerLabels,display.humanLayer)?display.humanLayer:'states';
        let humanMode='view',humanSelected=0,roadStart,humanRadius=2;
        const humanUndo=[],humanRedo=[];
        const currentHuman=()=>latest().project?.humanGeography??emptyHuman();
        const applyHuman=value=>{
          if(!savedMapReady||recalculating||editingHeight||hasHeightDraft()||candidate)throw new Error('請先完成目前的地圖操作');
          requireCurrentMap();
          update({project:{...latest().project,humanGeography:value}});
          updateMapModeSelect(layer,{...currentDrawing,human:value},drawOptions.mode);redraw();
        };
        const humanAction=action=>{
          if(!savedMapReady||recalculating||editingHeight||hasHeightDraft()||candidate)throw new Error('請先完成目前的地圖操作');
          requireCurrentMap();
          const previous=currentHuman();
          const result=changeHumanGeography(previous,currentDrawing,humanLayer,action);
          if(result.value!==previous){
            applyHuman(result.value);
            humanUndo.push(previous);if(humanUndo.length>12)humanUndo.shift();humanRedo.length=0;
          }
          roadStart=result.roadStart;humanSelected=result.selected;
          mapStatus.textContent=roadStart===undefined?'':'請點選道路終點';
          showHumanControls();
        };
        const showHumanControls=()=>{
          const layer=el('select',null,{ariaLabel:'人文圖層'});
          for(const [value,name] of Object.entries(humanLayerLabels))layer.append(el('option',name,{value,selected:value===humanLayer}));
          layer.onchange=()=>{
            humanLayer=layer.value;humanMode='view';humanSelected=0;roadStart=undefined;
            if(drawOptions.humanLayer!==humanLayer)setMapDisplay({humanLayer});
            showHumanControls();
          };
          const action=el('select',null,{ariaLabel:'人文操作'});
          const tools=[['view','檢視'],['add',humanLayer==='roads'?'繪製道路（點選起終點）':'新增中心（點選陸地）']];
          if(humanLayer!=='roads')tools.push(['paint','繪製領域'],['erase','擦除領域']);
          for(const [value,name] of tools)action.append(el('option',name,{value,selected:value===humanMode}));
          action.onchange=()=>{humanMode=action.value;roadStart=undefined;updateMapPointer();};
          const list=el('select',null,{ariaLabel:'人文項目'});
          list.append(el('option','選擇項目',{value:''}));
          for(const item of currentHuman()[humanLayer])list.append(el('option',item.name,{value:String(item.id),selected:item.id===humanSelected}));
          list.onchange=()=>{humanSelected=Number(list.value);showHumanControls();};
          const history=(from,to)=>{
            const value=from.at(-1);
            if(!value)return;
            const previous=currentHuman();
            applyHuman(value);from.pop();to.push(previous);showHumanControls();
          };
          humanControls.replaceChildren(group(layer,action,list),
            group(button('復原人文編輯',()=>history(humanUndo,humanRedo)),button('重做人文編輯',()=>history(humanRedo,humanUndo))));
          if(humanLayer!=='roads'){
            const radiusControl=el('input',null,{type:'number',ariaLabel:'人文筆刷半徑',min:0.5,max:10,step:0.5,value:humanRadius});
            radiusControl.onchange=()=>{if(radiusControl.checkValidity()&&radiusControl.value)humanRadius=radiusControl.valueAsNumber;};
            const count=el('input',null,{type:'number',ariaLabel:'生成數量',min:1,max:128,value:12});
            humanControls.append(group(radiusControl,count,button('生成並取代本層',()=>{
              if(!count.checkValidity()||!count.value)return;
              if(confirm('要取代此人文圖層嗎？可使用復原。'))humanAction({type:'generate',count:count.valueAsNumber});
            }),button('重新推演領域',()=>humanAction({type:'expand',id:humanSelected}))));
          }
          const item=currentHuman()[humanLayer].find(entity=>entity.id===humanSelected);
          if(item){
            const name=el('input',null,{value:item.name,maxLength:100,ariaLabel:'人文項目名稱'});
            name.onchange=()=>{
              try{if(name.value.trim())humanAction({type:'rename',id:item.id,value:name.value.trim()});else name.value=item.name;}
              catch(error){mapStatus.textContent=error.message;}
            };
            const controls=group(name,button('刪除人文項目',()=>{
              if(confirm('要刪除此人文項目嗎？可使用復原。'))humanAction({type:'remove',id:item.id});
            }));
            if(item.color){
              const color=el('input',null,{type:'color',value:item.color,ariaLabel:'領域顏色'});
              color.onchange=()=>{
                try{humanAction({type:'color',id:item.id,value:color.value});}
                catch(error){mapStatus.textContent=error.message;}
              };
              controls.append(color);
            }
            humanControls.append(controls);
          }
        };
        const heightTools=group(tool,radius,strength,editMode,target);
        const toolControls=group(operation,heightTools);
        const moveHeightHistory=direction=>{
          if(editingHeight)return;
          const session=heightSession();
          const target=session?.[direction].pop();
          if(!target)return;
          session[direction==='undo'?'redo':'undo'].push(session.value);
          session.value=target;cacheHeight(session);
          redraw();updateHeightActions();
        };
        const undoHeight=el('button','復原高度',{type:'button',onclick:()=>moveHeightHistory('undo')});
        const redoHeight=el('button','重做高度',{type:'button',onclick:()=>moveHeightHistory('redo')});
        const cancelHeight=button('取消高度修改',()=>{
          if(editingHeight)return;
          heightSessions.delete(active.id);heightCheckpoint.clear();
          mapStatus.textContent='已捨棄高度草稿';
          redraw();updateHeightActions();
        });
        const saveHeight=button('儲存高度修改',async()=>{
          const session=heightSession();
          if(!session||session.base===session.value||recalculating||editingHeight)return;
          editingHeight=true;
          try{
            await flush();
            const head=requireCurrentMap();
            if(JSON.stringify(head.item.project)!==JSON.stringify(session.base.project))
              throw new Error('原始地形已更新，請取消此草稿並重新編輯');
            const result=await requestMap(session.value.project.climateVersion===2?'recalculateNature':'load',session.value.project,progress=>{
              mapStatus.textContent='正在處理地形 '+Math.round(progress.fraction*100)+'%';
            });
            if(!right.isConnected)return;
            if(requireCurrentMap().id!==head.id)throw new Error('地圖版本已更新，請重新確認');
            // Base the write on the version that was checked, and let the normal draft
            // retry a failed Drive write without reapplying the height strokes.
            update({project:result.project});
            heightSessions.delete(active.id);heightCheckpoint.clear();
            displayDrawing(result.drawing);redraw();
            await flush();
            operation.value='browse';
            operation.onchange();
            mapStatus.textContent='地形修改已儲存';
          }catch(error){mapStatus.textContent=error.message;}
          finally{editingHeight=false;updateHeightActions();}
        },true);
        const heightActions=group(undoHeight,redoHeight,cancelHeight,saveHeight);
        const updateHeightActions=()=>{
          const session=heightSession();
          heightActions.style.display=session?'':'none';
          undoHeight.disabled=!session?.undo.length;
          redoHeight.disabled=!session?.redo.length;
          saveHeight.disabled=session?.base===session?.value;
        };
        const onMapLoaded=drawing=>{
          const cached=heightCheckpoint.load();
          if(!cached||heightSession()){updateHeightActions();return;}
          const project=latest().project;
          if(JSON.stringify(project)!==JSON.stringify(cached.base)){
            staleHeight=true;
            mapStatus.textContent='此裝置的高度草稿以舊版本為基準；請從備份檔保留內容，再編輯雲端版本。';
            heightActions.style.display='';
            heightActions.replaceChildren(button('下載舊高度草稿',()=>download(active.title+'-高度草稿.json',{
              schema:1,project:{...cached.base,terrain:cached.terrain,environmentTerrain:cached.environmentTerrain},
            })),button('捨棄舊高度草稿',()=>{
              if(!confirm('要捨棄此裝置的舊高度草稿嗎？'))return;
              heightCheckpoint.clear();render();
            }));
            return;
          }
          const next={...project,terrain:cached.terrain,environmentTerrain:cached.environmentTerrain};
          const base={project,drawing};
          heightSessions.set(active.id,{base,value:{project:next,drawing:heightSessionDrawing(next,drawing)},undo:[base],redo:[]});
          mapStatus.textContent='已恢復此裝置的高度草稿，自然環境待重算';
          updateHeightActions();
        };
        restoreMapHeight=onMapLoaded;
        updateHeightActions();
        right.append(el('p','平移模式可拖曳地圖，使用滾輪縮放；高度模式可在地圖上拖曳編輯。'),toolControls,heightActions,humanControls);
        const canBrowse=()=>operation.value==='browse'||(operation.value==='human'&&humanMode==='view');
        const updateMapPointer=()=>{
          canvas.style.cursor=canBrowse()?'grab':'crosshair';
          canvas.style.touchAction=canBrowse()?'pan-y':'none';
        };
        updateMapPointer();
        let panPointer,panOrigin,panViewStart;
        const localPoint=event=>{
          const rect=canvas.getBoundingClientRect();
          return [(event.clientX-rect.left)*canvas.width/rect.width,(event.clientY-rect.top)*canvas.height/rect.height];
        };
        canvas.addEventListener('wheel',event=>{
          if(!canBrowse()||!currentDrawing)return;
          event.preventDefault();
          const [x,y]=localPoint(event);
          setMapDisplay({view:zoomMapView(drawOptions.view,drawOptions.view.zoom*Math.exp(-event.deltaY*0.0015),x,y,canvas.width,canvas.height)});
        },{passive:false});
        canvas.addEventListener('pointerdown',event=>{
          if(!canBrowse()||event.pointerType==='touch'||event.button!==0||!currentDrawing)return;
          event.preventDefault();panPointer=event.pointerId;panOrigin=[event.clientX,event.clientY];panViewStart=drawOptions.view;
          canvas.setPointerCapture(panPointer);canvas.style.cursor='grabbing';
        });
        canvas.addEventListener('pointermove',event=>{
          if(panPointer!==event.pointerId)return;
          const rect=canvas.getBoundingClientRect(),dx=(event.clientX-panOrigin[0])*canvas.width/rect.width,dy=(event.clientY-panOrigin[1])*canvas.height/rect.height;
          drawOptions.view=panMapView(panViewStart,dx,dy,canvas.width,canvas.height);redraw();
        });
        const endPan=event=>{
          if(panPointer!==event.pointerId)return;
          panPointer=undefined;canvas.style.cursor='grab';
          if(canvas.hasPointerCapture(event.pointerId))canvas.releasePointerCapture(event.pointerId);
          update({mapDisplay:{...latest().mapDisplay,view:drawOptions.view}});
        };
        canvas.addEventListener('pointerup',endPan);canvas.addEventListener('pointercancel',endPan);
        let pinchStart;
        const touchPoint=touch=>{
          const rect=canvas.getBoundingClientRect();
          return [(touch.clientX-rect.left)*canvas.width/rect.width,(touch.clientY-rect.top)*canvas.height/rect.height];
        };
        const touchDistance=(a,b)=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
        canvas.addEventListener('touchstart',event=>{
          if(!canBrowse()||event.touches.length!==2||!currentDrawing)return;
          event.preventDefault();
          const [a,b]=event.touches,pa=touchPoint(a),pb=touchPoint(b);
          pinchStart={view:drawOptions.view,distance:Math.max(1,touchDistance(a,b)),center:[(pa[0]+pb[0])/2,(pa[1]+pb[1])/2]};
        },{passive:false});
        canvas.addEventListener('touchmove',event=>{
          if(!pinchStart||!canBrowse()||event.touches.length!==2)return;
          event.preventDefault();
          const [a,b]=event.touches,pa=touchPoint(a),pb=touchPoint(b),center=[(pa[0]+pb[0])/2,(pa[1]+pb[1])/2];
          const zoom=pinchStart.view.zoom*touchDistance(a,b)/pinchStart.distance;
          const anchored=zoomMapView(pinchStart.view,zoom,pinchStart.center[0],pinchStart.center[1],canvas.width,canvas.height);
          drawOptions.view=panMapView(anchored,center[0]-pinchStart.center[0],center[1]-pinchStart.center[1],canvas.width,canvas.height);
          redraw();
        },{passive:false});
        const endPinch=event=>{
          if(!pinchStart)return;
          if(event.touches?.length>0)return;
          pinchStart=undefined;
          update({mapDisplay:{...latest().mapDisplay,view:drawOptions.view}});
        };
        canvas.addEventListener('touchend',endPinch);canvas.addEventListener('touchcancel',endPinch);
        let points=[],pointerId,strokeOperation;
        const mapPoint=event=>{
          const rect=canvas.getBoundingClientRect();
          const x=(event.clientX-rect.left)*canvas.width/rect.width,y=(event.clientY-rect.top)*canvas.height/rect.height;
          const view=drawOptions.view;
          const sourceX=(x-canvas.width/2-view.x)/view.zoom+canvas.width/2;
          const sourceY=(y-canvas.height/2-view.y)/view.zoom+canvas.height/2;
          return [Math.max(-180,Math.min(180,sourceX/canvas.width*360-180)),Math.max(-90,Math.min(90,90-sourceY/canvas.height*180))];
        };
        const stageHeight=selected=>{
          if(!radius.checkValidity()||!strength.checkValidity()){mapStatus.textContent='筆刷半徑需為 1～30 度，強度需為 0.1～100。';return;}
          if(recalculating||editingHeight){mapStatus.textContent='正在處理地形與自然環境';return;}
          if(staleHeight){mapStatus.textContent='請保留或捨棄此裝置的舊高度草稿後再編輯';return;}
          if(candidate||!savedMapReady){mapStatus.textContent='請完成預覽或等待地圖載入';return;}
          const brush={radius:radius.valueAsNumber,strength:strength.valueAsNumber,tool:tool.value,mode:editMode.value,target:target.value};
          try{
            requireCurrentMap();
            const initial={project:latest().project,drawing:currentDrawing};
            const session=heightSession()??{base:initial,value:initial,undo:[],redo:[]};
            const value=tool.value==='line'
              ?applyHeightSession(session.value,{brush:{...brush,longitude:selected[0][0],latitude:selected[0][1],end:selected.at(-1)}})
              :applyHeightSession(session.value,{stroke:{brush,points:selected}});
            if(value===session.value)return;
            session.undo=[...session.undo.slice(-11),session.value];
            session.redo=[];
            session.value=value;
            heightSessions.set(active.id,session);cacheHeight(session);
            mapStatus.textContent='高度草稿尚未儲存，自然環境待重算';
            redraw();updateHeightActions();
          }catch(error){mapStatus.textContent=error.message;}
        };
        const longitude=el('input',null,{type:'number',value:0,min:-180,max:180,step:'any',required:true,ariaLabel:'筆刷經度'});
        const latitude=el('input',null,{type:'number',value:0,min:-90,max:90,step:'any',required:true,ariaLabel:'筆刷緯度'});
        const coordinates=el('details',null);
        const coordinateForm=el('form',null);
        let lineStart;
        tool.onchange=()=>{
          lineStart=undefined;
          strength.min=tool.value==='line'?-100:0.1;
          if(tool.value!=='line'&&strength.valueAsNumber<0)strength.value=Math.abs(strength.valueAsNumber);
        };
        coordinateForm.append(longitude,latitude,el('button','套用至座標',{type:'submit'}));
        coordinateForm.onsubmit=event=>{
          event.preventDefault();
          if(!longitude.checkValidity()||!latitude.checkValidity()||!radius.checkValidity()||!strength.checkValidity())return;
          const point=[longitude.valueAsNumber,latitude.valueAsNumber];
          if(tool.value==='line'&&!lineStart){
            lineStart=point;mapStatus.textContent='已設定直線起點，請輸入終點';return;
          }
          stageHeight(lineStart?[lineStart,point]:[point]);
          lineStart=undefined;
        };
        coordinates.append(el('summary','以座標套用高度筆刷'),coordinateForm);
        heightTools.append(coordinates);
        canvas.addEventListener('pointerdown',event=>{
          if(!['height','human'].includes(operation.value)||event.button!==0)return;
          if(operation.value==='human'&&humanMode==='view')return;
          if(!latest().project){mapStatus.textContent='請先生成或匯入地圖';return;}
          event.preventDefault();strokeOperation=operation.value;pointerId=event.pointerId;points=[mapPoint(event)];canvas.setPointerCapture(pointerId);
        });
        canvas.addEventListener('pointermove',event=>{
          if(pointerId!==event.pointerId||(strokeOperation==='height'&&tool.value==='line'))return;
          const next=mapPoint(event),previous=points.at(-1);
          if(Math.hypot((next[0]-previous[0])*Math.cos(next[1]*Math.PI/180),next[1]-previous[1])>0.7)points.push(next);
        });
        canvas.addEventListener('pointerup',event=>{
          if(pointerId!==event.pointerId)return;
          const end=mapPoint(event);
          if(strokeOperation==='human'){
            pointerId=undefined;canvas.releasePointerCapture(event.pointerId);
            try{
              if(candidate||recalculating||editingHeight||hasHeightDraft())throw new Error('請先完成目前的地圖操作');
              if(humanMode==='add')humanAction({type:'add',point:end,start:roadStart});
              else humanAction({type:'paint',points:[...points,end],radius:humanRadius,id:humanMode==='erase'?0:humanSelected});
            }catch(error){mapStatus.textContent=error.message;}
            return;
          }
          if(points.length===1||tool.value==='line')points.push(end);
          const selected=points.length<=256?points:points.filter((_,index)=>index%Math.ceil((points.length-1)/255)===0);
          if(selected.at(-1)!==points.at(-1))selected.push(points.at(-1));
          pointerId=undefined;canvas.releasePointerCapture(event.pointerId);
          stageHeight(selected);
        });
        canvas.addEventListener('pointercancel',event=>{if(pointerId===event.pointerId){pointerId=undefined;points=[];}});
        canvas.addEventListener('keydown',event=>{
          if(!hasHeightDraft()||!(event.ctrlKey||event.metaKey)||event.key.toLowerCase()!=='z')return;
          event.preventDefault();moveHeightHistory(event.shiftKey?'redo':'undo');
        });
        canvas.tabIndex=0;
        operation.onchange=()=>{
          humanControls.hidden=operation.value!=='human';
          heightTools.style.display=operation.value==='human'?'none':'';
          if(operation.value==='human'){
            if(drawOptions.humanLayer!==humanLayer)setMapDisplay({humanLayer});
            showHumanControls();
          }
          updateMapPointer();
        };
      }
      if(active.project?.naturalGeography)right.append(button('編輯河流',async()=>{
        if(candidate||recalculating||editingHeight||hasHeightDraft())throw new Error('請先完成目前的地圖操作');
        await flush();
        const head=requireCurrentMap(),base=head.item.project;
        if(!savedMapReady)throw new Error('請等待地圖載入');
        const modal=dialog('河流批次編輯');
        const list=el('select',null,{ariaLabel:'選擇河流'});
        const details=panel();
        const map=el('canvas',null,{width:720,height:360,ariaLabel:'河道控制點預覽'});
        const riverStatus=el('p','');
        const checkpoint=mapCheckpoint('rivers',active.id);
        const cacheRivers=()=>checkpoint.save({base,geography,geometryChanged});
        const recovered=checkpoint.load();
        let geography=base.naturalGeography,geometryChanged=false,applied=false;
        if(recovered&&JSON.stringify(recovered.base)!==JSON.stringify(base)){
          modal.append(el('p','此裝置的河流草稿以舊版本為基準，請先保留或捨棄草稿。'),
            button('下載舊河流草稿',()=>download(active.title+'-河流草稿.json',{
              schema:1,project:{...recovered.base,naturalGeography:recovered.geography},
            })),button('捨棄舊河流草稿',()=>{
              if(!confirm('要捨棄此裝置的舊河流草稿嗎？'))return;
              checkpoint.clear();modal.close();
            }));
          return;
        }
        if(recovered){
          geography=recovered.geography;
          geometryChanged=recovered.geometryChanged;
          riverStatus.textContent='已恢復此裝置未儲存的河流草稿';
        }
        const close=()=>{
          if(recalculating)return;
          if((formDirty||geography!==base.naturalGeography)&&!applied&&!confirm('要捨棄尚未儲存的河流修改嗎？'))return;
          checkpoint.clear();modal.close();
        };
        modal.querySelector('button').onclick=close;
        modal.addEventListener('cancel',event=>{event.preventDefault();close();});
        const baseDrawing=currentDrawing;
        let planned=[],selectedPoint=-1,creating=false,formDirty=false,previewView=drawOptions.view;
        const previewRivers=()=>{
          if(!baseDrawing)return;
          const currentRiver=geography.rivers.find(river=>river.id===list.value);
          const changed=new Set(base.naturalGeography.rivers.filter(river=>
            geography.rivers.find(next=>next.id===river.id)?.geometry!==river.geometry).map(river=>river.id));
          const draftRivers=geography.rivers.filter(river=>changed.has(river.id)||river.id===currentRiver?.id||
            !base.naturalGeography.rivers.some(old=>old.id===river.id));
          const riverLines=draftRivers.filter(river=>river.id!==list.value).map(river=>unwrapRing(river.geometry));
          if(planned.length)riverLines.push(unwrapRing(planned));
          const drawing={...baseDrawing,natural:{...baseDrawing.natural,rivers:baseDrawing.natural?.rivers?.filter(river=>
            !changed.has(river.id)&&river.id!==list.value)}};
          drawMap(map,drawing,{...drawOptions,view:previewView,rivers:true,riverDraft:{lines:riverLines,points:planned,selectedPoint}});
        };
        const showRiver=(id=list.value,newRiver=false)=>{
          formDirty=false;
          list.replaceChildren(el('option','選擇河流',{value:''}),...geography.rivers.map(r=>el('option',r.name,{value:r.id})));
          const river=geography.rivers.find(r=>r.id===id);
          list.value=river?.id??'';
          editingRiver=list.value;
          creating=newRiver;
          selectedPoint=-1;
          planned=river&&!newRiver?river.geometry.map(point=>[...point]):[];
          if(river&&!newRiver)previewView=centerMapView(river.geometry[Math.floor(river.geometry.length/2)],3,map.width,map.height);
          else previewView=normalizeMapView({},map.width,map.height);
          details.replaceChildren();
          map.onclick=map.onpointerdown=map.onpointermove=map.onpointerup=map.onpointercancel=null;
          previewRivers();
          if(!river&&!newRiver)return;
          let name=river?.name??'',notes=river?.notes??'';
          const stageRiver=patch=>{
            geography=patchSessionRiver(geography,{id:river.id,...patch});
            geometryChanged ||= Boolean(patch.geometry);
            cacheRivers();riverStatus.textContent='河流草稿尚未儲存';
          };
          const title=input('河流名稱',name,value=>{
            name=value;
            if(newRiver)formDirty=true;
            else{stageRiver({name:value});list.selectedOptions[0].textContent=value||'（未命名河流）';}
          });
          title.firstElementChild.maxLength=160;
          const note=input('備註',notes,value=>{
            notes=value;
            if(newRiver)formDirty=true;
            else stageRiver({notes:value});
          },'textarea');
          note.firstElementChild.maxLength=10000;
          const pointList=el('select',null,{ariaLabel:'選擇控制點'});
          const updatePoints=()=>{
            pointList.replaceChildren(el('option',creating?'在地圖上新增控制點':'選擇要移動的控制點',{value:'-1'}),
              ...planned.map(([x,y],i)=>el('option',(i+1)+'｜'+x.toFixed(2)+', '+y.toFixed(2),{value:String(i)})));
            pointList.value=String(selectedPoint);
            previewRivers();
          };
          pointList.onchange=()=>{selectedPoint=Number(pointList.value);previewRivers();};
          const screenPoint=event=>{
            const rect=map.getBoundingClientRect();
            return [(event.clientX-rect.left)*map.width/rect.width,(event.clientY-rect.top)*map.height/rect.height];
          };
          const mapCoordinate=([x,y])=>{
            const sourceX=(x-map.width/2-previewView.x)/previewView.zoom+map.width/2;
            const sourceY=(y-map.height/2-previewView.y)/previewView.zoom+map.height/2;
            return [Math.max(-180,Math.min(180,sourceX/map.width*360-180)),Math.max(-90,Math.min(90,90-sourceY/map.height*180))];
          };
          const pointLocked=index=>river&&((index===0&&river.sourceLakeId)||(index===planned.length-1&&(river.parentId||river.mouthLakeId)));
          let drag,suppressClick=false;
          map.style.touchAction=newRiver?'pan-y':'none';
          map.onpointerdown=event=>{
            suppressClick=false;
            if(recalculating||applied||newRiver||event.button!==0)return;
            const [x,y]=screenPoint(event);
            const index=planned.findIndex(([longitude,latitude])=>{
              const px=((longitude+180)/360*map.width-map.width/2)*previewView.zoom+map.width/2+previewView.x;
              const py=((90-latitude)/180*map.height-map.height/2)*previewView.zoom+map.height/2+previewView.y;
              return Math.hypot(px-x,py-y)<12;
            });
            if(index<0)return;
            suppressClick=true;selectedPoint=index;updatePoints();
            if(pointLocked(index)){
              riverStatus.textContent='這個端點與下游河流或湖泊相連，無法直接移動';return;
            }
            drag={pointerId:event.pointerId,index,start:[...planned[index]],moved:false};
            map.setPointerCapture(event.pointerId);
          };
          map.onpointermove=event=>{
            if(drag?.pointerId!==event.pointerId)return;
            planned[drag.index]=mapCoordinate(screenPoint(event));drag.moved=true;previewRivers();
          };
          const endDrag=(event,cancel)=>{
            if(drag?.pointerId!==event.pointerId)return;
            if(cancel)planned[drag.index]=drag.start;
            else if(drag.moved)stageRiver({geometry:planned});
            drag=undefined;updatePoints();
          };
          map.onpointerup=event=>endDrag(event,false);
          map.onpointercancel=event=>endDrag(event,true);
          map.onclick=event=>{
            if(suppressClick){suppressClick=false;return;}
            if(recalculating||applied||(selectedPoint<0&&!creating))return;
            if(pointLocked(selectedPoint)){
              riverStatus.textContent='這個端點與下游河流或湖泊相連，無法直接移動';return;
            }
            const point=mapCoordinate(screenPoint(event));
            if(selectedPoint<0){
              if(planned.length>=1000)return;
              planned.push(point);
            }else planned[selectedPoint]=point;
            if(newRiver)formDirty=true;
            else stageRiver({geometry:planned});
            updatePoints();
          };
          const parent=el('select',null,{ariaLabel:'下游河流'});
          parent.append(el('option','無下游河流',{value:''}),...geography.rivers.map(r=>el('option',r.name,{value:r.id})));
          parent.onchange=()=>{formDirty=true;};
          details.append(title,note,pointList,...(newRiver?[parent,button('移除最後一個控制點',()=>{
            planned.pop();selectedPoint=-1;formDirty=true;updatePoints();
          })]:[]),group(...(newRiver?[button('完成新增河流',()=>{
            const id='river-custom-'+crypto.randomUUID();
            const next=addSessionRiver(geography,id,planned,parent.value||null);
            geography=name.trim()||notes?patchSessionRiver(next,{id,...(name.trim()?{name:name.trim()}:{}),notes}):next;
            geometryChanged=true;cacheRivers();
            riverStatus.textContent='新增河流已加入草稿';
            showRiver(id);
          })]:[button('刪除河流',()=>{
            if(!confirm('要將此河流加入待刪除清單嗎？'))return;
            geography=deleteSessionRiver(geography,river.id);
            geometryChanged=true;cacheRivers();
            riverStatus.textContent='已加入待儲存的河流修改';
            showRiver('');
          }),button('定位至主地圖',()=>{
            const point=river.geometry[Math.floor(river.geometry.length/2)];
            setMapDisplay({view:centerMapView(point,Math.max(drawOptions.view.zoom,3),canvas.width,canvas.height),rivers:true});
            if(geography===base.naturalGeography)modal.close();
            canvas.scrollIntoView({block:'nearest'});
          })])));
          updatePoints();
        };
        const mayLeaveForm=()=>!formDirty||confirm('要捨棄這筆尚未加入批次的河道修改嗎？');
        let editingRiver=geography.rivers[0]?.id??'';
        list.onchange=()=>{if(mayLeaveForm()){editingRiver=list.value;showRiver();}else list.value=editingRiver;};
        const addRiver=button('新增河流',()=>{if(mayLeaveForm())showRiver('',true);});
        const regenerate=button('重新生成河網',async()=>{
          if(recalculating||applied||!confirm('重新生成會取代目前所有河道與名稱，保留湖泊與水位，也會捨棄此視窗的未儲存河道修改。確定繼續？'))return;
          recalculating=true;
          try{
            await flush();
            const saved=requireCurrentMap();
            if(JSON.stringify(saved.item.project)!==JSON.stringify(base))throw new Error('原始地圖已更新，請重新開啟並確認');
            const result=await requestMap('regenerateRivers',base,progress=>{
              riverStatus.textContent='正在重新生成河網 '+Math.round(progress.fraction*100)+'%';
            });
            if(!right.isConnected||!modal.open)return;
            if(requireCurrentMap().id!==saved.id)throw new Error('地圖版本已更新，請重新確認');
            update({project:result.project});
            applied=true;checkpoint.clear();addRiver.disabled=true;list.disabled=true;map.onclick=null;details.replaceChildren();
            displayDrawing(result.drawing);redraw();
            await flush();
            say('河網已重新生成並儲存');
            modal.close();
          }catch(error){riverStatus.textContent=error.message;}
          finally{recalculating=false;}
        });
        modal.append(list,addRiver,map,details,riverStatus,button('儲存整批修改',async()=>{
          if(recalculating)return;
          if(applied){
            await flush();modal.close();return;
          }
          if(formDirty)throw new Error('請先完成新增河流');

          if(geography===base.naturalGeography)return;
          if(geography.rivers.some(river=>!river.name.trim())){riverStatus.textContent='請填寫每一條河流的名稱';return;}
          recalculating=true;
          riverStatus.textContent='正在驗證並儲存河流…';
          try{
            await flush();
            const saved=requireCurrentMap();
            if(JSON.stringify(saved.item.project)!==JSON.stringify(base))throw new Error('原始地圖已更新，請重新開啟並確認');
            const result=await requestMap('editRivers',{...base,naturalGeography:geography,riverEdit:{
              version:1,geometryChanged,wasDirty:false,base:base.naturalGeography,
            }});
            if(!modal.open||!right.isConnected)return;
            if(requireCurrentMap().id!==saved.id)throw new Error('地圖版本已更新，請重新開啟並確認');
            update({project:result.project});
            applied=true;checkpoint.clear();
            list.disabled=true;addRiver.disabled=true;map.onclick=null;details.replaceChildren();
            displayDrawing(result.drawing);redraw();
            await flush();
            say('河流修改已儲存');
            modal.close();
          }catch(error){
            riverStatus.textContent=/loops|cycle/i.test(error.message)?'河道形成循環，請調整控制點後重試。'
              :/connected/i.test(error.message)?'無法連接這些控制點，請縮小移動範圍後重試。':error.message;
          }
          finally{recalculating=false;}
        },true),regenerate);
        showRiver(geography.rivers[0]?.id);
      }));
      if(active.project?.climateVersion===2)right.append(button('重新計算自然環境',async()=>{
        if(candidate||recalculating||editingHeight||hasHeightDraft())throw new Error('請先完成目前的地圖操作');
        recalculating=true;
        try{
          await flush();
          const base=displayedRevision;
          const project=latest().project;
          if(!base||current(active.id).length!==1)throw new Error('請先確認地圖版本');
          const result=await requestMap('recalculateNature',project,progress=>{
            mapStatus.textContent='正在重新計算自然環境 '+Math.round(progress.fraction*100)+'%';
          });
          if(!right.isConnected)return;
          if(latest().project!==project||current(active.id).some(row=>row.id!==displayedRevision.id))
            throw new Error('地圖版本已更新，請重新開啟後再試');
          update({project:result.project});displayDrawing(result.drawing);redraw();
          await flush();
          mapStatus.textContent='自然環境已重新計算並儲存';
        }catch(error){mapStatus.textContent=error.message;}
        finally{recalculating=false;}
      }));
      right.append(
        ...(active.project?[button('匯出地圖備份',()=>download((active.title||'世界地圖')+'.json',{schema:1,project:active.project}))]:[]));
      const importFile=el('input',null,{type:'file',accept:'application/json,.json',ariaLabel:'匯入地圖備份'});
      const importButton=button('匯入地圖備份',async()=>{
        if(recalculating||editingHeight||hasHeightDraft())throw new Error('請先儲存或取消高度編輯');
        const file=importFile.files?.[0];if(!file)throw new Error('請先選取地圖備份檔');
        const data=JSON.parse(await file.text());
        if(data.format!=='nexus-global-map'&&(data.schema!==1||!data.project))throw new Error('備份格式無法識別');
        const result=await requestMap('load',data.format==='nexus-global-map'?data:data.project);
        if(!right.isConnected)return;
        displayDrawing(result.drawing);update({project:result.project});await flush();render();
      });
      right.append(group(importFile,importButton));
    }
      right.append(canvas,mapStatus,legend);
    if(mode==='read')right.append(button('全螢幕檢視地圖',()=>openFullMap(canvas,active.title,()=>drawOptions.view,view=>{drawOptions.view=view;redraw();})));
    if(active.project)loadSavedMap(active.project,right,drawing=>{
      if(!candidate){displayDrawing(drawing);redraw();}
    },{restore:drawing=>{if(!candidate){savedMapReady=true;restoreMapHeight?.(drawing);redraw();}}});
  }
  if (active.parent && active.kind!=='chapter') right.append(button(mapSetup?.id===active.id?'取消並返回世界觀':'返回作品',()=>switchItem(active.parent)));
  app.append(workspace);
}
function dialog(title) {
  const modal=el('dialog',null);
  modal.append(el('h2',title),button('關閉',()=>modal.close()));
  modal.addEventListener('close',()=>modal.remove(),{once:true});
  document.body.append(modal);
  modal.showModal();
  return modal;
}
function openFullMap(canvas,title,getView,changeView){
  const placeholder=document.createComment('world map');
  canvas.replaceWith(placeholder);
  const modal=dialog(title);
  modal.classList.add('map-fullscreen');
  modal.append(canvas);
  const touchAction=canvas.style.touchAction;
  canvas.style.touchAction='none';
  let gesture;
  const touchFrame=event=>{
    const rect=canvas.getBoundingClientRect();
    const points=Array.from(event.touches).slice(0,2).map(touch=>[
      (touch.clientX-rect.left)*canvas.width/rect.width,(touch.clientY-rect.top)*canvas.height/rect.height,
    ]);
    const [first,second]=points;
    return second?{count:2,center:[(first[0]+second[0])/2,(first[1]+second[1])/2],
      distance:Math.max(1,Math.hypot(first[0]-second[0],first[1]-second[1]))}
      :{count:points.length,center:first,distance:1};
  };
  const track=event=>{
    if(event.target!==canvas)return;
    event.preventDefault();event.stopPropagation();
    const frame=touchFrame(event);
    if(!frame.count){gesture=undefined;return;}
    if(!gesture||gesture.count!==frame.count||event.type!=='touchmove'){
      gesture={...frame,view:getView()};return;
    }
    const {width,height}=canvas;
    const anchored=zoomMapView(gesture.view,gesture.view.zoom*frame.distance/gesture.distance,...gesture.center,width,height);
    changeView(panMapView(anchored,frame.center[0]-gesture.center[0],frame.center[1]-gesture.center[1],width,height));
  };
  for(const type of ['touchstart','touchmove','touchend','touchcancel'])
    modal.addEventListener(type,track,{passive:false,capture:true});
  canvas.before(button('放大',()=>changeView(zoomMapView(getView(),getView().zoom*1.4,canvas.width/2,canvas.height/2,canvas.width,canvas.height))),
    button('縮小',()=>changeView(zoomMapView(getView(),getView().zoom/1.4,canvas.width/2,canvas.height/2,canvas.width,canvas.height))));
  modal.addEventListener('close',()=>{
    canvas.style.touchAction=touchAction;
    if(placeholder.isConnected)placeholder.replaceWith(canvas);
  },{once:true});
}

function showHistory(id) {
  const modal=dialog('版本紀錄');
  for (const row of versions(id).slice().sort((a,b)=>b.savedAt.localeCompare(a.savedAt))) {
    modal.append(group(el('span',row.item.title+'　'+new Date(row.savedAt).toLocaleString('zh-TW')),button('檢視',()=>{
      const detail=dialog(row.item.title);
      detail.append(el('p',row.item.body,{className:'preview'}),button('還原為新版本',async()=>{
        await flush();edit(row.item,current(id).map(head=>head.id));await flush();detail.close();modal.close();render();
      }));
    })));
  }
}
async function preview(file,item) {
  const blob=item?await dataAccess.readProjectAsset(file,item,folders):await dataAccess.readAsset(file);
  if (!/^image\/(png|jpeg|gif|webp|avif|bmp|tiff|heic|heif)$/.test(blob.type)) throw new Error('無法預覽此圖片格式');
  const url=URL.createObjectURL(blob);
  const modal=dialog(file.name);
  modal.addEventListener('close',()=>URL.revokeObjectURL(url),{once:true});
  const image=el('img',null,{src:url,alt:file.name});
  image.onerror=()=>say('瀏覽器無法解碼這個圖片格式');
  modal.append(image,group(el('a','下載原始圖片',{href:url,download:file.name})));
}
async function assetsView() {
  const host=panel(el('p','正在讀取 Google Drive 素材…'));
  app.append(host);
  try {
    const client=drive;
    const ensureUnreferenced = async file => {
      await flush();
      const latest = await dataAccess.listRevisions();
      if (client !== drive) throw new Error('Drive 連結已變更，請重新開啟素材');
      const revisionsByItem = new Map();
      for (const row of [...records,...latest]) {
        const revisions = revisionsByItem.get(row.item.id) ?? [];
        revisions.push(row);
        revisionsByItem.set(row.item.id,revisions);
      }
      const inUse = [...revisionsByItem.values()].some(revisions =>
        heads(revisions).some(({item}) => !item.deleted && item.assets.some(asset=>asset.id===file.id)));
      if (inUse) throw new Error('仍有作品版本引用這張圖片');
    };
    const inTrash=route()==='trash';
    const destination=inTrash?(folders.trashAssets?.id??folders.trash.id):folder;
    const files=inTrash&&folders.trashAssets
      ? [...await dataAccess.listAssets(destination),...await dataAccess.listAssets(folders.trash.id)]
      : await dataAccess.listAssets(destination);
    if (!host.isConnected) return;
    host.replaceChildren(el('p','此處管理 Google Drive 可見的原始圖片。角色卡、小說與世界觀的資料由 FICTIO 自動儲存。'));
    const atRoot=!inTrash && destination===folders.assets.id;
    const toolbar=group(button('重新整理',render));
    if (!inTrash) toolbar.prepend(button('素材根目錄',()=>{folder=folders.assets.id;render();}));
    host.append(toolbar);
    if (atRoot) host.append(el('p','角色素材與世界觀素材分開管理。開啟分類後可建立子資料夾或上傳圖片。'));

    const upload=async list=>{
      let success=0;
      const failures=[];
      for (const file of list) {
        try {await dataAccess.uploadAsset(file,destination);success+=1;}
        catch(error){failures.push(file.name+'（'+error.message+'）');}
      }
      say('已上傳 '+success+' 張'+(failures.length?'。失敗：'+failures.join('、'):''));
      render();
    };
    if (!inTrash && !atRoot) {
      const choose=el('input',null,{type:'file',accept:'image/*',multiple:true});
      choose.onchange=()=>{void upload([...choose.files]);};
      const drop=el('div','拖曳圖片到這裡，或從裝置選取',{className:'drop'});
      drop.append(group(choose));
      drop.ondragover=event=>event.preventDefault();
      drop.ondrop=event=>{event.preventDefault();void upload([...event.dataTransfer.files]);};
      host.append(drop,group(button('建立資料夾',async()=>{
        const name=prompt('輸入資料夾名稱')?.trim();
        if(name){await dataAccess.createFolder(name,destination);render();}
      }),button('用 Google Picker 授權既有圖片',async()=>{
        const picked=await dataAccess.selectExternalImages(config.pickerKey);
        external=[...new Map([...external,...picked].map(file=>[file.id,file])).values()];
        render();
      })));
    }
    const list=el('div',null,{className:'stack list'});
    const show = (term='') => {
      list.replaceChildren();
      const display=[...new Map([...files,...(inTrash?[]:external)].map(file=>[file.id,file])).values()];
      const matches=display.filter(file=>file.name.toLocaleLowerCase().includes(term.toLocaleLowerCase()));
      if(!matches.length)list.append(el('p',term?'沒有符合搜尋的素材':'這個資料夾目前沒有素材'));
      for (const file of matches) {
        const isFolder=file.mimeType==='application/vnd.google-apps.folder';
        if (isFolder) {
          if(inTrash&&file.appProperties?.fictioOutfit==='1')list.append(panel(group(el('span','套裝 · '+file.name),button('復原',async()=>{
            const original=file.appProperties.originalParent;
            if(!original)throw new Error('找不到套裝的原始位置');
            await dataAccess.moveAsset(file,original,{appProperties:{originalParent:null}});
            render();
          }))));
          if(!inTrash && !(atRoot && file.id===folders.trash.id)) list.append(button('資料夾　'+file.name,()=>{folder=file.id;render();}));
          continue;
        }
        if (!file.mimeType?.startsWith('image/')) continue;
        const open=button(file.name,()=>preview(file));
        open.classList.add('asset-thumbnail');
        if(!inTrash){
          const image=el('img',null,{alt:'',loading:'lazy'});
          open.prepend(image);
          const observer=new IntersectionObserver(entries=>{
            if(!entries.some(entry=>entry.isIntersecting))return;
            observer.disconnect();
            if(!image.isConnected||client!==drive)return;
            void dataAccess.readAsset(file).then(blob=>{
              if(!image.isConnected||client!==drive)return;
              const url=URL.createObjectURL(blob);
              image.onload=image.onerror=()=>URL.revokeObjectURL(url);
              image.src=url;
            }).catch(()=>image.remove());
          },{rootMargin:'100px'});
          observer.observe(image);
        }
        const actions=group(open);
        if (file.appProperties?.fictioAsset==='1') {
          if (inTrash) {
            actions.append(button('復原',async()=>{
              const original=file.appProperties.originalParent;
              if (!original) throw new Error('原始位置不明，請在 Google Drive 重新安置圖片');
              await dataAccess.moveAsset(file,original,{appProperties:{originalParent:null}});
              render();
            }),button('移至 Drive 原生垃圾桶',async()=>{
              if (!confirm('要從 FICTIO 垃圾桶移至 Google Drive 垃圾桶嗎？現有引用可能失效。')) return;
              await ensureUnreferenced(file);
              await dataAccess.updateAsset(file,{trashed:true});render();
            }));
          } else {
            actions.append(button('重新命名',async()=>{
              const name=prompt('圖片檔名',file.name)?.trim();
              if(name){await dataAccess.updateAsset(file,{name});render();}
            }),button('移動',async()=>{
              const roots=[folders.characterAssets,folders.worldAssets,folders.legacyAssets].filter(Boolean);
              const targets=[...roots];
              for(const root of roots) targets.push(...(await dataAccess.listAssets(root.id)).filter(candidate=>candidate.mimeType==='application/vnd.google-apps.folder'));
              const view=dialog('移動圖片');
              for(const target of targets.filter(candidate=>!file.parents?.includes(candidate.id))) {
                view.append(button(target.name,async()=>{await dataAccess.moveAsset(file,target.id);view.close();render();}));
              }
            }),button('移至垃圾桶',async()=>{
              await ensureUnreferenced(file);
              await dataAccess.moveAsset(file,folders.trashAssets?.id??folders.trash.id,{appProperties:{originalParent:file.parents?.[0]??destination}});render();
            }));
          }
        } else actions.append(el('span','由 Google Drive 管理'));
        list.append(panel(actions));
      }
    };
    show();
    list.classList.add('asset-gallery');
    host.append(input('搜尋圖片或資料夾','',show),list);
  } catch(error) {host.replaceChildren(el('p',error.message));}
}
async function saveCopiedWorks(rows,sources,{restore=false}={}) {
  const client=drive,access=dataAccess,workspace=folders;
  const saved=[],prepared=new Map(),targets=new Map();
  const ensureCurrent=()=>{
    if(client!==drive||access!==dataAccess)throw new Error('Drive 帳號已切換，請重新操作');
  };
  try{
    for(const row of rows){
      ensureCurrent();
      const item=row.item;
      if(!prepared.has(item.id)){
        targets.set(item.id,item);
        prepared.set(item.id,await access.copyProjectImages(sources.get(item.id),item,workspace,{allowTrashedSource:restore}));
      }
    }
    if(restore){
      for(const item of targets.values()){
        ensureCurrent();
        if(heads(rows.filter(row=>row.item.id===item.id)).every(row=>row.item.deleted))
          await access.moveProjectMaterialFolder(item,workspace,true);
      }
    }
    for(const row of rows){
      ensureCurrent();
      const item=remapWorkAssets(row.item,prepared.get(row.item.id));
      saved.push(await access.saveRevision(item,row.parents,{...row,item}));
    }
    ensureCurrent();
    records.push(...saved);
  }catch(error){
    const failures=[];
    for(const row of saved.slice().reverse()){
      try{await access.deleteRevision(row);}catch(cleanup){failures.push(cleanup.message);}
    }
    for(const item of targets.values()){
      try{await access.moveProjectMaterialFolder(item,workspace,true);}catch(cleanup){failures.push(cleanup.message);}
    }
    if(failures.length)throw new Error(error.message+'。未能完全復原副本位置，請檢查新建的副本與素材垃圾桶：'+failures.join('、'));
    throw error;
  }
}
function restoreDialog() {
  const view=dialog('從備份還原');
  view.append(el('p','還原會新增獨立的副本並保留原有創作。備份含創作資料與素材識別。可讀取的原圖會複製至新作品，請先確認來源素材仍在原作品資料夾。'));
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
function render() {
  if(route()==='map'){
    history.replaceState(null,'','#world');
  }
  const page=route();
  document.querySelector('#ordo-indicator').textContent=user?'ORDO 已登入':'ORDO 未登入';
  document.querySelector('#drive-indicator').textContent=drive?'Drive 已連結':'Drive 未連結';
  document.body.classList.toggle('public-reader',page==='share');
  if(page==='novel'){
    selected=location.hash.slice(1).split('/')[1]||undefined;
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
    }).catch(error=>say(error.message));
    return;
  }
  document.querySelectorAll('header a, nav a').forEach(link=>{
    if(link.hash==='#'+page) link.setAttribute('aria-current','page'); else link.removeAttribute('aria-current');
  });
  app.replaceChildren();
  if (page==='home') {
    const hero=el('section',null,{className:'intro'});
    hero.append(el('h1','FICTIO'),el('p','在同一個工作區整理角色、故事與世界，將創作和原始素材保存在自己的 Google Drive。'));
    if (!drive) hero.append(button('連結 Google Drive',connect,true));
    app.append(hero);
    if(drive){
      const quick=group(...['character','world','novel'].map(kind=>button('新增'+kinds[kind],()=>{
        quickCreate=kind;location.hash=kind;
      },kind==='character')));
      app.append(quick);
    }
    if(drive) {
      const recent=items().filter(item=>!item.deleted && ['character','world','novel'].includes(item.kind))
        .sort((a,b)=>current(b.id)[0].savedAt.localeCompare(current(a.id)[0].savedAt)).slice(0,8);
      if(recent.length) app.append(panel(el('h2','最近編輯'),group(...recent.map(item=>button(item.title,async()=>{
        if(item.kind==='novel'){
          await flush();
          mode='read';
          history.pushState(null,'','#novel');
          showNovelRoute(item);
        }else{
          await switchItem(item.id);
          location.hash=item.kind;
        }
      })))));
    }
    return;
  }
  app.append(el('h1',page==='settings'?'帳號與設定':labels[page]??'創作工作區'));
  if (page==='settings') {
    const settings=panel(el('h2','Google Drive'),el('p',drive?'已連結 '+(profile.displayName??'Google Drive'):'尚未連結'));
    settings.append(group(button(drive?'重新授權':'連結 Google Drive',connect,true)));
    if(drive) {
      settings.append(group(button('中斷此瀏覽器的 Drive 連結',async()=>{
        await flush();
        if (user) {
          await dataAccess.sharePublication(account.share,'unbind_drive',user.id,{expectedOwner:user.id});
          driveConnections.delete(user.id);
        }
        drive=profile=folders=folder=selected=undefined;records=[];external=[];say('已中斷此瀏覽器的連結');render();
      })));
    }
    settings.append(el('h2','ORDO 帳號'));
    if(account.enabled) settings.append(user ? group(el('span',user.email??'已登入'),
      button('登出 ORDO',async()=>{await flush();
        await account.signOut();
        await changeAccount(null);})) : accountLogin());
    else settings.append(el('p','中央帳號尚未啟用。'));
    if(config.drivePreview) settings.append(el('p','此開發預覽使用獨立的 Drive 測試授權。'));
    if(drive) settings.append(group(button('匯出創作備份',async()=>{
      await flush();await refresh();download('fictio-backup.json',{schema:1,revisions:records});
    }),button('從備份還原',()=>restoreDialog())));

    app.append(settings);
    return;
  }
  if (!drive && page==='template') {resourceLibrary();if(!location.hash.split('/')[1])app.append(panel(el('p','連結 Google Drive 後可管理私人模板及下載投稿。'),button('連結 Google Drive',connect,true)));return;}
  if (!drive) {app.append(panel(el('p','請先連結 Google Drive 以開啟創作工作區。'),button('連結 Google Drive',connect,true)));return;}
  if (page==='trash') {
    const deleted=items().filter(item=>item.deleted);
    app.append(panel(el('h2','創作項目'),...(deleted.length?deleted.map(item=>{
      const revision=current(item.id)[0];
      const parent=item.parent?current(item.parent)[0]?.item:null;
      return panel(el('h3',item.title),el('p',[kinds[item.kind],parent?.title??'創作清單',
        new Date(revision.savedAt).toLocaleString('zh-TW')].join(' · ')),group(button('預覽',()=>{
        const view=dialog(item.title);
        view.append(el('p',item.body||'此項目沒有正文',{className:'preview'}));
      }),button('還原',async()=>{
      await flush();
      await refresh();
      const latest=current(item.id);
      if(latest.length!==1 || !latest[0].item.deleted) throw new Error('項目狀態已變更，請重新整理');
      await dataAccess.moveProjectMaterialFolder(latest[0].item,folders,false);
      edit({...latest[0].item,deleted:false},[latest[0].id]);
      await flush();
      render();
    }),button('重試移動作品素材',async()=>{
      await flush();
      await refresh();
      const latest=current(item.id);
      if(latest.length!==1 || !latest[0].item.deleted) throw new Error('項目狀態已變更，請重新整理');
      await dataAccess.moveProjectMaterialFolder(latest[0].item,folders,true);
      say('作品素材位置已確認');
      render();
    })));
    }):[el('p','垃圾桶沒有創作項目')])));
    app.append(el('h2','素材'));
    void assetsView();
  } else if (page==='assets') void assetsView();
  else if(page==='template')resourceLibrary();
  else if(page==='templates')editor('template');
  else if (Object.hasOwn(kinds,page))editor(page);
}
window.addEventListener('hashchange',()=>{
  query='';
  workListOpen=undefined;
  if(narrowNav.matches)setNavigation(false);
  if(route()!=='world')mapSetup=undefined;
  render();
});
function refreshOnReturn() { void refresh().catch(error=>say(error.message)); }
window.addEventListener('focus',refreshOnReturn);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible') refreshOnReturn();});
window.addEventListener('offline',()=>{
  preserveDraft();
  if (draft) say('網路已中斷，未儲存的修改已保留');
});
window.addEventListener('online',()=>{void refresh().then(flush).catch(error=>say(error.message));void activeResourceDraft?.flush().catch(error=>say(error.message));});
window.addEventListener('beforeunload',event=>{if(draft||activeResourceDraft?.hasChanges()){event.preventDefault();event.returnValue='';}});
render();
if (account.enabled) {
  const syncAccount = () => {
    const generation=accountGeneration;
    return account.user().then(value=>{
      if (generation===accountGeneration) return changeAccount(value);
    }).catch(error=>say(error.message));
  };
  account.watch(id=>{
    if (id === (user?.id ?? null)) return;
    if (id===null) void changeAccount(null);
    else void changeAccount(null).then(syncAccount).catch(error=>say(error.message));
  });
  void syncAccount();
}


