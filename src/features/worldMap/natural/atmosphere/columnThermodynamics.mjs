import {clamp} from '../../core/grid/sphericalField.mjs';
export const MOISTURE_PARAMETERS=Object.freeze({vapourScaleHeightM:2200,exchangeWindFloorMps:1,bulkTransfer:.0013,mixingKm2PerDay:500,eddyMixingKm2PerDay:18000,eddyWindScaleMps:8,maxExportFraction:.65});
export function saturationVapourPressurePa(t){
 const x=clamp(t,-90,60);
 return 611.2*Math.exp((x>=0?17.67:22.46)*x/(x+(x>=0?243.5:272.62)));
}
// Effective two-layer pressure coordinates, not a resolved vertical atmosphere.
export const COLUMN_THERMODYNAMICS=Object.freeze({gravity:9.80665,seaLevelPressurePa:101325,airHeatCapacity:1004,latentHeat:2.5e6,lowerBottom:1,lowerTop:.75,upperTop:.45,referenceLapseKPerKm:6.5});
export function prepareColumnThermodynamics(t,elevationM=0,{singleLayer=false}={}){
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
 return {surfacePressure,lower:layer(p.lowerBottom,p.lowerTop),upper:singleLayer?null:layer(p.lowerTop,p.upperTop)};
}
// Monthly structure-of-arrays cache; all water masses are kg/m² (= mm).
export function prepareColumnFields(grid,context,temperature,{singleLayer=false}={}){
 const n=temperature.length,keys=['pressure','airMass','temperature','capacity','capacityDerivative','heatCapacity','potentialTemperature','latentWarming'];
 const lower=Object.fromEntries(keys.map(k=>[k,new Float64Array(n)])),upper=singleLayer?null:Object.fromEntries(keys.map(k=>[k,new Float64Array(n)])),surfacePressure=new Float64Array(n);
 for(let i=0;i<n;i++){
  const c=prepareColumnThermodynamics(temperature[i],context.oceanMask[i]?0:grid.heights[i]*100,{singleLayer});
  surfacePressure[i]=c.surfacePressure;
  for(const [src,dst] of (singleLayer?[[c.lower,lower]]:[[c.lower,lower],[c.upper,upper]])){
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
