import {THERMAL_RESPONSE,latitudeTemperatureBaseline} from './thermalResponse.mjs';
import {dailyInsolation} from './insolation.mjs';
import {prepareSeaSurfaceTemperatureTransport} from '../ocean/oceanHeat.mjs';
import {dot,clamp} from '../../core/grid/sphericalField.mjs';
import {generateSurfaceOcean,coastalOceanContext} from '../ocean/surfaceOcean.mjs';
import {summarizeAtmosphere} from '../atmosphere/surfaceAtmosphere.mjs';
import {MONTH_DAYS as DAYS} from './environment-indicators.mjs';
import {climateContext} from './climateContext.mjs';
import {seaEquilibrium,monthlyAtmosphere} from './monthlyAtmosphere.mjs';
import {summarizeTemperature} from './climateDiagnostics.mjs';
export function parameterizedSeaTemperature(grid,context,coast,month){
 return Float64Array.from(context.latitude,(lat,i)=>{
  const seasonal=.35*dailyInsolation(lat,month)+.65*dailyInsolation(lat,(month+11)%12)-context.insolationMean[i];
  let anomaly=0;
  const j=coast.nearest[i];
  if(context.oceanMask[i]&&j>=0){
   const orientation=dot(coast.normals[j],context.bases[j].east),a=Math.abs(lat);
   const west=Math.max(0,-orientation)*Math.exp(-coast.distance[i]/350),east=Math.max(0,orientation)*Math.exp(-coast.distance[i]/900);
   anomaly=(4.5*west-4*east)*Math.exp(-(((a-30)/14)**2))-(3.5*west-3.5*east)*Math.exp(-(((a-56)/10)**2));
  }
  return clamp(latitudeTemperatureBaseline(lat,true)+THERMAL_RESPONSE.oceanGain*seasonal+anomaly,-1.8,33);
 });
}
export function prepareParameterizedOceanClimate(grid,context){
 const coast=coastalOceanContext(grid,context.oceanMask);
 const ocean=generateSurfaceOcean(grid,{oceanMask:context.oceanMask,coastalContext:coast});
 const equilibriumMonths=Array.from({length:12},(_,m)=>Float64Array.from(seaEquilibrium(context,m),v=>clamp(v,-1.8,33)));
 // Use the existing conservative ocean heat solver with monthly equilibrium forcing.
 let seaMonths=[],oceanHeatDiagnostics=[],state=equilibriumMonths[11],oceanHeatResidual=Infinity,oceanHeatCycles=0;
 const solvers=new Map([...new Set(DAYS)].map(days=>[days,prepareSeaSurfaceTemperatureTransport(grid,ocean,{days,relaxationDays:70,diffusivity:150})]));
 for(let year=0;year<4;year++){
  const cycleStart=state;seaMonths=[];oceanHeatDiagnostics=[];
  for(let m=0;m<12;m++){
   const transported=solvers.get(DAYS[m])(equilibriumMonths[m],state);
   state=Float32Array.from(transported,(v,i)=>context.oceanMask[i]?clamp(v,-1.8,33):v);
   let area=0,clipHeat=0;for(let i=0;i<state.length;i++)if(context.oceanMask[i]){if(!Number.isFinite(state[i]))throw Error('Invalid SST at '+i);area+=grid.areas[i];clipHeat+=(state[i]-transported[i])*grid.areas[i];}
   seaMonths.push(state);oceanHeatDiagnostics.push({...transported.diagnostics,clipHeatPerArea:clipHeat/Math.max(1,area)});
  }
  let area=0,residual=0;for(let i=0;i<state.length;i++)if(context.oceanMask[i]){area+=grid.areas[i];residual+=Math.abs(state[i]-cycleStart[i])*grid.areas[i];}
  oceanHeatResidual=residual/Math.max(1,area);oceanHeatCycles=year+1;
  if(year>=1&&oceanHeatResidual<.05)break;
 }
 return {ocean,equilibriumMonths,seaMonths,oceanHeatDiagnostics,oceanHeatResidual,oceanHeatCycles,oceanHeatConverged:oceanHeatResidual<.05};
}
// Independent monthly thermal fields, with a bounded marine exposure pass.
export function prepareParameterizedThermalClimate(grid,oceanMask){
 const context=climateContext(grid,oceanMask);
 const {ocean,equilibriumMonths,seaMonths,oceanHeatDiagnostics,oceanHeatResidual,oceanHeatCycles,oceanHeatConverged}=prepareParameterizedOceanClimate(grid,context);
 const airMonths=seaMonths.map((sst,m)=>{
  const atmosphere=monthlyAtmosphere(grid,context,sst,m,null,{parameterized:true});
  return {temperature:atmosphere.temperature,thermalForcing:atmosphere.thermalForcing,winds:atmosphere.winds,unblockedWinds:atmosphere.unblockedWinds,diagnostics:summarizeAtmosphere(grid,atmosphere),thermalDiagnostics:summarizeTemperature(grid,context,atmosphere,sst)};
 });
 return {grid,oceanMask,context,ocean,equilibriumMonths,seaMonths,airMonths,oceanHeatDiagnostics,oceanHeatResidual,oceanHeatCycles,oceanHeatConverged,airClosure:null,airCycles:0};
}
