import {surfaceAirTemperature} from './thermalResponse.mjs';
import {clamp} from '../../core/grid/sphericalField.mjs';
import {classifyKoppen,KOPPEN_CODES} from './koppen-climate.mjs';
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
