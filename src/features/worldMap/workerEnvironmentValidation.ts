import {validateStoredWater,type StoredEnvironment} from './workerEnvironmentTypes';
export function validateEnvironmentResult(result:StoredEnvironment,n:number){
 const {climate,tectonics}=result;
 validateStoredWater(result.water,n);
 const ids=(a:unknown,length:number,max:number)=>a instanceof Uint8Array&&a.length===length&&a.every(v=>v<=max);
 const e=result.natural?.ecosystems;
 if(!ids(climate?.climateMajor,n,5)||!ids(climate?.climateDetail,n,13)||!e||!ids(e.ecosystemMajor,result.natural!.pack.cells,12)||!ids(e.ecosystemDetail,result.natural!.pack.cells,26)||e.scheme!=='Potential natural ecosystems'||!e.vegetation)throw Error('Obsolete natural environment result');
 const c=result.coupling;if(c&&(c.version!==1||!Number.isInteger(c.passes)||c.passes<0||c.passes>8||!Number.isFinite(c.evaporationMm)||c.evaporationMm<0||!Number.isFinite(c.wetFraction)||c.wetFraction<0||c.wetFraction>1||(c.changedWetCells!==undefined&&(!Number.isSafeInteger(c.changedWetCells)||c.changedWetCells<0))||typeof c.converged!=='boolean'))throw Error('Invalid lake coupling diagnostics');
 const validClimateMonth=(m:StoredEnvironment['climate']['months'][number])=>m&&[m.sst,m.sstAnomaly,m.temperature].every(a=>a instanceof Int16Array&&a.length===n)&&m.precipitation instanceof Uint16Array&&m.precipitation.length===n;
 if(climate?.version!==1||climate.months?.length!==12||!(climate.koppen instanceof Uint8Array)||climate.koppen.length!==n||climate.koppen.some(v=>v>=31)||!(climate.ocean instanceof Uint8Array)||climate.ocean.length!==n||climate.ocean.some(v=>v>1)||!climate.months.every(validClimateMonth)||!Array.isArray(climate.streams)||!Array.isArray(climate.arrows)||tectonics?.domains?.owners?.length!==n||!Array.isArray(tectonics.domains.plates)||!Array.isArray(tectonics.boundaries)||!Array.isArray(tectonics.drawing)||tectonics.domains.owners.some(i=>i<0||i>=tectonics.domains.plates.length))throw Error('Invalid environment result');
}
