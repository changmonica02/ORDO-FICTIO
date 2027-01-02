// Provisional potential-biome response curves; calibration is a separate step.
// Scores express relative suitability, not probabilities or observed vegetation.
const clamp=x=>Math.max(0,Math.min(1,x));
export function rising(x,low,high){if(!Number.isFinite(x)||!(high>low))throw RangeError('Invalid response curve');const v=clamp((x-low)/(high-low));return v*v*(3-2*v);}
export function falling(x,low,high){return 1-rising(x,low,high);}
export function optimum(x,a,b,c,d){return rising(x,a,b)*falling(x,c,d);}
// Miami potential NPP (Lieth): grams dry matter per square metre per year.
// This is a climate-only estimate, not carbon mass or observed productivity.
export function miamiNpp(mean,annual){
 if(!Number.isFinite(mean)||!Number.isFinite(annual)||annual<0)throw RangeError('Invalid NPP climate');
 const temperatureLimited=3000/(1+Math.exp(1.315-.119*mean));
 const precipitationLimited=3000*(-Math.expm1(-.000664*annual));
 return {temperatureLimited,precipitationLimited,potential:Math.min(temperatureLimited,precipitationLimited)};
}
