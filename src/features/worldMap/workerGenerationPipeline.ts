import {derivePackVegetation} from './natural/vegetation/packVegetation.mjs';
import {derivePackSoil} from './natural/soil/soilProperties.mjs';
import {deriveClimateIndicators} from './natural/climate/environment-indicators.mjs';
import {deriveBedrock,samplePackBedrock} from './natural/geology/bedrock.mjs';
import {packedCoast,upstreamCache,packStageCache,setUpstreamCache,setPackStageCache,type PackStage} from './workerGenerationCache';
export {packedCoast,clearGenerationCaches,releaseRoutingCaches} from './workerGenerationCache';
export type {PackStage} from './workerGenerationCache';
import type {GenerationProgress} from './globalMapProgress';
import {generateSphericalPack} from './natural/grid/spherical-pack.mjs';
import {deriveHydrology,prepareBaseDrainage,prepareHydrologyTopology} from './natural/hydrology/pack-hydrology.mjs';
import {derivePackEcosystems} from './natural/ecosystem/pack-ecosystems.mjs';
import {projectNaturalGeography} from './natural/planet/natural-display.mjs';
import {generateSteadyClimate} from './natural/climate/steady-climate.mjs';
import {classifyMonthlyClimate,releaseMonthlyClimateCoefficients} from './natural/climate/monthly-climate.mjs';
import {createNaturalPlanet} from './natural/planet/natural-planet.mjs';
import {importGlobalTerrainSnapshot} from './natural/planet/snapshot.mjs';
import {type GlobalMapProject} from './globalMapProject';
import {type NaturalMapDrawing} from './globalMapGeometry';
import {analyzePlanetGeology,canReuseInitialGeology} from './natural/geology/emergent-islands.mjs';
export type InitialGeology=Pick<ReturnType<typeof createNaturalPlanet>,'tectonics'|'geologyLandHeights'>;
export function deriveUpstream(environment:ReturnType<typeof importGlobalTerrainSnapshot>,project:GlobalMapProject,report:(p:GenerationProgress)=>void,force:boolean,initialGeology?:InitialGeology,mark?:(phase:string,details?:Record<string,unknown>)=>void){
 const key=JSON.stringify([6,project.settings,project.environmentTerrain??project.terrain,project.islandGenesis]);
 if(!force&&upstreamCache?.key===key){mark?.('upstream-cache-hit');return upstreamCache;}
 setUpstreamCache(undefined);
 setPackStageCache(undefined);
 report({stage:'tectonics',fraction:.53});
 const reusable=initialGeology&&canReuseInitialGeology(environment.grid,project.islandGenesis,initialGeology.geologyLandHeights);
 const tectonics=reusable&&initialGeology?initialGeology.tectonics:analyzePlanetGeology(environment.grid,project.islandGenesis);
 const bedrock=deriveBedrock(environment.grid,tectonics);
 mark?.('geology',{reused:!!reusable});
 const climate=generateSteadyClimate(environment.grid,environment.geography.ocean,{integrateLandWater:true,deferClassification:true,onProgress:p=>{if(p.stage==='month-complete')report({stage:'climate',fraction:.62+.23*p.month/12});}});
 mark?.('monthly-climate');
 climate.koppen=classifyMonthlyClimate(climate.months,environment.geography.ocean,environment.grid);
 const indicators=deriveClimateIndicators(climate.months,environment.geography.ocean,climate.context.latitude);
 releaseMonthlyClimateCoefficients(climate);
 mark?.('climate-classification');
 return setUpstreamCache({key,tectonics,climate:Object.assign(climate,{indicators}),bedrock})!;
}
// One downstream entry, tied to the exact upstream model and physical pack.
export function derivePackStage(environment:ReturnType<typeof importGlobalTerrainSnapshot>,project:GlobalMapProject,upstream:NonNullable<typeof upstreamCache>):PackStage{
 const key=JSON.stringify([2,project.packSettings]);
 if(packStageCache?.upstream===upstream&&packStageCache.key===key)return packStageCache;
 setPackStageCache(undefined);
 const pack=generateSphericalPack(environment.grid,{...project.packSettings,oceanMask:environment.geography.ocean,coastSurface:packedCoast(environment.grid,environment.geography.ocean,(project.environmentTerrain??project.terrain).oceanSeed)});
 const bedrock=samplePackBedrock(pack,upstream.bedrock),baseDrainage=prepareBaseDrainage(pack);
 const soil=derivePackSoil(pack,bedrock,upstream.climate,baseDrainage.routing);
 return setPackStageCache({key,upstream,pack,bedrock,soil,baseDrainage})!;
}
export function deriveNaturalDisplay(project:GlobalMapProject,stage:PackStage,preparedWater:ReturnType<typeof deriveHydrology>['preparedWater']|undefined,preparedRouting:ReturnType<typeof deriveHydrology>['preparedRouting']|undefined,report:(p:GenerationProgress)=>void):NaturalMapDrawing|undefined{
 if(!project.naturalGeography)return;
 const {pack,baseDrainage,upstream}=stage;
 const base=project.environmentGeography??project.naturalGeography;
 const routingOptions={repairProjection:!project.naturalGeography.rivers.some(r=>r.lock&&r.lock!=='none')};
 const topology=prepareHydrologyTopology(pack,base,{...routingOptions,baseDrainage});
 const hydro=deriveHydrology(pack,upstream.climate,base,{...routingOptions,topology,preparedWater,preparedRouting,soil:stage.soil,bedrock:stage.bedrock});
 report({stage:'ecosystems',fraction:.95});
 const vegetation=derivePackVegetation(pack,hydro,stage.soil);
 const ecosystems=derivePackEcosystems(pack,hydro,vegetation,stage.soil);
 const fields=['pet','aet','runoff','soil','rootLiquid','deepLiquid','rootFrozen','deepFrozen','groundwater','snow','permanentIce','infiltration','recharge','baseflow','deepDrainage','snowmelt'] as const;
 const water=Object.fromEntries(fields.map(k=>[k,Array.from({length:12},(_,m)=>Float32Array.from(hydro.water,w=>w[k]?.[m]??0))]));
 return {...projectNaturalGeography(pack,base,hydro,ecosystems),physical:{bedrock:stage.bedrock,soil:stage.soil,water,riverFlow:hydro.flows.map(a=>Float32Array.from(a))}} as NaturalMapDrawing;
}

