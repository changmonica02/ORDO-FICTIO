import {CLIMATE_PARAMETERS} from './climateParameters.mjs';
import {MONTH_DAYS as DAYS} from './environment-indicators.mjs';
import {clamp} from '../../core/grid/sphericalField.mjs';
const YEAR_DAYS=DAYS.reduce((a,b)=>a+b,0);
export function annualInsolation(latitude){
 return DAYS.reduce((sum,days,m)=>sum+days*dailyInsolation(latitude,m),0)/YEAR_DAYS;
}
export function dailyInsolation(latitude,month,tilt=CLIMATE_PARAMETERS.axialTilt){
 const lat=latitude*Math.PI/180,decl=tilt*Math.PI/180*Math.sin(2*Math.PI*(month-2.5)/12);
 const a=Math.sin(lat)*Math.sin(decl),b=Math.cos(lat)*Math.cos(decl);
 const h=b<1e-12?(a>0?Math.PI:0):Math.acos(clamp(-a/b));
 return Math.max(0,CLIMATE_PARAMETERS.solarConstant/Math.PI*(h*Math.sin(lat)*Math.sin(decl)+Math.cos(lat)*Math.cos(decl)*Math.sin(h)));
}
