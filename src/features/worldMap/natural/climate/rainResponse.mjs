import {clamp} from '../../core/grid/sphericalField.mjs';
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
