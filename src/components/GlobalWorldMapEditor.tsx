import {releasePendingEnvironment} from '../features/worldMap/environmentPending';
import {MapToolToolbar,MapCycleButton,MapParameterSlider} from './MapToolToolbar';
import {MapSidebar,MapEditToolbar,MapConfirmButton} from './MapObjectSidebar';
import ActionMenu from './ActionMenu';
import SharedWorkspaceHeader from './SharedWorkspaceHeader';
"use client";
import {applyHeightSession,heightSessionDrawing} from '../features/worldMap/heightSession';
import GlobalHumanTools from './GlobalHumanTools';
import CustomMapLayerTools from './CustomMapLayerTools';
import {emptyHuman,withProvinceDisplayColors,isAnnotationLayer,nearestCell,type HumanGeography,type HumanLayer} from '../features/worldMap/humanGeography';
import {changeHumanGeography,humanLayerLabels,changeCustomGeography} from '../../product/map-human.mjs';

import {ArrowLeft, Globe, CircleAlert, Droplets, Layers, Layers2, Mountain, Waves, Wrench, X, Save} from 'lucide-react';
import {useEffect,useLayoutEffect,useRef,useState,useMemo,type ReactNode} from 'react';
import type {RegisterMapFlush} from './WorldMapSyncStatus';
import {WorldMapSyncStatus} from './WorldMapSyncStatus';
import {readGlobalMapProject,globalMapBlob} from '../features/worldMap/globalMapProject';
import {takeGeneratedMap} from '../features/worldMap/generatedMapHandoff';
import {createGlobalMapClient,type GlobalMapClient,type GlobalMapResult,type HeightBrush} from '../features/worldMap/globalMapClient';
import {globalMapText} from '../features/worldMap/globalMapMessages';
import {downloadMapBlob} from '../features/worldMap/coreClient';
import {useLanguage} from '../lib/LanguageContext';
import type {GlobalMapDrawing} from '../features/worldMap/globalMapGeometry';
import GlobalMapGlobe from './GlobalMapGlobe';
import GlobalMapCanvas from './GlobalMapCanvas';
import {generationStageLabel,type GenerationProgress} from '../features/worldMap/globalMapProgress';
import GlobalMapDisplayPanel,{GlobalMapLegend} from './GlobalMapDisplayPanel';
import {newMapDisplay,type MapOverlay} from '../features/worldMap/globalMapDisplay';
import type {GlobalMapProject} from '../features/worldMap/globalMapProject';
import GlobalRiverTools from './GlobalRiverTools';
import {patchSessionRiver,deleteSessionRiver,addSessionRiver,snapSessionRiver} from '../features/worldMap/riverSession';
import type {NaturalFeaturePatch} from '../features/worldMap/globalMapProject';
import GlobalMapParameters,{newGlobalMapSettings} from './GlobalMapParameters';
import {validateGlobalSettings} from '../features/worldMap/globalMapProject';
import ModalDialog from './ModalDialog';
const sidebarToolClass='flex !min-h-9 min-w-0 flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-lg px-1 py-1.5 text-[11px] leading-tight transition-colors hover:bg-current/5 aria-expanded:bg-blue-500/10 aria-expanded:text-blue-700 aria-pressed:bg-blue-500/10 aria-pressed:text-blue-700 dark:aria-expanded:text-blue-300 dark:aria-pressed:text-blue-300 focus-visible:outline-2 focus-visible:outline-blue-600';
const mapTools=[
 {key:'height',icon:Mountain,zh:'高度',en:'Height'},
 {key:'coast',icon:Waves,zh:'海岸線',en:'Coast'},
 {key:'rivers',icon:Droplets,zh:'河流',en:'Rivers'},
] as const;

export default function GlobalWorldMapEditor({map,blob,draftToken,draftConflict,repository,beforeSave,onSaved,onClose,registerFlush,cloudState,editing=true,mapSelector,onImport,initialDisplay,driveControls,onDisplayChange,workActions}:{
 map:{id:string;world_id:string;title:string;revision:string};
 blob:Blob|null;draftToken?:string;draftConflict?:{token:string;blob:Blob};
 repository:{
  loadEnvironment?:(ref:NonNullable<GlobalMapProject['environmentAttachment']>)=>Promise<Blob|null|undefined>;
  stageDraft:(world:string,id:string,revision:string,blob:Blob)=>Promise<string>;
  clearDraft:(world:string,id:string,token:string)=>Promise<void>;
  save:(world:string,id:string,revision:string,blob:Blob)=>Promise<{map:{revision:string}}>;
 };
 initialDisplay?:ReturnType<typeof newMapDisplay>;
 onImport?:()=>void;driveControls?:ReactNode;workActions?:ReactNode;
 onDisplayChange?:(display:ReturnType<typeof newMapDisplay>)=>void;
 beforeSave:()=>Promise<void>;onSaved:()=>Promise<void>;onClose:()=>void;registerFlush?:RegisterMapFlush;
 cloudState?:{status:string;error?:string|null;pendingPushes?:number};editing?:boolean;mapSelector?:ReactNode|((checkpoint:()=>Promise<void>)=>ReactNode);
}){
 const {language}=useLanguage(),text=globalMapText(language);
 const [model,setModel]=useState<GlobalMapResult>(),[candidate,setCandidate]=useState<GlobalMapResult>();
 const [loadingDrawing,setLoadingDrawing]=useState<GlobalMapDrawing>();
 const [settings,setSettings]=useState(newGlobalMapSettings),[replacing,setReplacing]=useState(false);
 const [working,setWorking]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(false),[dirty,setDirty]=useState(Boolean(draftToken));
 const [conflict,setConflict]=useState(draftConflict),[fullView,setFullView]=useState(false);
 const [leaveEditPrompt,setLeaveEditPrompt]=useState<(()=>void)|null>(null);
 const [humanDeletePrompt,setHumanDeletePrompt]=useState(false);
 const [humanCategoryOpen,setHumanCategoryOpen]=useState(false);
 const [humanCreateKind,setHumanCreateKind]=useState<'town'|'place'>('place');
 const [humanCreateName,setHumanCreateName]=useState<string|null>(null);
 const [pathControl,setPathControl]=useState<{kind:'river'|'road';id:string;index:number}|null>(null);
 const [riverDeletePrompt,setRiverDeletePrompt]=useState(false);
 const [brush,setBrush]=useState<Omit<HeightBrush,'longitude'|'latitude'>>({radius:5,strength:2,tool:'raise',mode:'preserve',target:'land'}),[painting,setPainting]=useState(false);
 const [display,setDisplay]=useState(()=>initialDisplay?{...initialDisplay,mode:initialDisplay.mode==='sst'?'temperature':initialDisplay.mode==='seabedEcosystems'?'ecosystems':initialDisplay.mode}:newMapDisplay()),[panel,setPanel]=useState<'tools'|'human'|'display'|'overlays'|null>(null),[tool,setTool]=useState<'home'|'height'|'coast'|'rivers'>('home');
 const changeDisplay=(value:ReturnType<typeof newMapDisplay>)=>{setDisplay(value);onDisplayChange?.(value);};
 const [monthOpen,setMonthOpen]=useState(false),[monthCycle,setMonthCycle]=useState(0),[globe,setGlobe]=useState(false);
 const [pathDraft,setPathDraft]=useState<{kind:'road'|'river';points:number[][]}>(),[pathPreview,setPathPreview]=useState<{kind:'road'|'river';id:string;geometry:number[][]}>();const pathGesture=useRef<{kind:'road'|'river';id:string;geometry?:number[][]}|null>(null);
 const [provinceFree,setProvinceFree]=useState(false);
 const [humanLayer,setHumanLayer]=useState<HumanLayer>('states'),[humanRadius,setHumanRadius]=useState(2),[humanMode,setHumanMode]=useState('view'),[humanSelected,setHumanSelected]=useState(0),[humanVisible,setHumanVisible]=useState(false),[humanError,setHumanError]=useState(''),[roadStart,setRoadStart]=useState<number>();
 const [customLayerId,setCustomLayerId]=useState('');
 const [creatingCustomLayer,setCreatingCustomLayer]=useState(false);
 const [configuringCustomLayer,setConfiguringCustomLayer]=useState(false);
 const [customBrush,setCustomBrush]=useState<{id:number;mode:'paint'|'erase'|'view'}>({id:0,mode:'view'});
 const [humanFocus,setHumanFocus]=useState<{cell:number}>();
 const [undoStack,setUndoStack]=useState<GlobalMapProject[]>([]),[redoStack,setRedoStack]=useState<GlobalMapProject[]>([]);
 const [riverFocus,setRiverFocus]=useState(0);
 const [riverId,setRiverId]=useState(''),[riverMode,setRiverMode]=useState<'data'|'vectors'>('data'),[riverDirty,setRiverDirty]=useState(false),[creatingRiver,setCreatingRiver]=useState(false),[newRiverParent,setNewRiverParent]=useState('');
 const pendingMouth=useRef<{id:string;point:number[];attach:number;detach:number}|null>(null);
 const editBaseline=useRef<{height?:GlobalMapProject;human?:{value:GlobalMapResult;dirty:boolean};river?:{value:GlobalMapResult;dirty:boolean};heightDirty:boolean}>({heightDirty:false});
 const humanBaseline={get current(){return editBaseline.current.human;},set current(value){editBaseline.current.human=value;}};
 const heightBaseline={get current(){return editBaseline.current.height;},set current(value){editBaseline.current.height=value;}};
 const heightWasDirty={get current(){return editBaseline.current.heightDirty;},set current(value){editBaseline.current.heightDirty=value;}};
 const sessionHistory=useRef<{undo:GlobalMapProject[];redo:GlobalMapProject[]}|null>(null);
 const fieldTransaction=useRef<string|null>(null);
 const recordField=(key:string)=>{const record=fieldTransaction.current!==key;fieldTransaction.current=key;return record;};
 const riverBaseline={get current(){return editBaseline.current.river;},set current(value){editBaseline.current.river=value;}},riverPending=useRef(false),riverGeometryPending=useRef(false),riverDraftTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined),newRiverRef=useRef<number[][]>([]);
 const roadDraft=pathDraft?.kind==='road'?pathDraft.points:[];
 const newRiverPoints=pathDraft?.kind==='river'?pathDraft.points:[];
 const updatePathDraft=(kind:'road'|'river',update:number[][]|((points:number[][])=>number[][]))=>setPathDraft(previous=>{const points=typeof update==='function'?update(previous?.kind===kind?previous.points:[]):update;return points.length?{kind,points}:previous?.kind===kind?undefined:previous;});
 const setRoadDraft=(update:number[][]|((points:number[][])=>number[][]))=>updatePathDraft('road',update);
 const setNewRiverPoints=(update:number[][]|((points:number[][])=>number[][]))=>updatePathDraft('river',update);
 const selectedRiverId=model?.project.naturalGeography?.rivers.some(r=>r.id===riverId)?riverId:'';
 const riverControl=pathControl?.kind==='river'?{river:pathControl.id,index:pathControl.index}:null;
 const roadControl=pathControl?.kind==='road'&&pathControl.id===String(humanSelected)?pathControl.index:undefined;
 const setRiverControl=(control:{river:string;index:number}|null)=>setPathControl(control?{kind:'river',id:control.river,index:control.index}:null);
 const setRoadControl=(index:number|undefined)=>setPathControl(index===undefined?null:{kind:'road',id:String(humanSelected),index});
 const riverFeature=model?.project.naturalGeography?.rivers.find(r=>r.id===selectedRiverId);
 const selectRiver=(id:string)=>{setRiverControl(null);setRiverId(id);setError(false);setNaturalError('');};
 const [loadAttempt,setLoadAttempt]=useState(0);
 const [progress,setProgress]=useState<GenerationProgress>();
 const [discardPrompt,setDiscardPrompt]=useState(false),[infoOpen,setInfoOpen]=useState(false),[naturalError,setNaturalError]=useState('');
 const client=useRef<GlobalMapClient|null>(null),alive=useRef(true),current=useRef<GlobalMapResult|undefined>(undefined);
 const revision=useRef(map.revision),token=useRef(draftToken),unsaved=useRef(Boolean(draftToken)),active=useRef<Promise<void>|null>(null),generating=useRef(false);
 const latest=useRef({beforeSave,onSaved,editing,conflict,replacing});useLayoutEffect(()=>{latest.current={beforeSave,onSaved,editing,conflict,replacing};});
 const recordEdit=(previous:GlobalMapProject)=>{setUndoStack(stack=>[...stack.slice(-11),previous]);setRedoStack([]);};
 const captureSessionHistory=()=>{sessionHistory.current??={undo:undoStack,redo:redoStack};};
 const restoreSessionHistory=()=>{setUndoStack(sessionHistory.current?.undo??[]);setRedoStack(sessionHistory.current?.redo??[]);sessionHistory.current=null;};
 const restoreDraftSession=(session:NonNullable<GlobalMapProject['draftSession']>,base:GlobalMapResult)=>{
  editBaseline.current={heightDirty:false};
  sessionHistory.current=null;
  setPathControl(null);setPathPreview(undefined);pathGesture.current=null;pendingMouth.current=null;
  if(session.kind==='height'){heightBaseline.current=session.base;heightWasDirty.current=session.wasDirty;setTool('height');setPanel(null);setHumanVisible(false);}
  else if(session.kind==='river'){riverBaseline.current={value:base,dirty:session.wasDirty};setTool('rivers');setPanel('tools');setHumanVisible(false);}
  else{humanBaseline.current={value:base,dirty:session.wasDirty};setPanel('human');setHumanVisible(true);setHumanCategoryOpen(true);}
 };
 const draftBlob=(project:GlobalMapProject)=>{
  if(newRiverDraftRef.current)project={...project,newRiverDraft:newRiverDraftRef.current};
  const baseline=riverBaseline.current??humanBaseline.current;
  const base=baseline?.value.project??heightBaseline.current;
  if(!base)return globalMapBlob(project);
  const {draftSession:_,...clean}=base;
  return globalMapBlob({...project,draftSession:{version:1,kind:riverBaseline.current?'river':humanBaseline.current?'human':'height',wasDirty:baseline?.dirty??heightWasDirty.current,base:clean}});
 };
 const heightPending=useRef(false),draftCheckpoint=useRef<Promise<void>>(Promise.resolve());
 const queueEditDraft=(snapshot:Blob)=>{draftCheckpoint.current=draftCheckpoint.current.catch(()=>{}).then(async()=>{token.current=await repository.stageDraft(map.world_id,map.id,revision.current,snapshot);}).catch(()=>{if(alive.current)setError(true);});};
 const saveRef=useRef<(commit?:boolean)=>Promise<void>>(async()=>{});
 const surface=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  let live=true;alive.current=true;const c=createGlobalMapClient(repository.loadEnvironment);client.current=c;revision.current=map.revision;token.current=draftToken;unsaved.current=Boolean(draftToken);
  void (async()=>{if(!blob)throw Error('Missing global map');const recovered=await readGlobalMapProject(blob);const {draftSession,newRiverDraft:recoveredRiver,...project}=recovered;if(!live)return;const loadingProject=project.riverEdit?{...project,riverEdit:undefined,naturalGeography:project.riverEdit.base}:project;const loaded=(!draftToken?takeGeneratedMap(map.id,loadingProject):undefined)??await c.request('load',loadingProject,{onProgress:progress=>{if(live)setProgress(progress);},onPreview:drawing=>{if(live)setLoadingDrawing(drawing);}});const value=project.riverEdit?{project:{...project,environmentAttachment:loaded.project.environmentAttachment},drawing:loaded.drawing}:loaded;if(live){if(draftToken&&recoveredRiver){newRiverDraftRef.current=recoveredRiver;setNewRiverDraft(recoveredRiver);setCreatingRiver(true);setNewRiverPoints(recoveredRiver.points);newRiverRef.current=recoveredRiver.points;newRiverSnap.current=recoveredRiver.attach;setRiverId(recoveredRiver.id);setTool('rivers');setPanel('tools');}if(draftToken&&draftSession){const base=await c.request('load',draftSession.base,{language});if(!live)return;restoreDraftSession(draftSession,base);}if(project.riverEdit){riverBaseline.current??={value:loaded,dirty:project.riverEdit.wasDirty};riverPending.current=true;riverGeometryPending.current=project.riverEdit.geometryChanged;setRiverDirty(true);unsaved.current=true;setTool('rivers');setPanel('tools');}setLoadingDrawing(undefined);current.current=value;setModel(value);heightPending.current=Boolean(draftToken&&draftSession?.kind==='height'&&value.project.environmentTerrain);if(heightPending.current){setPainting(true);setTool('height');setPanel(null);if(project.environmentTerrain&&!heightBaseline.current){heightBaseline.current={...project,terrain:project.environmentTerrain,environmentTerrain:undefined};heightWasDirty.current=true;}}setSettings(value.project.settings);setError(false);setDirty(Boolean(draftToken||project.riverEdit||(project.environmentAttachment&&!value.project.environmentAttachment)));}})().catch(()=>{if(live)setError(true);}).finally(()=>{if(live)setWorking(false);});
  return()=>{live=false;alive.current=false;c.close();client.current=null;};
 // A metadata-only revision from our own save must not reload the old input Blob.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[blob,draftToken,loadAttempt]);
 useLayoutEffect(()=>{saveRef.current=(commit=true)=>{
  if(active.current)return active.current;
  if(roadDraft.length){setHumanError('請先完成或取消新增路線。');return;}if(newRiverDraftRef.current){setNaturalError('請先完成或取消新增河流。');setError(true);return Promise.reject(Error('Finish or cancel the new river'));}
  if(!latest.current.editing||!unsaved.current)return Promise.resolve();
  if(current.current?.project.naturalGeography?.rivers.some(r=>!r.name.trim())){setNaturalError('河流名稱不能留白。');setError(true);return Promise.reject(Error('River name is required'));}
  if(!current.current||latest.current.conflict)return Promise.reject(Error('Map is not ready for saving'));
  const task=(async()=>{
   setSaving(true);setError(false);
   try{
    if(riverDraftTimer.current)clearTimeout(riverDraftTimer.current);
    await draftCheckpoint.current;
    // Persist edited terrain without recalculating the natural environment.
    // environmentTerrain retains the previous environment source until manual recalculation.
    if(riverPending.current){
     token.current=await repository.stageDraft(map.world_id,map.id,revision.current,draftBlob(current.current!.project));
     setWorking(true);setProgress(undefined);
     const value=await client.current!.request('editRivers',current.current!.project,{language,onProgress:p=>{if(alive.current)setProgress(p);}});
     current.current=value;if(alive.current)setModel(value);riverPending.current=false;riverGeometryPending.current=false;
    }
    const snapshot=globalMapBlob(current.current!.project);
    token.current=await repository.stageDraft(map.world_id,map.id,revision.current,commit?draftBlob(current.current!.project):snapshot);
    if(!commit){heightPending.current=false;humanBaseline.current=undefined;riverBaseline.current=undefined;heightBaseline.current=undefined;sessionHistory.current=null;setUndoStack([]);setRedoStack([]);setRiverDirty(false);return;}
    await latest.current.beforeSave();
    const result=await repository.save(map.world_id,map.id,revision.current,snapshot);
    // Adopt a successful commit before any optional UI callback or cleanup can fail.
    revision.current=result.map.revision;heightPending.current=false;heightBaseline.current=undefined;humanBaseline.current=undefined;unsaved.current=false;riverBaseline.current=undefined;setUndoStack([]);setRedoStack([]);if(alive.current)setRiverDirty(false);if(alive.current)setDirty(false);
    if(token.current){await repository.clearDraft(map.world_id,map.id,token.current);token.current=undefined;}
    await latest.current.onSaved();
   }catch(e){if(alive.current)setError(true);throw e;}
   finally{if(alive.current){setSaving(false);setWorking(false);}}
  })();active.current=task;void task.finally(()=>{active.current=null;}).catch(()=>{});return task;
 };});
 useEffect(()=>registerFlush?.(`global:${map.id}`,async()=>{if(latest.current.replacing)throw Error('Confirm or cancel the replacement before leaving');await saveRef.current();}),[registerFlush,map.id]);
 useEffect(()=>{const guard=(e:BeforeUnloadEvent)=>{if(unsaved.current||newRiverDraftRef.current||latest.current.replacing||active.current){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',guard);return()=>window.removeEventListener('beforeunload',guard);},[]);
 const generate=async()=>{
  if(generating.current||active.current||!client.current)return;
  try{validateGlobalSettings(settings);}catch{setError(true);return;}
  generating.current=true;setWorking(true);setError(false);setProgress(undefined);
  try{const value=await client.current.request('generate',settings,{language,onProgress:value=>{if(alive.current)setProgress(value);}});if(alive.current)setCandidate(value);}
  catch{if(alive.current)setError(true);}finally{generating.current=false;if(alive.current)setWorking(false);}
 };
 const apply=async()=>{
  if(!candidate||working||saving||conflict||JSON.stringify(candidate.project.settings)!==JSON.stringify(settings))return;
  setUndoStack([]);setRedoStack([]);current.current=candidate;setModel(candidate);setCandidate(undefined);setReplacing(false);unsaved.current=true;setDirty(true);
  await saveRef.current();
 };
 const [generationPreview,setGenerationPreview]=useState<{base:GlobalMapProject;value:GlobalMapResult;label:string}|null>(null);
 const generationEpoch=useRef(0);
 const generationClient=useRef<GlobalMapClient|null>(null);
 const humanGenerationWorker=useRef<Worker|null>(null);
 const [generationRunning,setGenerationRunning]=useState(false);
 useEffect(()=>()=>{generationEpoch.current++;humanGenerationWorker.current?.terminate();humanGenerationWorker.current=null;generationClient.current?.close();},[]);
 const cancelGeneration=()=>{generationEpoch.current++;generationClient.current?.close();generationClient.current=null;setGenerationRunning(false);generating.current=false;setWorking(false);setProgress(undefined);};
 const naturalAction=async(action:'regenerateRivers'|'recalculateNature')=>{
  if(generating.current||active.current||!client.current||!current.current||!editing||conflict||replacing)throw Error('Map is busy');
  generating.current=true;setWorking(true);setError(false);setNaturalError('');setProgress(undefined);
  const epoch=++generationEpoch.current,c=createGlobalMapClient();generationClient.current=c;setGenerationRunning(true);
  try{const base=current.current.project;const value=await c.request(action,base,{language,onProgress:value=>{if(alive.current&&epoch===generationEpoch.current)setProgress(value);}});if(epoch===generationEpoch.current)setGenerationPreview({base,value,label:action==='regenerateRivers'?'河網生成':'自然環境重新計算'});}
  catch(e){if(epoch!==generationEpoch.current)return;const message=e instanceof Error?e.message:'';setNaturalError(language==='zh-TW'?( /loops|cycle/.test(message)?'河道不可折返或形成循環水路，請調整控制點後重試。':/connected/.test(message)?'這些控制點無法連成河道，請縮小移動範圍後重試。':`自然環境推演失敗：${message||'未知錯誤'}`):message);throw e;}finally{if(generationClient.current===c){c.close();generationClient.current=null;}if(epoch===generationEpoch.current){setGenerationRunning(false);generating.current=false;setWorking(false);}}
 };
 const cancelHeight=async()=>{const target=heightBaseline.current;if(!target||!current.current||!client.current||active.current||generating.current)return;generating.current=true;setSaving(true);try{await draftCheckpoint.current;const value=await client.current.request('load',target,{language});if(heightWasDirty.current)token.current=await repository.stageDraft(map.world_id,map.id,revision.current,globalMapBlob(value.project));else if(token.current){await repository.clearDraft(map.world_id,map.id,token.current);token.current=undefined;}current.current=value;setModel(value);heightBaseline.current=undefined;heightPending.current=false;setPainting(false);restoreSessionHistory();unsaved.current=heightWasDirty.current;setDirty(heightWasDirty.current);}catch{setError(true);}finally{generating.current=false;setSaving(false);}};
 const finishHeight=async()=>{fieldTransaction.current=null;try{await saveRef.current(false);setPainting(false);return true;}catch{return false;}};
 const exitEditMode=()=>{setCustomBrush({id:0,mode:'view'});setRoadDraft([]);cancelPath();setRoadControl(undefined);setRiverControl(null);setPainting(false);setRiverMode('data');setHumanMode('view');setRoadStart(undefined);};
 const leavePaintingThen=async(next:()=>void)=>{cancelPath();if(roadDraft.length){setHumanError('請先完成或取消新增路線。');return;}if(newRiverDraftRef.current){setNaturalError('請先完成或取消新增河流。');setError(true);return;}if(heightPending.current||heightBaseline.current||riverBaseline.current||humanBaseline.current){setLeaveEditPrompt(()=>next);return;}exitEditMode();next();};
 const paint=async(longitude:number,latitude:number,points?:[number,number][])=>{
  if(generating.current||active.current||!current.current||!editing||conflict||replacing)return;
  const stroke={...brush,longitude,latitude};
  setError(false);
  try{
   const previous=current.current.project,value=applyHeightSession(current.current,{...(points?{stroke:{brush,points}}:{brush:stroke})});
   if(value===current.current)return;
   if(!heightBaseline.current){heightBaseline.current=previous;heightWasDirty.current=unsaved.current;captureSessionHistory();}recordEdit(previous);current.current=value;setModel(value);heightPending.current=true;setPainting(true);unsaved.current=true;setDirty(true);
   const snapshot=draftBlob(value.project);
   queueEditDraft(snapshot);
  }catch{setError(true);}
 };
 const restoreHeight=async(direction:'undo'|'redo')=>{cancelPath();setPathControl(null);
  const stack=direction==='undo'?undoStack:redoStack,target=stack.at(-1);
  if(!target||generating.current||active.current||!client.current||!current.current||!editing||conflict||replacing)return;
  generating.current=true;setWorking(true);setError(false);setProgress(undefined);fieldTransaction.current=null;
  try{
   const previous=current.current.project;
   const source=target.riverEdit?{...target,riverEdit:undefined,naturalGeography:target.riverEdit.base}:target;
   const loaded=await client.current.request('load',source,{language,onProgress:p=>{if(alive.current)setProgress(p);}});
   const value=target.riverEdit||target.environmentTerrain?{project:{...target,environmentAttachment:loaded.project.environmentAttachment},drawing:target.environmentTerrain?heightSessionDrawing(target,loaded.drawing):loaded.drawing}:loaded;
   if(riverDraftTimer.current)clearTimeout(riverDraftTimer.current);
   await draftCheckpoint.current;
   token.current=await repository.stageDraft(map.world_id,map.id,revision.current,draftBlob(value.project));
   if(direction==='undo'){setUndoStack(stack=>stack.slice(0,-1));setRedoStack(stack=>[...stack.slice(-11),previous]);}
   else{setRedoStack(stack=>stack.slice(0,-1));setUndoStack(stack=>[...stack.slice(-11),previous]);}
   current.current=value;setModel(value);heightPending.current=Boolean(heightBaseline.current&&target.environmentTerrain);riverPending.current=Boolean(target.riverEdit);riverGeometryPending.current=Boolean(target.riverEdit?.geometryChanged);setRiverDirty(Boolean(target.riverEdit));unsaved.current=true;setDirty(true);
   if(target.riverEdit&&!riverBaseline.current)riverBaseline.current={value:loaded,dirty:target.riverEdit.wasDirty};
  }catch{setError(true);}finally{generating.current=false;setWorking(false);}
 };
 const changeRivers=(next:NonNullable<GlobalMapProject['naturalGeography']>,geometry=false,record=true)=>{
  if(!current.current||active.current||generating.current||!editing||conflict||replacing||next===current.current.project.naturalGeography)return;
  if(!riverBaseline.current){riverBaseline.current={value:current.current,dirty:unsaved.current};captureSessionHistory();}
  if(record){const previous=current.current.project;recordEdit(previous);}
  const value={...current.current,project:{...current.current.project,naturalGeography:next,riverEdit:{version:1 as const,geometryChanged:riverGeometryPending.current||geometry,wasDirty:riverBaseline.current.dirty,base:riverBaseline.current.value.project.naturalGeography!}}};current.current=value;setModel(value);riverPending.current=true;riverGeometryPending.current ||= geometry;setRiverDirty(true);unsaved.current=true;setDirty(true);setError(false);setNaturalError('');
  if(riverDraftTimer.current)clearTimeout(riverDraftTimer.current);
  riverDraftTimer.current=setTimeout(()=>{if(!riverBaseline.current)return;try{const snapshot=draftBlob(current.current!.project);queueEditDraft(snapshot);}catch{/* A temporarily empty name remains editable; final save validates it. */}},350);
 };
 useEffect(()=>()=>{if(riverDraftTimer.current)clearTimeout(riverDraftTimer.current);},[]);

 const persistNewRiver=(draft:NonNullable<GlobalMapProject['newRiverDraft']>)=>{newRiverDraftRef.current=draft;setNewRiverDraft(draft);if(!current.current)return;const snapshot=draftBlob(current.current.project);queueEditDraft(snapshot);};
 const patchRiver=(patch:NaturalFeaturePatch)=>{if(newRiverDraftRef.current?.id===patch.id){persistNewRiver({...newRiverDraftRef.current,...(patch.name!==undefined?{name:patch.name}:{}),...(patch.notes!==undefined?{notes:patch.notes}:{})});return;}try{if(current.current?.project.naturalGeography)changeRivers(patchSessionRiver(current.current.project.naturalGeography,patch),!!patch.geometry,patch.geometry||patch.lock!==undefined?(fieldTransaction.current=null,true):recordField('river:'+patch.id+':'+Object.keys(patch).filter(k=>k!=='id').sort().join(',')));}catch(e){setNaturalError(String(e));setError(true);}};
 const deleteRiver=(id:string)=>{try{if(current.current?.project.naturalGeography){changeRivers(deleteSessionRiver(current.current.project.naturalGeography,id),true);if(selectedRiverId===id)setRiverId('');}}catch(e){setNaturalError(String(e));setError(true);}};
 const cancelRivers=async()=>{
  const baseline=riverBaseline.current;if(!baseline||active.current||generating.current)return;
  generating.current=true;setSaving(true);if(riverDraftTimer.current)clearTimeout(riverDraftTimer.current);
  try{await draftCheckpoint.current;if(baseline.dirty)token.current=await repository.stageDraft(map.world_id,map.id,revision.current,globalMapBlob(baseline.value.project));else if(token.current){await repository.clearDraft(map.world_id,map.id,token.current);token.current=undefined;}
   current.current=baseline.value;setModel(baseline.value);riverBaseline.current=undefined;restoreSessionHistory();riverPending.current=false;riverGeometryPending.current=false;setRiverDirty(false);unsaved.current=baseline.dirty;setDirty(baseline.dirty);setError(false);setNaturalError('');
  }catch{setError(true);}finally{generating.current=false;setSaving(false);}
 };
 const cancelNewRiver=(finished=false)=>{newRiverDraftRef.current=null;setNewRiverDraft(null);if(!finished&&current.current){const snapshot=draftBlob(current.current.project);draftCheckpoint.current=draftCheckpoint.current.catch(()=>{}).then(async()=>{if(unsaved.current||newRiverWasDirty.current)token.current=await repository.stageDraft(map.world_id,map.id,revision.current,snapshot);else if(token.current){await repository.clearDraft(map.world_id,map.id,token.current);token.current=undefined;}}).catch(()=>setError(true));}setCreatingRiver(false);setNewRiverPoints([]);newRiverRef.current=[];setNewRiverParent('');};
 const newRiverSnap=useRef(0);
 const [newRiverDraft,setNewRiverDraft]=useState<NonNullable<GlobalMapProject['newRiverDraft']>|null>(null);
 const newRiverDraftRef=useRef<NonNullable<GlobalMapProject['newRiverDraft']>|null>(null);
 const newRiverWasDirty=useRef(false);
 const previewNewRiver=(point:[number,number],attach:number):[number,number]=>{const base=current.current?.project.naturalGeography;if(!base||!newRiverPoints.length)return point;try{const id='preview-'+crypto.randomUUID(),added=addSessionRiver(base,id,[...newRiverPoints,point],null),next=snapSessionRiver(added,id,point,attach,attach*1.8,false);return (next.rivers.find(r=>r.id===id)?.geometry.at(-1)??point) as [number,number];}catch{return point;}};
 const finishNewRiver=()=>{try{const base=current.current?.project.naturalGeography;if(!base)return;const draft=newRiverDraftRef.current;if(!draft||!draft.name.trim())throw Error('請輸入河流名稱');const id=draft.id;const added=patchSessionRiver(addSessionRiver(base,id,newRiverPoints,null),{id,name:draft.name,notes:draft.notes});changeRivers(snapSessionRiver(added,id,newRiverPoints.at(-1)!,newRiverSnap.current,newRiverSnap.current*1.8),true);setRiverId(id);cancelNewRiver(true);}catch(e){setNaturalError(String(e));setError(true);}};
 const baselineRivers=riverBaseline.current?.value.project.naturalGeography?.rivers;
 const activeRivers=model?.project.naturalGeography?.rivers??[];
 const draftRivers=baselineRivers?activeRivers.filter(r=>baselineRivers.find(old=>old.id===r.id)?.geometry!==r.geometry):[];
 const hiddenRivers=baselineRivers?.filter(r=>!activeRivers.some(next=>next.id===r.id)).map(r=>r.id)??[];
 const human=useMemo(()=>{const value=model?.project.humanGeography??emptyHuman();return withProvinceDisplayColors({...value,landmarks:value.landmarks??[]},model?.drawing.scalarMesh?.neighbors);},[model?.project.humanGeography,model?.drawing.scalarMesh?.neighbors]);
 const changeHuman=(value:HumanGeography,record=true)=>{if(!current.current||busy||conflict||replacing)return;const candidate={...current.current.project,humanGeography:value};const {draftSession:_,...base}=humanBaseline.current?.value.project??current.current.project;try{globalMapBlob(candidate);globalMapBlob({...candidate,draftSession:{version:1,kind:'human',wasDirty:humanBaseline.current?.dirty??unsaved.current,base}});}catch(error){throw Error(error instanceof Error?error.message:'地圖草稿無法儲存');}if(!humanBaseline.current){humanBaseline.current={value:current.current,dirty:unsaved.current};captureSessionHistory();}const previous=current.current.project;if(record){recordEdit(previous);}const next={...current.current,project:{...previous,humanGeography:value}};current.current=next;setModel(next);unsaved.current=true;setDirty(true);queueEditDraft(draftBlob(next.project));};
 const cancelHuman=async()=>{const baseline=humanBaseline.current;if(!baseline||active.current||generating.current)return;generating.current=true;setSaving(true);try{await draftCheckpoint.current;if(baseline.dirty)token.current=await repository.stageDraft(map.world_id,map.id,revision.current,globalMapBlob(baseline.value.project));else if(token.current){await repository.clearDraft(map.world_id,map.id,token.current);token.current=undefined;}current.current=baseline.value;setModel(baseline.value);humanBaseline.current=undefined;restoreSessionHistory();setHumanSelected(0);setHumanMode('view');unsaved.current=baseline.dirty;setDirty(baseline.dirty);}catch{setError(true);}finally{generating.current=false;setSaving(false);}};
 const editHuman=(action:Parameters<typeof changeHumanGeography>[3])=>{
  const live=current.current;
  if(!live||busy||conflict||replacing)return;
  try{
   const source=live.project.humanGeography??emptyHuman();
   if(action.type==='generate'||action.type==='expand'){
    const epoch=++generationEpoch.current,w=new Worker(new URL('../features/worldMap/humanGenerationWorker.ts',import.meta.url),{type:'module'});humanGenerationWorker.current=w;generating.current=true;setWorking(true);setGenerationRunning(true);setProgress(undefined);setHumanError('');
    const finish=()=>{w.terminate();if(humanGenerationWorker.current===w)humanGenerationWorker.current=null;if(epoch===generationEpoch.current){generating.current=false;setWorking(false);setGenerationRunning(false);}};
    w.onmessage=e=>{if(epoch!==generationEpoch.current){finish();return;}if(e.data.error)setHumanError(e.data.error);else setGenerationPreview({base:live.project,value:{...live,project:{...live.project,humanGeography:e.data.result.value}},label:action.type==='generate'?'人文生成':'人文重新推演'});finish();};w.onerror=e=>{if(epoch===generationEpoch.current)setHumanError(e.message||'人文生成失敗');finish();};try{w.postMessage([source,live.drawing,humanLayer,action]);}catch(e){finish();throw e;}return;
   }
   const result=changeHumanGeography(source,live.drawing,humanLayer,action);
   setHumanError('');
   setRoadStart(result.roadStart);
   setHumanSelected(result.selected);
   if(result.value!==source){const field=['rename','color','notes','summary','body','aliases'].includes(action.type);if(!field)fieldTransaction.current=null;changeHuman(result.value,!field||recordField('human:'+humanLayer+':'+('id' in action?action.id:humanSelected)+':'+action.type));}
  }catch(error){setHumanError(error instanceof Error?error.message:'無法套用人文修改');}
 };
 const humanPoints=(points:[number,number][])=>{
  if(!points.length)return;
  if(humanLayer==='landmarks'){editHuman({type:'place',id:humanSelected,point:points[0]});return;}
  if(humanMode==='moveCenter'){editHuman({type:'moveCenter',id:humanSelected,point:points[0]});return;}
  if(humanLayer==='roads'&&humanMode==='add'){setRoadDraft(v=>v.length<1000?[...v,points[0]]:v);return;}
  if(humanMode==='add')editHuman({type:'add',point:points[0],start:roadStart});
  else editHuman({type:'paint',id:humanSelected,
    points,radius:humanRadius,erase:humanMode==='erase',free:humanLayer==='provinces'&&provinceFree});
 };
 const roadFeature=human.roads.find(r=>r.id===humanSelected);
 const roadVectors=useMemo(()=>human.roads.map(r=>({...r,id:String(r.id),geometry:r.geometry,parentId:null,mouthLakeId:null,sourceLakeId:null})),[human.roads]);
 const previewPath=(kind:'road'|'river',id:string,geometry:number[][])=>{const gesture=pathGesture.current;if(gesture?.kind===kind&&gesture.id===id){gesture.geometry=geometry;setPathPreview({kind,id,geometry});return true;}return false;};
 const cancelPath=()=>{pathGesture.current=null;pendingMouth.current=null;setPathPreview(undefined);};
 const cancelEditSession=async()=>{cancelPath();setPathControl(null);fieldTransaction.current=null;if(riverBaseline.current)await cancelRivers();else if(humanBaseline.current)await cancelHuman();else if(heightBaseline.current)await cancelHeight();else setPainting(false);return !riverBaseline.current&&!humanBaseline.current&&!heightBaseline.current&&!heightPending.current;};
 const finishEditSession=async()=>{cancelPath();setPathControl(null);return finishHeight();};
 const beginPath=(kind:'road'|'river',id:string)=>{pendingMouth.current=null;pathGesture.current={kind,id};setPathPreview(undefined);};
 const endPath=()=>{const gesture=pathGesture.current,p=pendingMouth.current;pathGesture.current=null;pendingMouth.current=null;setPathPreview(undefined);if(!gesture)return;if(gesture.kind==='road'){if(gesture.geometry)editHuman({type:'roadGeometry',id:Number(gesture.id),geometry:gesture.geometry});return;}try{const base=current.current?.project.naturalGeography;if(p&&base)changeRivers(snapSessionRiver(base,p.id,p.point,p.attach,p.detach,true),true);else if(gesture.geometry)patchRiver({id:gesture.id,geometry:gesture.geometry});}catch(e){setNaturalError(String(e));setError(true);}};
 const updateRoadGeometry=(geometry:number[][])=>{if(!previewPath('road',String(humanSelected),geometry))editHuman({type:'roadGeometry',id:humanSelected,geometry});};
 const closeAfterEdit=async()=>{if(replacing){setDiscardPrompt(true);return;}try{await saveRef.current();setPainting(false);onClose();}catch{/* Keep the working map and recovery export visible. */}};
 const matches=candidate&&JSON.stringify(candidate.project.settings)===JSON.stringify(settings);
 const checkpointForSwitch=async()=>{
  if(newRiverDraftRef.current||latest.current.replacing||latest.current.conflict)throw Error('Map edit is incomplete');
  if(active.current)await active.current;
  if(!unsaved.current||!current.current)return;
  if(riverDraftTimer.current)clearTimeout(riverDraftTimer.current);
  const snapshot=draftBlob(current.current.project);
  await draftCheckpoint.current;
  token.current=await repository.stageDraft(map.world_id,map.id,revision.current,snapshot);
 };
 const busy=working||saving||!!generationPreview;
 useLayoutEffect(()=>{
  if(!editing&&!fullView)return;
  const previous=(surface.current?.getRootNode() as ShadowRoot|Document)?.activeElement as HTMLElement|null,overflow=document.body.style.overflow;
  document.body.style.overflow='hidden';surface.current?.querySelector<HTMLButtonElement>('button')?.focus();
  return()=>{document.body.style.overflow=overflow;if(previous?.isConnected)previous.focus();};
 },[editing,fullView]);
 const discardGeneration=()=>{const ref=generationPreview?.value.project.environmentAttachment;if(ref&&ref.sha256!==generationPreview?.base.environmentAttachment?.sha256)releasePendingEnvironment(ref);setGenerationPreview(null);};
 const applyGeneration=async()=>{const preview=generationPreview;if(!preview||current.current?.project!==preview.base){discardGeneration();setError(true);return;}setSaving(true);try{await draftCheckpoint.current;token.current=await repository.stageDraft(map.world_id,map.id,revision.current,globalMapBlob(preview.value.project));recordEdit(preview.base);current.current=preview.value;setModel(preview.value);heightPending.current=false;unsaved.current=true;setDirty(true);setGenerationPreview(null);}catch{setError(true);}finally{setSaving(false);}};
 const close=()=>void leavePaintingThen(()=>void closeAfterEdit());
 const activeCustomLayer=human.customLayers?.find(l=>l.id===customLayerId);
 // Tool-required layers are presentation-only; do not persist temporary overrides.
 const effectiveDisplay=useMemo(()=>{
  if(!editing||globe||replacing)return display;
  const required:MapOverlay[]=[];
  const naturalActive=!humanVisible&&(panel==='tools'||panel===null);
  const humanActive=humanVisible&&(panel==='human'||panel===null);
  if(naturalActive&&tool==='rivers')required.push('rivers');
  if(humanActive&&humanCategoryOpen){
   if(humanLayer==='states')required.push('borders');
   if(humanLayer==='provinces')required.push('provinces');
   if(humanLayer==='roads')required.push('roads');
   if(humanLayer==='landmarks')required.push('towns');
  }
  const overlays={...display.overlays};for(const key of required)overlays[key]=true;
  const customOverlays=humanActive&&!humanCategoryOpen&&activeCustomLayer?{...display.customOverlays,[activeCustomLayer.id]:{areas:true,names:display.customOverlays?.[activeCustomLayer.id]?.names??false}}:display.customOverlays;
  return {...display,overlays,customOverlays};
 },[display,editing,globe,replacing,humanVisible,panel,tool,humanCategoryOpen,humanLayer,activeCustomLayer]);

 const editCustom=(action:import('../features/worldMap/customMapLayers').CustomLayerAction)=>{try{const live=current.current;if(!live||busy||conflict||replacing)return false;changeHuman(changeCustomGeography(live.project.humanGeography??emptyHuman(),live.drawing,action));if(action.type==='removeLayer'&&display.customOverlays?.[action.layerId]){const customOverlays={...display.customOverlays};delete customOverlays[action.layerId];changeDisplay({...display,customOverlays});}setHumanError('');return true;}catch(error){setHumanError(error instanceof Error?error.message:'自訂圖層修改失敗');return false;}};
 return <div ref={surface} onBlurCapture={()=>{fieldTransaction.current=null;}} onKeyDown={e=>{if((e.target as Element).closest('[role=alertdialog],[role=dialog],dialog') && (e.target as Element).closest('[role=alertdialog],[role=dialog],dialog')!==surface.current)return;if(e.key==='Escape'&&!busy){e.preventDefault();if(pathGesture.current){cancelPath();}else if(customBrush.mode!=='view'){setCustomBrush({id:0,mode:'view'});}else if(monthOpen){setMonthOpen(false);}else if(leaveEditPrompt){setLeaveEditPrompt(null);}else if(painting||riverMode==='vectors'||humanMode!=='view'||customBrush.mode!=='view'){void leavePaintingThen(()=>{});}else if(panel){setPanel(null);}else if(editing)void close();else setFullView(false);}if(editing&&!busy&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'&&!(e.target as Element).closest('input,textarea,select,[contenteditable]')){e.preventDefault();void restoreHeight(e.shiftKey?'redo':'undo');}if(e.key==='Tab'&&(editing||fullView)){const items=[...(surface.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,[tabindex="0"]')??[])].filter(el=>el.getClientRects().length);const first=items[0],last=items.at(-1);if(e.shiftKey&&(surface.current?.getRootNode() as ShadowRoot|Document).activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&(surface.current?.getRootNode() as ShadowRoot|Document).activeElement===last){e.preventDefault();first?.focus();}}}} role={editing||fullView?'dialog':undefined} aria-modal={editing||fullView?true:undefined} aria-label={text('title')} className={editing||fullView?'fixed inset-0 z-50 flex h-dvh min-w-0 flex-col bg-[var(--color-bg)] text-[var(--color-text)]':'relative flex min-w-0 flex-col'}>
  <SharedWorkspaceHeader title={map.title} backLabel={editing?text('close'):text('cancel')}
   disabled={editing&&(saving||(working&&!!model))}
   onBack={()=>{if(editing){if(!(saving||(working&&!!model)))void close();}else setFullView(false);}}
   center={<WorldMapSyncStatus localState={error||conflict?'error':saving?'saving':!model?'unavailable':dirty?'dirty':'saved'} localLabel={error||conflict?(language==='zh-TW'?'儲存失敗':'Save failed'):saving?(language==='zh-TW'?'儲存中':'Saving'):!model?text(working?'busy':'missing'):dirty?(language==='zh-TW'?'尚未儲存':'Unsaved'):(language==='zh-TW'?'已儲存':'Saved')} cloudState={cloudState}/>}
   actions={<> {driveControls}
   {(editing||fullView)&&model&&<div className="relative"><button type="button" className="min-h-11 !border-0 !shadow-none px-3" aria-expanded={monthOpen} onClick={()=>setMonthOpen(v=>!v)}>{monthCycle===1?language==='zh-TW'?'隔年 ': 'Next year ':''}{display.month+1}{language==='zh-TW'?' 月':''}</button>{monthOpen&&<><button type="button" aria-label="關閉月份面板" style={{background:"transparent",border:0,boxShadow:"none"}} className="fixed inset-0 z-40" onClick={()=>setMonthOpen(false)}/><div className="absolute right-0 top-full z-50 w-64 rounded-lg bg-[var(--color-bg)] p-3 shadow-lg"><input type="range" aria-label="月份" min={0} max={23} step={1} value={display.month+monthCycle*12} className="w-full" onChange={e=>{const n=Number(e.target.value);setMonthCycle(Math.floor(n/12));changeDisplay({...display,month:n%12});}}/><div className="flex justify-between text-xs"><span>1 月</span><span>12 月</span><span>隔年 12 月</span></div></div></>}</div>}
   {editing&&model&&<button type="button" title={text('save')} aria-label={text('save')} className="!border-0 !shadow-none min-h-11 min-w-11" disabled={busy||!!conflict||replacing||!dirty||roadDraft.length>0} onClick={()=>void saveRef.current().then(exitEditMode).catch(()=>{})}><Save size={20}/></button>}
   {model&&<button className="!border-0 !shadow-none" aria-label={language==='zh-TW'?'詳細資訊':'Map information'} onClick={()=>setInfoOpen(true)}><CircleAlert aria-hidden="true" size={20}/></button>}
   {model&&<ActionMenu label={language==='zh-TW'?'更多操作':'More actions'}>
   {mapSelector&&<fieldset disabled={busy||!!conflict||replacing}>{typeof mapSelector==='function'?mapSelector(checkpointForSwitch):mapSelector}</fieldset>}
    {editing&&<><MapConfirmButton disabled={busy||dirty||creatingRiver||!!conflict||replacing||!!model.project.environmentTerrain} message={`重新生成未鎖定河道，保留鎖定河道。鎖定河流：${model.project.naturalGeography?.rivers.filter(r=>r.lock&&r.lock!=='none').length??0} 條。先生成預覽，不會立即套用。`} onConfirm={()=>void naturalAction('regenerateRivers').catch(()=>{})}>重新生成河網</MapConfirmButton><button disabled={busy||!!heightBaseline.current||!!riverBaseline.current||!!humanBaseline.current||creatingRiver||!!conflict||replacing} onClick={()=>void naturalAction('recalculateNature').catch(()=>{})}>{language==='zh-TW'?'重新計算自然環境':'Recalculate natural environment'}</button></>}
    {workActions&&<fieldset className="grid gap-2" disabled={busy||!!conflict||replacing}>{workActions}</fieldset>}
    {editing&&onImport&&<button disabled={busy||dirty||!!conflict||replacing} onClick={onImport}>匯入地圖備份</button>}
    <button disabled={busy} onClick={()=>downloadMapBlob(globalMapBlob(current.current!.project),map.title,'nexus-map.json')}>{language==='zh-TW'?'匯出地圖備份':'Export map backup'}</button>
   </ActionMenu>}
   {!editing&&!fullView&&<button onClick={()=>setFullView(true)}>{text('readonly')}</button>}</>}/>
  {error&&<p role="alert" className="shrink-0 break-words p-3 text-red-600">{naturalError||text(model?'failed':'loadFailed')}</p>}
  {error&&!model&&!working&&<button className="min-h-11 border px-3" onClick={()=>{setError(false);setWorking(true);setLoadAttempt(value=>value+1);}}>重試載入地圖</button>}
  {generationRunning&&<div className="absolute inset-0 z-[110] grid place-items-center bg-black/40 p-4"><section role="alertdialog" aria-modal="true" aria-label="生成中" className="rounded-xl bg-[var(--color-bg)] p-5"><h2>正在生成候選地圖</h2><p>目前工作地圖不會被修改。</p>{progress&&<p>{generationStageLabel(progress,language)} · {Math.round(progress.fraction*100)}%</p>}<progress max={1} value={progress?.fraction??0}/><button className="block mt-3" onClick={cancelGeneration}>取消生成</button></section></div>}
  {generationPreview&&<div className="absolute inset-0 z-[110] flex items-center justify-center bg-black/40 p-4"><section role="alertdialog" aria-modal="true" aria-label="生成預覽" className="flex max-h-[90%] w-full max-w-3xl flex-col gap-3 overflow-auto rounded-xl bg-[var(--color-bg)] p-4"><h2>{generationPreview.label}預覽</h2><GlobalMapCanvas drawing={generationPreview.value.drawing} human={generationPreview.value.project.humanGeography} showHuman={true} humanLayer={humanLayer} display={generationPreview.label.startsWith('人文')?{...display,mode:'political'}:display}/><div className="grid grid-cols-3 gap-2 text-sm">{(['rivers','states','provinces'] as const).map(key=>{const before=key==='rivers'?generationPreview.base.naturalGeography?.rivers:generationPreview.base.humanGeography?.[key],after=key==='rivers'?generationPreview.value.project.naturalGeography?.rivers:generationPreview.value.project.humanGeography?.[key];return <div key={key}><strong>{{rivers:'河流',states:'國家',provinces:'省份'}[key]}</strong><p>{before?.length??0} → {after?.length??0}</p><p>原鎖定：{before?.filter(e=>e.lock&&e.lock!=='none').length??0}</p></div>;})}</div><p>預覽尚未修改工作地圖。套用後可復原，正式儲存仍須另行操作。</p><div className="flex justify-end gap-3"><button disabled={saving} onClick={discardGeneration}>取消</button><button disabled={saving} onClick={()=>void applyGeneration()}>套用生成結果</button></div></section></div>}
  {conflict&&<section role="alert" className="shrink-0 p-3 text-amber-700"><p>{text('conflict')}</p><button className="min-h-11 border px-3" onClick={()=>downloadMapBlob(conflict.blob,map.title+'-recovery','nexus-map.json')}>{text('exportDraft')}</button><button className="min-h-11 border px-3" disabled={saving} onClick={()=>setDiscardPrompt(true)}>{text('discardDraft')}</button></section>}
  {editing&&replacing&&<section className="max-h-[42dvh] shrink-0 overflow-y-auto border-b p-3">
   <p className="mb-2 font-medium">{text('candidate')}</p><GlobalMapParameters settings={settings} onChange={setSettings} disabled={busy}/>
   <div className="mt-2 flex flex-wrap gap-2 [&_button]:min-h-11 [&_button]:rounded-lg [&_button]:border [&_button]:px-3 [&_button:disabled]:opacity-40"><button disabled={busy} onClick={()=>void generate()}>{text('generate')}</button><button disabled={busy||!matches||!!conflict} onClick={()=>void apply().catch(()=>{})}>{text('apply')}</button><button disabled={busy} onClick={()=>{setReplacing(false);setCandidate(undefined);setError(false);}}>{text('discard')}</button></div>
   {!busy&&candidate&&!matches&&<p>{text('controlsChanged')}</p>}
  </section>}
  {model&&!model.drawing.climate&&<p role="status" className="shrink-0 border-b px-3 py-1 text-xs text-amber-700 dark:text-amber-300">自然環境附件尚未建立或無法讀取；目前顯示已儲存地形與地理。請由更多操作手動重新計算自然環境。</p>}
  {model?.drawing.climate&&(model.project.environmentTerrain||model.project.environmentGeography)&&!painting&&<p role="status" className="shrink-0 border-b px-3 py-1 text-xs text-amber-700 dark:text-amber-300">{language==='zh-TW'?'自然地理已修改；氣候、水文與生態仍為上次計算結果。請由更多操作重新計算自然環境。':'Natural geography changed; climate, water and ecosystems use the last calculation. Recalculate from More actions.'}</p>}
  <div className={editing||fullView?'relative flex min-h-0 flex-1':'relative flex h-[clamp(16rem,40dvh,28rem)]'}>
   {(editing||fullView)&&model&&!replacing&&<>
    <nav aria-label={language==='zh-TW'?'地圖選單':'Map menu'} className="z-30 flex w-11 shrink-0 flex-col gap-0.5 border-r border-current/10 bg-[var(--color-bg)] p-0.5">
     {editing&&<button className={sidebarToolClass} style={{border:0,boxShadow:"none",fontSize:10,padding:"3px 2px",backgroundColor:undefined}} aria-expanded={panel==='tools'} aria-controls="global-map-side-panel" onClick={()=>{if(!globe&&!humanVisible&&tool==='height'){void leavePaintingThen(()=>{setTool('home');setPanel('tools');setPainting(false);});return;}if(!globe&&(panel==='tools'||(panel===null&&tool==='rivers'&&!humanVisible))){setPanel(panel==='tools'?null:'tools');return;}void leavePaintingThen(()=>{setGlobe(false);setHumanVisible(false);setPanel('tools');setPainting(false);});}}><Wrench aria-hidden="true" size={18}/><span>{language==='zh-TW'?'工具':'Tools'}</span></button>}
     {editing&&<button className={sidebarToolClass} style={{border:0,boxShadow:"none",fontSize:10,padding:"3px 2px",backgroundColor:undefined}} aria-expanded={panel==='human'} aria-controls="global-map-side-panel" onClick={()=>{if(!globe&&(panel==='human'||(panel===null&&humanVisible))){setPanel(panel==='human'?null:'human');return;}void leavePaintingThen(()=>{setGlobe(false);setPanel('human');setTool('home');setPainting(false);setHumanMode('view');setHumanVisible(true);setRoadStart(undefined);});}}><Globe aria-hidden="true" size={18}/><span>人文</span></button>}
     <button className={sidebarToolClass} style={{border:0,boxShadow:"none",fontSize:10,padding:"3px 2px",backgroundColor:undefined}} aria-expanded={panel==='display'} aria-controls="global-map-side-panel" onClick={()=>{void leavePaintingThen(()=>{setPanel(panel==='display'?null:'display');setHumanVisible(false);setTool('home');setPainting(false);});}}><Layers aria-hidden="true" size={18}/><span>{language==='zh-TW'?'顯示':'Display'}</span></button>
     <button className={sidebarToolClass} style={{border:0,boxShadow:"none",fontSize:10,padding:"3px 2px",backgroundColor:undefined}} aria-expanded={panel==='overlays'} aria-controls="global-map-side-panel" onClick={()=>{void leavePaintingThen(()=>{setPanel(panel==='overlays'?null:'overlays');setHumanVisible(false);setTool('home');setPainting(false);});}}><Layers2 aria-hidden="true" size={18}/><span>{language==='zh-TW'?'圖層':'Layers'}</span></button>
     <button className={sidebarToolClass} style={{border:0,boxShadow:'none'}} aria-pressed={globe} disabled={busy||!model.drawing.scalarMesh} onClick={()=>void leavePaintingThen(()=>{setGlobe(v=>!v);setPanel(null);setHumanVisible(false);setTool('home');})}><Globe size={18}/><span>3D</span></button>
    </nav>
    {panel&&!(panel==='tools'&&tool==='height')&&<MapSidebar fixedList={panel==='tools'&&tool==='rivers'||panel==='human'&&humanCategoryOpen&&!isAnnotationLayer(humanLayer)} title={panel==='tools'?({home:'工具',height:'高度',coast:'海岸線',rivers:'河流'}[tool]):panel==='human'?(humanCategoryOpen?humanLayerLabels[humanLayer]:activeCustomLayer?.name??'人文'):panel==='overlays'?'圖層':'顯示'} onBack={panel==='tools'&&tool!=='home'?()=>void leavePaintingThen(()=>setTool('home')):panel==='human'&&humanCategoryOpen?()=>void leavePaintingThen(()=>setHumanCategoryOpen(false)):panel==='human'&&activeCustomLayer?()=>{setCustomLayerId('');setCustomBrush({id:0,mode:'view'});}:undefined} onAdd={panel==='human'&&!humanCategoryOpen&&!activeCustomLayer?()=>{setHumanError('');setCreatingCustomLayer(true);}:undefined} menu={panel==='human'&&!humanCategoryOpen&&activeCustomLayer?<><button disabled={busy||!!conflict} onClick={()=>{setHumanError('');setConfiguringCustomLayer(true);}}>圖層設定／重新命名</button><button onClick={()=>{const id=crypto.randomUUID();if(editCustom({type:'createLayer',layer:{...structuredClone(activeCustomLayer),id,name:activeCustomLayer.name+' 副本'}})){setCustomLayerId(id);setCustomBrush({id:0,mode:'view'});}}}>複製圖層</button><button onClick={()=>{if(confirm('刪除此圖層及其分布？')){if(editCustom({type:'removeLayer',layerId:activeCustomLayer.id})){setCustomLayerId('');setCustomBrush({id:0,mode:'view'});}}}}>刪除圖層</button></>:undefined} onClose={()=>setPanel(null)}>
      {panel==='human'?<>{(!activeCustomLayer||humanCategoryOpen)&&<GlobalHumanTools categoryOpen={humanCategoryOpen} onBack={()=>void leavePaintingThen(()=>setHumanCategoryOpen(false))} value={human} layer={humanLayer} onLayer={v=>{setCustomBrush({id:0,mode:'view'});setCustomLayerId('');if(v===humanLayer){setHumanCategoryOpen(true);return;}void leavePaintingThen(()=>{setHumanCategoryOpen(true);setHumanLayer(v);setHumanMode('view');setHumanSelected(0);setRoadStart(undefined);setHumanError('');});}} radius={humanRadius} onRadius={setHumanRadius} mode={humanMode} onMode={v=>{setHumanMode(v);setRoadStart(undefined);}} selected={humanSelected} onSelect={setHumanSelected} onEdit={editHuman} onLocate={cell=>{setHumanFocus({cell});}} disabled={busy||!!conflict} error={humanCategoryOpen?(roadStart!==undefined?'請點選道路終點':humanError):''}/>}{!humanCategoryOpen&&<CustomMapLayerTools neighbors={model.drawing.scalarMesh?.neighbors??[]} creating={creatingCustomLayer} configuring={configuringCustomLayer} onLocate={cell=>{setGlobe(false);setHumanFocus({cell});}} onDismiss={()=>{setCreatingCustomLayer(false);setConfiguringCustomLayer(false);setHumanError('');}} selected={customLayerId} selectedEntry={customBrush.id} onBrush={(id,mode)=>{setCustomBrush({id,mode});setHumanMode('view');}} onLayer={id=>{setCustomLayerId(id);setCustomBrush({id:0,mode:'view'});setHumanError('');}} layers={human.customLayers??[]} human={human} disabled={busy||!!conflict||replacing} error={humanError} onEdit={editCustom}/>}</>:(panel==='display'||panel==='overlays')?<GlobalMapDisplayPanel section={panel} drawing={{...model.drawing,human}} value={display} onChange={changeDisplay} zh={language==='zh-TW'}/>:<>
       {tool==='home'?<div className="grid gap-1">{mapTools.map(({key,icon:Icon,zh,en})=><button key={key} className="flex !min-h-9 items-center gap-2 rounded-md px-2 text-sm hover:bg-current/5" onClick={()=>{void leavePaintingThen(()=>{setTool(key);setPainting(false);if(key==='height')setPanel(null);});}}><Icon aria-hidden="true" size={18}/><span>{language==='zh-TW'?zh:en}</span></button>)}</div>:<>{tool==='height'?null:tool==='coast'?<section className="space-y-3"><button disabled={busy||!!conflict} className="min-h-11 rounded border px-3" onClick={()=>{setBrush({...brush,mode:'free'});setTool('height');setPainting(true);setPanel(null);if(window.innerWidth<640){surface.current?.querySelector('canvas')?.focus();}}}>{language==='zh-TW'?'使用自由高度工具':'Use free height tools'}</button></section>:<GlobalRiverTools rivers={newRiverDraft?[...activeRivers,{...newRiverDraft,geometry:newRiverDraft.points,parentId:null,sourceLakeId:null,mouthLakeId:null}]:activeRivers} selectedId={newRiverDraft?.id??selectedRiverId} onSelect={selectRiver} onMode={setRiverMode} disabled={busy||!!conflict} onPatch={patchRiver} onDelete={deleteRiver} creating={creatingRiver} pointCount={newRiverPoints.length} onCreate={()=>{newRiverWasDirty.current=unsaved.current;const draft={id:`river-custom-${crypto.randomUUID()}`,name:`新增河流 ${activeRivers.length+1}`,notes:'',points:[],attach:0};persistNewRiver(draft);setRiverId(draft.id);setCreatingRiver(true);setNewRiverPoints([]);newRiverRef.current=[];setNewRiverParent('');if(window.innerWidth<640)setPanel(null);}} onFinishCreate={finishNewRiver} onCancelCreate={()=>cancelNewRiver()} onRemovePoint={()=>{const points=newRiverPoints.slice(0,-1);setNewRiverPoints(points);newRiverRef.current=points;if(newRiverDraftRef.current)persistNewRiver({...newRiverDraftRef.current,points,attach:newRiverSnap.current});}} onLocate={()=>setRiverFocus(v=>v+1)}/>}</>}
      </>}
    </MapSidebar>}
   </>}
   <div aria-busy={working} className="relative min-h-0 min-w-0 flex-1">
    {((replacing?candidate??model:model)?.drawing??loadingDrawing)&&(globe&&model?.drawing.scalarMesh?<GlobalMapGlobe drawing={model.drawing} human={human} customLayerId={!humanCategoryOpen&&human.customLayers?.some(l=>l.id===customLayerId)?customLayerId:undefined} display={effectiveDisplay}/>:<GlobalMapCanvas riverDrafts={draftRivers} hiddenRiverIds={hiddenRivers} riverCreation={editing&&humanVisible&&humanCategoryOpen&&humanLayer==='roads'&&humanMode==='add'?{kind:'road',points:roadDraft,onPoint:point=>humanPoints([point])}:editing&&!humanVisible&&creatingRiver&&tool==='rivers'&&!replacing&&!busy&&!conflict?{points:newRiverPoints,onPreview:previewNewRiver,onPoint:(point,attach)=>{newRiverSnap.current=attach;if(newRiverPoints.length>=1000)return;if(!newRiverPoints.length&&current.current?.drawing.scalarMesh?.heights){const cell=nearestCell(current.current.drawing,...point);if(cell>=0&&current.current.project.terrain.heights[cell]<0){setNaturalError('請在陸地點選河流起點。');setError(true);return;}}setError(false);const points=[...newRiverPoints,point];newRiverRef.current=points;if(newRiverDraftRef.current)persistNewRiver({...newRiverDraftRef.current,points,attach:newRiverSnap.current});setNewRiverPoints(points);}}:undefined} human={human} customBrush={!humanCategoryOpen?customBrush:undefined} customLayerId={!humanCategoryOpen&&human.customLayers?.some(l=>l.id===customLayerId)?customLayerId:undefined} humanBrush={humanVisible&&['paint','erase'].includes(humanMode)?{erase:humanMode==='erase',free:provinceFree}:undefined} humanLayer={humanLayer} humanSelection={humanSelected} humanFocus={humanFocus} showHuman={humanVisible} onHumanSelect={editing&&humanVisible&&!humanCategoryOpen&&customLayerId&&customBrush.mode==='view'&&!busy&&!conflict?(id=>setCustomBrush({id,mode:'view'})):editing&&humanVisible&&humanCategoryOpen&&(panel==='human'||panel===null)&&humanMode==='view'&&!busy&&!conflict?setHumanSelected:undefined} onHumanPaint={editing&&humanVisible&&humanCategoryOpen&&(panel==='human'||panel===null)&&['add','moveCenter'].includes(humanMode)&&!busy&&!conflict?((lon,lat)=>humanPoints([[lon,lat]])):undefined} onHumanStroke={editing&&humanVisible&&!humanCategoryOpen&&human.customLayers?.some(l=>l.id===customLayerId&&l.entries.some(e=>e.id===customBrush.id&&!e.locked))&&customBrush.mode!=='view'&&!busy&&!conflict?points=>{try{const live=current.current;if(!live)return;changeHuman(changeCustomGeography(live.project.humanGeography??emptyHuman(),live.drawing,{type:'paint',layerId:customLayerId,entryId:customBrush.id,points,radius:humanRadius,erase:customBrush.mode==='erase'}));setHumanError('');}catch(error){setHumanError(error instanceof Error?error.message:'自訂筆刷修改失敗');}}:editing&&humanVisible&&humanCategoryOpen&&(panel==='human'||panel===null)&&['paint','erase'].includes(humanMode)&&!busy&&!conflict?humanPoints:undefined} riverFocus={riverFocus} riverEditor={editing&&humanVisible&&humanCategoryOpen&&humanLayer==='roads'&&humanMode!=='add'&&!busy?{kind:'road',rivers:roadVectors,selectedId:String(humanSelected),geometry:(pathPreview?.kind==='road'&&pathPreview.id===String(humanSelected)?pathPreview.geometry:undefined)??roadVectors.find(r=>r.id===String(humanSelected))?.geometry,editable:humanMode==='moveCenter'&&roadFeature?.lock!=='full',selectedControl:roadControl,onControlSelect:setRoadControl,onSelect:id=>{setHumanSelected(Number(id));setRoadControl(undefined);},onChange:updateRoadGeometry,onMouth:()=>{},onBegin:()=>beginPath('road',String(humanSelected)),onEnd:endPath,onCancel:cancelPath}:editing&&!humanVisible&&tool==='rivers'&&(panel==='tools'||panel===null)&&!creatingRiver&&!busy&&!replacing&&!conflict?{rivers:model?.project.naturalGeography?.rivers??[],selectedId:selectedRiverId,editable:riverMode==='vectors'&&riverFeature?.lock!=='full',selectedControl:riverControl?.river===selectedRiverId?riverControl.index:undefined,onControlSelect:index=>setRiverControl(index===undefined?null:{river:selectedRiverId,index}),geometry:(pathPreview?.kind==='river'&&pathPreview.id===selectedRiverId?pathPreview.geometry:undefined)??riverFeature?.geometry,onSelect:selectRiver,onChange:geometry=>{if(!previewPath('river',selectedRiverId,geometry))patchRiver({id:selectedRiverId,geometry});},onBegin:()=>beginPath('river',selectedRiverId),onEnd:endPath,onCancel:cancelPath,onMouth:(point,attach,detach)=>{try{const base=current.current?.project.naturalGeography;if(base){const next=snapSessionRiver(base,selectedRiverId,point,attach,detach,false);pendingMouth.current={id:selectedRiverId,point,attach,detach};const geometry=next.rivers.find(r=>r.id===selectedRiverId)?.geometry;if(geometry)previewPath('river',selectedRiverId,geometry);}}catch(e){setNaturalError(String(e));setError(true);}}}:undefined} editingHeight={editing&&!humanVisible&&painting&&panel!=='display'&&tool==='height'&&!replacing?brush:undefined} brushPreviewActive={editing&&!replacing&&!conflict&&(humanVisible?(!humanCategoryOpen&&!!customLayerId&&customBrush.mode!=='view'||humanCategoryOpen&&['paint','erase'].includes(humanMode)):painting&&tool==='height'&&panel!=='display')} paintRadius={creatingRiver?undefined:humanVisible?humanRadius:brush.radius} display={editing||fullView?(painting&&panel!=='display'&&tool==='height'&&model?.drawing.scalarMesh?.heights?{...effectiveDisplay,mode:'heightmap'}:editing&&humanVisible&&(panel==='human'||panel===null)&&humanLayer==='states'?{...effectiveDisplay,mode:'political'}:effectiveDisplay):undefined} onStroke={editing&&!humanVisible&&painting&&panel!=='display'&&tool==='height'&&!busy&&!replacing&&!conflict?(points=>void paint(points[0][0],points[0][1],points)):undefined} drawing={(replacing?candidate??model:model)?.drawing??loadingDrawing!}/>)}
    {model&&!replacing&&<GlobalMapLegend drawing={{...model.drawing,human}} value={effectiveDisplay} zh={language==='zh-TW'}/>}
    {editing&&humanVisible&&!humanCategoryOpen&&customLayerId&&(panel==='human'||panel===null)&&!replacing&&<MapToolToolbar active={customBrush.mode==='paint'?'brush':customBrush.mode==='erase'?'erase':'select'} tools={[{id:'select',disabled:busy,onClick:()=>setCustomBrush(v=>({...v,mode:'view'}))},{id:'add',disabled:busy||!!conflict,onClick:()=>{if(!activeCustomLayer)return;const id=Math.max(0,...activeCustomLayer.entries.map(e=>e.id))+1;if(editCustom({type:'createEntry',layerId:activeCustomLayer.id,entry:{id,name:'項目 '+id,color:'#b9cfe5',cells:[],referenceIds:[]}}))setCustomBrush({id,mode:'view'});}},{id:'delete',disabled:busy||!!conflict||!activeCustomLayer?.entries.some(e=>e.id===customBrush.id&&!e.locked),onClick:()=>{if(activeCustomLayer&&confirm('刪除此項目？')){if(editCustom({type:'removeEntry',layerId:activeCustomLayer.id,entryId:customBrush.id}))setCustomBrush({id:0,mode:'view'});}}},...(['brush','erase'] as const).map(id=>({id,disabled:busy||!!conflict||!human.customLayers?.some(l=>l.id===customLayerId&&l.mode!=='linked'&&l.entries.some(e=>e.id===customBrush.id&&!e.locked)),onClick:()=>setCustomBrush(v=>({...v,mode:id==='brush'?'paint':'erase'}))}))]}>{customBrush.mode!=='view'&&<MapParameterSlider label="半徑" value={humanRadius} min={.5} max={10} step={.5} unit="°" disabled={busy} onChange={setHumanRadius}/>}</MapToolToolbar>}
    {editing&&humanVisible&&humanCategoryOpen&&(panel==='human'||panel===null)&&!replacing&&<MapToolToolbar active={humanMode==='view'?'select':humanMode==='paint'?'brush':humanMode==='erase'?'erase':humanMode==='moveCenter'?'move':'add'} tools={[{id:'select',disabled:busy,onClick:()=>{setHumanMode('view');setRoadStart(undefined);setRoadDraft([]);}},{id:'add' as const,disabled:busy,onClick:()=>{if(['landmarks'].includes(humanLayer)){setHumanCreateKind('place');setHumanCreateName('');return;}setHumanMode('add');setRoadStart(undefined);setRoadDraft([]);}},...(!['roads','landmarks'].includes(humanLayer)?[{id:'brush' as const,disabled:busy||!humanSelected||human[humanLayer].some(e=>e.id===humanSelected&&(('lock' in e&&e.lock==='full')||('locked' in e&&e.locked))),onClick:()=>setHumanMode('paint')},{id:'erase' as const,disabled:busy||!humanSelected||human[humanLayer].some(e=>e.id===humanSelected&&(('lock' in e&&e.lock==='full')||('locked' in e&&e.locked))),onClick:()=>setHumanMode('erase')}]:[]),...(!false?[{id:'move' as const,disabled:busy||!humanSelected||human[humanLayer].some(e=>e.id===humanSelected&&(('lock' in e&&e.lock==='full')||('locked' in e&&e.locked))),onClick:()=>setHumanMode(humanLayer==='landmarks'?'add':'moveCenter')}]:[]),{id:'delete',disabled:busy||!humanSelected||human[humanLayer].some(e=>e.id===humanSelected&&(('lock' in e&&e.lock==='full')||('locked' in e&&e.locked))),onClick:()=>{if(humanLayer==='roads'&&roadControl!==undefined&&roadFeature){const g=roadVectors.find(r=>r.id===String(humanSelected))?.geometry;if(g&&g.length>2&&roadControl>0&&roadControl<g.length-1){editHuman({type:'roadGeometry',id:humanSelected,geometry:g.filter((_,i)=>i!==roadControl)});setRoadControl(undefined);}return;}setHumanDeletePrompt(true);}}]}>{humanLayer==='roads'&&humanMode==='add'&&<div className="flex items-center gap-2 text-xs"><span>{roadDraft.length} 點</span><button disabled={!roadDraft.length} aria-label="移除最後一點" onClick={()=>setRoadDraft(v=>v.slice(0,-1))}>↶</button><button aria-label="取消新增" onClick={()=>{setRoadDraft([]);setHumanMode('view');}}>×</button><button aria-label="完成繪製" disabled={roadDraft.length<2} onClick={()=>{editHuman({type:'createRoad',geometry:roadDraft});setRoadDraft([]);setHumanMode('moveCenter');}}>✓</button></div>}{['paint','erase'].includes(humanMode)&&<>{humanLayer==='provinces'&&<MapCycleButton label={provinceFree?'自由繪製':'限制國境'} disabled={busy} onClick={()=>setProvinceFree(v=>!v)}/>}<MapParameterSlider label="半徑" value={humanRadius} min={.5} max={10} step={.5} unit="°" onChange={setHumanRadius}/></>}</MapToolToolbar>}
    {leaveEditPrompt&&<div role="dialog" aria-modal="true" aria-label="離開編輯模式" className="absolute inset-0 z-50 grid place-items-center bg-black/30"><div className="grid gap-3 rounded-lg bg-[var(--color-bg)] p-4"><h3>離開編輯模式</h3><p>目前的編輯尚未完成，請選擇如何處理。</p><button disabled={busy} onClick={async()=>{if(await finishEditSession()){const next=leaveEditPrompt;setLeaveEditPrompt(null);exitEditMode();next();}}}>完成編輯</button><button disabled={busy} onClick={async()=>{if(await cancelEditSession()){const next=leaveEditPrompt;setLeaveEditPrompt(null);exitEditMode();next();}}}>捨棄修改</button><button disabled={busy} onClick={()=>setLeaveEditPrompt(null)}>繼續編輯</button></div></div>}
    {humanCreateName!==null&&<div role="dialog" aria-modal="true" className="absolute inset-0 z-40 grid place-items-center bg-black/30"><form className="rounded-lg bg-[var(--color-bg)] p-4" onSubmit={e=>{e.preventDefault();if(humanCreateName.trim()){editHuman({type:'create',name:humanCreateName.trim(),...(humanLayer==='landmarks'&&humanCreateKind==='town'?{kind:'town' as const}:{})});setHumanCreateName(null);}}}>{humanLayer==='landmarks'&&<label>種類<select aria-label="種類" value={humanCreateKind} onChange={e=>setHumanCreateKind(e.target.value==='town'?'town':'place')}><option value="place">地點</option><option value="town">城鎮</option></select></label>}<label>名稱<input aria-label="名稱" autoFocus required maxLength={100} value={humanCreateName} onChange={e=>setHumanCreateName(e.target.value)}/></label><button type="button" onClick={()=>setHumanCreateName(null)}>取消</button><button type="submit">新增</button></form></div>}
    {humanDeletePrompt&&<div role="dialog" aria-modal="true" className="absolute inset-0 z-40 grid place-items-center bg-black/30"><div className="rounded-lg bg-[var(--color-bg)] p-4"><p>刪除選取物件及其地圖配置？</p><button onClick={()=>setHumanDeletePrompt(false)}>取消</button><button onClick={()=>{setHumanDeletePrompt(false);editHuman({type:'remove',id:humanSelected});setHumanMode('view');}}>刪除</button></div></div>}
    {editing&&!humanVisible&&tool==='rivers'&&(panel==='tools'||panel===null)&&!replacing&&<MapToolToolbar active={creatingRiver?'add':riverMode==='vectors'?'move':'select'} tools={[{id:'select',disabled:busy||creatingRiver,onClick:()=>setRiverMode('data')},{id:'add',disabled:busy||creatingRiver||!!conflict,onClick:()=>{setRiverMode('vectors');(()=>{newRiverWasDirty.current=unsaved.current;const draft={id:`river-custom-${crypto.randomUUID()}`,name:`新增河流 ${activeRivers.length+1}`,notes:'',points:[],attach:0};persistNewRiver(draft);setRiverId(draft.id);setCreatingRiver(true);setNewRiverPoints([]);newRiverRef.current=[];setNewRiverParent('');if(window.innerWidth<640)setPanel(null);})();}},{id:'move',disabled:busy||creatingRiver||!selectedRiverId||riverFeature?.lock==='full',onClick:()=>setRiverMode('vectors')},{id:'delete',disabled:busy||creatingRiver||!selectedRiverId||riverFeature?.lock==='full',onClick:()=>{const g=riverFeature?.geometry,i=riverControl?.river===selectedRiverId?riverControl.index:undefined;if(i!==undefined&&g){const p=g[i];if(i>0&&i<g.length-1&&p&&!(model?.project.naturalGeography?.rivers??[]).some(r=>r.parentId===selectedRiverId&&r.geometry.length&&Math.abs(((r.geometry.at(-1)![0]-p[0]+540)%360)-180)<1e-6&&Math.abs(r.geometry.at(-1)![1]-p[1])<1e-6)){patchRiver({id:selectedRiverId,geometry:g.filter((_,j)=>j!==i)});setRiverControl(null);}return;}setRiverDeletePrompt(true);}}]}>{creatingRiver&&<div className="flex items-center gap-2 text-xs"><span>{newRiverPoints.length} 點</span><button aria-label="移除最後一點" disabled={busy||!newRiverPoints.length} onClick={()=>{const points=newRiverPoints.slice(0,-1);setNewRiverPoints(points);newRiverRef.current=points;if(newRiverDraftRef.current)persistNewRiver({...newRiverDraftRef.current,points,attach:newRiverSnap.current});}}>↶</button><button aria-label="取消新增" disabled={busy} onClick={()=>cancelNewRiver()}>×</button><button aria-label="完成繪製" disabled={busy||newRiverPoints.length<2} onClick={finishNewRiver}>✓</button></div>}</MapToolToolbar>}
    {riverDeletePrompt&&<div role="dialog" aria-modal="true" className="absolute inset-0 z-40 grid place-items-center bg-black/30"><div className="rounded-lg bg-[var(--color-bg)] p-4"><p>刪除這條河流？相關連結將解除，其他河道保留。</p><button onClick={()=>setRiverDeletePrompt(false)}>取消</button><button onClick={()=>{setRiverDeletePrompt(false);deleteRiver(selectedRiverId);}}>刪除</button></div></div>}
    {editing&&!replacing&&!creatingRiver&&(riverDirty||painting||panel==='human'||humanBaseline.current)&&<MapEditToolbar busy={busy} canUndo={!!undoStack.length} canRedo={!!redoStack.length} canCancel={!(painting&&!heightBaseline.current&&heightPending.current)} onUndo={()=>{setRiverControl(null);void restoreHeight('undo');}} onRedo={()=>{setRiverControl(null);void restoreHeight('redo');}} onCancel={()=>void cancelEditSession()} onFinish={()=>void finishEditSession().then(ok=>{if(ok)exitEditMode();})}/>}

    {editing&&!humanVisible&&tool==='height'&&(panel==='tools'||panel===null)&&!replacing&&<MapToolToolbar active={painting?'brush':'select'} tools={[{id:'select',disabled:busy,onClick:()=>void leavePaintingThen(()=>setPainting(false))},{id:'brush',disabled:busy||!!conflict,onClick:()=>setPainting(true)}]} extra={<><MapCycleButton label={brush.mode==='preserve'?'保留海岸':'自由繪製'} disabled={busy} onClick={()=>setBrush({...brush,mode:brush.mode==='preserve'?'free':'preserve'})}/><MapCycleButton label={brush.target==='land'?'陸地':'海洋'} disabled={busy||brush.mode==='free'} onClick={()=>setBrush({...brush,target:brush.target==='land'?'ocean':'land'})}/></>}>{painting&&<><div className="grid grid-cols-3 gap-1 sm:grid-cols-6">{([['raise','強制抬升'],['raiseGradient','漸層抬升'],['lower','強制降低'],['lowerGradient','漸層降低'],['smooth','平滑'],['noise','擾動']] as const).map(([id,label])=><button key={id} disabled={busy} aria-pressed={brush.tool===id} className="!min-h-9 whitespace-nowrap rounded-md px-1.5 text-xs hover:bg-current/5" style={{border:0,boxShadow:'none',background:brush.tool===id?'color-mix(in srgb,currentColor 12%,transparent)':'transparent'}} onClick={()=>setBrush({...brush,tool:id,strength:id==='smooth'?25:brush.tool==='smooth'?2:Math.abs(brush.strength)})}>{label}</button>)}</div><div className="mt-1 grid gap-0.5 border-t border-current/10 pt-1"><MapParameterSlider label="半徑" value={brush.radius} min={1} max={30} unit="°" disabled={busy} onChange={radius=>setBrush(v=>({...v,radius}))}/><MapParameterSlider label={brush.tool==='smooth'?'平滑程度':'強度'} value={brush.strength*(brush.tool==='smooth'?1:100)} min={brush.tool==='smooth'?.01:1} max={brush.tool==='smooth'?100:10000} step={brush.tool==='smooth'?.01:1} unit={brush.tool==='smooth'?'%':' m'} disabled={busy} onChange={value=>setBrush(v=>({...v,strength:value/(v.tool==='smooth'?1:100)}))}/></div></>}</MapToolToolbar>}
    {working&&<p role="status" className={loadingDrawing&&!model?'pointer-events-none absolute right-3 top-3 z-10 rounded-lg bg-[var(--color-bg)]/95 px-3 py-2 text-sm shadow':'absolute inset-0 z-10 grid place-items-center bg-[var(--color-bg)]/80'}>{progress?`${generationStageLabel(progress,language)} · ${Math.round(progress.fraction*100)}%`:text('busy')}</p>}
    {!working&&!model&&<p className="p-4">{text('missing')}</p>}
   </div>
  </div>

  {infoOpen&&model&&<ModalDialog aria-label={language==='zh-TW'?'詳細資訊':'Map information'} dismissOnBackdrop onDismiss={()=>setInfoOpen(false)} className="w-[min(94vw,32rem)] rounded-xl border bg-[var(--color-bg)] p-5 text-[var(--color-text)] backdrop:bg-black/40"><header className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">{language==='zh-TW'?'詳細資訊':'Map information'}</h2><button aria-label={language==='zh-TW'?'關閉':'Close'} className="min-h-11 min-w-11" onClick={()=>setInfoOpen(false)}><X size={20}/></button></header><dl className="grid grid-cols-2 gap-3 text-sm">{(language==='zh-TW'?[
 ['陸地佔比',`${model.drawing.landPercent.toFixed(3)}%`],['陸地面積',`${Math.round(4*Math.PI*6371**2*model.drawing.landPercent/100).toLocaleString()} km²`],['海洋面積',`${Math.round(4*Math.PI*6371**2*(1-model.drawing.landPercent/100)).toLocaleString()} km²`],['一天時間','24 小時'],['總人口','尚未推演'],['國家數量',String(human.states.length)],['河流數量',String(model.project.naturalGeography?.rivers.length??0)],['湖泊數量',String(model.project.naturalGeography?.lakes.length??0)]
 ]:[['Land share',`${model.drawing.landPercent.toFixed(3)}%`],['Land area',`${Math.round(4*Math.PI*6371**2*model.drawing.landPercent/100).toLocaleString()} km²`],['Day length','24 hours'],['Population','Not simulated'],['Countries','Not simulated']]).map(([label,value])=><div key={label}><dt className="opacity-65">{label}</dt><dd className="mt-1 font-medium">{value}</dd></div>)}</dl></ModalDialog>}
  {discardPrompt&&<ModalDialog aria-label={text(conflict?'discardDraft':'discard')} onDismiss={()=>setDiscardPrompt(false)} busy={saving} className="w-[min(94vw,30rem)] rounded-xl border bg-[var(--color-bg)] p-4 text-[var(--color-text)] backdrop:bg-black/40"><p>{text(conflict?'discardConfirm':'leaveCandidate')}</p><div className="mt-3 flex gap-2 [&_button]:min-h-11 [&_button]:border [&_button]:px-3"><button disabled={saving} onClick={()=>setDiscardPrompt(false)}>{text('cancel')}</button><button disabled={saving} onClick={()=>{if(conflict){setSaving(true);void repository.clearDraft(map.world_id,map.id,conflict.token).then(()=>{if(alive.current){setConflict(undefined);setDiscardPrompt(false);}}).catch(()=>setError(true)).finally(()=>{if(alive.current)setSaving(false);});}else{setCandidate(undefined);setReplacing(false);setDiscardPrompt(false);}}}>{text(conflict?'discardDraft':'discard')}</button></div></ModalDialog>}
 </div>;
}
