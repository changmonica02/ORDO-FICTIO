import {SNOW_PDD_PARAMETERS} from '../cryosphere/positiveDegreeDays.mjs';
import {CLIMATE_PARAMETERS} from './climateParameters.mjs';
import {MOISTURE_PARAMETERS,COLUMN_THERMODYNAMICS,prepareColumnFields} from '../atmosphere/columnThermodynamics.mjs';
import {prepareOceanExchange} from '../ocean/airSeaExchange.mjs';
import {RAIN_RESPONSE} from './rainResponse.mjs';
import {prepareFFSL,applyFFSL} from '../transport/spherical-ffsl.mjs';
import {prepareDualGeometry} from '../transport/spherical-transport-geometry.mjs';
import {clamp} from '../../core/grid/sphericalField.mjs';
import {atmosphericDiagnostics} from '../atmosphere/surfaceAtmosphere.mjs';
import {layeredLandWaterStep,releaseSlowLandWater,prepareLayeredLandWaterCoefficients} from '../hydrology/landWater.mjs';
import {netRadiationFraction,PET_PARAMETERS} from './evapotranspiration.mjs';
import {MONTH_DAYS as DAYS} from './environment-indicators.mjs';
const YEAR_DAYS=DAYS.reduce((a,b)=>a+b,0);
import {prepareLandWaterTerrain,OROGRAPHIC_PARAMETERS,regionalOrographicVelocity,prepareMonthlyMoistureCoefficients} from './moistureCoefficients.mjs';
export {prepareLandWaterTerrain,OROGRAPHIC_PARAMETERS,regionalOrographicVelocity,prepareMonthlyMoistureCoefficients};
export function createMoistureWorkspace(n){return {averages:new Float64Array(n),humiditySum:new Float64Array(n),next:new Float64Array(n),upperNext:new Float64Array(n),cloudNext:new Float64Array(n),moistureConvergence:new Float64Array(n),regionalConvergence:new Float64Array(n),convergenceSum:new Float64Array(n)};}
export function transportMoisture(grid,context,temperature,sst,winds,month,{sweeps=Math.ceil(DAYS[month]/CLIMATE_PARAMETERS.transportStepDays),initial=null,coefficients=null,workspace=null,vegetation=null,diagnose=false,transportMethod='explicit',hydrologyStride=1}={}){
 const n=grid.points.length,area=grid.areas,dt=DAYS[month]/sweeps,p=MOISTURE_PARAMETERS;
 if(!Number.isInteger(sweeps)||sweeps<3)throw Error('Invalid moisture sweeps');
 if(!Number.isInteger(hydrologyStride)||hydrologyStride<1||hydrologyStride>16)throw Error('Invalid hydrology stride');
 const edges=context.edges,{columns:preparedColumns,dynamics:preparedDynamics,upperWinds,flux,mix,aloftMix=mix,aloftFlux=flux,rainRates,upstream,aloftUpstream=upstream,substeps,h,maxRate,fraction,capacity,speed,snowFraction,meltPotential,petRadiation,petWind,petDenominator}=coefficients??prepareMonthlyMoistureCoefficients(grid,context,temperature,winds,month,sweeps);
 if(!Number.isFinite(h)||h<=0||!Number.isSafeInteger(substeps)||substeps<1||!Number.isFinite(maxRate)||maxRate<0||h*maxRate>p.maxExportFraction+1e-9)throw Error('Invalid coupled moisture transport timestep');
 const edgeFrom=context.edgeFrom??(context.edgeFrom=Uint32Array.from(edges,e=>e.i)),edgeTo=context.edgeTo??(context.edgeTo=Uint32Array.from(edges,e=>e.j)),edgeCount=edgeFrom.length;
 const scratch=workspace??createMoistureWorkspace(n);
 const invArea=context.moistureInvArea??(context.moistureInvArea=Float64Array.from(area,a=>1/a));
 const invDt=1/dt;
 const edgeStepFlux=Float64Array.from(flux,v=>h*v),edgeStepMix=Float64Array.from(mix,v=>h*v);
 const edgeStepAloftFlux=Float64Array.from(aloftFlux,v=>h*v),edgeStepAloftMix=Float64Array.from(aloftMix,v=>h*v);
 let ffsl=null,ffslAccepted=0,ffslFallback=0,ffslReason=null,ffslLongAccepted=0,ffslLongRejected=0;
 let ffslAttempts=0,ffslConsecutiveFailures=0,ffslDisabled=false,ffslDiffusionSteps=0,ffslApplyCalls=0,ffslPrepareMs=0;
 const diffusionRates=transportMethod==='ffsl'?new Float64Array(n):null;
 if(transportMethod==='ffsl')for(let k=0;k<edgeCount;k++){const rate=Math.max(mix[k],aloftMix[k]);diffusionRates[edgeFrom[k]]+=rate*invArea[edgeFrom[k]];diffusionRates[edgeTo[k]]+=rate*invArea[edgeTo[k]];}
 const diffusionSubsteps=Math.max(1,Math.ceil(dt*(diffusionRates?.reduce((a,b)=>Math.max(a,b),0)??0)/p.maxExportFraction));
 const diffusionH=dt/diffusionSubsteps;
 const diffusionMix=transportMethod==='ffsl'?Float64Array.from(mix,v=>diffusionH*v):null,diffusionAloftMix=transportMethod==='ffsl'?Float64Array.from(aloftMix,v=>diffusionH*v):null;
 if(transportMethod==='ffsl'){
  const prepareStart=performance.now();
  const geometry=context.ffslGeometry??(context.ffslGeometry=prepareDualGeometry(grid));
  const make=field=>prepareFFSL(grid,(i,j)=>field[i].map((v,k)=>(v+field[j][k])*.5),dt,{geometry});
  if(upperWinds){const lower=make(winds);if(lower.fallback)ffslReason=lower.fallback;else{const upper=make(upperWinds);ffslReason=upper.fallback??null;if(!ffslReason)ffsl={lower,upper};}}
  else ffslReason='missing-upper-winds';
  ffslPrepareMs=performance.now()-prepareStart;
  ffslDisabled=!ffsl;
 }else if(transportMethod!=='explicit')throw Error('Unknown moisture transport method');
 let water=initial?.water?Float64Array.from(initial.water):new Float64Array(n),next=scratch.next;
 scratch.averages.fill(0);scratch.humiditySum.fill(0);
 let upper=initial?.upper?Float64Array.from(initial.upper):new Float64Array(n),upperNext=scratch.upperNext??new Float64Array(n);
 let cloud=initial?.cloud?Float64Array.from(initial.cloud):new Float64Array(n),cloudNext=scratch.cloudNext??new Float64Array(n);
 const surface=Float64Array.from(initial?.surface??Float64Array.from(context.oceanMask,w=>w?0:75));
 const snow=(initial?.snow?Float64Array.from(initial.snow):new Float64Array(n)),ground=(initial?.ground?Float64Array.from(initial.ground):new Float64Array(n));
 const deepSoil=(initial?.deepSoil?Float64Array.from(initial.deepSoil):new Float64Array(n));
 const permanentIce=Float64Array.from(initial?.permanentIce??new Float64Array(n));
 const pending=(initial?.pending?Float64Array.from(initial.pending):new Float64Array(n));
 const {landCapacity,slope}=context.landWaterTerrain??(context.landWaterTerrain=prepareLandWaterTerrain(grid,context));
 const humiditySum=scratch.humiditySum,aetSum=new Float64Array(n);
 if(!initial)for(let i=0;i<n;i++)surface[i]=landCapacity[i]/2;
 const initialSurface=surface.reduce((s,v,i)=>s+(v+deepSoil[i]+snow[i]+permanentIce[i]+ground[i]+pending[i])*area[i],0);
 let oceanSource=0,landSource=0,landRain=0,oceanRain=0,drainage=0,maxColumnRatio=0,maxCondensationRate=0;
 const dynamics=preparedDynamics??atmosphericDiagnostics(grid,context,winds);
 const columns=preparedColumns??prepareColumnFields(grid,context,temperature);
 const upperCapacity=columns.upper.capacity;
 // Local thermal anomalies relax toward the prescribed monthly background.
 const lowerHeat=new Float64Array(n),upperHeat=new Float64Array(n);
 const thermalRetention=Math.exp(-dt/2);
 let latentEnergy=0,relaxedEnergy=0,maxThermalAnomaly=0;
 let grossPrecipitation=0,precipitationEvaporation=0,convectiveRain=0,frontalRain=0,orographicRain=0,backgroundRain=0;
 const rainEvaporationRate=1.5; // per day; provisional bulk fallout parameter
 // Monthly invariant factors: retain operation order and Float64 precision.
 const capacityFloor=Float64Array.from(capacity,v=>Math.max(1e-9,v));
 const ascentCapacity=Float64Array.from(capacity,v=>Math.max(1,v));
 const ascentBase=Float64Array.from(dynamics.divergence,v=>.5*Math.max(0,-v*86400));
 const returnFraction=Float64Array.from(dynamics.divergence,v=>-Math.expm1(-dt*(.12+.5*clamp(v*86400,0,2))));
 const cloudReturnFraction=-Math.expm1(-dt/.75);
 const backgroundReleaseRate=rainRates? .5:1/.75;
 const frontalRelease=Float64Array.from(capacity,(_,i)=>Math.max(0,rainRates?.frontal[i]??0));
 const orographicRelease=Float64Array.from(capacity,(_,i)=>Math.max(0,rainRates?.orographic[i]??0));
 const convectiveRelease=Float64Array.from(capacity,(_,i)=>Math.max(0,rainRates?.convective[i]??0));
 const demandFactor=Float64Array.from(capacity,(_,i)=>.55+.45*(vegetation?.cover[i]??.5));
 const treeFraction=Float64Array.from(capacity,(_,i)=>vegetation?.tree[i]??.25);
 const oceanEquilibrium=new Float64Array(n),oceanExchangeFraction=new Float64Array(n),oceanSensible=new Float64Array(n);
 let oceanLatentEnergy=0,oceanSensibleEnergy=0;
 for(let i=0;i<n;i++)if(context.oceanMask[i]){
  const exchange=prepareOceanExchange(sst[i],temperature[i],speed[i],{surfacePressure:columns.surfacePressure[i],lower:{airMass:columns.lower.airMass[i]}});
  oceanEquilibrium[i]=exchange.equilibrium;oceanExchangeFraction[i]=-Math.expm1(-exchange.rate*dt);
  oceanSensible[i]=exchange.sensibleJPerM2PerDay*dt;

 }
 const condensationRelaxation=-Math.expm1(-dt/RAIN_RESPONSE.supersaturationTimescaleDays),condensationFraction=-Math.expm1(-dt/RAIN_RESPONSE.condensationTimescaleDays),condensationScale=RAIN_RESPONSE.condensationSoftRateMmPerDay*dt;
 const boundedCondensation=Float64Array.from(fraction,v=>Math.min(v,condensationFraction));
 const soilCoefficients=Array.from({length:n},(_,i)=>context.oceanMask[i]?null:prepareLayeredLandWaterCoefficients(landCapacity[i],temperature[i],slope[i],dt,treeFraction[i]));
 // Slow reservoir releases are batched; fast infiltration, root uptake,
 // recharge and capillary exchange remain coupled to each atmospheric step.
 const deferSlowRelease=hydrologyStride>1;
 const releaseCoefficients=new Map();
 if(hydrologyStride>1)for(const count of new Set([hydrologyStride,sweeps%hydrologyStride].filter(Boolean)))releaseCoefficients.set(count,{baseflow:Float64Array.from(soilCoefficients,c=>c?-Math.expm1(count*Math.log1p(-c.baseflowFraction)):0),deepDrain:Float64Array.from(soilCoefficients,c=>c?-Math.expm1(count*Math.log1p(-c.deepDrainFraction)):0)});
 const soilResult={};
 const neighbors=grid.neighbors;
 const neighborArea=context.moistureNeighborArea??(context.moistureNeighborArea=Float64Array.from(area,(a,i)=>{let weight=a;for(const j of neighbors[i])weight+=area[j];return weight;}));
 const mixedBuffers=transportMethod==='ffsl'?(scratch.ffslMixed??(scratch.ffslMixed=Array.from({length:3},()=>new Float64Array(n)))):null;
 let maxPostColumnRatio=0,cloudEvaporation=0,lowerCondensed=0,upperCondensed=0,maxColumnCell=-1,maxColumnSweep=-1;
 const trace=diagnose?Object.fromEntries(['oceanInput','landInput','lifted','returned','upperCondensation','lowerCondensation','cloudReturn','rain','grossPrecipitation','precipitationEvaporation','convectiveRain','frontalRain','orographicRain','backgroundRain','maxColumnRatio'].map(k=>[k,new Float64Array(n)])):null;
 const moistureConvergence=scratch.moistureConvergence??new Float64Array(n),regionalConvergence=scratch.regionalConvergence??new Float64Array(n),convergenceSum=scratch.convergenceSum??new Float64Array(n);
 convergenceSum.fill(0);
 let source=0,precip=0,previous=water.reduce((s,v,i)=>s+(v+cloud[i]+upper[i])*area[i],0),lastSource=0,lastPrecip=0,lastPrevious=0;
 const averages=scratch.averages,landFields=Object.fromEntries(['pet','evaporativeDemand','runoff','quickRunoff','overflowRunoff','infiltration','recharge','baseflow','capillaryReturn','snowfall','rainfall','snowmelt'].map(k=>[k,new Float64Array(n)]));
 const startSoil=surface.map((v,i)=>v+deepSoil[i]),startSnow=snow.slice(),minimumSnow=snow.slice(),snowForcing=new Float64Array(n),snowForcingMinimum=new Float64Array(n),startIce=permanentIce.slice(),startGround=ground.slice();
 for(let step=0;step<sweeps;step++){
  const releaseCount=hydrologyStride>1&&((step+1)%hydrologyStride===0||step===sweeps-1)?((step%hydrologyStride)+1):0;
  const release=releaseCoefficients.get(releaseCount);
  if(step===sweeps-1)lastPrevious=water.reduce((s,v,i)=>s+(v+cloud[i]+upper[i])*area[i],0);lastSource=0;lastPrecip=0;
  moistureConvergence.fill(0);
  let longAccepted=false;
  if(ffsl&&!ffslDisabled){
    ffslAttempts++;
    const apply=(cache,field)=>{ffslApplyCalls++;return applyFFSL(cache,field,{linear:true});};
    const a=apply(ffsl.lower,water),b=a.state?apply(ffsl.upper,upper):{},c=b.state?apply(ffsl.upper,cloud):{};
    if(a.state&&b.state&&c.state){
     // Apply the existing symmetric mixing operator separately. Its CFL
     // bound is covered by the original combined transport timestep.
     const states=[a.state,b.state,c.state],mixed=mixedBuffers;
     for(let f=0;f<3;f++)mixed[f].set(states[f]);
     // Split diffusion from the long advective step. Retain the known safe
     // explicit substep bound for mixing; commit only after all checks pass.
     let valid=true;
     for(let sub=0;sub<diffusionSubsteps&&valid;sub++){
      ffslDiffusionSteps++;
      for(let f=0;f<3;f++)states[f].set(mixed[f]);
      for(let k=0;k<edgeCount;k++){
       const i=edgeFrom[k],j=edgeTo[k];
       for(let f=0;f<3;f++){const x=(f===0?diffusionMix[k]:diffusionAloftMix[k])*(states[f][i]-states[f][j]);mixed[f][i]-=x*invArea[i];mixed[f][j]+=x*invArea[j];}
      }
      valid=mixed.every(s=>s.every(v=>Number.isFinite(v)&&v>=0));
     }
     if(valid){
      for(let i=0;i<n;i++)moistureConvergence[i]+=(mixed[0][i]-water[i])/dt;
      water.set(mixed[0]);upper.set(mixed[1]);cloud.set(mixed[2]);ffslAccepted++;ffslLongAccepted++;longAccepted=true;
     }
     if(!valid)ffslReason='mixing-negative';
    }else ffslReason=a.fallback??b.fallback??c.fallback;
    if(longAccepted)ffslConsecutiveFailures=0;
    else if(++ffslConsecutiveFailures>=2)ffslDisabled=true;
   }
  if(transportMethod==='ffsl'&&!longAccepted)ffslLongRejected++;
  for(let sub=0;sub<(longAccepted?0:substeps);sub++){
   if(transportMethod==='ffsl')ffslFallback++;
   next.set(water);cloudNext.set(cloud);upperNext.set(upper);
   for(let k=0;k<edgeCount;k++){
    const i=edgeFrom[k],j=edgeTo[k],ai=invArea[i],aj=invArea[j],donor=aloftUpstream[k],af=edgeStepAloftFlux[k],am=edgeStepAloftMix[k],exchange=edgeStepFlux[k]*water[upstream[k]]+edgeStepMix[k]*(water[i]-water[j]);
    const qi=exchange*ai,qj=exchange*aj;
    next[i]-=qi;next[j]+=qj;
    moistureConvergence[i]-=qi*invDt;moistureConvergence[j]+=qj*invDt;
    const upperExchange=af*upper[donor]+am*(upper[i]-upper[j]);upperNext[i]-=upperExchange*ai;upperNext[j]+=upperExchange*aj;
    const cloudExchange=af*cloud[donor]+am*(cloud[i]-cloud[j]);cloudNext[i]-=cloudExchange*ai;cloudNext[j]+=cloudExchange*aj;
   }
   const previousWater=water;water=next;next=previousWater;const oldCloud=cloud;cloud=cloudNext;cloudNext=oldCloud;const oldUpper=upper;upper=upperNext;upperNext=oldUpper;
  }
  for(let i=0;i<n;i++){
   let sum=moistureConvergence[i]*area[i];
   for(const j of neighbors[i])sum+=moistureConvergence[j]*area[j];
   regionalConvergence[i]=sum/neighborArea[i];convergenceSum[i]+=regionalConvergence[i];
  }
  for(let i=0;i<n;i++){
   const wet=context.oceanMask[i];
   const lc=columns.lower,uc=columns.upper;
   relaxedEnergy+=(lowerHeat[i]*lc.heatCapacity[i]+upperHeat[i]*uc.heatCapacity[i])*(1-thermalRetention)*area[i];
   lowerHeat[i]*=thermalRetention;upperHeat[i]*=thermalRetention;
   const lowerSat=Math.max(1e-9,capacity[i]+lc.capacityDerivative[i]*lowerHeat[i]);
   const upperSat=Math.max(1e-9,upperCapacity[i]+uc.capacityDerivative[i]*upperHeat[i]);
   const rh=clamp(water[i]/lowerSat,0,1);humiditySum[i]+=rh;
   const input=wet?Math.max(0,oceanEquilibrium[i]-water[i])*oceanExchangeFraction[i]:pending[i];
   if(wet){oceanSource+=input*area[i];oceanLatentEnergy+=input*COLUMN_THERMODYNAMICS.latentHeat*area[i];oceanSensibleEnergy+=oceanSensible[i]*area[i];}else{pending[i]=0;landSource+=input*area[i];}
   let available=water[i]+input;
   const ascent=clamp(ascentBase[i]+.5*Math.max(0,regionalConvergence[i])/ascentCapacity[i],0,2);
   // Virtual potential temperature contrast is a bulk stability proxy, not resolved CAPE.
   const lowerTheta=columns.lower.potentialTemperature[i]*(1+lowerHeat[i]/(lc.temperature[i]+273.15))*(1+.61*clamp(available/columns.lower.airMass[i],0,.1));
   const upperTheta=columns.upper.potentialTemperature[i]*(1+upperHeat[i]/(uc.temperature[i]+273.15))*(1+.61*clamp(upper[i]/columns.upper.airMass[i],0,.1));
   const buoyancy=clamp((lowerTheta-upperTheta+8)/12,0,1);
   const lifted=available*(-Math.expm1(-dt*(.08*buoyancy+.5*ascent)));
   const returned=upper[i]*returnFraction[i];
   // Exchange both reservoirs from their pre-exchange masses.
   available+=returned-lifted;upper[i]+=lifted-returned;
   const upperCondensation=Math.max(0,upper[i]-upperSat)/(1+uc.capacityDerivative[i]*uc.latentWarming[i]);
   upperHeat[i]+=upperCondensation*uc.latentWarming[i];upper[i]-=upperCondensation;cloud[i]+=upperCondensation;upperCondensed+=upperCondensation*area[i];
   // Re-evaporate cloud water into unsaturated upper air before precipitation.
   const cloudReturn=Math.min(cloud[i],Math.max(0,upperSat+uc.capacityDerivative[i]*upperCondensation*uc.latentWarming[i]-upper[i])/(1+uc.capacityDerivative[i]*uc.latentWarming[i]))*cloudReturnFraction;
   upperHeat[i]-=cloudReturn*uc.latentWarming[i];
   cloud[i]-=cloudReturn;upper[i]+=cloudReturn;cloudEvaporation+=cloudReturn*area[i];
   // Saturation adjustment transfers excess vapor into a conserved cloud reservoir.
   const excess=Math.max(0,available-lowerSat);
   const condensation=excess/(1+lc.capacityDerivative[i]*lc.latentWarming[i]);
   lowerHeat[i]+=condensation*lc.latentWarming[i];
   latentEnergy+=(condensation+upperCondensation-cloudReturn)*COLUMN_THERMODYNAMICS.latentHeat*area[i];
   maxThermalAnomaly=Math.max(maxThermalAnomaly,Math.abs(lowerHeat[i]),Math.abs(upperHeat[i]));
   cloud[i]+=condensation;lowerCondensed+=condensation*area[i];
   // Competing fallout rates draw from one conserved cloud reservoir.
   const convectiveRate=convectiveRelease[i]*buoyancy,frontalRate=frontalRelease[i],orographicRate=orographicRelease[i];
   const totalReleaseRate=backgroundReleaseRate+convectiveRate+frontalRate+orographicRate;
   const gross=cloud[i]*(-Math.expm1(-dt*totalReleaseRate));cloud[i]-=gross;
   // Falling precipitation evaporates into the lower layer, with latent cooling.
   const lowerVapour=available-condensation;
   const adjustedCapacity=Math.max(1e-9,capacity[i]+lc.capacityDerivative[i]*lowerHeat[i]);
   const deficit=Math.max(0,adjustedCapacity-lowerVapour);
   const evaporationLimit=deficit/(1+lc.capacityDerivative[i]*lc.latentWarming[i]);
   const fallEvaporation=Math.min(gross,evaporationLimit)*(-Math.expm1(-dt*rainEvaporationRate*clamp(deficit/adjustedCapacity,0,1)));
   lowerHeat[i]-=fallEvaporation*lc.latentWarming[i];
   latentEnergy-=fallEvaporation*COLUMN_THERMODYNAMICS.latentHeat*area[i];
   maxThermalAnomaly=Math.max(maxThermalAnomaly,Math.abs(lowerHeat[i]));
   const loss=gross-fallEvaporation;
   const convective=loss*convectiveRate/totalReleaseRate,frontal=loss*frontalRate/totalReleaseRate,orographic=loss*orographicRate/totalReleaseRate,background=loss-convective-frontal-orographic;
   grossPrecipitation+=gross*area[i];precipitationEvaporation+=fallEvaporation*area[i];convectiveRain+=convective*area[i];frontalRain+=frontal*area[i];orographicRain+=orographic*area[i];backgroundRain+=background*area[i];
   const columnRatio=available/lowerSat;if(columnRatio>maxColumnRatio){maxColumnRatio=columnRatio;maxColumnCell=i;maxColumnSweep=step;}
   maxCondensationRate=Math.max(maxCondensationRate,(condensation+upperCondensation)/dt);
   if(trace){trace[wet?'oceanInput':'landInput'][i]+=input;trace.lifted[i]+=lifted;trace.returned[i]+=returned;trace.upperCondensation[i]+=upperCondensation;trace.lowerCondensation[i]+=condensation;trace.cloudReturn[i]+=cloudReturn;trace.rain[i]+=loss;trace.grossPrecipitation[i]+=gross;trace.precipitationEvaporation[i]+=fallEvaporation;trace.convectiveRain[i]+=convective;trace.frontalRain[i]+=frontal;trace.orographicRain[i]+=orographic;trace.backgroundRain[i]+=background;trace.maxColumnRatio[i]=Math.max(trace.maxColumnRatio[i],columnRatio);}
   averages[i]+=loss;water[i]=lowerVapour+fallEvaporation;
   maxPostColumnRatio=Math.max(maxPostColumnRatio,water[i]/Math.max(1e-9,capacity[i]+lc.capacityDerivative[i]*lowerHeat[i]),upper[i]/Math.max(1e-9,upperCapacity[i]+uc.capacityDerivative[i]*upperHeat[i]));
   if(wet)oceanRain+=loss*area[i];else{landRain+=loss*area[i];const t=temperature[i],landRainfall=loss,solid=landRainfall*snowFraction[i];snowForcing[i]+=solid-meltPotential[i];snowForcingMinimum[i]=Math.min(snowForcingMinimum[i],snowForcing[i]);snow[i]+=solid;const seasonalMelt=Math.min(snow[i],meltPotential[i]);snow[i]-=seasonalMelt;minimumSnow[i]=Math.min(minimumSnow[i],snow[i]);const iceMelt=Math.min(permanentIce[i],Math.max(0,meltPotential[i]-seasonalMelt)*SNOW_PDD_PARAMETERS.iceToSnowMeltRatio);permanentIce[i]-=iceMelt;const melt=seasonalMelt+iceMelt;// Cloud optical depth proxy reduces shortwave-driven PET, not aerodynamic demand.
   const cloudCover=1-Math.exp(-cloud[i]/2);
   const snowCover=1-Math.exp(-(snow[i]+permanentIce[i])/20);
   // Estimate absorbed shortwave and outgoing longwave separately.
   const radiationFactor=netRadiationFraction(rh,cloudCover,snowCover)/PET_PARAMETERS.netRadiationFraction;
   const pet=t<=0?0:dt*(petRadiation[i]*radiationFactor+petWind[i]*(1-rh))/petDenominator[i];
   const tree=treeFraction[i];
   const demand=pet*demandFactor[i];
   const result=layeredLandWaterStep(surface[i],deepSoil[i],ground[i],landRainfall-solid+melt,demand,landCapacity[i],t,slope[i],dt,tree,soilCoefficients[i],soilResult,deferSlowRelease);
   if(release)releaseSlowLandWater(result,release.baseflow[i],release.deepDrain[i]);
   deepSoil[i]=result.deep;
   surface[i]=result.storage;ground[i]=result.groundwater;pending[i]=result.aet;aetSum[i]+=result.aet;landFields.pet[i]+=pet;landFields.evaporativeDemand[i]+=demand;landFields.runoff[i]+=result.runoff;landFields.quickRunoff[i]+=result.quick;landFields.overflowRunoff[i]+=result.overflow;landFields.infiltration[i]+=result.infiltration;landFields.recharge[i]+=result.recharge;landFields.baseflow[i]+=result.baseflow;landFields.capillaryReturn[i]+=result.capillaryReturn;landFields.snowfall[i]+=solid;landFields.rainfall[i]+=landRainfall-solid;landFields.snowmelt[i]+=melt;drainage+=result.runoff*area[i];}lastSource+=input*area[i];lastPrecip+=loss*area[i];
  }
  source+=lastSource;precip+=lastPrecip;
 }
 const storage=water.reduce((s,v,i)=>s+(v+cloud[i]+upper[i])*area[i],0);
 const rainfall=Float32Array.from(averages);
 const total=context.moistureTotalArea??(context.moistureTotalArea=area.reduce((s,a)=>s+a,0)),meanDaily=rainfall.reduce((s,p,i)=>s+p*area[i],0)/total/DAYS[month];
 const surfaceStorage=surface.reduce((s,v,i)=>s+(v+deepSoil[i]+snow[i]+permanentIce[i]+ground[i]+pending[i])*area[i],0);
 for(let i=0;i<n;i++)if(!Number.isFinite(upper[i])||upper[i]<-1e-8||!Number.isFinite(cloud[i])||cloud[i]<-1e-8||!Number.isFinite(water[i])||water[i]<-1e-8||!Number.isFinite(surface[i])||surface[i]<-1e-8||!Number.isFinite(deepSoil[i])||deepSoil[i]<-1e-8||!Number.isFinite(ground[i])||ground[i]<-1e-8||!Number.isFinite(snow[i])||snow[i]<-1e-8||!Number.isFinite(permanentIce[i])||permanentIce[i]<0||!Number.isFinite(pending[i])||pending[i]<-1e-8||!Number.isFinite(rainfall[i])||rainfall[i]<0||rainfall[i]>65535)throw Error('Invalid moisture field at cell '+i);
 const landWater={...landFields,aet:aetSum,soil:surface.map((v,i)=>v+deepSoil[i]),snow:snow.slice(),permanentIce:permanentIce.slice(),minimumSnow,snowForcing,snowForcingMinimum,permanentIceChange:permanentIce.map((v,i)=>v-startIce[i]),groundwater:ground.slice(),capacityMm:landCapacity,storageChange:surface.map((v,i)=>v+deepSoil[i]-startSoil[i]),snowChange:snow.map((v,i)=>v-startSnow[i]),groundwaterChange:ground.map((v,i)=>v-startGround[i])};
 for(const [key,field] of Object.entries(landWater))for(const v of field)if(!Number.isFinite(v)||(!key.endsWith('Change')&&key!=='snowForcing'&&key!=='snowForcingMinimum'&&v< -1e-8))throw Error('Invalid land water '+key);
 return {trace,landWater,precipitation:rainfall,state:{water:water===scratch.next?water.slice():water,upper:upper===scratch.upperNext?upper.slice():upper,cloud:cloud===scratch.cloudNext?cloud.slice():cloud,surface,deepSoil,snow,permanentIce,ground,pending},moistureFluxConvergence:Float32Array.from(convergenceSum,v=>v/sweeps),relativeHumidity:Float32Array.from(humiditySum,v=>v/sweeps),windMps:Float32Array.from(speed),aet:Float32Array.from(aetSum),diagnostics:{oceanLatentEnergyJPerM2:oceanLatentEnergy/total,oceanSensibleEnergyJPerM2:oceanSensibleEnergy/total,transportMethod,physicalSweeps:sweeps,physicalStepDays:dt,hydrologyStride,slowHydrologyUpdates:Math.ceil(sweeps/hydrologyStride),totalTransportSteps:(sweeps-ffslLongAccepted)*substeps+ffslLongAccepted,ffslLongAccepted,ffslLongRejected,ffslAttempts,ffslApplyCalls,ffslDisabled,ffslPrepareMs,ffslDiffusionSteps,diffusionSubsteps,ffslAccepted,ffslFallback,ffslReason,grossPrecipitationGlobalMm:grossPrecipitation/total,precipitationEvaporationGlobalMm:precipitationEvaporation/total,convectiveRainGlobalMm:convectiveRain/total,frontalRainGlobalMm:frontalRain/total,orographicRainGlobalMm:orographicRain/total,backgroundRainGlobalMm:backgroundRain/total,precipitationPartitionError:Math.abs(precip-convectiveRain-frontalRain-orographicRain-backgroundRain)/Math.max(1,precip),falloutBudgetError:Math.abs(grossPrecipitation-precipitationEvaporation-precip)/Math.max(1,grossPrecipitation),maxThermalAnomaly,latentEnergyJPerM2:latentEnergy/total,thermalRelaxationJPerM2:relaxedEnergy/total,maxColumnRatio,maxColumnCell,maxColumnSweep,maxPostColumnRatio,lowerCondensationGlobalMm:lowerCondensed/total,upperCondensationGlobalMm:upperCondensed/total,cloudEvaporationGlobalMm:cloudEvaporation/total,lowerVapourGlobalMm:water.reduce((s,v,i)=>s+v*area[i],0)/total,upperVapourGlobalMm:upper.reduce((s,v,i)=>s+v*area[i],0)/total,cloudWaterGlobalMm:cloud.reduce((s,v,i)=>s+v*area[i],0)/total,maxCondensationRateMmPerDay:maxCondensationRate,meanDailyMm:meanDaily,oceanEvaporationGlobalMm:oceanSource/total,landEvaporationGlobalMm:landSource/total,landRainGlobalMm:landRain/total,oceanRainGlobalMm:oceanRain/total,surfaceOverflowGlobalMm:drainage/total,surfaceStorageGlobalMm:surfaceStorage/total,coupledBudgetError:Math.abs(storage+surfaceStorage-previous-initialSurface-oceanSource+oceanRain+drainage)/Math.max(1,oceanSource+previous+initialSurface),relativeBudgetError:Math.abs(storage-previous-source+precip)/Math.max(1,source),storageChangeMmPerDay:(storage-lastPrevious)/total/dt,waterColumnMm:storage/total,transportSubsteps:substeps,maxExportFraction:h*maxRate,sourceMm:source/total,condensedMm:precip/total,lastStepBudgetError:Math.abs(storage-lastPrevious-lastSource+lastPrecip)/Math.max(1,lastSource)}};
}
// Diagnose rather than clamp land temperatures or smooth away real mountains.
