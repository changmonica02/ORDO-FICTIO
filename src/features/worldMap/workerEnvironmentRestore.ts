import {environmentHash} from './environmentAttachment.mjs';
import {categoricalRegions} from './core/categoricalRegions.mjs';
import {toLonLat,generateSphericalPack} from './natural/grid/spherical-pack.mjs';
import {unwrapRing} from './globalMapGeometry';
import type {GlobalMapProject} from './globalMapProject';
import type {importGlobalTerrainSnapshot} from './natural/planet/snapshot.mjs';
import type {StoredEnvironment} from './workerEnvironmentTypes';
import {validateEnvironmentResult} from './workerEnvironmentValidation';
import {packedCoast} from './workerGenerationCache';
const geographyKey=(g:GlobalMapProject['naturalGeography'])=>g?{rivers:g.rivers.map(({id,geometry,parentId,sourceLakeId,mouthLakeId})=>({id,geometry,parentId,sourceLakeId,mouthLakeId})),lakes:g.lakes.map(({name,notes,...l})=>l)}:null;
export const environmentSource=async(p:GlobalMapProject)=>environmentHash(new TextEncoder().encode(JSON.stringify([p.climateSolver==='steady-picard'?3:p.climateVersion===3?2:1,p.settings,p.islandGenesis,p.environmentTerrain??p.terrain,p.packSettings,geographyKey(p.environmentGeography??p.naturalGeography)])));
export function restoreGeometry(result:StoredEnvironment,environment:ReturnType<typeof importGlobalTerrainSnapshot>,project:GlobalMapProject){
 const {natural}=result;
 validateEnvironmentResult(result,environment.grid.points.length);
 if(natural){
  const pack=generateSphericalPack(environment.grid,{...project.packSettings,oceanMask:environment.geography.ocean,coastSurface:packedCoast(environment.grid,environment.geography.ocean,(project.environmentTerrain??project.terrain).oceanSeed)});
  const e=natural.ecosystems;
  if(!natural.physical)throw Error('Obsolete physical environment');
  if(natural.pack.cells!==pack.points.length||natural.pack.gridParents.length!==pack.points.length||!natural.pack.gridParents.every((v,i)=>v===pack.gridRefs[i])||!Array.isArray(e.habitatCatalog)||!e.habitatCatalog.length||!e.habitatCatalog.every(c=>Array.isArray(c)&&typeof c[3]==='string')||![e.landSurface,e.seaSurface,e.seaFloor].every(a=>a instanceof Uint8Array&&a.length===pack.points.length&&a.every(v=>v<e.habitatCatalog.length))||!Array.isArray(natural.rivers)||!Array.isArray(natural.lakes))throw Error('Invalid environment pack');
  const colors=e.habitatCatalog.map(c=>c[3]);
  natural.pack.rings=pack.rings.map((r,i)=>unwrapRing(r.map(toLonLat),pack.points[i][2]>0?90:-90));
  e.landRegions=categoricalRegions(pack,e.landSurface,colors);e.seaRegions=categoricalRegions(pack,e.seaSurface,colors);e.floorRegions=categoricalRegions(pack,e.seaFloor,colors);
 }
 return result;
}
