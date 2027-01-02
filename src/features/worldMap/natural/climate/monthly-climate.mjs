// Gaussian daily temperature variability; analytical expected positive degree days.
export const SNOW_PDD_PARAMETERS=Object.freeze({sigma:4,iceToSnowMeltRatio:2});
function normalCdf(x){
 const a=Math.abs(x),t=1/(1+.2316419*a);
 const tail=Math.exp(-a*a/2)/Math.sqrt(2*Math.PI)*t*(.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
 return x>=0?1-tail:tail;
}
export function expectedPositiveTemperature(t,sigma=SNOW_PDD_PARAMETERS.sigma){
 if(!Number.isFinite(t)||!Number.isFinite(sigma)||sigma<0)throw Error('Invalid snow temperature');
 if(sigma===0)return Math.max(0,t);
 const z=t/sigma;
 return Math.max(0,sigma*Math.exp(-z*z/2)/Math.sqrt(2*Math.PI)+t*normalCdf(z));
}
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
export const CLIMATE_PARAMETERS=Object.freeze({version:3,axialTilt:23.44,solarConstant:1361,lapseRate:6.5,moistureSweeps:180,transportStepDays:.16});
import {evaluatePotentialEcosystems} from '../ecosystem/ecosystemClassification.mjs';
import {landWaterStep,layeredLandWaterStep,releaseSlowLandWater,prepareLayeredLandWaterCoefficients} from '../hydrology/landWater.mjs';
import {netRadiationFraction,PET_PARAMETERS,referenceWindMps} from './evapotranspiration.mjs';
import {monthlyWaterBalance} from '../hydrology/monthlyWaterBalance.mjs';
import {snowfallFraction,SEASONAL_WATER_PARAMETERS} from '../cryosphere/seasonalSnow.mjs';
import {monthlySolarRadiation} from './solarRadiation.mjs';
import {MONTH_DAYS as DAYS} from './environment-indicators.mjs';
const YEAR_DAYS=DAYS.reduce((a,b)=>a+b,0);
// Empirical effective thermal response, not measured material heat capacity.
export const THERMAL_RESPONSE=Object.freeze({landCoastalGain:.032,landInteriorGain:.072,oceanGain:.014,marineDecayKm:600,marineMaxBlend:.65,marineSweeps:24});
export function continentalThermalGain(continental){
 return THERMAL_RESPONSE.landCoastalGain+(THERMAL_RESPONSE.landInteriorGain-THERMAL_RESPONSE.landCoastalGain)*continental;
}
// Transport marine exposure and SST anomaly together along upstream edges.
// A fixed ocean boundary and distance decay keep the bounded iteration stable.
export function marineThermalInfluence(grid,context,sst,eq,winds){
 const n=grid.points.length,{offsets,adjacent,distance,directions,oceanMask}=context;
 let exposure=Float64Array.from(oceanMask),signal=Float64Array.from(oceanMask,(wet,i)=>wet?sst[i]-eq[i]:0);
 let nextExposure=exposure.slice(),nextSignal=signal.slice();
 const weights=new Float64Array(adjacent.length),totals=new Float64Array(n);
 for(let i=0;i<n;i++)if(!oceanMask[i]){
  for(let e=offsets[i];e<offsets[i+1];e++){
   const j=adjacent[e],k=e*3;
   const upstream=Math.max(0,-(winds[i][0]*directions[k]+winds[i][1]*directions[k+1]+winds[i][2]*directions[k+2]));
   const w=(.15+upstream)/Math.max(1,distance[e]);
   totals[i]+=w;
   const barrier=Math.exp(-Math.max(0,grid.heights[i]-Math.max(0,grid.heights[j]))*100/2500);
   weights[e]=w*Math.exp(-distance[e]/THERMAL_RESPONSE.marineDecayKm)*barrier;
  }
 }
 for(let pass=0;pass<THERMAL_RESPONSE.marineSweeps;pass++){
  for(let i=0;i<n;i++)if(!oceanMask[i]){
   let a=0,b=0;
   for(let e=offsets[i];e<offsets[i+1];e++){const j=adjacent[e],w=weights[e];a+=w*exposure[j];b+=w*signal[j];}
   nextExposure[i]=a/(totals[i]||1);nextSignal[i]=b/(totals[i]||1);
  }
  [exposure,nextExposure]=[nextExposure,exposure];[signal,nextSignal]=[nextSignal,signal];
 }
 return {exposure,signal};
}
// Preserve the existing empirical latitude calibration until numerical validation.
export function latitudeTemperatureBaseline(latitude,marine=false){
 return 28-(marine?38:45)*Math.sin(latitude*Math.PI/180)**2;
}
export function surfaceAirTemperature(referenceC,heightUnits){
 return referenceC-CLIMATE_PARAMETERS.lapseRate*Math.max(0,heightUnits)/10;
}
export function annualInsolation(latitude){
 return DAYS.reduce((sum,days,m)=>sum+days*dailyInsolation(latitude,m),0)/YEAR_DAYS;
}
export function dailyInsolation(latitude,month,tilt=CLIMATE_PARAMETERS.axialTilt){
 const lat=latitude*Math.PI/180,decl=tilt*Math.PI/180*Math.sin(2*Math.PI*(month-2.5)/12);
 const a=Math.sin(lat)*Math.sin(decl),b=Math.cos(lat)*Math.cos(decl);
 const h=b<1e-12?(a>0?Math.PI:0):Math.acos(clamp(-a/b));
 return Math.max(0,CLIMATE_PARAMETERS.solarConstant/Math.PI*(h*Math.sin(lat)*Math.sin(decl)+Math.cos(lat)*Math.cos(decl)*Math.sin(h)));
}
export function climateContext(grid,oceanMask=grid.heights.map(h=>h<0?1:0)){
 const ocean=[];for(let i=0;i<grid.points.length;i++)if(oceanMask[i])ocean.push(i);
 const sea=sphericalField(grid,ocean),latitude=Float64Array.from(grid.points,p=>Math.asin(clamp(p[2]))*180/Math.PI);
 const insolationMean=Float64Array.from(latitude,annualInsolation);
 // Precompute the fixed spherical geometry once for all twelve months.
 // Keep each cell's neighbour order so sums use the original rounding order.
 const offsets=new Uint32Array(grid.points.length+1);
 for(let i=0;i<grid.points.length;i++)offsets[i+1]=offsets[i]+grid.neighbors[i].length;
 const adjacent=new Uint32Array(offsets.at(-1)),distance=new Float64Array(adjacent.length),directions=new Float64Array(adjacent.length*3),edges=[];
 for(let i=0;i<grid.points.length;i++){
  const p=grid.points[i],neighbors=grid.neighbors[i];
  for(let k=0;k<neighbors.length;k++){
   const j=neighbors[k],edge=offsets[i]+k,d=km(p,grid.points[j]),ti=tangent(p,grid.points[j]);
   adjacent[edge]=j;distance[edge]=d;directions.set(ti,edge*3);
   if(j>i)edges.push({i,j,d,ti,tj:tangent(grid.points[j],p)});
  }
 }
 // Preserve undirected edge order and retain object edges for atmospheric consumers.
 const edgeFrom=Uint32Array.from(edges,e=>e.i),edgeTo=Uint32Array.from(edges,e=>e.j);
 const bases=grid.points.map(localBasis);
 const context={oceanMask,sea,latitude,insolationMean,edges,edgeFrom,edgeTo,bases,offsets,adjacent,distance,directions};
 context.atmosphericTerrain=prepareAtmosphericTerrain(grid,context);
 return context;
}
function seaEquilibriumAt(context,i,month){
 const lat=context.latitude[i];
 return clamp(latitudeTemperatureBaseline(lat,true)+THERMAL_RESPONSE.oceanGain*(dailyInsolation(lat,month)-context.insolationMean[i]),-1.8,33);
}
export function seaEquilibrium(context,month){
 return Float64Array.from(context.latitude,(_,i)=>seaEquilibriumAt(context,i,month));
}
// Remove the local annual thermal baseline to isolate seasonal land-sea
// contrast while retaining persistent SST anomalies relative to radiative equilibrium.
// Bounded upstream relaxation of reference-height air temperature.
// This is a climatological tracer approximation, not a closed energy budget.
export function advectReferenceTemperature(grid,context,target,winds,month,previous){
 const n=target.length,{offsets,adjacent,distance,directions,oceanMask}=context;
 const equilibrium=Float64Array.from(target),weights=new Float64Array(adjacent.length),rates=new Float64Array(n);
 for(let i=0;i<n;i++)if(!oceanMask[i]){
  const h=Math.max(0,grid.heights[i]);
  for(let e=offsets[i];e<offsets[i+1];e++){
   const j=adjacent[e],k=e*3;
   const upstream=Math.max(0,-(winds[i][0]*directions[k]+winds[i][1]*directions[k+1]+winds[i][2]*directions[k+2]));
   const barrier=Math.exp(-Math.abs(h-Math.max(0,grid.heights[j]))*100/2500);
   const rate=upstream*86.4/Math.max(1,distance[e])*barrier/Math.max(1,offsets[i+1]-offsets[i]);
   weights[e]=rate;rates[i]+=rate;
  }
 }
 let state=Float64Array.from(previous??target),next=state.slice();
 for(let i=0;i<n;i++)if(oceanMask[i])state[i]=equilibrium[i];
 const days=DAYS[month],steps=days*2,dt=days/steps;
 const decay=new Float64Array(n),restore=1/12;
 for(let i=0;i<n;i++)decay[i]=Math.exp(-(rates[i]+restore)*dt);
 for(let step=0;step<steps;step++){
  for(let i=0;i<n;i++){
   if(oceanMask[i]){next[i]=equilibrium[i];continue;}
   let incoming=0;
   for(let e=offsets[i];e<offsets[i+1];e++)incoming+=weights[e]*state[adjacent[e]];
   const rate=rates[i]+restore;
   const mix=(incoming+restore*equilibrium[i])/rate;
   next[i]=mix+(state[i]-mix)*decay[i];
  }
  [state,next]=[next,state];
 }
 return state;
}
export function monthlyAtmosphere(grid,context,sst,month,previous=null,{parameterized=false}={}){
 const oceanReference=seaEquilibrium(context,month);
 const n=grid.points.length,temp=new Float32Array(n),referenceTemperature=new Float32Array(n),thermal=new Float32Array(n),eq=oceanReference;
 for(let i=0;i<n;i++){
  if(context.oceanMask[i]){temp[i]=referenceTemperature[i]=sst[i];thermal[i]=sst[i]-eq[i];continue;}
  const lat=context.latitude[i],continental=1-Math.exp(-context.sea.distance[i]/800),j=context.sea.nearest[i];
  const mean=latitudeTemperatureBaseline(lat),solar=dailyInsolation(lat,month)-context.insolationMean[i];
  const local=mean+continentalThermalGain(continental)*solar;
  const maritime=(j>=0?sst[j]:eq[i]),blend=.65*Math.exp(-context.sea.distance[i]/600);
  const seaLevel=local*(1-blend)+maritime*blend;
  referenceTemperature[i]=seaLevel;
  temp[i]=surfaceAirTemperature(seaLevel,grid.heights[i]);
  // A nearby sea's temperature is used for coastal air temperature, but
  // pressure forcing retains the inland seasonal heating signal.
  const landAnomaly=local-mean;
  const oceanSeason=eq[i]-latitudeTemperatureBaseline(lat,true);
  const marineAnomaly=j>=0?sst[j]-eq[j]:0;
  thermal[i]=(1-blend)*(landAnomaly-oceanSeason)+blend*marineAnomaly;
 }
 const preliminary=regionalAtmosphere(grid,context,thermal,month,seasonalThermalEquator(grid,context,temp,month));
 const marine=marineThermalInfluence(grid,context,sst,eq,preliminary.winds);
 for(let i=0;i<n;i++)if(!context.oceanMask[i]){
  const lat=context.latitude[i],continental=1-marine.exposure[i];
  const mean=latitudeTemperatureBaseline(lat),solar=dailyInsolation(lat,month)-context.insolationMean[i];
  const local=mean+continentalThermalGain(continental)*solar;
  const blend=THERMAL_RESPONSE.marineMaxBlend*marine.exposure[i];
  // Local marine equilibrium plus transported anomaly, not a remote cell's latitude baseline.
  const seaLevel=local*(1-blend)+eq[i]*blend+THERMAL_RESPONSE.marineMaxBlend*marine.signal[i];
  referenceTemperature[i]=seaLevel;
  temp[i]=surfaceAirTemperature(seaLevel,grid.heights[i]);
  thermal[i]=(1-blend)*(local-mean-(eq[i]-latitudeTemperatureBaseline(lat,true)))+THERMAL_RESPONSE.marineMaxBlend*marine.signal[i];
 }
 const adjusted=regionalAtmosphere(grid,context,thermal,month,seasonalThermalEquator(grid,context,temp,month));
 const transported=parameterized?referenceTemperature:advectReferenceTemperature(grid,context,referenceTemperature,adjusted.winds,month,previous);
 for(let i=0;i<n;i++)if(!context.oceanMask[i]){
  thermal[i]+=transported[i]-referenceTemperature[i];
  referenceTemperature[i]=transported[i];
  temp[i]=surfaceAirTemperature(transported[i],grid.heights[i]);
 }
 const axis=seasonalThermalEquator(grid,context,temp,month);
 return {temperature:temp,referenceTemperature,thermalForcing:thermal,...regionalAtmosphere(grid,context,thermal,month,axis)};
}
// Effective moisture column: empirical scale height, not a resolved vertical profile.
export const MOISTURE_PARAMETERS=Object.freeze({vapourScaleHeightM:2200,exchangeWindFloorMps:1,bulkTransfer:.0013,mixingKm2PerDay:500,eddyMixingKm2PerDay:18000,eddyWindScaleMps:8,maxExportFraction:.65});
export function saturationVapourPressurePa(t){
 const x=clamp(t,-90,60);
 return 611.2*Math.exp((x>=0?17.67:22.46)*x/(x+(x>=0?243.5:272.62)));
}
// Effective two-layer pressure coordinates, not a resolved vertical atmosphere.
export const COLUMN_THERMODYNAMICS=Object.freeze({gravity:9.80665,seaLevelPressurePa:101325,airHeatCapacity:1004,latentHeat:2.5e6,lowerBottom:1,lowerTop:.75,upperTop:.45,referenceLapseKPerKm:6.5});
export function prepareColumnThermodynamics(t,elevationM=0){
 const p=COLUMN_THERMODYNAMICS,z=Math.max(0,elevationM);
 const surfacePressure=p.seaLevelPressurePa*Math.pow(Math.max(.1,1-.0065*z/288.15),5.25588);
 const layer=(bottom,top)=>{
  const pressure=surfacePressure*(bottom+top)/2,airMass=surfacePressure*(bottom-top)/p.gravity;
  const height=-287.05*(clamp(t,-90,60)+273.15)/p.gravity*Math.log((bottom+top)/2);
  const temperature=clamp(t-p.referenceLapseKPerKm*height/1000,-90,60);
  const e=Math.min(.95*pressure,saturationVapourPressurePa(temperature));
  const capacity=airMass*.622*e/(pressure-.378*e);
  const derivative=airMass*.622*pressure/((pressure-.378*e)**2)*e*(temperature>=0?17.67*243.5/(temperature+243.5)**2:22.46*272.62/(temperature+272.62)**2);
  return {pressure,airMass,temperature,capacity,capacityDerivative:derivative,heatCapacity:airMass*p.airHeatCapacity};
 };
 return {surfacePressure,lower:layer(p.lowerBottom,p.lowerTop),upper:layer(p.lowerTop,p.upperTop)};
}
// Monthly structure-of-arrays cache; all water masses are kg/m² (= mm).
export function prepareColumnFields(grid,context,temperature){
 const n=temperature.length,keys=['pressure','airMass','temperature','capacity','capacityDerivative','heatCapacity','potentialTemperature','latentWarming'];
 const lower=Object.fromEntries(keys.map(k=>[k,new Float64Array(n)])),upper=Object.fromEntries(keys.map(k=>[k,new Float64Array(n)])),surfacePressure=new Float64Array(n);
 for(let i=0;i<n;i++){
  const c=prepareColumnThermodynamics(temperature[i],context.oceanMask[i]?0:grid.heights[i]*100);
  surfacePressure[i]=c.surfacePressure;
  for(const [src,dst] of [[c.lower,lower],[c.upper,upper]]){
   for(const k of keys.slice(0,6))dst[k][i]=src[k];
   dst.potentialTemperature[i]=(src.temperature+273.15)*Math.pow(100000/src.pressure,287.05/COLUMN_THERMODYNAMICS.airHeatCapacity);
   dst.latentWarming[i]=COLUMN_THERMODYNAMICS.latentHeat/src.heatCapacity;
  }
 }
 return {lower,upper,surfacePressure};
}
export function saturationSpecificHumidity(t,pressure){
 const e=Math.min(.95*pressure,saturationVapourPressurePa(t));
 return .622*e/(pressure-.378*e);
}
// Linearized saturation adjustment. Caller must apply both water and heat changes.
export function implicitColumnCondensation(water,capacity,capacityDerivative,latentWarming){
 const mass=Math.max(0,water-capacity)/(1+Math.max(0,capacityDerivative*latentWarming));
 return {mass,warming:mass*latentWarming};
}
export function moistureCapacityMm(t){
 return prepareColumnThermodynamics(t).lower.capacity;
}
// Bulk exchange in kg/m² (equivalent mm liquid water), days, and J/m².
export function prepareOceanExchange(sst,air,wind,column=prepareColumnThermodynamics(air)){
 const p=MOISTURE_PARAMETERS,pressure=column.surfacePressure,airMass=column.lower.airMass;
 const density=pressure/(287.05*(clamp(air,-90,60)+273.15));
 const ice=clamp((sst+1.8)/2,0,1);
 const conductance=86400*p.bulkTransfer*Math.hypot(wind,p.exchangeWindFloorMps)*(.04+.96*ice)*density;
 return {equilibrium:.98*saturationSpecificHumidity(sst,pressure)*airMass,rate:conductance/airMass,sensibleJPerM2PerDay:conductance*COLUMN_THERMODYNAMICS.airHeatCapacity*(sst-air)};
}
export function oceanEvaporationMmPerDay(sst,air,water,wind){
 const c=prepareOceanExchange(sst,air,wind);return Math.max(0,c.equilibrium-water)*c.rate;
}
export function oceanMoistureInput(sst,air,water,wind,dt){
 const c=prepareOceanExchange(sst,air,wind);return Math.max(0,c.equilibrium-water)*(-Math.expm1(-c.rate*dt));
}
// Effective ascent and descent proxies; not resolved vertical air trajectories.
export const RAIN_RESPONSE=Object.freeze({convergenceSeconds:86400,convergenceGain:.35,orographicGainPerMps:12,descentGainPerMps:8,humidityThreshold:.65,humidityExponent:3,condensationTimescaleDays:1.5,supersaturationTimescaleDays:.75,condensationSoftRateMmPerDay:35,orographicSaturationPerDay:1.2,convergenceSaturationPerDay:.8});
// Continuous subgrid condensation probability; supersaturation is removed conservatively.
export function moistureCondensation(available,capacity,fraction,dt){
 const humidity=clamp(available/Math.max(1e-9,capacity),0,1);
 const activation=humidity**RAIN_RESPONSE.humidityExponent;
 const excess=Math.max(0,available-capacity);
 const relaxation=-Math.expm1(-dt/RAIN_RESPONSE.supersaturationTimescaleDays);
 const boundedFraction=Math.min(fraction,-Math.expm1(-dt/RAIN_RESPONSE.condensationTimescaleDays));
 // Compress the requested rate, not the accumulated rainfall. Retain
 // uncondensed water for later transport. Strong supersaturation progressively
 // disables compression so the limiter cannot trap arbitrarily large columns.
 const requested=Math.max(available*boundedFraction*activation,excess*relaxation,0);
 const scale=RAIN_RESPONSE.condensationSoftRateMmPerDay*dt;
 const softened=scale*Math.log1p(requested/Math.max(1e-12,scale));
 const emergency=-Math.expm1(-Math.max(0,excess/Math.max(1e-9,capacity)-.25));
 return Math.min(available,softened+(requested-softened)*emergency);
}
export function regionalRainResponse(divergence,vertical,background,dt,subsidence=0){
 const p=RAIN_RESPONSE;
 const convergence=p.convergenceGain*Math.max(0,-divergence)*p.convergenceSeconds,orographic=p.orographicGainPerMps*Math.max(0,vertical);
 const ascent=p.convergenceSaturationPerDay*(-Math.expm1(-convergence/p.convergenceSaturationPerDay))+p.orographicSaturationPerDay*(-Math.expm1(-orographic/p.orographicSaturationPerDay));
 const descent=subsidence+p.convergenceGain*Math.max(0,divergence)*p.convergenceSeconds+p.descentGainPerMps*Math.max(0,-vertical);
 return {fraction:1-Math.exp(-dt*(background+Math.min(5,ascent))*Math.exp(-Math.min(3,descent))),ascent,descent};
}
// Monthly climatological proxies, not individual storms or resolved convection.
export const GLOBAL_RAIN_PARAMETERS=Object.freeze({basePerDay:.045,convectivePerDay:.32,frontalPerDay:.22,subtropicalDescent:.55});
// Longitude-dependent thermal equator, with circular smoothing over ~30 degrees.
export function seasonalThermalEquator(grid,context,temperature,month){
 const bins=72,weights=new Float64Array(bins),sums=new Float64Array(bins);
 const decl=23.44*Math.sin(2*Math.PI*(month-2.5)/12);
 // Bound the thermal weighting, not temperature or rainfall: isolated hot
 // cells must not determine an entire longitude band's convergence axis.
 for(let i=0;i<temperature.length;i++){
  const lat=context.latitude[i];if(Math.abs(lat)>32)continue;
  const p=grid.points[i],lon=Math.atan2(p[1],p[0]),b=Math.floor((lon+Math.PI)/(2*Math.PI)*bins)%bins;
  const reference=temperature[i]+CLIMATE_PARAMETERS.lapseRate*Math.max(0,grid.heights[i])/10;
  const w=grid.areas[i]*Math.exp(clamp((reference-25)/5,-6,3))*(context.oceanMask[i]?.65:1);
  weights[b]+=w;sums[b]+=w*lat;
 }
 const axis=Float64Array.from(weights,(_,b)=>{let w=0,v=0;for(let d=-6;d<=6;d++){const j=(b+d+bins)%bins,k=Math.exp(-.5*(d/2.5)**2);w+=weights[j]*k;v+=sums[j]*k;}return Math.max(-25,Math.min(25,.65*(w?v/w:0)+.35*decl));});
 return Float64Array.from(grid.points,p=>{const x=(Math.atan2(p[1],p[0])+Math.PI)/(2*Math.PI)*bins-.5,b=Math.floor(x),f=x-b;const local=axis[(b+bins)%bins]*(1-f)+axis[(b+1+bins)%bins]*f;
 const latitude=Math.asin(clamp(p[2]/Math.hypot(...p),-1,1))*180/Math.PI;
 return local*(1-clamp((Math.abs(latitude)-25)/25,0,1));});
}
// Monthly storm-track proxy: broad baroclinic zones, not individual cyclones.
export const STORM_TRACK_PARAMETERS=Object.freeze({diffusionKm2:125000,centerLatitude:48,seasonalShift:7,widthDegrees:17,contrastKPer100Km:.65,windMps:8});
export function stormTrackField(grid,context,temperature,winds,month){
 const n=temperature.length,p=STORM_TRACK_PARAMETERS;
 let field=Float64Array.from(temperature,(t,i)=>t+CLIMATE_PARAMETERS.lapseRate*Math.max(0,grid.heights[i])/10),next=new Float64Array(n);
 const rates=new Float64Array(n),coeff=context.edges.map(({i,j,d})=>{const width=2*(grid.areas[i]/grid.neighbors[i].length+grid.areas[j]/grid.neighbors[j].length)/d,k=width/d;rates[i]+=k/grid.areas[i];rates[j]+=k/grid.areas[j];return k;});
 const steps=Math.max(1,Math.ceil(p.diffusionKm2*rates.reduce((a,b)=>Math.max(a,b),0)/.5)),dt=p.diffusionKm2/steps;
 for(let pass=0;pass<steps;pass++){
  next.set(field);
  for(let k=0;k<context.edges.length;k++){const {i,j}=context.edges[k],q=dt*coeff[k]*(field[j]-field[i]);next[i]+=q/grid.areas[i];next[j]-=q/grid.areas[j];}
  [field,next]=[next,field];
 }
 const gradient=new Float64Array(n),weight=new Float64Array(n),frontogenesis=new Float64Array(n);
 for(const {i,j,d,ti,tj} of context.edges){
  const w=1/Math.max(1,d),g=100*Math.abs(field[i]-field[j])*w;
  const compression=Math.max(0,dot(winds[i],ti)+dot(winds[j],tj))*86.4*w;
  const signal=g*(1-Math.exp(-compression));
  gradient[i]+=g*w;gradient[j]+=g*w;frontogenesis[i]+=signal*w;frontogenesis[j]+=signal*w;weight[i]+=w;weight[j]+=w;
 }
 const season=Math.cos(2*Math.PI*(month-6)/12);
 return Float64Array.from(field,(_,i)=>{
  const lat=context.latitude[i],center=p.centerLatitude+p.seasonalShift*season*Math.sign(lat);
  const belt=Math.exp(-(((Math.abs(lat)-center)/p.widthDegrees)**2));
  const contrast=1-Math.exp(-gradient[i]/Math.max(weight[i],1e-12)/p.contrastKPer100Km);
  const westerly=Math.max(0,dot(winds[i],context.bases[i].east));
  const extratropical=clamp((Math.abs(lat)-20)/15,0,1);
  const frontalCompression=1-Math.exp(-frontogenesis[i]/Math.max(weight[i],1e-12)/p.contrastKPer100Km);
  return extratropical*(.35+.65*belt)*contrast*(.25+.75*(1-Math.exp(-westerly/p.windMps)))*(.5+.5*frontalCompression);
 });
}
export function globalRainDrivers(grid,context,temperature,winds,dynamics,month){
 const n=temperature.length,stormTrack=stormTrackField(grid,context,temperature,winds,month);
 const background=new Float64Array(n),subsidence=new Float64Array(n),convection=new Float64Array(n),fronts=new Float64Array(n);
 const p=GLOBAL_RAIN_PARAMETERS,axis=seasonalThermalEquator(grid,context,temperature,month);
 for(let i=0;i<n;i++){
  const lat=context.latitude[i],a=Math.abs(lat-axis[i]),div=dynamics.divergence[i]*86400;
  const convergence=clamp(-div/1.5,0,1),warmth=clamp((temperature[i]-12)/16,0,1);
  const tropical=Math.exp(-((a/28)**2)),solar=clamp(dailyInsolation(lat,month)/420,0,1);
  // Separate the tropical convergence prior from locally driven convection.
  const tropicalInfluence=1-clamp((Math.abs(lat)-25)/25,0,1);
  convection[i]=p.convectivePerDay*warmth*solar*(.25+.75*convergence)*(.25+.75*(tropicalInfluence*tropical+(1-tropicalInfluence)*convergence));
  fronts[i]=p.frontalPerDay*stormTrack[i]*(.5+.5*convergence);
  // Weak zonal prior only; local convergence reduces the subsidence proxy.
  const descent=clamp(div/1.5,0,1);
  subsidence[i]=p.subtropicalDescent*Math.exp(-(((a-27)/11)**2))*(.25+.75*descent)*(1-convergence);
  background[i]=p.basePerDay+convection[i]+fronts[i];
 }
 return {background,subsidence,convection,fronts,stormTrack};
}
function prepareLandWaterTerrain(grid,context){
 const n=grid.points.length,landCapacity=new Float64Array(n),slope=new Float64Array(n),gamma=new Float64Array(n);
 for(let i=0;i<n;i++)if(!context.oceanMask[i]){let w=0,h=0,s=0;for(let e=context.offsets[i];e<context.offsets[i+1];e++){const d=Math.max(1,context.distance[e])*1000,j=context.adjacent[e],dh=100*(grid.heights[i]-grid.heights[j]);w+=1/d;h+=dh/d;s+=(dh/d)**2/d;}slope[i]=w?Math.sqrt(s/w):0;const rel=w?h/w:0;landCapacity[i]=Math.max(60,Math.min(240,180-2200*slope[i]-Math.max(0,rel)*.07+Math.min(60,Math.max(0,-rel)*.12)));gamma[i]=.000665*101.3*Math.pow(Math.max(.1,(293-.0065*Math.max(0,grid.heights[i]*100))/293),5.26);}
 return {landCapacity,slope,gamma};
}
// Resolve broad mountain slopes separately from the terrain used for hydrology.
export const OROGRAPHIC_PARAMETERS=Object.freeze({diffusionKm2:20000,regionalWeight:.75});
export function regionalOrographicVelocity(grid,context,winds,local){
 const n=grid.points.length,p=OROGRAPHIC_PARAMETERS,area=grid.areas;
 let field=context.rainOrographicHeight;
 if(!field){
  field=Float64Array.from(grid.heights,(v,i)=>context.oceanMask[i]?0:Math.max(0,v*100));
  let next=new Float64Array(n);
  const rates=new Float64Array(n),coeff=context.edges.map(({i,j,d})=>{
   const k=2*(area[i]/grid.neighbors[i].length+area[j]/grid.neighbors[j].length)/(d*d);
   rates[i]+=k/area[i];rates[j]+=k/area[j];return k;
  });
  const steps=Math.max(1,Math.ceil(p.diffusionKm2*rates.reduce((a,b)=>Math.max(a,b),0)/.5)),dt=p.diffusionKm2/steps;
  for(let pass=0;pass<steps;pass++){
   next.set(field);
   for(let k=0;k<context.edges.length;k++){const {i,j}=context.edges[k],q=dt*coeff[k]*(field[j]-field[i]);next[i]+=q/area[i];next[j]-=q/area[j];}
   [field,next]=[next,field];
  }
  context.rainOrographicHeight=field;
 }
 const vertical=new Float64Array(n),weight=new Float64Array(n);
 for(const {i,j,d,ti,tj} of context.edges){
  const slope=(field[j]-field[i])/(1000*d),w=1/d;
  vertical[i]+=w*dot(winds[i],ti)*slope;
  vertical[j]-=w*dot(winds[j],tj)*slope;
  weight[i]+=w;weight[j]+=w;
 }
 return Float64Array.from(vertical,(v,i)=>p.regionalWeight*v/Math.max(weight[i],1e-12)+(1-p.regionalWeight)*local[i]);
}
export function prepareMonthlyMoistureCoefficients(grid,context,temperature,winds,month,sweeps){
 const n=grid.points.length,area=grid.areas,dt=DAYS[month]/sweeps,p=MOISTURE_PARAMETERS;
 const edges=context.edges,flux=new Float64Array(edges.length),rates=new Float64Array(n);
 // Cache geometry only: monthly eddy diffusivity depends on the current wind.
 const geometry=context.moistureMix??(context.moistureMix=Float64Array.from(edges,({i,j,d})=>(2*(area[i]/grid.neighbors[i].length+area[j]/grid.neighbors[j].length)/d)/d));
 const mix=Float64Array.from(edges,({i,j},k)=>{
  const speed=.5*(Math.hypot(...winds[i])+Math.hypot(...winds[j]));
  const activity=-Math.expm1(-speed/p.eddyWindScaleMps);
  return geometry[k]*(p.mixingKm2PerDay+p.eddyMixingKm2PerDay*activity);
 });
 const upstream=new Uint32Array(edges.length),aloftMix=new Float64Array(edges.length),aloftFlux=new Float64Array(edges.length),aloftUpstream=new Uint32Array(edges.length);
 // Free-tropospheric zonal return-flow proxy, blended with regional surface circulation.
 const upperWinds=grid.points.map((point,i)=>{const lat=context.latitude[i],a=Math.abs(lat),east=context.bases[i].east;
 const zonal=8*Math.tanh((a-18)/12)*Math.exp(-(((a-42)/38)**2));
 return winds[i].map((v,k)=>.45*v+zonal*east[k]);});
 const dynamics=atmosphericDiagnostics(grid,context,winds);
 const orographic=regionalOrographicVelocity(grid,context,winds,dynamics.orographicVerticalVelocity);
 const terrain=context.rainOrographicHeight;
 for(let k=0;k<edges.length;k++){
  const {i,j,d,ti,tj}=edges[k],velocity=.5*(dot(winds[i],ti)-dot(winds[j],tj));
  const width=2*(area[i]/grid.neighbors[i].length+area[j]/grid.neighbors[j].length)/d;
  // Mountain barriers attenuate cross-ridge exchange, never remove water.
  // Uphill advection is already reduced by terrainAdjustedWinds; do not apply it twice.
  const relief=Math.abs(terrain[j]-terrain[i]);
  const slope=relief/Math.max(1,d*1000);
  const barrier=(1-Math.exp(-relief/1200))*(1-Math.exp(-slope/.004));
  // Along-flow mixing is stronger; upper-layer exchange is not blocked by surface ridges.
  const alignment=Math.min(1,Math.abs(velocity)/Math.max(1,.5*(Math.hypot(...winds[i])+Math.hypot(...winds[j]))));
  mix[k]*=.65+.7*alignment;
  aloftMix[k]=mix[k];
  mix[k]*=1-.85*barrier;
  flux[k]=velocity*86.4*width;
  upstream[k]=flux[k]>=0?i:j;
  aloftFlux[k]=.5*(dot(upperWinds[i],ti)-dot(upperWinds[j],tj))*86.4*width;
  aloftUpstream[k]=aloftFlux[k]>=0?i:j;
  rates[i]+=Math.max(Math.max(0,flux[k])+mix[k],Math.max(0,aloftFlux[k])+aloftMix[k])/area[i];rates[j]+=Math.max(Math.max(0,-flux[k])+mix[k],Math.max(0,-aloftFlux[k])+aloftMix[k])/area[j];
 }
 let maxRate=0;for(const rate of rates)maxRate=Math.max(maxRate,rate);
 const substeps=Math.max(1,Math.ceil(dt*maxRate/p.maxExportFraction)),h=dt/substeps;
 const columns=prepareColumnFields(grid,context,temperature);
 const radiation=Float64Array.from(context.latitude,lat=>monthlySolarRadiation(lat,month)),fraction=new Float64Array(n),capacity=columns.lower.capacity,speed=new Float64Array(n);
 const {gamma}=context.landWaterTerrain??(context.landWaterTerrain=prepareLandWaterTerrain(grid,context));
 const snowFraction=new Float64Array(n),meltPotential=new Float64Array(n),petRadiation=new Float64Array(n),petWind=new Float64Array(n),petDenominator=new Float64Array(n);
 const drivers=globalRainDrivers(grid,context,temperature,winds,dynamics,month);
 const rainRates={convective:drivers.convection,frontal:drivers.fronts,orographic:Float64Array.from(orographic,v=>Math.min(2,RAIN_RESPONSE.orographicGainPerMps*Math.max(0,v)))};
 for(let i=0;i<n;i++){
  speed[i]=Math.hypot(...winds[i]);
  fraction[i]=regionalRainResponse(dynamics.divergence[i],orographic[i],drivers.background[i],dt,drivers.subsidence[i]).fraction;
  if(!context.oceanMask[i]){
   const t=temperature[i],g=gamma[i],u=referenceWindMps(speed[i]);
   snowFraction[i]=normalCdf(-t/SNOW_PDD_PARAMETERS.sigma);
   meltPotential[i]=expectedPositiveTemperature(t)*dt*SEASONAL_WATER_PARAMETERS.meltDegreeDay;
   if(t>0){
    const es=.6108*Math.exp(17.27*t/(t+237.3)),delta=4098*es/(t+237.3)**2;
    petRadiation[i]=.408*delta*PET_PARAMETERS.netRadiationFraction*radiation[i];petWind[i]=g*900/(t+273)*u*es;petDenominator[i]=delta+g*(1+.34*u);
   }
  }
 }
 return {columns,dynamics,upperWinds,flux,mix,aloftMix,aloftFlux,aloftUpstream,rainRates,steadyRainDrivers:{background:GLOBAL_RAIN_PARAMETERS.basePerDay,subsidence:drivers.subsidence,orographicVelocity:orographic,stormTrack:drivers.stormTrack},upstream,substeps,h,maxRate,fraction,capacity,speed,snowFraction,meltPotential,petRadiation,petWind,petDenominator};
}
// Only scratch arrays that never escape a monthly result may be reused.
function createMoistureWorkspace(n){return {averages:new Float64Array(n),humiditySum:new Float64Array(n),next:new Float64Array(n),upperNext:new Float64Array(n),cloudNext:new Float64Array(n),moistureConvergence:new Float64Array(n),regionalConvergence:new Float64Array(n),convergenceSum:new Float64Array(n)};}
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
