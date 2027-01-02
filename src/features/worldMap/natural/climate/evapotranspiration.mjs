import {MONTH_DAYS} from './environment-indicators.mjs';
export function thornthwaitePET(temperature,latitude){
 const I=temperature.reduce((s,t)=>s+(Math.max(0,t)/5)**1.514,0),a=6.75e-7*I**3-7.71e-5*I**2+.01792*I+.49239;
 return temperature.map((t,m)=>{
  if(t<=0||!I)return 0;
  const decl=23.44*Math.PI/180*Math.sin(2*Math.PI*(m-2.5)/12),lat=latitude*Math.PI/180;
  const length=24/Math.PI*Math.acos(Math.max(-1,Math.min(1,-Math.tan(lat)*Math.tan(decl))));
  const normal=t<26.5?16*(10*t/I)**a:-415.85+32.24*Math.min(t,38)-.43*Math.min(t,38)**2+Math.max(0,t-38)*6;
  return Math.max(0,normal*length/12*MONTH_DAYS[m]/30);
 });
}
// Priestley–Taylor-style equilibrium evaporation with estimated net radiation.
// Optional humidity and wind forcing use a reference-surface Penman–Monteith approximation.
// Reference-surface forcing: modeled circulation is not a measured 2 m wind.
export const PET_PARAMETERS=Object.freeze({netRadiationFraction:.45,referenceWindFactor:.65,maxReferenceWindMps:8});
export function referenceWindMps(wind){return Math.max(0,Math.min(PET_PARAMETERS.maxReferenceWindMps,wind*PET_PARAMETERS.referenceWindFactor));}
export function netRadiationFraction(rh=.65,cloudCover=0,snowCover=0){
 const albedo=.23*(1-snowCover)+.75*snowCover;
 return Math.max(0,(1-albedo)*(.75-.35*cloudCover)-.12*(.35+.65*(1-rh))*(1-.65*cloudCover));
}
export function potentialEvapotranspiration(temperature,latitude,{relativeHumidity,windMps,cloudCover,snowCover,elevationM=0}={}){
 const lat=latitude*Math.PI/180,pressure=101.3*Math.pow(Math.max(.1,(293-.0065*Math.max(0,elevationM))/293),5.26),gamma=.000665*pressure;
 return temperature.map((t,m)=>{
  if(t<=0)return 0;
  const decl=23.44*Math.PI/180*Math.sin(2*Math.PI*(m-2.5)/12);
  const h=Math.acos(Math.max(-1,Math.min(1,-Math.tan(lat)*Math.tan(decl))));
  const ra=Math.max(0,1361*86400/1e6/Math.PI*(h*Math.sin(lat)*Math.sin(decl)+Math.cos(lat)*Math.cos(decl)*Math.sin(h)));
  const rn=netRadiationFraction(relativeHumidity?.[m]??.65,cloudCover?.[m]??0,snowCover?.[m]??0)*ra,es=.6108*Math.exp(17.27*t/(t+237.3)),delta=4098*es/(t+237.3)**2;
  const rh=relativeHumidity?.[m],u=windMps?.[m];
  const daily=Number.isFinite(rh)&&Number.isFinite(u)?
   (.408*delta*rn+gamma*900/(t+273)*referenceWindMps(u)*es*(1-Math.max(0,Math.min(1,rh))))/(delta+gamma*(1+.34*referenceWindMps(u))):
   1.26*.408*delta*rn/(delta+gamma);
  return Math.max(0,daily)*MONTH_DAYS[m];
 });
}
