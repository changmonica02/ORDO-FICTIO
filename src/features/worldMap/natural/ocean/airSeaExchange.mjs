import {clamp} from '../../core/grid/sphericalField.mjs';
import {MOISTURE_PARAMETERS,COLUMN_THERMODYNAMICS,prepareColumnThermodynamics,saturationSpecificHumidity} from '../atmosphere/columnThermodynamics.mjs';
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
