import type {StoredEnvironment} from './workerEnvironmentTypes';
export function compact(result:StoredEnvironment){
 const {climate,natural,tectonics}=result;
 const climateData={...climate,rings:[]};
 const {domains,boundaries,features,drawing,plateCount,version}=tectonics;
 return {coupling:result.coupling,water:result.water,climate:climateData,tectonics:{domains:{owners:domains.owners,plates:domains.plates},boundaries:boundaries.map(({type,mode,start,end,normal,smoothedNormal,center,plates,subductingPlate,overridingPlate,activity,segmentId})=>({type,mode,start,end,normal,smoothedNormal,center,plates,subductingPlate,overridingPlate,activity,segmentId})),features:features&&{displaySegmentIds:features.displaySegmentIds,volcanoes:features.volcanoes.map(({cell})=>({cell})),islandChains:features.islandChains.map(({cells})=>({cells})),orogenProvinces:{activeCells:features.orogenProvinces.activeCells,historicalCells:features.orogenProvinces.historicalCells}},drawing,plateCount,version},natural:natural&&{...natural,pack:{...natural.pack,rings:[]},ecosystems:{...natural.ecosystems,landRegions:undefined,seaRegions:undefined,floorRegions:undefined}}};
}
