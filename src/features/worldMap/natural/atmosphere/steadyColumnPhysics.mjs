import {COLUMN_THERMODYNAMICS as P,saturationSpecificHumidity} from './columnThermodynamics.mjs';
import {netRadiationFraction} from '../climate/evapotranspiration.mjs';
const R=287.05,DAY=86400,clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
// All mass fluxes kg/m²/day; positive interface flux travels upwards.
// Hydrostatic thickness bounds the distance a parcel can travel in this
// two-box closure. Temperature perturbations are relative to the fixed
// environmental lapse profile, not a second change to surface temperature.
export function verticalColumnPhysics(lower,upper,surfacePressure,netUp,terrainW,subsidence){
 const tl=lower.temperature+273.15,tu=upper.temperature+273.15;
 const ti=(tl+tu)/2,pi=surfacePressure*P.lowerTop,rho=pi/(R*ti);
 const height=R*ti/P.gravity*Math.log(lower.pressure/upper.pressure);
 const w=netUp/(rho*DAY);
 const environmentalLapse=(tl-tu)/height,dryLapse=P.gravity/P.airHeatCapacity;
 const qs=saturationSpecificHumidity(lower.temperature,lower.pressure);
 const moistLapse=dryLapse*(1+P.latentHeat*qs/(R*tl))/(1+P.latentHeat**2*qs*.622/(P.airHeatCapacity*R*tl*tl));
 // Prior changes the relaxation time only for diagnosed subsidence;
 // it neither creates mass exchange nor directly scales precipitation.
 const tau=21600*(1+(w<0?clamp(subsidence,0,.25):0));
 const displacement=clamp(w*tau,-height,height);
 const regionalDelta=-displacement*(dryLapse-environmentalLapse);
 // Terrain is a lower-boundary displacement, distinct from the pressure
 // interface exchange. Remove the same-signed part already represented by it.
 const independentTerrain=terrainW-Math.sign(terrainW)*Math.min(Math.abs(terrainW),Math.sign(terrainW)===Math.sign(w)?Math.abs(w):0);
 // Parcel temperature anomaly relative to the environmental profile:
 // dry adiabatic ascent cools faster than the environment; descent warms.
 // Condensation heating remains implicit in the moisture solver.
 const terrainDisplacement=clamp(independentTerrain*21600,-height,height);
 const terrainDelta=-(clamp(displacement+terrainDisplacement,-height,height)-displacement)*(dryLapse-environmentalLapse);
 const deltaL=clamp(regionalDelta+terrainDelta,-12,12),deltaU=clamp(regionalDelta+.5*terrainDelta,-12,12);
 const tempL=clamp(lower.temperature+deltaL,-90,60),tempU=clamp(upper.temperature+deltaU,-90,60);
 const thetaL=(tempL+273.15)*(100000/lower.pressure)**(R/P.airHeatCapacity);
 const thetaU=(tempU+273.15)*(100000/upper.pressure)**(R/P.airHeatCapacity);
 return {w,deltaL,deltaU,capL:lower.airMass*saturationSpecificHumidity(tempL,lower.pressure),capU:upper.airMass*saturationSpecificHumidity(tempU,upper.pressure),
  dryStability:thetaU-thetaL,moistReduction:Math.max(0,dryLapse-moistLapse)*height,
  uplift:Math.max(0,w)+Math.max(0,independentTerrain),height};
}
// Conditional moisture instability is activated only as the lower box
// approaches saturation. The net mass exchange is never attenuated.
export function turbulentColumnPhysics(dryStability,moistReduction,rh,uplift,frontal,convective,storm,shear,out={}){
 const moist=clamp((rh-.65)/.35,0,1);
 const stability=dryStability-moist*moistReduction;
 const stable=1/(1+Math.max(0,stability)/6);
 const buoy=clamp(-stability/8,0,1);
 const lift=1-Math.exp(-Math.max(0,uplift)*15);
 const activity=clamp(.45*buoy+.3*lift+.7*frontal+.5*convective*moist+.1*shear,0,1);
 out.stability=stability;out.mixing=stable*(.025+.12*shear)+.24*activity;out.sigmaL=.015+.14*activity+.035*stable;
 out.sigmaU=.02+.12*activity+.16*storm;out.fallL=.3+.6*frontal+.8*convective*buoy+.55*lift;out.fallU=.2+.5*frontal+.65*convective*buoy;return out;
}
// PET uses the same vapour mixing ratio at surface pressure for VPD and
// diagnostic surface RH. Condensation uses parcel-effective layer capacity.
// No unmodelled sensible-heat source is credited to actual evaporation.
export function landEvaporativeDemand(surfaceRh,cloudCover,snowFraction,radiation,petBase,petDry,referenceFraction,out={}){
 const fraction=netRadiationFraction(clamp(surfaceRh,0,1),clamp(cloudCover,0,1),snowFraction),netMJ=fraction*radiation;
 const energy=netMJ/(P.latentHeat/1e6);
 const potential=Math.max(0,petBase*fraction/referenceFraction+petDry*(1-clamp(surfaceRh,0,1)));
 out.pet=Math.min(potential,energy);out.potential=potential;out.energy=energy;return out;
}
