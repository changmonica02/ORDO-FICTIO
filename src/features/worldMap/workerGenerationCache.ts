import type {derivePackSoil} from './natural/soil/soilProperties.mjs';
import type {deriveBedrock,samplePackBedrock} from './natural/geology/bedrock.mjs';
import {createPackedCoast,generateSphericalPack} from './natural/grid/spherical-pack.mjs';
import type {importGlobalTerrainSnapshot} from './natural/planet/snapshot.mjs';
import type {analyzePlanetGeology} from './natural/geology/emergent-islands.mjs';
import type {generateSteadyClimate} from './natural/climate/steady-climate.mjs';
import type {projectClimate} from './natural/climate/climate-display.mjs';
import type {prepareBaseDrainage,deriveHydrology} from './natural/hydrology/pack-hydrology.mjs';
// Shoreline detail follows the saved physical reference, not editable seed provenance.
let coastCache:{seed:number;mask:Uint8Array;grid:ReturnType<typeof importGlobalTerrainSnapshot>['grid'];surface:ReturnType<typeof createPackedCoast>}|undefined;
export function packedCoast(grid:ReturnType<typeof importGlobalTerrainSnapshot>['grid'],mask:Uint8Array,seed:number){
 if(coastCache?.grid!==grid||coastCache.seed!==seed||coastCache.mask.length!==mask.length||coastCache.mask.some((value,i)=>value!==mask[i]))coastCache={seed,mask:mask.slice(),grid,surface:createPackedCoast(grid,mask,seed)};
 return coastCache.surface;
}
export let upstreamCache:{key:string;tectonics:ReturnType<typeof analyzePlanetGeology>;climate:ReturnType<typeof generateSteadyClimate>;bedrock:ReturnType<typeof deriveBedrock>;projection?:ReturnType<typeof projectClimate>}|undefined;
export type PackStage={key:string;upstream:NonNullable<typeof upstreamCache>;pack:ReturnType<typeof generateSphericalPack>;bedrock:ReturnType<typeof samplePackBedrock>;soil:ReturnType<typeof derivePackSoil>;baseDrainage:ReturnType<typeof prepareBaseDrainage>;preparedWater?:ReturnType<typeof deriveHydrology>['preparedWater'];preparedRouting?:ReturnType<typeof deriveHydrology>['preparedRouting']};
export let packStageCache:PackStage|undefined;
export function clearGenerationCaches(){upstreamCache=undefined;packStageCache=undefined;coastCache=undefined;}
export function releaseRoutingCaches(){if(packStageCache){packStageCache.preparedRouting=undefined;packStageCache.preparedWater=undefined;}}

export function setUpstreamCache(value:typeof upstreamCache){upstreamCache=value;return value;}
export function setPackStageCache(value:PackStage|undefined){packStageCache=value;return value;}
