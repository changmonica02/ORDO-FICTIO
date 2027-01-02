import {validateEnvironmentResult} from './workerEnvironmentValidation';
import {encodeEnvironment,decodeEnvironment,environmentHash} from './environmentAttachment.mjs';
import {categoricalRegions} from './core/categoricalRegions.mjs';
import {toLonLat} from './natural/grid/spherical-pack.mjs';
import {unwrapRing} from './globalMapGeometry';
import {projectClimate} from './natural/climate/climate-display.mjs';
import type {GenerationProgress} from './globalMapProgress';
import {heightBrushChanges,heightStrokeChanges,sampleHeightStroke} from './core/heightBrush.mjs';
import {applyGlobalHeightEdits} from './natural/planet/terrain-edits.mjs';
import type {HeightBrush,HeightStroke} from './globalMapClient';
import {generateSphericalPack,createPackedCoast} from './natural/grid/spherical-pack.mjs';
import {generateNaturalGeography,deriveHydrology,prepareBaseDrainage,prepareHydrologyTopology,resolveRiverPath} from './natural/hydrology/pack-hydrology.mjs';
import {derivePackEcosystems} from './natural/ecosystem/pack-ecosystems.mjs';
import {projectNaturalGeography} from './natural/planet/natural-display.mjs';
import {generateSteadyClimate} from './natural/climate/steady-climate.mjs';
import {classifyMonthlyClimate,releaseMonthlyClimateCoefficients} from './natural/climate/monthly-climate.mjs';
import {createNaturalPlanet} from './natural/planet/natural-planet.mjs';
import {oceanConnected} from './natural/grid/pack.mjs';
import {createNaturalLand,largestOceanSeed} from './natural/planet/natural-land.mjs';
import {exportGlobalTerrainSnapshot,importGlobalTerrainSnapshot} from './natural/planet/snapshot.mjs';
import {validateGlobalMapProject,validateGlobalSettings,type GlobalMapProject,type GlobalMapSettings,type NaturalFeaturePatch} from './globalMapProject';
import {createGlobalMapDrawing,type NaturalMapDrawing} from './globalMapGeometry';
import {analyzePlanetGeology,canReuseInitialGeology} from './natural/geology/emergent-islands.mjs';
// Shoreline detail follows the saved physical reference, not editable seed provenance.
let coastCache:{seed:number;mask:Uint8Array;surface:ReturnType<typeof createPackedCoast>}|undefined;
export function packedCoast(grid:ReturnType<typeof importGlobalTerrainSnapshot>['grid'],mask:Uint8Array,seed:number){
 if(coastCache?.seed!==seed||coastCache.mask.length!==mask.length||coastCache.mask.some((value,i)=>value!==mask[i]))coastCache={seed,mask,surface:createPackedCoast(grid,mask,seed)};
 return coastCache.surface;
}
// One terrain-scoped upstream entry; never persist solver buffers in attachments.
let upstreamCache:{key:string;tectonics:ReturnType<typeof analyzePlanetGeology>;climate:ReturnType<typeof generateSteadyClimate>;projection?:ReturnType<typeof projectClimate>}|undefined;
export type InitialGeology=Pick<ReturnType<typeof createNaturalPlanet>,'tectonics'|'geologyLandHeights'>;
export function deriveUpstream(environment:ReturnType<typeof importGlobalTerrainSnapshot>,project:GlobalMapProject,report:(p:GenerationProgress)=>void,force:boolean,initialGeology?:InitialGeology,mark?:(phase:string,details?:Record<string,unknown>)=>void){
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
export type PackStage={key:string;upstream:NonNullable<typeof upstreamCache>;pack:ReturnType<typeof generateSphericalPack>;baseDrainage:ReturnType<typeof prepareBaseDrainage>;preparedWater?:ReturnType<typeof deriveHydrology>['preparedWater'];preparedRouting?:ReturnType<typeof deriveHydrology>['preparedRouting']};
let packStageCache:PackStage|undefined;
export function derivePackStage(environment:ReturnType<typeof importGlobalTerrainSnapshot>,project:GlobalMapProject,upstream:NonNullable<typeof upstreamCache>):PackStage{
 const key=JSON.stringify([2,project.packSettings]);
 if(packStageCache?.upstream===upstream&&packStageCache.key===key)return packStageCache;
 packStageCache=undefined;
 const pack=generateSphericalPack(environment.grid,{...project.packSettings,oceanMask:environment.geography.ocean,coastSurface:packedCoast(environment.grid,environment.geography.ocean,(project.environmentTerrain??project.terrain).oceanSeed)});
 return packStageCache={key,upstream,pack,baseDrainage:prepareBaseDrainage(pack)};
}
export function deriveNaturalDisplay(project:GlobalMapProject,stage:PackStage,preparedWater:ReturnType<typeof deriveHydrology>['preparedWater']|undefined,preparedRouting:ReturnType<typeof deriveHydrology>['preparedRouting']|undefined,report:(p:GenerationProgress)=>void):NaturalMapDrawing|undefined{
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

export function clearGenerationCaches(){upstreamCache=undefined;packStageCache=undefined;coastCache=undefined;}
export function releaseRoutingCaches(){if(packStageCache){packStageCache.preparedRouting=undefined;packStageCache.preparedWater=undefined;}}
