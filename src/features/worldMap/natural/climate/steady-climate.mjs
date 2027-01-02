import {classifyMonthlyClimate,attachMonthlyLandWater,prepareParameterizedThermalClimate,prepareMonthlyMoistureCoefficients,prepareOceanExchange} from './monthly-climate.mjs';
import {verticalColumnPhysics,turbulentColumnPhysics,landEvaporativeDemand} from '../atmosphere/steadyColumnPhysics.mjs';
import {COLUMN_THERMODYNAMICS,saturationSpecificHumidity} from '../atmosphere/columnThermodynamics.mjs';
import {PET_PARAMETERS} from './evapotranspiration.mjs';
import {monthlySolarRadiation} from './solarRadiation.mjs';
export const STEADY_RAIN_PARAMETERS=Object.freeze({humidityThreshold:.5,convectiveThreshold:.75,condensationDays:1.5,supersaturationDays:.75,softRate:35});
export const STEADY_CIRCULATION_PARAMETERS=Object.freeze({stormMixGain:1,backgroundMixGain:1.5,oceanCondensationEfficiency:.75,convergenceGain:.35,convergenceScale:.8,descentGain:.35});
// Relaxed column energy closure, not a prognostic surface energy budget.
const LATENT_J=COLUMN_THERMODYNAMICS.latentHeat;
const HEAT_RELAX_DAYS=.25,MAX_HEAT_ANOMALY_K=3;
const boundedHeat=(joules,capacity)=>Math.max(-MAX_HEAT_ANOMALY_K,Math.min(MAX_HEAT_ANOMALY_K,HEAT_RELAX_DAYS*joules/Math.max(1,capacity)));
const days=[31,28,31,30,31,30,31,31,30,31,30,31];
export const STEADY_TERRAIN_PARAMETERS=Object.freeze({localWeight:.25,regionalWeight:.5,broadWeight:.25,regionalDiffusionKm2:20000,broadDiffusionKm2:80000,leeGainPerMps:3});
const terrainDot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
// Smooth elevation, never precipitation; cache geometry and terrain across months.
export function prepareSteadyTerrain(grid,context){
 if(context.steadyTerrain)return context.steadyTerrain;
 const p=STEADY_TERRAIN_PARAMETERS,n=grid.points.length,area=grid.areas,edges=context.edges;
 const local=Float64Array.from(grid.heights,(v,i)=>context.oceanMask[i]?0:Math.max(0,v*100));
 const rates=new Float64Array(n),coeff=Float64Array.from(edges,({i,j,d})=>{
  const k=2*(area[i]/grid.neighbors[i].length+area[j]/grid.neighbors[j].length)/(d*d);
  rates[i]+=k/area[i];rates[j]+=k/area[j];return k;
 });
 const maxRate=rates.reduce((a,b)=>Math.max(a,b),0);
 const smooth=(initial,diffusion)=>{
  let field=initial.slice(),next=new Float64Array(n);
  const steps=Math.max(1,Math.ceil(diffusion*maxRate/.5)),dt=diffusion/steps;
  for(let pass=0;pass<steps;pass++){
   next.set(field);
   for(let k=0;k<edges.length;k++){const {i,j}=edges[k],q=dt*coeff[k]*(field[j]-field[i]);next[i]+=q/area[i];next[j]-=q/area[j];}
   [field,next]=[next,field];
  }
  return field;
 };
 const regional=smooth(local,p.regionalDiffusionKm2),broad=smooth(regional,p.broadDiffusionKm2-p.regionalDiffusionKm2);
 const blended=Float64Array.from(local,(v,i)=>p.localWeight*v+p.regionalWeight*regional[i]+p.broadWeight*broad[i]);
 const weight=new Float64Array(n),gradient=Array.from({length:n},()=>[0,0,0]);
 for(const {i,j,d,ti,tj} of edges){
  const slope=(blended[j]-blended[i])/(1000*d),w=1/d;
  for(let k=0;k<3;k++){gradient[i][k]+=w*ti[k]*slope;gradient[j][k]-=w*tj[k]*slope;}
  weight[i]+=w;weight[j]+=w;
 }
 for(let i=0;i<n;i++)for(let k=0;k<3;k++)gradient[i][k]/=Math.max(weight[i],1e-12);
 return context.steadyTerrain={local,regional,broad,gradient};
}
// Advect descending-air influence downwind with distance-dependent decay.
function regionalRainShadow(grid,context,winds,vertical){
 const n=grid.points.length,{offsets,adjacent,distance,directions}=context;
 const local=Float64Array.from(vertical,v=>Math.max(0,-v));
 let field=local.slice(),next=local.slice();
 for(let pass=0;pass<16;pass++){
  for(let i=0;i<n;i++){
   let sum=0,weight=0;
   for(let e=offsets[i];e<offsets[i+1];e++){
    const k=e*3,j=adjacent[e],d=distance[e];
    const upstream=Math.max(0,-(winds[i][0]*directions[k]+winds[i][1]*directions[k+1]+winds[i][2]*directions[k+2]));
    const w=upstream/d;weight+=w;sum+=w*field[j]*Math.exp(-d/350);
   }
   const recovery=Math.exp(-12*Math.max(0,vertical[i]));
   next[i]=context.oceanMask[i]?0:Math.max(local[i],weight>0?recovery*sum/weight:0);
  }
  [field,next]=[next,field];
 }
 return field;
}
export function steadyTerrainVelocity(grid,context,winds){
 const {gradient}=prepareSteadyTerrain(grid,context);
 return Float64Array.from(gradient,(g,i)=>terrainDot(g,winds[i]));
}
// Positive nonlinear local sinks; paired edge fluxes cancel exactly globally.
// Single column prototype: PET-limited same-month liquid rain recycling, not coupled hydrology.
// Four conserved water reservoirs in two air layers; monthly fixed-point solve.
function prepareTwoLayer(grid,context,temperature,sst,winds,month,unblockedWinds){
 const n=grid.points.length,area=grid.areas,c=prepareMonthlyMoistureCoefficients(grid,context,temperature,winds,month,days[month],{singleLayer:false});
 const offsets=new Uint32Array(n+1);
 for(const {i,j} of context.edges){offsets[i+1]++;offsets[j+1]++;}
 for(let i=0;i<n;i++)offsets[i+1]+=offsets[i];
 const cursor=offsets.slice(),neighbors=new Uint32Array(offsets[n]),lo=new Float64Array(offsets[n]),hi=new Float64Array(offsets[n]),dl=new Float64Array(n),du=new Float64Array(n),div=new Float64Array(n);
 // Project the combined layer mass flux onto a divergence-free spherical graph.
 const ml=c.columns.lower.airMass,mu=c.columns.upper.airMass,edges=context.edges;
 const fl=new Float64Array(edges.length),fu=new Float64Array(edges.length),w=new Float64Array(edges.length),rhs=new Float64Array(n),diag=new Float64Array(n);
 for(let k=0;k<edges.length;k++){const {i,j,d}=edges[k];const a=.5*(ml[i]+ml[j]),b=.5*(mu[i]+mu[j]);fl[k]=c.flux[k]*a;fu[k]=c.aloftFlux[k]*b;w[k]=2*(area[i]/grid.neighbors[i].length+area[j]/grid.neighbors[j].length)/(d*d);const q=fl[k]+fu[k];rhs[i]+=q;rhs[j]-=q;diag[i]+=w[k];diag[j]+=w[k];}
 const ei=Uint32Array.from(edges,e=>e.i),ej=Uint32Array.from(edges,e=>e.j);
 const phi=new Float64Array(n),rr=rhs.slice(),z=Float64Array.from(rr,(v,i)=>v/diag[i]),dir=z.slice(),ap=new Float64Array(n);
 const dot=(a,b)=>{let sum=0;for(let i=0;i<a.length;i++)sum+=a[i]*b[i];return sum;};let rz=dot(rr,z),norm=Math.sqrt(dot(rhs,rhs)),projectionIterations=0;
 for(;projectionIterations<1500&&Math.sqrt(dot(rr,rr))>Math.max(1e-8,norm*1e-9);projectionIterations++){
  ap.fill(0);for(let k=0;k<edges.length;k++){const i=ei[k],j=ej[k],q=w[k]*(dir[i]-dir[j]);ap[i]+=q;ap[j]-=q;}
  const den=dot(dir,ap);if(!(den>0))break;const alpha=rz/den;
  for(let i=0;i<n;i++){phi[i]+=alpha*dir[i];rr[i]-=alpha*ap[i];z[i]=rr[i]/diag[i];}
  const next=dot(rr,z),beta=next/rz;for(let i=0;i<n;i++)dir[i]=z[i]+beta*dir[i];rz=next;
 }
 const massDivL=new Float64Array(n),massDivU=new Float64Array(n),projectedLowerFlux=new Float64Array(edges.length),projectedUpperFlux=new Float64Array(edges.length);
 for(let k=0;k<edges.length;k++){const {i,j}=edges[k];const correction=w[k]*(phi[i]-phi[j]);
  // Allocate the correction by layer mass, with reduced lower-layer
  // mobility across terrain. The two shares sum to the full correction.
  const lowerMobility=.5*(ml[i]+ml[j])*Math.max(.1,Math.min(1,c.mix[k]/Math.max(1e-12,c.aloftMix[k])));
  const upperMobility=.5*(mu[i]+mu[j]),share=lowerMobility/(lowerMobility+upperMobility);
  fl[k]-=share*correction;fu[k]-=(1-share)*correction;
  projectedLowerFlux[k]=fl[k];projectedUpperFlux[k]=fu[k];massDivL[i]+=fl[k]/area[i];massDivL[j]-=fl[k]/area[j];massDivU[i]+=fu[k]/area[i];massDivU[j]-=fu[k]/area[j];}
 // Reconstruct tangent wind estimates from projected edge mass fluxes.
 // Transport itself continues to use the conservative edge fluxes.
 const projectedWind=(flux,mass)=>{
  const sums=Array.from({length:n},()=>[0,0,0,0,0]);
  const add=(i,t,v,w)=>{const x=terrainDot(t,context.bases[i].east),y=terrainDot(t,context.bases[i].north),q=sums[i];q[0]+=w*x*x;q[1]+=w*x*y;q[2]+=w*y*y;q[3]+=w*x*v;q[4]+=w*y*v;};
  for(let k=0;k<edges.length;k++){const {i,j,d,ti,tj}=edges[k],width=2*(area[i]/grid.neighbors[i].length+area[j]/grid.neighbors[j].length)/d;
   const velocity=flux[k]/Math.max(1e-12,86.4*width*.5*(mass[i]+mass[j]));
   add(i,ti,velocity,width);add(j,tj,-velocity,width);
  }
  return sums.map(([a,b,c,d,e],i)=>{const reg=Math.max(1e-12,(a+c)*1e-10);a+=reg;c+=reg;const det=a*c-b*b,x=(c*d-b*e)/det,y=(a*e-b*d)/det;return context.bases[i].east.map((v,k)=>x*v+y*context.bases[i].north[k]);});
 };
 const projectedLowerWinds=projectedWind(fl,ml),projectedUpperWinds=projectedWind(fu,mu);
 const massResidual=massDivL.reduce((v,x,i)=>v+area[i]*Math.abs(x+massDivU[i]),0)/Math.max(1,massDivL.reduce((v,x,i)=>v+area[i]*Math.abs(x),0));
 // Only terrain-adjusted cross-slope transport lifts parcels. The removed
 // component is diagnostic, not an additional source of vertical mass.
 const vertical=steadyTerrainVelocity(grid,context,projectedLowerWinds);
 const potentialTerrainVertical=steadyTerrainVelocity(grid,context,unblockedWinds);
 const adjustedTerrainVertical=steadyTerrainVelocity(grid,context,winds);
 const blockedTerrainVertical=Float64Array.from(adjustedTerrainVertical,(v,i)=>potentialTerrainVertical[i]-v);
 const projectionTerrainDelta=Float64Array.from(vertical,(v,i)=>v-adjustedTerrainVertical[i]);
 const storm=c.steadyRainDrivers.stormTrack;
 for(let k=0;k<context.edges.length;k++){
  const {i,j}=context.edges[k],f=fl[k],g=fu[k],mix=c.mix[k]*(1.5+.5*(storm[i]+storm[j])),mixU=c.aloftMix[k]*(1.5+.5*(storm[i]+storm[j]));
  const lf=Math.max(0,f)/ml[i]+mix*2*ml[j]/(ml[i]+ml[j]),lb=Math.max(0,-f)/ml[j]+mix*2*ml[i]/(ml[i]+ml[j]),uf=Math.max(0,g)/mu[i]+mixU*2*mu[j]/(mu[i]+mu[j]),ub=Math.max(0,-g)/mu[j]+mixU*2*mu[i]/(mu[i]+mu[j]);
  dl[i]+=lf/area[i];dl[j]+=lb/area[j];du[i]+=uf/area[i];du[j]+=ub/area[j];div[i]+=f/area[i];div[j]-=f/area[j];
  let p=cursor[i]++;neighbors[p]=j;lo[p]=lb/area[i];hi[p]=ub/area[i];
  p=cursor[j]++;neighbors[p]=i;lo[p]=lf/area[j];hi[p]=uf/area[j];
 }
 const arrays=Object.fromEntries(['eq','exchange','netUp','netDown','petBase','petDry','recycle','capL','capU','surfaceCap','energy','radiation','dryStability','moistReduction','uplift','shear','verticalMps','deltaL','deltaU','massCellResidual','sensibleHeat'].map(k=>[k,new Float64Array(n)]));
 const {eq,exchange,netUp,netDown,petBase,petDry,recycle,capL,capU,surfaceCap,energy,radiation,dryStability,moistReduction,uplift,shear,verticalMps,deltaL,deltaU,massCellResidual,sensibleHeat}=arrays;
 for(let i=0;i<n;i++){
  const l=c.columns.lower,u=c.columns.upper;
  const layer=f=>({temperature:f.temperature[i],pressure:f.pressure[i],airMass:f.airMass[i]});
  const v=verticalColumnPhysics(layer(l),layer(u),c.columns.surfacePressure[i],-massDivL[i],vertical[i],c.steadyRainDrivers.subsidence[i]);
  netUp[i]=Math.max(0,-massDivL[i]);netDown[i]=Math.max(0,massDivL[i]);
  capL[i]=v.capL;capU[i]=v.capU;dryStability[i]=v.dryStability;moistReduction[i]=v.moistReduction;uplift[i]=v.uplift;verticalMps[i]=v.w;deltaL[i]=v.deltaL;deltaU[i]=v.deltaU;massCellResidual[i]=massDivL[i]+massDivU[i];
  shear[i]=Math.min(1,Math.hypot(...projectedUpperWinds[i].map((x,k)=>x-projectedLowerWinds[i][k]))/15);
  surfaceCap[i]=ml[i]*saturationSpecificHumidity(temperature[i],c.columns.surfacePressure[i]);
  radiation[i]=monthlySolarRadiation(context.latitude[i],month);
  energy[i]=Math.max(0,(.65*radiation[i]+1.5)/2.5);
  if(context.oceanMask[i]){const e=prepareOceanExchange(sst[i],temperature[i],c.speed[i],{surfacePressure:c.columns.surfacePressure[i],lower:{airMass:l.airMass[i]}});eq[i]=e.equilibrium;exchange[i]=e.rate;sensibleHeat[i]=Math.min(energy[i]*LATENT_J,e.sensibleJPerM2PerDay);energy[i]=Math.max(0,energy[i]-sensibleHeat[i]/LATENT_J);}
  else {recycle[i]=(.25+.45*Math.max(0,Math.min(1,temperature[i]/20)))*(1-c.snowFraction[i]);if(temperature[i]>0&&c.petDenominator[i]>0){petBase[i]=c.petRadiation[i]/c.petDenominator[i];petDry[i]=c.petWind[i]/c.petDenominator[i];}}
 }
 return {c,offsets,neighbors,lo,hi,dl,du,...arrays,projectedLowerWinds,projectedUpperWinds,projectedLowerFlux,projectedUpperFlux,terrainVertical:vertical,potentialTerrainVertical,adjustedTerrainVertical,projectionTerrainDelta,blockedTerrainVertical,massResidual,projectionIterations};
}
// Integrate positive supersaturation of a uniform subgrid RH distribution.
export function subgridCondensation(r,width,factor){
 const x=r-1;const excess=x<=-width?0:x>=width?x:(x+width)*(x+width)/(4*width);
 return excess/Math.max(1e-9,r)*factor;
}
export function steadyMoisture(grid,context,temperature,sst,winds,month,{initial=null,maxIterations=3000,tolerance=1e-7,onProgress=null,unblockedWinds=winds,landWaterSupply=null,prepared=null}={}){
 if(!Number.isInteger(maxIterations)||maxIterations<1||!Number.isFinite(tolerance)||tolerance<=0)throw Error('Invalid moisture convergence parameters');
 const start=performance.now(),n=grid.points.length,area=grid.areas,wet=context.oceanMask,D=days[month];
 const {c,offsets,neighbors,lo,hi,dl,du,eq,exchange,netUp,netDown,petBase,petDry,recycle,capL,capU,surfaceCap,energy,radiation,dryStability,moistReduction,uplift,shear,verticalMps,deltaL,deltaU,massCellResidual,sensibleHeat,projectedLowerWinds,projectedUpperWinds,projectedLowerFlux,projectedUpperFlux,terrainVertical,potentialTerrainVertical,adjustedTerrainVertical,projectionTerrainDelta,blockedTerrainVertical,massResidual,projectionIterations}=prepared??prepareTwoLayer(grid,context,temperature,sst,winds,month,unblockedWinds);
 if(landWaterSupply&&(landWaterSupply.length!==n||!landWaterSupply.every(v=>Number.isFinite(v)&&v>=0)))throw Error('Invalid land water supply');
 const lc=c.columns.lower,uc=c.columns.upper,L=Float64Array.from(initial?.water??initial??capL),U=Float64Array.from(initial?.upper??capU),CL=Float64Array.from(initial?.cloudLower??new Float64Array(n)),CU=Float64Array.from(initial?.cloudUpper??initial?.cloud??new Float64Array(n));
 const thetaFactorL=Float64Array.from(lc.pressure,p=>(100000/p)**(287.05/1004)),thetaFactorU=Float64Array.from(uc.pressure,p=>(100000/p)**(287.05/1004));
 const localState={},turbulenceState={},demandState={};
 const local=(i,l,u,cl,cu)=>{
  // Bounded local thermal closure. Freeze the resulting coefficients for
  // the block solve; the full water residual uses the same closure.
  let heatL=boundedHeat(sensibleHeat[i],lc.heatCapacity[i]),heatU=0;
  let effectiveL,effectiveU,rl,ru,t,evL,evU,re,heatResidual;
  const surfaceRh=Math.min(1,l/Math.max(1e-9,surfaceCap[i]));
  for(let pass=0;pass<3;pass++){
   effectiveL=lc.airMass[i]*saturationSpecificHumidity(lc.temperature[i]+deltaL[i]+heatL,lc.pressure[i]);
   effectiveU=uc.airMass[i]*saturationSpecificHumidity(uc.temperature[i]+deltaU[i]+heatU,uc.pressure[i]);
   rl=l/Math.max(1e-9,effectiveL);ru=u/Math.max(1e-9,effectiveU);
   const stability=dryStability[i]+heatU*thetaFactorU[i]-heatL*thetaFactorL[i];
   t=turbulentColumnPhysics(stability,moistReduction[i],rl,uplift[i],c.rainRates.frontal[i],c.rainRates.convective[i],c.steadyRainDrivers.stormTrack[i],shear[i],turbulenceState);
   evL=Math.min(Math.max(0,1-rl)/.75,Math.max(0,effectiveL-l)/Math.max(1e-9,cl)/.75);
   evU=Math.min(Math.max(0,1-ru)/.75,Math.max(0,effectiveU-u)/Math.max(1e-9,cu)/.75);
   re=Math.min(.9,Math.max(0,1-rl)*.8,Math.max(0,(effectiveL-l)/.75-evL*cl)/Math.max(1e-9,cl*t.fallL));
   const targetL=boundedHeat(sensibleHeat[i]-LATENT_J*(evL+re*t.fallL)*cl,lc.heatCapacity[i]),targetU=boundedHeat(-LATENT_J*evU*cu,uc.heatCapacity[i]);
   heatResidual=Math.max(Math.abs(targetL-heatL),Math.abs(targetU-heatU));
   if(pass===2||heatResidual<.001)break;
   heatL=.5*(heatL+targetL);heatU=.5*(heatU+targetU);
  }
  const mix=lc.airMass[i]*t.mixing,up=(mix+netUp[i])/lc.airMass[i],down=(mix+netDown[i])/uc.airMass[i];
  const derivativeAt=(capacity,temp,pressure,mass)=>{const x=Math.max(-90,Math.min(60,temp)),q=capacity/mass;return capacity*(1+.378*q/.622)*(x>=0?17.67*243.5/(x+243.5)**2:22.46*272.62/(x+272.62)**2);};
  const kl=subgridCondensation(rl,t.sigmaL,1/(.75*(1+derivativeAt(effectiveL,lc.temperature[i]+deltaL[i]+heatL,lc.pressure[i],lc.airMass[i])*lc.latentWarming[i])));
  const ku=subgridCondensation(ru,t.sigmaU,1/(.75*(1+derivativeAt(effectiveU,uc.temperature[i]+deltaU[i]+heatU,uc.pressure[i],uc.airMass[i])*uc.latentWarming[i])));
  const demand=wet[i]||temperature[i]<=0?Object.assign(demandState,{pet:0,potential:0,energy:0}):landEvaporativeDemand(surfaceRh,1-Math.exp(-(cl+cu)/.2),c.snowFraction[i],radiation[i],petBase[i],petDry[i],PET_PARAMETERS.netRadiationFraction,demandState);
  const land=wet[i]?0:Math.min(demand.pet,landWaterSupply?Math.max(0,landWaterSupply[i])/D:recycle[i]*cl*t.fallL*(1-re));
  localState.heatResidual=heatResidual;localState.heatL=heatL;localState.heatU=heatU;localState.effectiveL=effectiveL;localState.effectiveU=effectiveU;localState.up=up;localState.down=down;localState.kl=kl;localState.ku=ku;localState.evL=evL;localState.evU=evU;localState.re=re;localState.land=land;localState.surfaceRh=surfaceRh;localState.pet=demand.pet;localState.unlimitedPet=demand.potential;localState.landEnergy=demand.energy;localState.stability=t.stability;localState.fallL=t.fallL;localState.fallU=t.fallU;return localState;
 };
 const incomingState={};
 const incoming=(i)=>{let il=0,iu=0,icl=0,icu=0;for(let j=offsets[i];j<offsets[i+1];j++){const v=neighbors[j];il+=lo[j]*L[v];iu+=hi[j]*U[v];icl+=lo[j]*CL[v];icu+=hi[j]*CU[v];}incomingState.il=il;incomingState.iu=iu;incomingState.icl=icl;incomingState.icu=icu;return incomingState;};
 let residual=Infinity,relativeBudgetError=Infinity,iterations=0;
 const total=area.reduce((a,b)=>a+b,0);
 const cellResidual=new Float64Array(n),cellWaterResidual=new Float64Array(n);
 const oceanAt=i=>Math.min(energy[i],exchange[i]*Math.max(0,eq[i]-L[i]));
 for(;iterations<maxIterations;iterations++){
  for(let k=0;k<n;k++){
   const i=iterations%2?k:n-1-k,{il,iu,icl,icu}=incoming(i);
   const {kl,ku,evL,evU,re,land,up,down,fallL,fallU}=local(i,L[i],U[i],CL[i],CU[i]);
   const raw=exchange[i]*Math.max(0,eq[i]-L[i]),active=wet[i]&&raw>0&&raw<energy[i]?exchange[i]:0,limited=wet[i]&&raw>=energy[i]?energy[i]:0;
   const al=dl[i]+up+kl+active,au=du[i]+down+ku,acl=dl[i]+evL+fallL+up,acu=du[i]+evU+fallU+down;
   const bl=il+land+active*eq[i]+limited,bu=iu,returnL=evL+re*fallL;
   // Eliminate upper and lower clouds from the four-reservoir M-matrix.
   const cloudDown=down+fallU,cloudDet=acl*acu-up*cloudDown;
   if(!(cloudDet>0))throw Error('Invalid two-layer cloud determinant '+i);
   const cl0=(acu*icl+cloudDown*icu)/cloudDet,clL=acu*kl/cloudDet,clU=cloudDown*ku/cloudDet;
   const cu0=(up*icl+acl*icu)/cloudDet,cuL=up*kl/cloudDet,cuU=acl*ku/cloudDet;
   const a=al-returnL*clL,b=down+returnL*clU;
   const d=au-evU*cuU,e=up+evU*cuL;
   const x=bl+returnL*cl0,y=bu+evU*cu0,det=a*d-b*e;
   if(!(det>0))throw Error('Invalid two-layer local determinant '+i);
   const l=(x*d+b*y)/det,u=(a*y+e*x)/det,cu=cu0+cuL*l+cuU*u,cl=cl0+clL*l+clU*u;
   if(!Number.isFinite(l+u+cl+cu)||Math.min(l,u,cl,cu)<0)throw Error('Invalid two-layer state '+i);
   // Damped Picard: nonlinear cloud/evaporation rates can oscillate at .55.
   L[i]+=.2*(l-L[i]);U[i]+=.2*(u-U[i]);CL[i]+=.2*(cl-CL[i]);CU[i]+=.2*(cu-CU[i]);
  }
  if(iterations%10===9||iterations===maxIterations-1){
   let abs=0,net=0,scale=0;
   for(let i=0;i<n;i++){
    const {il,iu,icl,icu}=incoming(i),{kl,ku,evL,evU,re,land,up,down,fallL,fallU}=local(i,L[i],U[i],CL[i],CU[i]);
    const ocean=oceanAt(i),rain=fallL*CL[i]*(1-re);
    const rL=il-dl[i]*L[i]+ocean+land-up*L[i]+down*U[i]-kl*L[i]+(evL+re*fallL)*CL[i],
     rU=iu-du[i]*U[i]+up*L[i]-down*U[i]-ku*U[i]+evU*CU[i],
     rCL=icl-dl[i]*CL[i]+kl*L[i]+(down+fallU)*CU[i]-(evL+fallL+up)*CL[i],
     rCU=icu-du[i]*CU[i]+ku*U[i]+up*CL[i]-(evU+fallU+down)*CU[i];
    cellResidual[i]=Math.abs(rL)+Math.abs(rU)+Math.abs(rCL)+Math.abs(rCU);cellWaterResidual[i]=rL+rU+rCL+rCU;
    abs+=area[i]*cellResidual[i];net+=area[i]*(ocean+land-rain);scale+=area[i]*(ocean+land+rain);
   }
   residual=abs/Math.max(1,scale);relativeBudgetError=Math.abs(net)/Math.max(1,scale);
   if(iterations%50===49||residual<tolerance)onProgress?.({iterations:iterations+1,residual,relativeBudgetError});
   if(residual<tolerance&&relativeBudgetError<tolerance){iterations++;break;}
  }
 }
 const fields=Object.fromEntries(['precipitation','pet','landEvaporation','oceanEvaporation','relativeHumidity','effectiveLowerRh','effectiveUpperRh','landEnergyMmPerDay','unlimitedPet','condensation','cloudReevaporation','rainReevaporation','stability','condensationLower','condensationUpper','cloudSedimentationUpper','cloudSedimentationLower','thermalFeedbackLowerK','thermalFeedbackUpperK','feedbackCapacityLower','feedbackCapacityUpper','thermalClosureResidualK'].map(k=>[k,new Float64Array(n)]));
 let sensibleGlobal=0,ocean=0,land=0,rain=0,landRain=0,oceanRain=0,condensation=0,reevaporation=0,maxCellResidual=0,maxMassCellResidual=0,maxEnergyExcess=0;
 for(let i=0;i<n;i++){
  const r=local(i,L[i],U[i],CL[i],CU[i]),a=area[i];sensibleGlobal+=a*sensibleHeat[i];
  fields.precipitation[i]=D*r.fallL*CL[i]*(1-r.re);fields.pet[i]=D*r.pet;fields.landEvaporation[i]=D*r.land;fields.oceanEvaporation[i]=D*oceanAt(i);fields.relativeHumidity[i]=r.surfaceRh;
  fields.effectiveLowerRh[i]=L[i]/Math.max(1e-9,r.effectiveL);fields.effectiveUpperRh[i]=U[i]/Math.max(1e-9,r.effectiveU);fields.thermalClosureResidualK[i]=r.heatResidual;fields.thermalFeedbackLowerK[i]=r.heatL;fields.thermalFeedbackUpperK[i]=r.heatU;fields.feedbackCapacityLower[i]=r.effectiveL;fields.feedbackCapacityUpper[i]=r.effectiveU;fields.landEnergyMmPerDay[i]=r.landEnergy;fields.unlimitedPet[i]=D*r.unlimitedPet;fields.stability[i]=r.stability;
  fields.condensationLower[i]=D*r.kl*L[i];fields.condensationUpper[i]=D*r.ku*U[i];fields.cloudSedimentationUpper[i]=D*r.fallU*CU[i];fields.cloudSedimentationLower[i]=D*r.fallL*CL[i];fields.condensation[i]=fields.condensationLower[i]+fields.condensationUpper[i];fields.cloudReevaporation[i]=D*(r.evL*CL[i]+r.evU*CU[i]);fields.rainReevaporation[i]=D*r.re*r.fallL*CL[i];
  condensation+=a*fields.condensation[i];reevaporation+=a*(fields.cloudReevaporation[i]+fields.rainReevaporation[i]);
  maxCellResidual=Math.max(maxCellResidual,cellResidual[i]);maxMassCellResidual=Math.max(maxMassCellResidual,Math.abs(massCellResidual[i]));
  maxEnergyExcess=Math.max(maxEnergyExcess,r.land-r.landEnergy,oceanAt(i)-energy[i]);
  ocean+=a*fields.oceanEvaporation[i];land+=a*fields.landEvaporation[i];rain+=a*fields.precipitation[i];if(wet[i])oceanRain+=a*fields.precipitation[i];else landRain+=a*fields.precipitation[i];
 }
 const latentMJ=COLUMN_THERMODYNAMICS.latentHeat/1e6;
 return {water:L,upper:U,cloud:Float64Array.from(CL,(v,i)=>v+CU[i]),cloudLower:CL,cloudUpper:CU,...fields,relativeHumidity:Float32Array.from(fields.relativeHumidity),temperature,windMps:c.speed, // Near-surface exchange wind; projected winds represent layer transport.
 
  columnDiagnostics:{environmentCapacityLower:lc.capacity,environmentCapacityUpper:uc.capacity,effectiveCapacityLower:fields.feedbackCapacityLower,effectiveCapacityUpper:fields.feedbackCapacityUpper,baseEffectiveCapacityLower:capL,baseEffectiveCapacityUpper:capU,sensibleHeatJPerM2PerDay:sensibleHeat,upperThicknessM:c.upperThicknessM,upperThicknessAnomalyM:c.upperThicknessAnomalyM,unprojectedUpperWinds:c.upperWinds,projectedLowerWinds,projectedUpperWinds,projectedLowerMassFlux:projectedLowerFlux,projectedUpperMassFlux:projectedUpperFlux,surfaceCapacity:surfaceCap,landSurfaceEnergyMmPerDay:fields.landEnergyMmPerDay,oceanSurfaceEnergyMmPerDay:energy,verticalMps,terrainVertical,potentialTerrainVertical,adjustedTerrainVertical,projectionTerrainDelta,blockedTerrainVertical,deltaL,deltaU,netUp,netDown,massCellResidual,cellResidual,cellWaterResidual},
  diagnostics:{solver:'two-layer-block-picard',iterations,residual,relativeBudgetError,massResidual,projectionIterations,converged:residual<tolerance&&relativeBudgetError<tolerance&&massResidual<1e-7,ms:performance.now()-start,maxCellResidualMmPerDay:maxCellResidual,maxMassCellResidualKgM2Day:maxMassCellResidual,maxEnergyExcessMmPerDay:maxEnergyExcess,
  oceanEvaporationGlobalMm:ocean/total,landRecyclingGlobalMm:land/total,precipitationGlobalMm:rain/total,landPrecipitationGlobalMm:landRain/total,oceanPrecipitationGlobalMm:oceanRain/total,waterBudgetSignedGlobalMm:(ocean+land-rain)/total,
  latentEnergy:{oceanSensibleExchangeMJm2:sensibleGlobal/total*D/1e6,surfaceEvaporationMJm2:(ocean+land)/total*latentMJ,condensationMJm2:condensation/total*latentMJ,reevaporationMJm2:reevaporation/total*latentMJ,netAtmosphericReleaseMJm2:(condensation-reevaporation)/total*latentMJ,closedEnergyBudget:false}}};
}
export function generateSteadyClimate(grid,oceanMask,{monthCount=12,maxIterations=3000,tolerance=1e-7,onProgress=null,onMonth=null,integrateLandWater=false,waterSteps=12,deferClassification=false,maxCouplingPasses=12}={}){
 if(!Number.isInteger(maxCouplingPasses)||maxCouplingPasses<2)throw Error('Invalid coupling pass budget');
 if(!Number.isInteger(monthCount)||monthCount<1||monthCount>12)throw Error('Invalid monthCount');
 const start=performance.now(),t=prepareParameterizedThermalClimate(grid,oceanMask),prepMs=performance.now()-start,months=[],prepared=[];let initial=null;
 onProgress?.({stage:'thermal-ready',prepMs});
 for(let m=0;m<monthCount;m++){const a=t.airMonths[m],begin=performance.now();onProgress?.({stage:'month-start',month:m+1});prepared[m]=prepareTwoLayer(grid,t.context,a.temperature,t.seaMonths[m],a.winds,m,a.unblockedWinds);const v=steadyMoisture(grid,t.context,a.temperature,t.seaMonths[m],a.winds,m,{prepared:prepared[m],initial,maxIterations,tolerance,unblockedWinds:a.unblockedWinds,onProgress:p=>onProgress?.({stage:'iteration',month:m+1,...p})});v.diagnostics.ms=performance.now()-begin;const sst=t.seaMonths[m];
 const snapshot={...v,sst,sstAnomaly:Float32Array.from(sst,(value,i)=>value-t.equilibriumMonths[m][i]),diagnostics:{...v.diagnostics,atmosphere:a.diagnostics,temperature:a.thermalDiagnostics,oceanHeat:t.oceanHeatDiagnostics[m]}};
 months.push(snapshot);initial=v;onMonth?.(m,snapshot);onProgress?.({stage:'month-complete',month:m+1,...v.diagnostics});}
 if(integrateLandWater&&monthCount!==12)throw Error('Land water requires full annual climate');
 let outputMonths=integrateLandWater?attachMonthlyLandWater(grid,t.context,months,{waterSteps,useSolverPet:true,separateIce:true}):months;
 let couplingPasses=1,couplingResidual=null;const couplingTimings=[];
 if(integrateLandWater){for(let pass=1;pass<maxCouplingPasses;pass++){const passStart=performance.now(),first=outputMonths;initial=null;for(let m=0;m<12;m++){const a=t.airMonths[m],sst=t.seaMonths[m];const v=steadyMoisture(grid,t.context,a.temperature,sst,a.winds,m,{prepared:prepared[m],initial:months[m],maxIterations,tolerance,unblockedWinds:a.unblockedWinds,landWaterSupply:first[m].landWater.aet});initial=v.water;months[m]={...months[m],...v,diagnostics:{...months[m].diagnostics,...v.diagnostics,initialLandPrecipitationGlobalMm:months[m].diagnostics.initialLandPrecipitationGlobalMm??months[m].diagnostics.landPrecipitationGlobalMm,initialLandRecyclingGlobalMm:months[m].diagnostics.initialLandRecyclingGlobalMm??months[m].diagnostics.landRecyclingGlobalMm}};}outputMonths=attachMonthlyLandWater(grid,t.context,months,{waterSteps,useSolverPet:true,separateIce:true});couplingPasses=pass+1;let error=0,scale=0;for(let m=0;m<12;m++)for(let i=0;i<grid.points.length;i++){const a=grid.areas[i],x=outputMonths[m].landWater.aet[i],y=months[m].landEvaporation[i];error+=a*Math.abs(x-y);scale+=a*Math.max(x,y);}couplingResidual=error/Math.max(1,scale);couplingTimings.push({pass:pass+1,ms:performance.now()-passStart,residual:couplingResidual,maxCellMismatchMm:Math.max(...outputMonths.map(m=>m.diagnostics.landAtmosphereMaxCellMismatchMm)),atmosphereConverged:months.every(m=>m.diagnostics.converged)});onProgress?.({stage:'coupling-complete',...couplingTimings[couplingTimings.length-1]});if(couplingResidual<.01&&months.every(m=>m.diagnostics.converged))break;}}
 return {version:3,units:{temperature:'°C',sst:'°C',precipitation:'mm/month'},parameters:{version:3,method:'two-layer-block-picard',monthCount,maxIterations,tolerance,atmosphereConverged:months.every(m=>m.diagnostics.converged),oceanHeatConverged:t.oceanHeatConverged,landWaterIntegrated:integrateLandWater,landWaterSteps:integrateLandWater?waterSteps:null,landAtmosphereCoupled:integrateLandWater,landAtmospherePasses:couplingPasses,maxCouplingPasses,couplingTimings,landAtmosphereResidual:couplingResidual,landAtmosphereConverged:!integrateLandWater||(couplingResidual<.01&&months.every(m=>m.diagnostics.converged)),permanentIceEquilibriumNotRequired:true,permanentIceIntegrated:integrateLandWater},context:t.context,ocean:t.ocean,koppen:monthCount===12&&!deferClassification?classifyMonthlyClimate(outputMonths,oceanMask,grid):null,months:outputMonths,prepMs,ms:performance.now()-start,oceanHeatResidual:t.oceanHeatResidual,oceanHeatCycles:t.oceanHeatCycles,oceanHeatConverged:t.oceanHeatConverged,oceanHeatDiagnostics:t.oceanHeatDiagnostics};
}
