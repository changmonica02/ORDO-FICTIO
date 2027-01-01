import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import FeatureIcon from './FeatureIcon';
import GlobalWorldMapEditor from './GlobalWorldMapEditor';
import WorldMapCreator from './WorldMapCreator';
import {normalizeMapDisplay,type GlobalMapDisplay} from '../features/worldMap/globalMapDisplay';
import {globalMapBlob,readGlobalMapProject,type GlobalMapProject} from '../features/worldMap/globalMapProject';
import {pendingEnvironment,storeDraftEnvironment,readDraftEnvironment,releaseDraftEnvironment,releasePendingEnvironment} from '../features/worldMap/environmentPending';
import type {EnvironmentReference} from '../features/worldMap/globalMapProject';
import {rememberGeneratedMap} from '../features/worldMap/generatedMapHandoff';

type MapItem={id:string;parent:string|null;title:string;project?:GlobalMapProject;mapDisplay?:Partial<GlobalMapDisplay>};
type Checkpoint={load:()=>any;save:(value:any)=>void;clear:()=>void};
type Workspace={
 item:MapItem;
 revision:string;
 checkpoint:Checkpoint;
 previousHeight:Checkpoint;
 previousRivers:Checkpoint;
 attachmentScope:string;
 readEnvironment:(ref:EnvironmentReference)=>Promise<Blob|null>;
 saveEnvironment:(ref:EnvironmentReference,blob:Blob)=>Promise<void>;
 onSave:(project:GlobalMapProject,revision:string,title:string)=>Promise<string>;
 onClose:()=>void;
 onError:(error:Error)=>void;
 onWorldImages:()=>void;
 onTrash?:()=>void;
 onExportWorld:()=>void;
 maps:MapItem[];
 onSelect:(id:string)=>Promise<void>;
 driveState:string;
 onReconnect:()=>void;
};

export function mountWorldMap(host:HTMLElement,{item,revision,checkpoint,previousHeight,previousRivers,attachmentScope,readEnvironment,saveEnvironment,onSave,onClose,onError,onWorldImages,onTrash,onExportWorld,maps,onSelect,driveState,onReconnect}:Workspace){
 const shadow=host.attachShadow({mode:'open'});
 const stylesheet=document.createElement('link');
 stylesheet.rel='stylesheet';
 stylesheet.href='/world-map.css';
 const container=document.createElement('div');
 const menuStyle=document.createElement('link');
 menuStyle.rel='stylesheet';
 menuStyle.href='/action-menu.css';
 const headerStyle=document.createElement('link');
 headerStyle.rel='stylesheet';
 headerStyle.href='/workspace-header.css';
 const controlsStyle=document.createElement('link');
 controlsStyle.rel='stylesheet';
 controlsStyle.href='/shared-controls.css';
 shadow.append(stylesheet,controlsStyle,menuStyle,headerStyle,container);
 const root=createRoot(container);
 let registerSave:(()=>Promise<void>)|undefined;
 let mounted=true;
 let currentRevision=revision;
 let currentItem=item;
 const registerFlush=(_key:string,action:()=>Promise<void>)=>{
  registerSave=action;
  return ()=>{if(registerSave===action)registerSave=undefined;};
 };
 const sameSnapshot=(value:unknown)=>JSON.stringify(value)===JSON.stringify(item.project);
 function drafts(){
  const saved=checkpoint.load();
  if(saved?.project&&typeof saved.revision==='string')return {...saved,source:checkpoint,token:'current'};
  const heights=previousHeight.load();
  const rivers=previousRivers.load();
  if(heights?.base&&heights.terrain){
   return {source:previousHeight,revision:sameSnapshot(heights.base)?revision:'',token:'height',
    project:{...heights.base,terrain:heights.terrain,environmentTerrain:heights.environmentTerrain}};
  }
  if(rivers?.base?.naturalGeography&&rivers.geography){
   return {source:previousRivers,revision:sameSnapshot(rivers.base)?revision:'',token:'rivers',
    project:{...rivers.base,naturalGeography:rivers.geography,riverEdit:{version:1,
     geometryChanged:Boolean(rivers.geometryChanged),wasDirty:false,base:rivers.base.naturalGeography}}};
  }
 }
 let draft=drafts();
 const displayKey='fictio-map-view:'+item.id;
 let initialDisplay=normalizeMapDisplay(item.mapDisplay);
 try{const saved=sessionStorage.getItem(displayKey);if(saved)initialDisplay=normalizeMapDisplay({...item.mapDisplay,...JSON.parse(saved)});}catch{}
 function DriveControls(){
  const [state,setState]=useState(driveState);
  useEffect(()=>{
   const changed=(event:Event)=>setState((event as CustomEvent<string>).detail);
   window.addEventListener('fictio-drive-state',changed);
   return ()=>window.removeEventListener('fictio-drive-state',changed);
  },[]);
  if(state==='connected')return null;
  if(state==='syncing'||state==='restoring')return <span role="status">正在恢復 Drive 連線…</span>;
  if(state==='configuration')return <span role="status">Google Drive 部署設定不完整</span>;
  return <button type="button" onClick={onReconnect}>{state==='reauthorize'?'重新授權 Drive':'檢查 Drive 連線'}</button>;
 }
 const commit=async(project:GlobalMapProject,title:string,base=currentRevision)=>{
  if(!mounted)throw new Error('地圖工作區已關閉');
  const ref=project.environmentAttachment;
  if(ref&&ref.sha256!==currentItem.project?.environmentAttachment?.sha256){
   const blob=pendingEnvironment(ref)??await readDraftEnvironment(attachmentScope,ref);
   if(blob)await saveEnvironment(ref,blob);
   else if(!await readEnvironment(ref))throw Error('地圖環境附件不完整；保留原版本，請重新計算後再儲存。');
  }
  currentRevision=await onSave(project,base,title);
  currentItem={...currentItem,title,project};
  if(ref)await releaseDraftEnvironment(attachmentScope,ref);
  return currentRevision;
 };
 const repository={
  async loadEnvironment(ref:EnvironmentReference){
   return await readDraftEnvironment(attachmentScope,ref)??await readEnvironment(ref);
  },
  async stageDraft(_world:string,_id:string,base:string,blob:Blob){
   const project=await readGlobalMapProject(blob);
   if(!mounted)throw new Error('地圖工作區已關閉');
   const ref=project.environmentAttachment,attachment=ref&&pendingEnvironment(ref);
   if(ref&&ref.sha256!==currentItem.project?.environmentAttachment?.sha256){
    if(attachment){try{await storeDraftEnvironment(attachmentScope,ref,attachment);}catch{await saveEnvironment(ref,attachment);}}
    else if(!await readDraftEnvironment(attachmentScope,ref)&&!await readEnvironment(ref))throw Error('地圖環境附件不完整；保留原草稿。');
   }
   checkpoint.save({project,revision:base});
   // The attachment is now recoverable from IndexedDB or Drive, even after worker restart.
   if(ref&&attachment)releasePendingEnvironment(ref);
   if(draft?.source!==checkpoint)draft?.source.clear();
   return 'current';
  },
  async save(_world:string,_id:string,base:string,blob:Blob){
   return {map:{revision:await commit(await readGlobalMapProject(blob),currentItem.title,base)}};
  },
  async clearDraft(_world:string,_id:string,token:string){
   const source=token==='height'?previousHeight:token==='rivers'?previousRivers:checkpoint;
   source.clear();
   draft=undefined;
  },
 };
 async function importMap(name=currentItem.title){
  const picker=document.createElement('input');
  picker.type='file';
  picker.accept='application/json,.json';
  const base=currentRevision;
  picker.onchange=async()=>{
   try{
    const file=picker.files?.[0];
    if(!file)return;
    if(file.size>2_050_000)throw new Error('地圖備份檔案過大');
    const value=JSON.parse(await file.text());
    if(value.format!=='nexus-global-map'&&(value.schema!==1||!value.project))throw new Error('備份格式無法識別');
    const project=value.format==='nexus-global-map'?value:value.project;
    await readGlobalMapProject(globalMapBlob(project));
    if(currentItem.project&&!confirm('要以匯入的地圖取代目前版本嗎？可從版本紀錄復原。'))return;
    if(project.environmentAttachment&&project.environmentAttachment.sha256!==currentItem.project?.environmentAttachment?.sha256&&!await readEnvironment(project.environmentAttachment))delete project.environmentAttachment;
    await commit(project,name||currentItem.title,base);
    showEditor();
   }catch(error){onError(error instanceof Error?error:new Error(String(error)));}
  };
  picker.click();
 }
 function showEditor(){
  if(!mounted||!currentItem.project)return;
  const saved=globalMapBlob(currentItem.project);
  const recovered=draft?globalMapBlob(draft.project):null;
  const matching=draft?.revision===currentRevision;
  root.render(<GlobalWorldMapEditor map={{id:item.id,world_id:item.parent??item.id,title:currentItem.title,revision:currentRevision}}
   blob={matching?recovered:saved} draftToken={matching?draft?.token:undefined}
   draftConflict={draft&&!matching&&recovered?{token:draft.token,blob:recovered}:undefined}
   repository={repository} beforeSave={async()=>{}} onSaved={async()=>{}} onClose={onClose}
   registerFlush={registerFlush} onImport={()=>void importMap()} initialDisplay={initialDisplay}
   workActions={<><button type="button" onClick={onExportWorld}><FeatureIcon feature="export-nexus"/>匯出世界觀資料</button>
    <button type="button" onClick={onWorldImages}><FeatureIcon feature="image"/>世界觀參考圖片</button>
    {onTrash&&<button type="button" data-danger onClick={onTrash}><FeatureIcon feature="delete"/>移至垃圾桶</button>}</>}
   onDisplayChange={value=>{try{sessionStorage.setItem(displayKey,JSON.stringify(value));}catch{}}}
   mapSelector={maps.length>1?<select aria-label="切換世界地圖" value={item.id}
    className="max-w-36 min-h-11 rounded-lg border px-2" onChange={event=>{
     const target=event.currentTarget;
     const id=target.value;
     void onSelect(id).catch(error=>{target.value=item.id;onError(error);});
    }}>{maps.map(map=><option key={map.id} value={map.id}>{map.title}</option>)}</select>:undefined}
   driveControls={<DriveControls/>}/>);
 }
 if(item.project)showEditor();
 else root.render(<WorldMapCreator onImport={name=>void importMap(name)} initialName={item.title} onCancel={onClose} onCreate={async(title,_blob,result)=>{
   await repository.stageDraft(item.parent??item.id,item.id,currentRevision,globalMapBlob(result.project));
   await commit(result.project,title);
   checkpoint.clear();draft=undefined;
   rememberGeneratedMap(item.id,result);
   showEditor();
  }}/>);
 return {
  async flush(){await registerSave?.();},
  close(){mounted=false;root.unmount();},
 };
}
