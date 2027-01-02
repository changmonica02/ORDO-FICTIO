import {dot,clamp} from '../../core/grid/sphericalField.mjs';
import {CLIMATE_PARAMETERS} from './climateParameters.mjs';
import {dailyInsolation} from './insolation.mjs';
export const GLOBAL_RAIN_PARAMETERS=Object.freeze({basePerDay:.045,convectivePerDay:.32,frontalPerDay:.22,subtropicalDescent:.25});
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
  return extratropical*contrast*(.5+.5*belt)*(.6+.4*Math.max(1-Math.exp(-westerly/p.windMps),frontalCompression));
 });
}
export function globalRainDrivers(grid,context,temperature,winds,dynamics,month){
 const n=temperature.length,stormTrack=stormTrackField(grid,context,temperature,winds,month);
 const background=new Float64Array(n),subsidence=new Float64Array(n),convection=new Float64Array(n),fronts=new Float64Array(n);
 const p=GLOBAL_RAIN_PARAMETERS,axis=seasonalThermalEquator(grid,context,temperature,month);
 for(let i=0;i<n;i++){
  const lat=context.latitude[i],a=Math.abs(lat-axis[i]),div=dynamics.divergence[i]*86400;
  const convergence=clamp(-div/1.5,0,1),warmth=clamp((temperature[i]-12)/16,0,1);
  const tropical=Math.exp(-((a/16)**2)),solar=clamp(dailyInsolation(lat,month)/420,0,1);
  // Separate the tropical convergence prior from locally driven convection.
  const tropicalInfluence=1-clamp((Math.abs(lat)-25)/25,0,1);
  const tropicalLift=tropicalInfluence*tropical;
  const warmLand=context.oceanMask[i]?0:.35*warmth*solar;
  convection[i]=p.convectivePerDay*warmth*solar*(.2+.8*Math.max(convergence,.55*tropicalLift,warmLand));
  fronts[i]=p.frontalPerDay*stormTrack[i];
  // Weak zonal prior only; local convergence reduces the subsidence proxy.
  const descent=clamp(div/1.5,0,1);
  subsidence[i]=p.subtropicalDescent*Math.exp(-(((a-27)/11)**2))*(.55+.45*descent)*(1-convergence);
  background[i]=p.basePerDay+convection[i]+fronts[i];
 }
 return {background,subsidence,convection,fronts,stormTrack};
}
