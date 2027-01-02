export {SNOW_PDD_PARAMETERS,expectedPositiveTemperature} from '../cryosphere/positiveDegreeDays.mjs';
import {CLIMATE_PARAMETERS} from './climateParameters.mjs';
export {CLIMATE_PARAMETERS} from './climateParameters.mjs';
export {THERMAL_RESPONSE,continentalThermalGain,marineThermalInfluence,latitudeTemperatureBaseline,surfaceAirTemperature} from './thermalResponse.mjs';
import {dailyInsolation} from './insolation.mjs';
export {annualInsolation,dailyInsolation} from './insolation.mjs';
export {MOISTURE_PARAMETERS,saturationVapourPressurePa,COLUMN_THERMODYNAMICS,prepareColumnThermodynamics,prepareColumnFields,saturationSpecificHumidity,implicitColumnCondensation,moistureCapacityMm} from '../atmosphere/columnThermodynamics.mjs';
export {prepareOceanExchange,oceanEvaporationMmPerDay,oceanMoistureInput} from '../ocean/airSeaExchange.mjs';
export {RAIN_RESPONSE,moistureCondensation,regionalRainResponse} from './rainResponse.mjs';
// Gaussian daily temperature variability; analytical expected positive degree days.
/** @type {(progress: import('../../globalMapProgress').GenerationProgress)=>void} */
const ignoreProgress=()=>{};
export {transportSeaSurfaceTemperature as transportSST} from '../ocean/oceanHeat.mjs';
// Monthly climatological equilibrium, not a sequence of daily weather states.
import {regionalAtmosphere,summarizeAtmosphere} from '../atmosphere/surfaceAtmosphere.mjs';
import {miamiNpp,rising} from '../ecosystem/ecosystem-suitability.mjs';
import {vegetationWaterStress} from '../vegetation/waterStress.mjs';
import {thermalIndicators} from './environment-indicators.mjs';
import {MONTH_DAYS as DAYS} from './environment-indicators.mjs';
// Empirical effective thermal response, not measured material heat capacity.
export {climateContext} from './climateContext.mjs';
export {seaEquilibrium,advectReferenceTemperature,monthlyAtmosphere} from './monthlyAtmosphere.mjs';
// Effective moisture column: empirical scale height, not a resolved vertical profile.
import {seasonalThermalEquator} from './globalRainDrivers.mjs';
export {GLOBAL_RAIN_PARAMETERS,seasonalThermalEquator,STORM_TRACK_PARAMETERS,stormTrackField,globalRainDrivers} from './globalRainDrivers.mjs';
import {transportMoisture,createMoistureWorkspace} from './moistureTransport.mjs';
export {OROGRAPHIC_PARAMETERS,regionalOrographicVelocity,prepareMonthlyMoistureCoefficients,transportMoisture} from './moistureTransport.mjs';
import {classifyMonthlyClimate} from './climateDiagnostics.mjs';
export {summarizeTemperature,classifyMonthlyClimate} from './climateDiagnostics.mjs';
// Release generation-only coefficient buffers after climate derivation.
export function releaseMonthlyClimateCoefficients(model){
 if(model.context)delete model.context.moistureMix;
}
// Direct periodic SST approximation: seasonal lag plus coastal circulation
// anomaly. No annual spin-up or conservative heat transport is implied.
import {prepareParameterizedThermalClimate} from './oceanClimateCoupling.mjs';
export {parameterizedSeaTemperature,prepareParameterizedOceanClimate,prepareParameterizedThermalClimate} from './oceanClimateCoupling.mjs';
// Fixed monthly atmospheric sweeps; conservative edge exchange with a
// precomputed donor export bound. Land recycling is an empirical source,
// not a coupled soil-water calculation.
export {parameterizedMoisture} from './parameterizedMoisture.mjs';
// Monthly land-water balance is solved only after all precipitation fields
// exist. Empirical atmospheric recycling is reported separately from AET.
export {attachMonthlyLandWater} from './monthlyLandWater.mjs';
// Compatibility entry point: all callers now use the single-pass model.
export const generateMonthlyClimate=generateParameterizedClimate;
// Candidate pipeline preserves monthly field names for downstream hydrology.
export function generateParameterizedClimate(grid,{onProgress=ignoreProgress,oceanMask=grid.heights.map(h=>h<0?1:0),deferClassification=false,diagnose=false,transportMethod='explicit',maxClimateCycles=6,moistureSweeps=80,hydrologyStride=1}={}){
 if(!Number.isInteger(maxClimateCycles)||maxClimateCycles<2||maxClimateCycles>20)throw Error('Invalid climate cycle budget');
 onProgress({stage:'ocean',fraction:.56});
 const thermalState=prepareParameterizedThermalClimate(grid,oceanMask);
 const {context,ocean,equilibriumMonths,seaMonths,airMonths}=thermalState;
 // Carry atmospheric and terrestrial reservoirs across month and year boundaries.
 // One preparatory annual cycle reduces initialization transients; report residual
 // rather than claiming a periodic equilibrium.
 const cycleDiagnostics=[];
 if(!Number.isInteger(moistureSweeps)||moistureSweeps<3||moistureSweeps>360)throw Error('Invalid climate moisture sweep budget');
 const sweeps=moistureSweeps,workspace=createMoistureWorkspace(grid.points.length);
 let state=null,completedMonths=[],annualStorageResidual=null,vegetation=null;
 let annualSnowDiagnostics=null,annualResidualDetails=null,iceDiagnostics=null;
 let converged=false,nonSnowConverged=false,cycles=0,vegetationResidual=null,thermalFeedback=null,thermalResidual=null;
 let climateConverged=false,snowConverged=false,snowInitialization=null,atmosphereLandConverged=false;
 let snowBoundarySigned=0,snowBoundaryAbsolute=0,snowNaturalResidual=null;
 const snowInitializationHistory=[];
 for(let cycle=0;cycle<maxClimateCycles;cycle++){
  cycles=cycle+1;
  // Keep physical snow storage continuous across annual boundaries.
  // The analytic periodic target is diagnostic only, not a water source or sink.
  const uncorrectedStart=state;
  if(state&&snowInitialization){
   let signed=0,absolute=0,total=0;
   for(let i=0;i<state.snow.length;i++){const a=grid.areas[i],delta=snowInitialization[i]-state.snow[i];signed+=delta*a;absolute+=Math.abs(delta)*a;total+=a;}
   snowInitializationHistory.push({cycle:cycle+1,targetSignedGlobalMm:signed/total,targetAbsoluteGlobalMm:absolute/total,signedGlobalMm:0,absoluteGlobalMm:0});
  }
  const start=state;
  completedMonths=airMonths.map((a,m)=>{
   onProgress({stage:'climate',fraction:.62+(cycle*12+m)/(maxClimateCycles*12)*.23});
   const sst=seaMonths[m],temperature=Float32Array.from(a.temperature,(v,i)=>v+(thermalFeedback?.[m][i]??0));
   if(!temperature.every(v=>Number.isFinite(v)&&Math.abs(v*10)<=32767))throw Error('Invalid coupled temperature');
   const atmosphere=thermalFeedback?regionalAtmosphere(grid,context,Float64Array.from(a.thermalForcing,(v,i)=>v+thermalFeedback[m][i]),m,seasonalThermalEquator(grid,context,temperature,m)):null;
   const result=transportMoisture(grid,context,temperature,sst,atmosphere?.winds??a.winds,m,{sweeps,initial:state,workspace,vegetation,diagnose,transportMethod,hydrologyStride});
   const {state:next,...moisture}=result;state=next;
   return {...moisture,sst,sstAnomaly:Float32Array.from(sst,(v,i)=>v-equilibriumMonths[m][i]),temperature,diagnostics:{...moisture.diagnostics,atmosphere:atmosphere?summarizeAtmosphere(grid,atmosphere):a.diagnostics,temperature:a.thermalDiagnostics,oceanHeat:thermalState.oceanHeatDiagnostics[m],airHeatCycle:{method:'bounded-land-feedback',cycles:cycle}}};
  });
  // Convert only snow surviving every month of the simulated year, and
  // no more than the end-of-year seasonal stock. Preserve total water.
  let firnTransfer=0,periodicSnowError=0,positiveBalanceArea=0,iceGain=0,iceLoss=0;
  snowInitialization=new Float64Array(grid.points.length);
  const totalArea=grid.areas.reduce((a,v)=>a+v,0);
  for(let i=0;i<grid.points.length;i++)if(!oceanMask[i]){
   // Compose S -> max(S + D, B) from the actual substep forcing.
   // For D <= 0 the minimal periodic seasonal stock is B; for D > 0
   // annual excess is transferred to perennial ice, giving B-D.
   let d=0,minPrefix=0;
   for(const m of completedMonths){minPrefix=Math.min(minPrefix,d+m.landWater.snowForcingMinimum[i]);d+=m.landWater.snowForcing[i];}
   const periodic=Math.max(0,d-minPrefix-Math.max(0,d));
   snowInitialization[i]=periodic;
   if(d>0)positiveBalanceArea+=grid.areas[i];
   let persistent=state.snow[i];
   for(const m of completedMonths)persistent=Math.min(persistent,m.landWater.minimumSnow[i]);
   const transfer=Math.max(0,persistent);
   state.snow[i]-=transfer;state.permanentIce[i]+=transfer;firnTransfer+=transfer*grid.areas[i];
   periodicSnowError+=Math.abs(state.snow[i]-periodic)*grid.areas[i];
   const change=state.permanentIce[i]-(start?.permanentIce[i]??0);iceGain+=Math.max(0,change)*grid.areas[i];iceLoss+=Math.max(0,-change)*grid.areas[i];
  }
  // Synchronize the December snapshot with the conservative annual transfer.
  const december=completedMonths[11].landWater;
  for(let i=0;i<grid.points.length;i++){const moved=december.snow[i]-state.snow[i];december.snow[i]=state.snow[i];december.permanentIce[i]=state.permanentIce[i];december.snowChange[i]-=moved;december.permanentIceChange[i]+=moved;}
  annualSnowDiagnostics={periodicResidualMm:periodicSnowError/totalArea,positiveBalanceAreaFraction:positiveBalanceArea/totalArea};
  iceDiagnostics={firnTransferGlobalMm:firnTransfer/totalArea,gainGlobalMm:iceGain/totalArea,lossGlobalMm:iceLoss/totalArea,netGlobalMm:(iceGain-iceLoss)/totalArea};
  let iceStorageChange=null;
  if(start){const total=grid.areas.reduce((a,v)=>a+v,0);iceStorageChange=state.permanentIce.reduce((a,v,i)=>a+(v-start.permanentIce[i])*grid.areas[i],0)/total;}
  if(start){const total=grid.areas.reduce((a,v)=>a+v,0);annualStorageResidual=Object.fromEntries(['water','upper','cloud','surface','deepSoil','snow','ground','pending'].map(k=>[k,state[k].reduce((a,v,i)=>a+Math.abs(v-start[k][i])*grid.areas[i],0)/total]));}
  if(start){annualResidualDetails=Object.fromEntries(Object.keys(annualStorageResidual).map(k=>{let max=0,scale=0,relative=0;for(let i=0;i<grid.points.length;i++){const diff=Math.abs(state[k][i]-start[k][i]);max=Math.max(max,diff);scale+=Math.max(Math.abs(state[k][i]),Math.abs(start[k][i]))*grid.areas[i];relative=Math.max(relative,diff/Math.max(1,Math.abs(state[k][i]),Math.abs(start[k][i])));}return [k,{maxMm:max,relativeMean:annualStorageResidual[k]/Math.max(1,scale/totalArea),maxRelative:relative}];}));}
  const cover=new Float64Array(grid.points.length),tree=new Float64Array(cover.length);
  for(let i=0;i<cover.length;i++)if(!oceanMask[i]){
   const t=completedMonths.map(a=>a.temperature[i]),p=completedMonths.map(a=>a.precipitation[i]);
   const water=Object.fromEntries(['pet','evaporativeDemand','aet','soil'].map(k=>[k,completedMonths.map(a=>a.landWater[k][i])]));
   water.capacityMm=completedMonths[0].landWater.capacityMm[i];
   const thermal=thermalIndicators(t),stress=vegetationWaterStress(t,p,water),npp=miamiNpp(thermal.mean,p.reduce((a,b)=>a+b,0));
   const target=Math.min(rising(npp.temperatureLimited,10,850),rising(stress.growingSatisfaction,.01,.65),rising(thermal.hot,0,8));
   const wood=target*rising(thermal.degreeDays5,250,1200)*rising(stress.growingSatisfaction,.15,.8);
   if(!Number.isFinite(target)||!Number.isFinite(wood)||target<0||target>1||wood<0||wood>target+1e-9)throw Error('Invalid vegetation at '+i);
   cover[i]=vegetation?.cover? .5*vegetation.cover[i]+.5*target:target;tree[i]=vegetation?.tree? .5*vegetation.tree[i]+.5*wood:wood;
  }
  vegetationResidual=vegetation?cover.reduce((v,x,i)=>Math.max(v,Math.abs(x-vegetation.cover[i]),Math.abs(tree[i]-vegetation.tree[i])),0):null;
  vegetation={cover,tree};
  // Monthly latent heat and snow-albedo temperature anomaly proxy.
  // 1 mm/day evaporation corresponds to about 28.4 W/m² latent heat.
  let maxThermalChange=0;
  const nextThermal=completedMonths.map((a,m)=>Float32Array.from(a.temperature,(_,i)=>{
   if(oceanMask[i])return 0;
   const latent=28.4*a.landWater.aet[i]/DAYS[m];
   const snowCover=1-Math.exp(-(a.landWater.snow[i]+a.landWater.permanentIce[i])/20);
   const reflected=.52*snowCover*dailyInsolation(context.latitude[i],m)*.55;
   const target=-Math.min(5,(latent+reflected)/35);
   const old=thermalFeedback?.[m][i]??0,value=.5*old+.5*target;
   maxThermalChange=Math.max(maxThermalChange,Math.abs(value-old));return value;
  }));
  thermalFeedback=nextThermal;thermalResidual=maxThermalChange;
  nonSnowConverged=Boolean(annualStorageResidual&&vegetationResidual!==null&&vegetationResidual<.02&&thermalResidual<.1&&Object.entries(annualStorageResidual).every(([k,v])=>k==='snow'||(v<.1&&annualResidualDetails[k].relativeMean<.02)));
  atmosphereLandConverged=nonSnowConverged;
  climateConverged=atmosphereLandConverged&&thermalState.oceanHeatConverged;
  snowNaturalResidual=uncorrectedStart?state.snow.reduce((sum,v,i)=>sum+Math.abs(v-uncorrectedStart.snow[i])*grid.areas[i],0)/totalArea:null;
  snowConverged=Boolean(annualStorageResidual&&annualStorageResidual.snow<.1&&snowNaturalResidual!==null&&snowNaturalResidual<.1&&annualSnowDiagnostics.periodicResidualMm<.1);
  converged=climateConverged&&snowConverged;
  if(diagnose)cycleDiagnostics.push({cycle:cycle+1,annualStorageResidual,vegetationResidual,thermalResidual,firnTransfer,iceStorageChange,annualSnowDiagnostics,annualResidualDetails,iceDiagnostics,snowNaturalResidual,snowBoundarySigned,snowBoundaryAbsolute,atmosphereLandConverged});
  // Ocean heat is solved outside this loop; repeating atmospheric years cannot improve it.
  if(atmosphereLandConverged)break;
 }
 onProgress({stage:'climate',fraction:.87});
 return {cycleDiagnostics,version:3,parameters:{...CLIMATE_PARAMETERS,method:'coupled-seasonal',moistureSweeps:sweeps,hydrologyStride,spinupYears:cycles-1,maxClimateCycles,permanentIceEquilibriumNotRequired:true,converged,nonSnowConverged,climateConverged,atmosphereLandConverged,snowConverged,snowInitializationHistory,snowNaturalResidual,snowBoundarySigned,snowBoundaryAbsolute,oceanHeatCycles:thermalState.oceanHeatCycles,oceanHeatConverged:thermalState.oceanHeatConverged,vegetationResidual,thermalResidual,oceanHeatResidual:thermalState.oceanHeatResidual,annualStorageResidual,annualSnowDiagnostics,annualResidualDetails,iceDiagnostics,terminationReason:converged?'periodic-convergence':atmosphereLandConverged?(!thermalState.oceanHeatConverged?'atmosphere-land-convergence-ocean-residual':'climate-convergence-snow-residual'):'cycle-budget'},units:{temperature:'°C',sst:'°C',precipitation:'mm/month'},months:completedMonths,ocean,koppen:deferClassification?null:classifyMonthlyClimate(completedMonths,oceanMask,grid),context};
}
