import type {generateSteadyClimate} from './natural/climate/steady-climate.mjs';
import type {projectClimate} from './natural/climate/climate-display.mjs';
import type {analyzePlanetGeology} from './natural/geology/emergent-islands.mjs';
import type {NaturalMapDrawing} from './globalMapGeometry';
const WATER_FIELDS=['pet','aet','runoff','baseflow','soil','snow','groundwater'] as const;
export type StoredWater={version:1;capacityMm:Float32Array;months:(Record<typeof WATER_FIELDS[number],Float32Array>&{evaporativeDemand?:Float32Array;permanentIce?:Float32Array})[]};
export function compactWater(model:ReturnType<typeof generateSteadyClimate>):StoredWater{
 const months=model.months;
 const copy=(a:ArrayLike<number>)=>{const v=Float32Array.from(a);if(!v.every(x=>Number.isFinite(x)&&x>=0))throw Error('Invalid land water field');return v;};
 return {version:1,capacityMm:copy(months[0].landWater.capacityMm),months:months.map(m=>({...Object.fromEntries(WATER_FIELDS.map(k=>[k,copy(m.landWater[k])])),evaporativeDemand:copy(m.landWater.evaporativeDemand??m.landWater.pet),permanentIce:copy(m.landWater.permanentIce)}) as StoredWater['months'][number])};
}
export function validateStoredWater(w:StoredWater|undefined,n:number){
 if(w===undefined)return; // Legacy attachments retain their original projected results.
 const valid=(a:unknown)=>a instanceof Float32Array&&a.length===n&&a.every(x=>Number.isFinite(x)&&x>=0);
 if(w?.version!==1||!valid(w.capacityMm)||!Array.isArray(w.months)||w.months.length!==12||!w.months.every(m=>m&&WATER_FIELDS.every(k=>valid(m[k]))&&(m.evaporativeDemand===undefined||valid(m.evaporativeDemand))&&(m.permanentIce===undefined||valid(m.permanentIce))))throw Error('Invalid stored water');
}
export type CouplingDiagnostics={version:1;passes:number;evaporationMm:number;wetFraction:number;changedWetCells?:number;converged:boolean};
export type StoredEnvironment={coupling?:CouplingDiagnostics;water?:StoredWater;climate:ReturnType<typeof projectClimate>;natural?:NaturalMapDrawing;tectonics:ReturnType<typeof analyzePlanetGeology>};
