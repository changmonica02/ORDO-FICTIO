// Climatological snow water equivalent, not glacier dynamics.
export const SEASONAL_WATER_PARAMETERS=Object.freeze({maxYears:8,closureMm:.1,snowTemperature:-2,rainTemperature:2,meltDegreeDay:2});
export function snowfallFraction(t){
 const p=SEASONAL_WATER_PARAMETERS;
 return Math.max(0,Math.min(1,(p.rainTemperature-t)/(p.rainTemperature-p.snowTemperature)));
}
