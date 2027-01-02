import {encodeEnvironment,decodeEnvironment,environmentHash} from './environmentAttachment.mjs';
import {categoricalRegions} from './core/categoricalRegions.mjs';
import {toLonLat} from '../../../experiments/spherical-grid/spherical-pack.mjs';
import {unwrapRing} from './globalMapGeometry';
import {projectClimate} from '../../../experiments/spherical-grid/climate-display.mjs';
import type {GenerationProgress} from './globalMapProgress';
import {heightBrushChanges,heightStrokeChanges,sampleHeightStroke} from './core/heightBrush.mjs';
import {applyGlobalHeightEdits} from '../../../experiments/spherical-grid/terrain-edits.mjs';
import type {HeightBrush,HeightStroke} from './globalMapClient';
import {generateSphericalPack,createPackedCoast} from '../../../experiments/spherical-grid/spherical-pack.mjs';
import {generateNaturalGeography,deriveHydrology,prepareBaseDrainage,prepareHydrologyTopology,resolveRiverPath} from '../../../experiments/spherical-grid/pack-hydrology.mjs';
import {derivePackEcosystems} from '../../../experiments/spherical-grid/pack-ecosystems.mjs';
import {projectNaturalGeography} from '../../../experiments/spherical-grid/natural-display.mjs';
import {generateSteadyClimate} from '../../../experiments/spherical-grid/steady-climate.mjs';
import {classifyMonthlyClimate,releaseMonthlyClimateCoefficients} from '../../../experiments/spherical-grid/monthly-climate.mjs';
import {createNaturalPlanet} from '../../../experiments/spherical-grid/natural-planet.mjs';
import {oceanConnected} from '../../../experiments/spherical-grid/pack.mjs';
import {createNaturalLand,largestOceanSeed} from '../../../experiments/spherical-grid/natural-land.mjs';
import {exportGlobalTerrainSnapshot,importGlobalTerrainSnapshot} from '../../../experiments/spherical-grid/snapshot.mjs';
import {validateGlobalMapProject,validateGlobalSettings,type GlobalMapProject,type GlobalMapSettings,type NaturalFeaturePatch} from './globalMapProject';
import {createGlobalMapDrawing,type NaturalMapDrawing} from './globalMapGeometry';
import {analyzePlanetGeology,canReuseInitialGeology} from '../../../experiments/spherical-grid/emergent-islands.mjs';
let landPreviewCache:{key:string;draft:ReturnType<typeof createNaturalLand>}|undefined;

// Shoreline detail follows the saved physical reference, not editable seed provenance.
let coastCache:{seed:number;mask:Uint8Array;surface:ReturnType<typeof createPackedCoast>}|undefined;
function packedCoast(grid:ReturnType<typeof importGlobalTerrainSnapshot>['grid'],mask:Uint8Array,seed:number){
 if(coastCache?.seed!==seed||coastCache.mask.length!==mask.length||coastCache.mask.some((value,i)=>value!==mask[i]))coastCache={seed,mask,surface:createPackedCoast(grid,mask,seed)};
 return coastCache.surface;
}
// One terrain-scoped upstream entry; never persist solver buffers in attachments.
let upstreamCache:{key:string;tectonics:ReturnType<typeof analyzePlanetGeology>;climate:ReturnType<typeof generateSteadyClimate>;projection?:ReturnType<typeof projectClimate>}|undefined;
type InitialGeology=Pick<ReturnType<typeof createNaturalPlanet>,'tectonics'|'geologyLandHeights'>;
function deriveUpstream(environment:ReturnType<typeof importGlobalTerrainSnapshot>,project:GlobalMapProject,report:(p:GenerationProgress)=>void,force:boolean,initialGeology?:InitialGeology,mark?:(phase:string,details?:Record<string,unknown>)=>void){
 const key=JSON.stringify([6,project.environmentTerrain??project.terrain,project.islandGenesis]);
 if(!force&&upstreamCache?.key===key){mark?.('upstream-cache-hit');return upstreamCache;}
 upstreamCache=undefined;
 packStageCache=undefined;
 report({stage:'tectonics',fraction:.53});
 const reusable=initialGeology&&canReuseInitialGeology(environment.grid,project.islandGenesis,initialGeology.geologyLandHeights);
 const tectonics=reusable&&initialGeology?initialGeology.tectonics:analyzePlanetGeology(environment.grid,project.islandGenesis);
 mark?.('geology',{reused:!!reusable});
 const climate=generateSteadyClimate(environment.grid,environment.geography.ocean,{integrateLandWater:true,deferClassification:true,onProgress:p=>{if(p.stage==='month-complete')report({stage:'climate',fraction:.62+.23*p.month/12});}});
 mark?.('monthly-climate');
 climate.koppen=classifyMonthlyClimate(climate.months,environment.geography.ocean,environment.grid);
 releaseMonthlyClimateCoefficients(climate);
 mark?.('climate-classification');
 return upstreamCache={key,tectonics,climate};
}
// One downstream entry, tied to the exact upstream model and physical pack.
type PackStage={key:string;upstream:NonNullable<typeof upstreamCache>;pack:ReturnType<typeof generateSphericalPack>;baseDrainage:ReturnType<typeof prepareBaseDrainage>;preparedWater?:ReturnType<typeof deriveHydrology>['preparedWater'];preparedRouting?:ReturnType<typeof deriveHydrology>['preparedRouting']};
let packStageCache:PackStage|undefined;
function derivePackStage(environment:ReturnType<typeof importGlobalTerrainSnapshot>,project:GlobalMapProject,upstream:NonNullable<typeof upstreamCache>):PackStage{
 const key=JSON.stringify([2,project.packSettings]);
 if(packStageCache?.upstream===upstream&&packStageCache.key===key)return packStageCache;
 packStageCache=undefined;
 const pack=generateSphericalPack(environment.grid,{...project.packSettings,oceanMask:environment.geography.ocean,coastSurface:packedCoast(environment.grid,environment.geography.ocean,(project.environmentTerrain??project.terrain).oceanSeed)});
 return packStageCache={key,upstream,pack,baseDrainage:prepareBaseDrainage(pack)};
}
function deriveNaturalDisplay(project:GlobalMapProject,stage:PackStage,preparedWater:ReturnType<typeof deriveHydrology>['preparedWater']|undefined,preparedRouting:ReturnType<typeof deriveHydrology>['preparedRouting']|undefined,report:(p:GenerationProgress)=>void):NaturalMapDrawing|undefined{
 if(!project.naturalGeography)return;
 const {pack,baseDrainage,upstream}=stage;
 const base=project.environmentGeography??project.naturalGeography;
 const routingOptions={repairProjection:!project.naturalGeography.rivers.some(r=>r.lock&&r.lock!=='none')};
 const topology=prepareHydrologyTopology(pack,base,{...routingOptions,baseDrainage});
 const hydro=deriveHydrology(pack,upstream.climate,base,{...routingOptions,topology,preparedWater,preparedRouting});
 report({stage:'ecosystems',fraction:.95});
 const ecosystems=derivePackEcosystems(pack,hydro);
 return projectNaturalGeography(pack,base,hydro,ecosystems) as NaturalMapDrawing;
}
const geographyKey=(g:GlobalMapProject['naturalGeography'])=>g?{rivers:g.rivers.map(({id,geometry,parentId,sourceLakeId,mouthLakeId})=>({id,geometry,parentId,sourceLakeId,mouthLakeId})),lakes:g.lakes.map(({name,notes,...l})=>l)}:null;
const WATER_FIELDS=['pet','aet','runoff','baseflow','soil','snow','groundwater'] as const;
type StoredWater={version:1;capacityMm:Float32Array;months:(Record<typeof WATER_FIELDS[number],Float32Array>&{evaporativeDemand?:Float32Array;permanentIce?:Float32Array})[]};
function compactWater(model:ReturnType<typeof generateSteadyClimate>):StoredWater{
 const months=model.months;
 const copy=(a:ArrayLike<number>)=>{const v=Float32Array.from(a);if(!v.every(x=>Number.isFinite(x)&&x>=0))throw Error('Invalid land water field');return v;};
 return {version:1,capacityMm:copy(months[0].landWater.capacityMm),months:months.map(m=>({...Object.fromEntries(WATER_FIELDS.map(k=>[k,copy(m.landWater[k])])),evaporativeDemand:copy(m.landWater.evaporativeDemand??m.landWater.pet),permanentIce:copy(m.landWater.permanentIce)}) as StoredWater['months'][number])};
}
function validateStoredWater(w:StoredWater|undefined,n:number){
 if(w===undefined)return; // Legacy attachments retain their original projected results.
 const valid=(a:unknown)=>a instanceof Float32Array&&a.length===n&&a.every(x=>Number.isFinite(x)&&x>=0);
 if(w?.version!==1||!valid(w.capacityMm)||!Array.isArray(w.months)||w.months.length!==12||!w.months.every(m=>m&&WATER_FIELDS.every(k=>valid(m[k]))&&(m.evaporativeDemand===undefined||valid(m.evaporativeDemand))&&(m.permanentIce===undefined||valid(m.permanentIce))))throw Error('Invalid stored water');
}
type CouplingDiagnostics={version:1;passes:number;evaporationMm:number;wetFraction:number;changedWetCells?:number;converged:boolean};
type StoredEnvironment={coupling?:CouplingDiagnostics;water?:StoredWater;climate:ReturnType<typeof projectClimate>;natural?:NaturalMapDrawing;tectonics:ReturnType<typeof analyzePlanetGeology>};
let hydrated:{sha:string;source:string;result:StoredEnvironment}|undefined;
const environmentSource=async(p:GlobalMapProject)=>environmentHash(new TextEncoder().encode(JSON.stringify([p.climateSolver==='steady-picard'?3:p.climateVersion===3?2:1,p.settings,p.islandGenesis,p.environmentTerrain??p.terrain,p.packSettings,geographyKey(p.environmentGeography??p.naturalGeography)])));
function compact(result:StoredEnvironment){
 const {climate,natural,tectonics}=result;
 const climateData={...climate,rings:[]};
 const {domains,boundaries,features,drawing,plateCount,version}=tectonics;
 return {coupling:result.coupling,water:result.water,climate:climateData,tectonics:{domains:{owners:domains.owners,plates:domains.plates},boundaries:boundaries.map(({type,mode,start,end,normal,smoothedNormal,center,plates,subductingPlate,overridingPlate,activity,segmentId})=>({type,mode,start,end,normal,smoothedNormal,center,plates,subductingPlate,overridingPlate,activity,segmentId})),features:features&&{displaySegmentIds:features.displaySegmentIds,volcanoes:features.volcanoes.map(({cell})=>({cell})),islandChains:features.islandChains.map(({cells})=>({cells})),orogenProvinces:{activeCells:features.orogenProvinces.activeCells,historicalCells:features.orogenProvinces.historicalCells}},drawing,plateCount,version},natural:natural&&{...natural,pack:{...natural.pack,rings:[]},ecosystems:{...natural.ecosystems,landRegions:undefined,seaRegions:undefined,floorRegions:undefined}}};
}
function restoreGeometry(result:StoredEnvironment,environment:ReturnType<typeof importGlobalTerrainSnapshot>,project:GlobalMapProject){
 const {climate,tectonics,natural}=result,n=environment.grid.points.length;
 validateStoredWater(result.water,n);
 const c=result.coupling;if(c&&(c.version!==1||!Number.isInteger(c.passes)||c.passes<0||c.passes>8||!Number.isFinite(c.evaporationMm)||c.evaporationMm<0||!Number.isFinite(c.wetFraction)||c.wetFraction<0||c.wetFraction>1||(c.changedWetCells!==undefined&&(!Number.isSafeInteger(c.changedWetCells)||c.changedWetCells<0))||typeof c.converged!=='boolean'))throw Error('Invalid lake coupling diagnostics');
 const validClimateMonth=(m:StoredEnvironment['climate']['months'][number])=>m&&[m.sst,m.sstAnomaly,m.temperature].every(a=>a instanceof Int16Array&&a.length===n)&&m.precipitation instanceof Uint16Array&&m.precipitation.length===n;
 if(climate?.version!==1||climate.months?.length!==12||!(climate.koppen instanceof Uint8Array)||climate.koppen.length!==n||climate.koppen.some(v=>v>=31)||!(climate.ocean instanceof Uint8Array)||climate.ocean.length!==n||climate.ocean.some(v=>v>1)||!climate.months.every(validClimateMonth)||!Array.isArray(climate.streams)||!Array.isArray(climate.arrows)||tectonics?.domains?.owners?.length!==n||!Array.isArray(tectonics.domains.plates)||!Array.isArray(tectonics.boundaries)||!Array.isArray(tectonics.drawing)||tectonics.domains.owners.some(i=>i<0||i>=tectonics.domains.plates.length))throw Error('Invalid environment result');
 if(natural){
  const pack=generateSphericalPack(environment.grid,{...project.packSettings,oceanMask:environment.geography.ocean,coastSurface:packedCoast(environment.grid,environment.geography.ocean,(project.environmentTerrain??project.terrain).oceanSeed)});
  const e=natural.ecosystems;
  if(natural.pack.cells!==pack.points.length||natural.pack.gridParents.length!==pack.points.length||!natural.pack.gridParents.every((v,i)=>v===pack.gridRefs[i])||!Array.isArray(e.habitatCatalog)||!e.habitatCatalog.length||!e.habitatCatalog.every(c=>Array.isArray(c)&&typeof c[3]==='string')||![e.landSurface,e.seaSurface,e.seaFloor].every(a=>a instanceof Uint8Array&&a.length===pack.points.length&&a.every(v=>v<e.habitatCatalog.length))||!Array.isArray(natural.rivers)||!Array.isArray(natural.lakes))throw Error('Invalid environment pack');
  const colors=e.habitatCatalog.map(c=>c[3]);
  natural.pack.rings=pack.rings.map((r,i)=>unwrapRing(r.map(toLonLat),pack.points[i][2]>0?90:-90));
  e.landRegions=categoricalRegions(pack,e.landSurface,colors);e.seaRegions=categoricalRegions(pack,e.seaSurface,colors);e.floorRegions=categoricalRegions(pack,e.seaFloor,colors);
 }
 return result;
}
function authoredDrawing(project:GlobalMapProject):NaturalMapDrawing|undefined{
 const g=project.naturalGeography;if(!g)return;
 return {pack:{cells:0,gridParents:new Uint32Array(),rings:[],detail:0},ecosystems:{surface:new Uint8Array(),seabed:new Uint8Array(),evidence:new Uint8Array(),catalog:[],scheme:'',level:0,subterraneanInferred:false},
 rivers:g.rivers.map(r=>({id:r.id,name:r.name,parentId:r.parentId,lines:r.geometry.slice(1).map((b,i)=>unwrapRing([r.geometry[i],b])),monthly:[],catchmentAreaKm2:0,lengthKm:0,basinId:'',pending:true})),
 lakes:g.lakes.map(l=>({id:l.id,name:l.name,rings:l.bed.filter(b=>b.floorM<l.waterLevelM).map(b=>unwrapRing(b.ring,b.position[1]>0?90:-90)),waterLevelM:l.waterLevelM,spillM:l.waterLevelM,areaKm2:0,months:[]}))};
}
// Worker has no storage, credentials or network calls. The parent owns all persistence.
self.onmessage=async(event:MessageEvent<{id:number;action:'preview'|'generate'|'load'|'editRivers'|'editNatural'|'rebuildPack'|'initializeNatural'|'regenerateRivers'|'editHeight'|'recalculateNature';previewFirst?:boolean;brush?:HeightBrush;stroke?:HeightStroke;patch?:NaturalFeaturePatch;language?:string;settings?:GlobalMapSettings;project?:GlobalMapProject;environmentBlob?:Blob}>)=>{
 const {id,action}=event.data;
 const started=performance.now();let last=started;
 const mark=(phase:string,details:Record<string,unknown>={})=>{const now=performance.now();console.info('MAP-PROFILE',JSON.stringify({id,action,phase,ms:now-last,totalMs:now-started,...details}));last=now;};
 let stage:string='validation',fraction=0;
 const report=(progress:GenerationProgress)=>{stage=progress.stage;fraction=Math.max(fraction,progress.fraction);self.postMessage({id,progress:{...progress,fraction}});};
 try {
  if(action==='preview'){
   validateGlobalSettings(event.data.settings);
   const key=JSON.stringify(event.data.settings);
   if(landPreviewCache?.key!==key)landPreviewCache={key,draft:createNaturalLand(event.data.settings)};
   const draft=landPreviewCache.draft;
   const ocean=oceanConnected(draft.grid,draft.oceanSeed);
   const drawing=createGlobalMapDrawing({...draft.grid,heights:undefined},ocean,[],undefined,undefined,packedCoast(draft.grid,ocean,draft.oceanSeed));
   self.postMessage({id,project:null,drawing});
   return;
  }
  let project:GlobalMapProject;
  let initialGeology:InitialGeology|undefined;
  if(action==='generate'){
   validateGlobalSettings(event.data.settings);
   const landDraft=landPreviewCache?.key===JSON.stringify(event.data.settings)?landPreviewCache.draft:undefined;
   landPreviewCache=undefined; // Full generation consumes and mutates this draft once.
   const draft=createNaturalPlanet(event.data.settings,{onProgress:report,landDraft});
   mark('terrain-and-initial-geology');
   initialGeology={tectonics:draft.tectonics,geologyLandHeights:draft.geologyLandHeights};
   const terrain=exportGlobalTerrainSnapshot({grid:draft.grid,oceanSeed:draft.oceanSeed,revision:0}) as GlobalMapProject['terrain'];
   project={format:'nexus-global-map',version:1,geologyVersion:4,climateVersion:3,islandGenesis:draft.islandGenesis as GlobalMapProject['islandGenesis'],settings:{...event.data.settings},terrain};
  } else if(['load','editRivers','editNatural','rebuildPack','initializeNatural','regenerateRivers','editHeight','recalculateNature'].includes(action)) {validateGlobalMapProject(event.data.project);project={...event.data.project!};}
  else throw Error('Unsupported global map operation');
  if(action==='generate'||action==='initializeNatural')project={...project,climateVersion:3,packSettings:project.packSettings??{version:1,detail:1}};
  if(action==='rebuildPack'){if(!project.packSettings)throw Error('Pack is not initialized');project.packSettings={version:1,detail:project.packSettings.detail===1?2:1};}
  validateGlobalMapProject(project);
  const state=importGlobalTerrainSnapshot(project.terrain,{oceanMaskOnly:true});
  if(action==='load'&&event.data.previewFirst){
   const {grid,geography}=state;
   const coast=packedCoast(grid,geography.ocean,project.terrain.oceanSeed);
   const previewDrawing=createGlobalMapDrawing({...grid,heights:undefined},geography.ocean,[],undefined,undefined,coast);
   self.postMessage({id,previewDrawing});
  }
  if(action==='editHeight'){
   const brushGrid={...state.grid,oceanMask:state.geography.ocean};
   const changes:{id:number;height:number}[]=event.data.stroke?heightStrokeChanges(brushGrid,sampleHeightStroke(event.data.stroke.brush,event.data.stroke.points)):heightBrushChanges(brushGrid,event.data.brush);
   if(changes.length&&project.climateVersion!==undefined)project.environmentTerrain??=project.terrain;
   // A newly enclosed inland depression cannot become the global ocean.
   if(changes.some(({id,height})=>(state.grid.heights[id]<0)!==(height<0))){
    const heights=state.grid.heights.slice();
    for(const {id,height} of changes)heights[id]=height;
    state.oceanSeed=largestOceanSeed({...state.grid,heights});
   }
   applyGlobalHeightEdits(state,changes);
   project.terrain=exportGlobalTerrainSnapshot(state) as GlobalMapProject['terrain'];
  }

  const riverEdit=project.riverEdit;
  if(action==='editRivers'){if(riverEdit?.geometryChanged)project.environmentGeography??=riverEdit.base;delete project.riverEdit;}
  if(action==='recalculateNature'){delete project.environmentTerrain;delete project.environmentGeography;}
  if(action==='regenerateRivers')delete project.environmentGeography;
  const environment=project.environmentTerrain?importGlobalTerrainSnapshot(project.environmentTerrain,{oceanMaskOnly:true}):state;
  const derive=['generate','recalculateNature','regenerateRivers','initializeNatural','rebuildPack'].includes(action);
  if(action==='editNatural')throw Error('Natural geometry changes require an edit session');
  let climate:StoredEnvironment['climate']|undefined,tectonics:StoredEnvironment['tectonics']|undefined,natural:NaturalMapDrawing|undefined,environmentBlob:Blob|undefined;
  if(derive){
   project.climateVersion=3;project.climateSolver='steady-picard';project.packSettings??={version:1,detail:1};
   mark('snapshot-import');
   const upstream=deriveUpstream(environment,project,report,action==='generate'||action==='recalculateNature',initialGeology,mark);
   mark('upstream-climate');
   tectonics=upstream.tectonics;
   let result:StoredEnvironment;
   {
   const climateModel=upstream.climate;
   report({stage:'hydrology',fraction:.90});
   const packStage=derivePackStage(environment,project,upstream);
   const {pack,baseDrainage}=packStage;
   mark('pack-and-base-drainage',{cells:pack.points.length});
   let preparedWater:ReturnType<typeof deriveHydrology>['preparedWater']|undefined;
   let preparedRouting:ReturnType<typeof deriveHydrology>['preparedRouting']|undefined;
   const onPreparedRouting=(value:ReturnType<typeof deriveHydrology>['preparedRouting'])=>{preparedRouting=value;};
   const onPreparedWater=(value:ReturnType<typeof deriveHydrology>['preparedWater'])=>{preparedWater=value;};
   if(!project.naturalGeography&&action!=='regenerateRivers')project.naturalGeography=generateNaturalGeography(pack,climateModel,project.settings.seed,event.data.language,{onPreparedWater,onPreparedRouting,baseDrainage,preparedWater}) as GlobalMapProject['naturalGeography'];
   if(action==='regenerateRivers'){
     const old=project.naturalGeography;
     const retained=new Set(old?.rivers.filter(r=>r.lock&&r.lock!=='none').map(r=>r.id)??[]);
     // Keep downstream dependencies as well, so protected mouths never become dangling references.
     for(const id of retained){const parent=old?.rivers.find(r=>r.id===id)?.parentId;if(parent)retained.add(parent);}
     const generated=generateNaturalGeography(pack,climateModel,project.settings.seed,event.data.language,{lakes:old?.lakes,onPreparedWater,onPreparedRouting,baseDrainage,preparedWater}) as NonNullable<GlobalMapProject['naturalGeography']>;
     if(retained.size&&old){
      const rivers=[...old.rivers.filter(r=>retained.has(r.id)),...generated.rivers.filter(r=>!retained.has(r.id))];
      const ids=new Set(rivers.map(r=>r.id));
      for(const river of rivers){if(!retained.has(river.id)&&river.parentId&&retained.has(river.parentId)){const parent=rivers.find(r=>r.id===river.parentId)!,mouth=river.geometry.at(-1)!;if(!parent.geometry.some(p=>Math.abs(((p[0]-mouth[0]+540)%360)-180)<1e-6&&Math.abs(p[1]-mouth[1])<1e-6))throw Error('生成河道與保留河流匯流位置衝突');}}
      for(const lake of generated.lakes){if(rivers.filter(r=>r.sourceLakeId===lake.id).length>1)throw Error('生成河道與保留湖泊出口衝突');}
      for(const river of rivers){const seen=new Set<string>();let cursor:typeof river|undefined=river;while(cursor){if(seen.has(cursor.id))throw Error('生成河道形成循環');seen.add(cursor.id);cursor=rivers.find(r=>r.id===cursor?.parentId);}}
      project.naturalGeography={...generated,rivers:rivers.map(r=>r.parentId&&!ids.has(r.parentId)?{...r,parentId:null}:r),lakes:generated.lakes.map(l=>({...l,inletIds:rivers.filter(r=>r.mouthLakeId===l.id).map(r=>r.id),outletId:rivers.find(r=>r.sourceLakeId===l.id)?.id??null}))};
     }else project.naturalGeography=generated;
    }
   mark('natural-geography',{rivers:project.naturalGeography?.rivers.length,lakes:project.naturalGeography?.lakes.length,vertices:project.naturalGeography?.rivers.reduce((n,r)=>n+r.geometry.length,0),lakeVertices:project.naturalGeography?.lakes.reduce((n,l)=>n+l.bed.reduce((v,b)=>v+b.ring.length,0),0)});
   validateGlobalMapProject(project);
   natural=deriveNaturalDisplay(project,packStage,preparedWater,preparedRouting,report);
   mark('hydrology-ecology-natural-display');
   // Display projection is deferred until physical derivation is complete and reused on downstream edits.
   climate=upstream.projection??=projectClimate(environment.grid,climateModel,[]);
   result={climate,natural,tectonics,water:compactWater(climateModel)};
   mark('climate-projection-and-water');
   }
   // Drop large routing results before attachment encoding; retain only upstream and base drainage.
   if(packStageCache){packStageCache.preparedRouting=undefined;packStageCache.preparedWater=undefined;}
   initialGeology=undefined;
   // Solver-only data is out of scope before attachment encoding allocates buffers.
   report({stage:'packaging',fraction:.97});
   const source=await environmentSource(project);
   // Reject invalid authored geometry before allocating the compressed attachment.
   validateGlobalMapProject(project);
   const encoded=await encodeEnvironment(source,compact(result));
   mark('attachment-encoding',{bytes:encoded.blob.size});
   project.environmentAttachment=encoded.reference as GlobalMapProject['environmentAttachment'];environmentBlob=encoded.blob;
   hydrated={sha:encoded.reference.sha256,source,result};
  }else if(project.environmentAttachment){
   const ref=project.environmentAttachment,source=await environmentSource(project);
   try{
    if(hydrated?.sha!==ref.sha256||hydrated.source!==source){
     if(!event.data.environmentBlob)throw Error('Missing environment attachment');
     hydrated=undefined;
     const stored=await decodeEnvironment(ref,event.data.environmentBlob,source) as StoredEnvironment;
     hydrated={sha:ref.sha256,source,result:restoreGeometry(stored,environment,project)};
    }
    ({climate,natural,tectonics}=hydrated.result);
   }catch{hydrated=undefined;climate=undefined;natural=undefined;tectonics=undefined;}
  }
  natural??=authoredDrawing(project);
  if(action==='editRivers'&&riverEdit?.geometryChanged&&project.naturalGeography&&project.packSettings){const pack=generateSphericalPack(state.grid,{...project.packSettings,oceanMask:state.geography.ocean,coastSurface:packedCoast(state.grid,state.geography.ocean,project.terrain.oceanSeed)});for(const river of project.naturalGeography.rivers){const old=riverEdit.base.rivers.find(r=>r.id===river.id);if(!old||JSON.stringify(old.geometry)!==JSON.stringify(river.geometry))resolveRiverPath(pack,river);}}
  if(natural&&project.naturalGeography){const prior=project.environmentGeography;natural={...natural,rivers:project.naturalGeography.rivers.map(r=>{const old=natural!.rivers.find(v=>v.id===r.id),before=prior?.rivers.find(v=>v.id===r.id);if(old&&(!prior||before&&JSON.stringify(before.geometry)===JSON.stringify(r.geometry)))return {...old,name:r.name,parentId:r.parentId};const lines=r.geometry.slice(1).map((b,i)=>{const a=r.geometry[i];return [a,[a[0]+((b[0]-a[0]+540)%360)-180,b[1]]];});return {...old,id:r.id,name:r.name,parentId:r.parentId,lines,monthly:old?.monthly??[],segmentFlows:undefined,catchmentAreaKm2:old?.catchmentAreaKm2??0,lengthKm:old?.lengthKm??0,basinId:old?.basinId??'',pending:true};})};}
  report({stage:'validation',fraction:.975});
  validateGlobalMapProject(project);
  report({stage:'drawing',fraction:.98});
  const drawing=createGlobalMapDrawing(state.grid,state.geography.ocean,[],tectonics,undefined,packedCoast(state.grid,state.geography.ocean,project.terrain.oceanSeed));
  if(climate)drawing.climate={...climate,rings:drawing.scalarMesh!.cellRings};
  drawing.natural=natural;
  drawing.plateBoundaries=tectonics?.drawing;
  drawing.plateCount=tectonics?.plateCount;
  mark('final-drawing');
  report({stage:'complete',fraction:1});
  self.postMessage({id,project,drawing,environmentBlob});
 }catch(error){mark('failure',{stage,error:error instanceof Error?error.message:String(error)});hydrated=undefined;upstreamCache=undefined;packStageCache=undefined;coastCache=undefined;landPreviewCache=undefined;self.postMessage({id,error:`[${stage}] ${error instanceof Error?error.message:String(error)}`});}
};
