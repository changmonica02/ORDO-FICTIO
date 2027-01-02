import {normalCdf,SNOW_PDD_PARAMETERS,expectedPositiveTemperature} from '../cryosphere/positiveDegreeDays.mjs';
export {SNOW_PDD_PARAMETERS,expectedPositiveTemperature};
import {CLIMATE_PARAMETERS} from './climateParameters.mjs';
export {CLIMATE_PARAMETERS};
import {THERMAL_RESPONSE,continentalThermalGain,marineThermalInfluence,latitudeTemperatureBaseline,surfaceAirTemperature} from './thermalResponse.mjs';
export {THERMAL_RESPONSE,continentalThermalGain,marineThermalInfluence,latitudeTemperatureBaseline,surfaceAirTemperature};
import {annualInsolation,dailyInsolation} from './insolation.mjs';
export {annualInsolation,dailyInsolation};
import {MOISTURE_PARAMETERS,saturationVapourPressurePa,COLUMN_THERMODYNAMICS,prepareColumnThermodynamics,prepareColumnFields,saturationSpecificHumidity,implicitColumnCondensation,moistureCapacityMm} from '../atmosphere/columnThermodynamics.mjs';
export {MOISTURE_PARAMETERS,saturationVapourPressurePa,COLUMN_THERMODYNAMICS,prepareColumnThermodynamics,prepareColumnFields,saturationSpecificHumidity,implicitColumnCondensation,moistureCapacityMm};
import {prepareOceanExchange,oceanEvaporationMmPerDay,oceanMoistureInput} from '../ocean/airSeaExchange.mjs';
export {prepareOceanExchange,oceanEvaporationMmPerDay,oceanMoistureInput};
import {RAIN_RESPONSE,moistureCondensation,regionalRainResponse} from './rainResponse.mjs';
export {RAIN_RESPONSE,moistureCondensation,regionalRainResponse};
// Gaussian daily temperature variability; analytical expected positive degree days.
import {prepareFFSL,applyFFSL} from '../transport/spherical-ffsl.mjs';
import {prepareDualGeometry} from '../transport/spherical-transport-geometry.mjs';
/** @type {(progress: import('../../globalMapProgress').GenerationProgress)=>void} */
const ignoreProgress=()=>{};
import {transportSeaSurfaceTemperature as transportSST,prepareSeaSurfaceTemperatureTransport} from '../ocean/oceanHeat.mjs';
export {transportSST};
// Monthly climatological equilibrium, not a sequence of daily weather states.
import {dot,clamp,km,sphericalField} from '../../core/grid/sphericalField.mjs';
import {parameterizedSurfaceOcean,coastalOceanContext,tangent,localBasis} from '../ocean/surfaceOcean.mjs';
import {regionalAtmosphere,prepareAtmosphericTerrain,summarizeAtmosphere,atmosphericDiagnostics} from '../atmosphere/surfaceAtmosphere.mjs';
import {classifyKoppen,KOPPEN_CODES} from './koppen-climate.mjs';
import {evaluatePotentialEcosystems} from '../ecosystem/ecosystemClassification.mjs';
import {landWaterStep,layeredLandWaterStep,releaseSlowLandWater,prepareLayeredLandWaterCoefficients} from '../hydrology/landWater.mjs';
import {netRadiationFraction,PET_PARAMETERS,referenceWindMps} from './evapotranspiration.mjs';
import {monthlyWaterBalance} from '../hydrology/monthlyWaterBalance.mjs';
import {snowfallFraction,SEASONAL_WATER_PARAMETERS} from '../cryosphere/seasonalSnow.mjs';
import {monthlySolarRadiation} from './solarRadiation.mjs';
import {MONTH_DAYS as DAYS} from './environment-indicators.mjs';
const YEAR_DAYS=DAYS.reduce((a,b)=>a+b,0);
// Empirical effective thermal response, not measured material heat capacity.
import {climateContext} from './climateContext.mjs';
export {climateContext};
import {seaEquilibrium,advectReferenceTemperature,monthlyAtmosphere,seaEquilibriumAt} from './monthlyAtmosphere.mjs';
export {seaEquilibrium,advectReferenceTemperature,monthlyAtmosphere};
// Effective moisture column: empirical scale height, not a resolved vertical profile.
import {GLOBAL_RAIN_PARAMETERS,seasonalThermalEquator,STORM_TRACK_PARAMETERS,stormTrackField,globalRainDrivers} from './globalRainDrivers.mjs';
export {GLOBAL_RAIN_PARAMETERS,seasonalThermalEquator,STORM_TRACK_PARAMETERS,stormTrackField,globalRainDrivers};
import {OROGRAPHIC_PARAMETERS,regionalOrographicVelocity,prepareMonthlyMoistureCoefficients,transportMoisture,prepareLandWaterTerrain,createMoistureWorkspace} from './moistureTransport.mjs';
export {OROGRAPHIC_PARAMETERS,regionalOrographicVelocity,prepareMonthlyMoistureCoefficients,transportMoisture};
export function summarizeTemperature(grid,context,atmosphere,sst){
 let min=Infinity,max=-Infinity,polarMin=null,highlandMin=null,seaMin=null,seaMax=null,area=0,sum=0,maxReferenceGradient=0,maxLapseError=0;
 for(let i=0;i<grid.points.length;i++){
  const t=atmosphere.temperature[i],ref=atmosphere.referenceTemperature[i],a=grid.areas[i];
  if(!Number.isFinite(t)||!Number.isFinite(ref)||!(a>0)||Math.abs(t*10)>32767)throw Error('Invalid temperature at cell '+i);
  min=Math.min(min,t);max=Math.max(max,t);area+=a;sum+=t*a;
  if(context.oceanMask[i]){
   if(!Number.isFinite(sst[i])||Math.abs(sst[i]*10)>32767)throw Error('Invalid SST at cell '+i);
   seaMin=seaMin===null?sst[i]:Math.min(seaMin,sst[i]);seaMax=seaMax===null?sst[i]:Math.max(seaMax,sst[i]);
  }else{
   if(Math.abs(context.latitude[i])>=66.56)polarMin=polarMin===null?t:Math.min(polarMin,t);
   if(grid.heights[i]>=30)highlandMin=highlandMin===null?t:Math.min(highlandMin,t);
   maxLapseError=Math.max(maxLapseError,Math.abs(t-surfaceAirTemperature(ref,grid.heights[i])));
  }
 }
 for(const {i,j,d} of context.edges)maxReferenceGradient=Math.max(maxReferenceGradient,100*Math.abs(atmosphere.referenceTemperature[i]-atmosphere.referenceTemperature[j])/Math.max(1,d));
 return {minC:min,maxC:max,areaMeanC:sum/area,polarLandMinC:polarMin,highlandMinC:highlandMin,seaMinC:seaMin,seaMaxC:seaMax,maxReferenceGradientCPer100Km:maxReferenceGradient,maxLapseErrorC:maxLapseError};
}
export function classifyMonthlyClimate(months,oceanMask,grid){
 const koppen=new Uint8Array(oceanMask.length);
 for(let i=0;i<koppen.length;i++)if(!oceanMask[i])koppen[i]=KOPPEN_CODES.indexOf(classifyKoppen(months.map(m=>m.temperature[i]),months.map(m=>m.precipitation[i]),{latitude:grid?Math.asin(clamp(grid.points[i][2],-1,1))*180/Math.PI:undefined}));
 return koppen;
}
// Release generation-only coefficient buffers after climate derivation.
export function releaseMonthlyClimateCoefficients(model){
 if(model.context)delete model.context.moistureMix;
}
// Direct periodic SST approximation: seasonal lag plus coastal circulation
// anomaly. No annual spin-up or conservative heat transport is implied.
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
 const ocean=parameterizedSurfaceOcean(grid,{oceanMask:context.oceanMask,coastalContext:coast});
 const equilibriumMonths=Array.from({length:12},(_,m)=>seaEquilibrium(context,m));
 // Use the existing conservative ocean heat solver with monthly equilibrium forcing.
 let seaMonths=[],oceanHeatDiagnostics=[],state=equilibriumMonths[11],oceanHeatResidual=Infinity,oceanHeatCycles=0;
 const solvers=new Map([...new Set(DAYS)].map(days=>[days,prepareSeaSurfaceTemperatureTransport(grid,ocean,{days,relaxationDays:35,diffusivity:150})]));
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
  return {temperature:atmosphere.temperature,thermalForcing:atmosphere.thermalForcing,winds:atmosphere.winds,diagnostics:summarizeAtmosphere(grid,atmosphere),thermalDiagnostics:summarizeTemperature(grid,context,atmosphere,sst)};
 });
 return {grid,oceanMask,context,ocean,equilibriumMonths,seaMonths,airMonths,oceanHeatDiagnostics,oceanHeatResidual,oceanHeatCycles,oceanHeatConverged,airClosure:null,airCycles:0};
}
// Fixed monthly atmospheric sweeps; conservative edge exchange with a
// precomputed donor export bound. Land recycling is an empirical source,
// not a coupled soil-water calculation.
export function parameterizedMoisture(grid,context,temperature,sst,winds,month,sweeps=80){
 const n=grid.points.length,area=grid.areas,dt=DAYS[month]/sweeps;
 const c=prepareMonthlyMoistureCoefficients(grid,context,temperature,winds,month,sweeps);
 // Preserve physical edge velocities; subdivide the transport interval instead of clipping donor flux.
 const from=context.edgeFrom,to=context.edgeTo,{substeps,h,maxRate}=c;
 if(!Number.isFinite(h)||h<=0||!Number.isSafeInteger(substeps)||substeps<1)throw Error('Invalid moisture transport timestep');
 const forward=new Float64Array(from.length),backward=new Float64Array(from.length);
 for(let k=0;k<from.length;k++){forward[k]=h*(Math.max(0,c.flux[k])+c.mix[k]);backward[k]=h*(Math.max(0,-c.flux[k])+c.mix[k]);}
 let water=Float64Array.from(c.capacity,v=>v*.5),next=new Float64Array(n);
 const rain=new Float64Array(n),humidity=new Float64Array(n);
 const initial=water.reduce((a,v,i)=>a+v*area[i],0),total=area.reduce((a,v)=>a+v,0);
 let oceanSource=0,recycled=0,condensed=0;
 for(let step=0;step<sweeps;step++){
  for(let i=0;i<n;i++){
   const rh=clamp(water[i]/Math.max(1e-9,c.capacity[i]),0,1);humidity[i]+=rh;
   const input=context.oceanMask[i]?oceanMoistureInput(sst[i],temperature[i],water[i],c.speed[i],dt):.15*rain[i]/Math.max(1,step);
   if(context.oceanMask[i])oceanSource+=input*area[i];else recycled+=input*area[i];
   const available=water[i]+input;
   const loss=moistureCondensation(available,c.capacity[i],c.fraction[i],dt);
   rain[i]+=loss;condensed+=loss*area[i];water[i]=available-loss;
  }
  for(let sub=0;sub<substeps;sub++){
   next.set(water);
   for(let k=0;k<from.length;k++){const i=from[k],j=to[k],q=forward[k]*water[i]-backward[k]*water[j];next[i]-=q/area[i];next[j]+=q/area[j];}
   [water,next]=[next,water];
  }
 }
 const storage=water.reduce((a,v,i)=>a+v*area[i],0);
 for(let i=0;i<n;i++)if(!Number.isFinite(rain[i])||rain[i]<0||!Number.isFinite(water[i])||water[i]<-1e-8)throw Error('Invalid parameterized moisture at '+i);
 return {precipitation:Float32Array.from(rain),relativeHumidity:Float32Array.from(humidity,v=>v/sweeps),windMps:Float32Array.from(c.speed),diagnostics:{method:'adaptive-conservative',sweeps,transportSubsteps:substeps,transportStepDays:h,maxTransportRatePerDay:maxRate,maxExportFraction:h*maxRate,meanDailyMm:condensed/total/DAYS[month],oceanEvaporationGlobalMm:oceanSource/total,landEvaporationGlobalMm:recycled/total,relativeBudgetError:Math.abs(storage-initial-oceanSource-recycled+condensed)/Math.max(1,oceanSource+recycled),waterColumnMm:storage/total}};
}
// Monthly land-water balance is solved only after all precipitation fields
// exist. Empirical atmospheric recycling is reported separately from AET.
export function attachMonthlyLandWater(grid,context,months,{waterSteps=80,useSolverPet=false,separateIce=false}={}){
 if(months.length!==12)throw Error('Land water requires twelve months');
 const n=grid.points.length,{landCapacity,slope}=context.landWaterTerrain??(context.landWaterTerrain=prepareLandWaterTerrain(grid,context));
 const keys=['pet','aet','runoff','soil','snow','storageChange','snowChange','snowfall','rainfall','snowmelt','groundwater','groundwaterChange','quickRunoff','overflowRunoff','infiltration','recharge','baseflow','rootSoil','deepSoil','capillaryReturn','deepReturn','evaporativeDemand','permanentIce','permanentIceChange','minimumSnow','iceMelt'];
 const result=months.map(m=>({...m,landWater:{...Object.fromEntries(keys.map(k=>[k,new Float64Array(n)])),capacityMm:landCapacity},aet:new Float32Array(n)}));
 for(let i=0;i<n;i++)if(!context.oceanMask[i]){
  const w=monthlyWaterBalance(months.map(m=>m.temperature[i]),months.map(m=>m.precipitation[i]),context.latitude[i],{capacityMm:landCapacity[i],effectiveSlope:slope[i],elevationM:Math.max(0,grid.heights[i]*100),relativeHumidity:months.map(m=>m.relativeHumidity[i]),windMps:months.map(m=>m.windMps[i]),waterSteps,separateIce,...(useSolverPet?{petOverride:months.map(m=>m.pet[i])}:{})});
  for(let m=0;m<12;m++){for(const k of keys)result[m].landWater[k][i]=(k==='evaporativeDemand'?w.pet:w[k])[m];result[m].aet[i]=w.aet[m];}
 }
 for(let m=0;m<12;m++){
  let balance=0,recyclingMismatch=0,total=0,maxCellError=0,iceChange=0,iceStock=0;
  for(let i=0;i<n;i++)if(!context.oceanMask[i]){const w=result[m].landWater,a=grid.areas[i],error=months[m].precipitation[i]-w.aet[i]-w.runoff[i]-w.storageChange[i]-w.snowChange[i]-w.groundwaterChange[i]-w.permanentIceChange[i];if(!Number.isFinite(error)||Math.abs(error)>1e-6)throw Error('Invalid land water closure at '+i);iceChange+=a*w.permanentIceChange[i];iceStock+=a*w.permanentIce[i];balance+=a*error;maxCellError=Math.max(maxCellError,Math.abs(error));recyclingMismatch+=a*(w.aet[i]-(months[m].landEvaporation?.[i]??0));total+=a;}
  result[m].diagnostics={...result[m].diagnostics,permanentIceMeanMm:iceStock/Math.max(1,total),permanentIceChangeMeanMm:iceChange/Math.max(1,total),landWaterBudgetMeanMm:balance/Math.max(1,total),landWaterMaxCellErrorMm:maxCellError,landAtmosphereEvaporationMismatchMm:recyclingMismatch/Math.max(1,total)};
 }
 return result;
}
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
   const growth=evaluatePotentialEcosystems(t,p,water).vegetation;
   const target=growth.cover,wood=growth.fractions.tree;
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
