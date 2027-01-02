import {classifyMonthlyClimate,attachMonthlyLandWater,prepareParameterizedThermalClimate,prepareMonthlyMoistureCoefficients,prepareOceanExchange} from './monthly-climate.mjs';
import {monthlySolarRadiation} from './solarRadiation.mjs';
export const STEADY_RAIN_PARAMETERS=Object.freeze({humidityThreshold:.5,convectiveThreshold:.75,condensationDays:1.5,supersaturationDays:.75,softRate:35});
export const STEADY_CIRCULATION_PARAMETERS=Object.freeze({stormMixGain:1,backgroundMixGain:1.5,oceanCondensationEfficiency:.75,convergenceGain:.35,convergenceScale:.8,descentGain:.35});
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
// Three conserved water reservoirs; monthly fixed-point solve, no physical time stepping.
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
 const massDivL=new Float64Array(n),massDivU=new Float64Array(n);
 for(let k=0;k<edges.length;k++){const {i,j}=edges[k];fu[k]-=w[k]*(phi[i]-phi[j]);massDivL[i]+=fl[k]/area[i];massDivL[j]-=fl[k]/area[j];massDivU[i]+=fu[k]/area[i];massDivU[j]-=fu[k]/area[j];}
 const massResidual=massDivL.reduce((v,x,i)=>v+area[i]*Math.abs(x+massDivU[i]),0)/Math.max(1,massDivL.reduce((v,x,i)=>v+area[i]*Math.abs(x),0));
 const vertical=steadyTerrainVelocity(grid,context,unblockedWinds),storm=c.steadyRainDrivers.stormTrack;
 for(let k=0;k<context.edges.length;k++){
  const {i,j}=context.edges[k],f=fl[k],g=fu[k],mix=c.mix[k]*(1.5+.5*(storm[i]+storm[j])),mixU=c.aloftMix[k]*(1.5+.5*(storm[i]+storm[j]));
  const lf=Math.max(0,f)/ml[i]+mix*2*ml[j]/(ml[i]+ml[j]),lb=Math.max(0,-f)/ml[j]+mix*2*ml[i]/(ml[i]+ml[j]),uf=Math.max(0,g)/mu[i]+mixU*2*mu[j]/(mu[i]+mu[j]),ub=Math.max(0,-g)/mu[j]+mixU*2*mu[i]/(mu[i]+mu[j]);
  dl[i]+=lf/area[i];dl[j]+=lb/area[j];du[i]+=uf/area[i];du[j]+=ub/area[j];div[i]+=f/area[i];div[j]-=f/area[j];
  let p=cursor[i]++;neighbors[p]=j;lo[p]=lb/area[i];hi[p]=ub/area[i];
  p=cursor[j]++;neighbors[p]=i;lo[p]=lf/area[j];hi[p]=uf/area[j];
 }
 const eq=new Float64Array(n),exchange=new Float64Array(n),up=new Float64Array(n),down=new Float64Array(n),fall=new Float64Array(n),petBase=new Float64Array(n),petDry=new Float64Array(n),recycle=new Float64Array(n),capL=new Float64Array(n),capU=new Float64Array(n),sigma=new Float64Array(n),energy=new Float64Array(n);
 for(let i=0;i<n;i++){
  const l=c.columns.lower,u=c.columns.upper;
  const buoy=Math.max(0,Math.min(1,(l.potentialTemperature[i]-u.potentialTemperature[i]+8)/12));
  const turbulent=ml[i]*(.06+.12*buoy+.25*c.rainRates.frontal[i]+Math.min(.5,6*Math.abs(vertical[i])));
  up[i]=(turbulent+Math.max(0,-massDivL[i]))/ml[i];down[i]=(turbulent+Math.max(0,massDivL[i]))/mu[i];
  const deltaT=Math.max(-8,Math.min(8,-vertical[i]*21600*.0065));
  capL[i]=l.capacity[i]*Math.exp(deltaT*l.capacityDerivative[i]/Math.max(1e-9,l.capacity[i]));
  capU[i]=u.capacity[i]*Math.exp(.5*deltaT*u.capacityDerivative[i]/Math.max(1e-9,u.capacity[i]));
  sigma[i]=.08+.12*buoy+.15*storm[i];
  fall[i]=.5+c.rainRates.frontal[i]+c.rainRates.convective[i]*buoy;
  // Monthly surface energy proxy: net shortwave plus bounded ocean heat convergence.
  energy[i]=Math.max(0,(.65*monthlySolarRadiation(context.latitude[i],month)+1.5)/2.5);
  if(context.oceanMask[i]){const e=prepareOceanExchange(sst[i],temperature[i],c.speed[i],{surfacePressure:c.columns.surfacePressure[i],lower:{airMass:l.airMass[i]}});eq[i]=e.equilibrium;exchange[i]=e.rate;}
  else {recycle[i]=(.25+.45*Math.max(0,Math.min(1,temperature[i]/20)))*(1-c.snowFraction[i]);if(temperature[i]>0&&c.petDenominator[i]>0){petBase[i]=c.petRadiation[i]/c.petDenominator[i];petDry[i]=c.petWind[i]/c.petDenominator[i];}}
 }
 return {c,offsets,neighbors,lo,hi,dl,du,eq,exchange,up,down,fall,petBase,petDry,recycle,capL,capU,sigma,energy,massResidual,projectionIterations};
}
export function steadyMoisture(grid,context,temperature,sst,winds,month,{initial=null,maxIterations=3000,tolerance=1e-7,onProgress=null,unblockedWinds=winds,landWaterSupply=null,prepared=null}={}){
 const start=performance.now(),n=grid.points.length,area=grid.areas,wet=context.oceanMask,D=days[month];
 const {c,offsets,neighbors,lo,hi,dl,du,eq,exchange,up,down,fall,petBase,petDry,recycle,capL,capU,sigma,energy,massResidual,projectionIterations}=prepared??prepareTwoLayer(grid,context,temperature,sst,winds,month,unblockedWinds);
 const lc=c.columns.lower,uc=c.columns.upper,L=Float64Array.from(initial?.water??initial??lc.capacity,v=>v),U=Float64Array.from(initial?.upper??uc.capacity,v=>v),C=Float64Array.from(initial?.cloud??new Float64Array(n));
 const rates=new Float64Array(5),invL=Float64Array.from(capL,x=>1/Math.max(1e-9,x)),invU=Float64Array.from(capU,x=>1/Math.max(1e-9,x)),condL=Float64Array.from(lc.capacityDerivative,(x,i)=>1/(.75*(1+x*lc.latentWarming[i]))),condU=Float64Array.from(uc.capacityDerivative,(x,i)=>1/(.75*(1+x*uc.latentWarming[i])));
 const cond=(r,width,factor)=>{const x=r-1;const excess=x<=-width?0:x>=width?x:(x+width)*(x+width)/(4*width);return excess/Math.max(1e-9,r)*factor;};
 const local=(i,l,u,cloud)=>{
  const rl=l*invL[i],ru=u*invU[i];
  // Subgrid saturation variability: finite condensation below mean saturation.
  // Uniform subgrid RH distribution; integrate positive supersaturation analytically.
  rates[0]=cond(rl,sigma[i],condL[i]);rates[1]=cond(ru,sigma[i],condU[i]);
  rates[2]=Math.min(1/.75,Math.max(0,1-ru)/.75,Math.max(0,uc.capacity[i]-u)/Math.max(1e-9,cloud)/.75);
  rates[3]=Math.min(.9,Math.max(0,1-rl)*.8,Math.max(0,lc.capacity[i]-l)/Math.max(1e-9,cloud*fall[i]));
  const pet=Math.max(0,petBase[i]+petDry[i]*(1-Math.min(1,rl)));
  rates[4]=wet[i]?0:Math.min(pet,landWaterSupply?landWaterSupply[i]/D:recycle[i]*cloud*fall[i]*(1-rates[3]));
 };
 let residual=Infinity,relativeBudgetError=Infinity,iterations=0;
 const total=area.reduce((a,b)=>a+b,0);
 for(;iterations<maxIterations;iterations++){
  for(let k=0;k<n;k++){
   const i=iterations%2?k:n-1-k;let il=0,iu=0,ic=0;
   for(let j=offsets[i];j<offsets[i+1];j++){const v=neighbors[j];il+=lo[j]*L[v];iu+=hi[j]*U[v];ic+=hi[j]*C[v];}
   local(i,L[i],U[i],C[i]);const kl=rates[0],ku=rates[1],ev=rates[2],re=rates[3],land=rates[4];
   const raw=exchange[i]*Math.max(0,eq[i]-L[i]),active=wet[i]&&raw>0&&raw<energy[i]?exchange[i]:0,limited=wet[i]&&raw>=energy[i]?energy[i]:0;
   const al=dl[i]+up[i]+kl+active,au=du[i]+down[i]+ku,ac=du[i]+ev+fall[i];
   const bl=il+land+active*eq[i]+limited,bu=iu,bc=ic;
   // Eliminate cloud and upper vapour from the local 3x3 M-matrix.
   const a=al-re*fall[i]*kl/ac,b=down[i]+re*fall[i]*ku/ac;
   const d=au-ev*ku/ac,e=up[i]+ev*kl/ac;
   const x=bl+re*fall[i]*bc/ac,y=bu+ev*bc/ac,det=a*d-b*e;
   if(!(det>0))throw Error('Invalid two-layer local determinant '+i);
   const l=(x*d+b*y)/det,u=(a*y+e*x)/det,cloud=(bc+kl*l+ku*u)/ac;
   if(!Number.isFinite(l+u+cloud)||Math.min(l,u,cloud)<0)throw Error('Invalid two-layer state '+i);
   L[i]+=.55*(l-L[i]);U[i]+=.55*(u-U[i]);C[i]+=.55*(cloud-C[i]);
  }
  if(iterations%10===9||iterations===maxIterations-1){
   let abs=0,net=0,scale=0;
   for(let i=0;i<n;i++){
    let il=0,iu=0,ic=0;for(let j=offsets[i];j<offsets[i+1];j++){const v=neighbors[j];il+=lo[j]*L[v];iu+=hi[j]*U[v];ic+=hi[j]*C[v];}
    local(i,L[i],U[i],C[i]);const kl=rates[0],ku=rates[1],ev=rates[2],re=rates[3],land=rates[4];
    const ocean=Math.min(energy[i],exchange[i]*Math.max(0,eq[i]-L[i])),rain=fall[i]*C[i]*(1-re);
    abs+=area[i]*(Math.abs(il-dl[i]*L[i]+ocean+land-up[i]*L[i]+down[i]*U[i]-kl*L[i]+re*fall[i]*C[i])+Math.abs(iu-du[i]*U[i]+up[i]*L[i]-down[i]*U[i]-ku*U[i]+ev*C[i])+Math.abs(ic-du[i]*C[i]+kl*L[i]+ku*U[i]-(ev+fall[i])*C[i]));
    net+=area[i]*(ocean+land-rain);scale+=area[i]*(ocean+land+rain);
   }
   residual=abs/Math.max(1,scale);relativeBudgetError=Math.abs(net)/Math.max(1,scale);
   if(iterations%50===49||residual<tolerance)onProgress?.({iterations:iterations+1,residual,relativeBudgetError});
   if(residual<tolerance){iterations++;break;}
  }
 }
 const precipitation=new Float64Array(n),pet=new Float64Array(n),landEvaporation=new Float64Array(n),oceanEvaporation=new Float64Array(n);
 let ocean=0,land=0,rain=0,landRain=0,oceanRain=0;
 for(let i=0;i<n;i++){local(i,L[i],U[i],C[i]);precipitation[i]=D*fall[i]*C[i]*(1-rates[3]);pet[i]=D*Math.max(0,petBase[i]+petDry[i]*(1-Math.min(1,L[i]/Math.max(1e-9,lc.capacity[i]))));landEvaporation[i]=D*rates[4];oceanEvaporation[i]=D*Math.min(energy[i],exchange[i]*Math.max(0,eq[i]-L[i]));ocean+=area[i]*oceanEvaporation[i];land+=area[i]*landEvaporation[i];rain+=area[i]*precipitation[i];if(wet[i])oceanRain+=area[i]*precipitation[i];else landRain+=area[i]*precipitation[i];}
 return {water:L,upper:U,cloud:C,precipitation,pet,landEvaporation,oceanEvaporation,temperature,relativeHumidity:Float32Array.from(L,(v,i)=>Math.min(1,v/Math.max(1e-9,lc.capacity[i]))),windMps:c.speed,diagnostics:{solver:'two-layer-block-picard',iterations,residual,relativeBudgetError,massResidual,projectionIterations,converged:residual<tolerance,ms:performance.now()-start,oceanEvaporationGlobalMm:ocean/total,landRecyclingGlobalMm:land/total,precipitationGlobalMm:rain/total,landPrecipitationGlobalMm:landRain/total,oceanPrecipitationGlobalMm:oceanRain/total,waterBudgetSignedGlobalMm:(ocean+land-rain)/total}};
}
export function generateSteadyClimate(grid,oceanMask,{monthCount=12,maxIterations=3000,tolerance=1e-7,onProgress=null,onMonth=null,integrateLandWater=false,waterSteps=12,deferClassification=false}={}){
 if(!Number.isInteger(monthCount)||monthCount<1||monthCount>12)throw Error('Invalid monthCount');
 const start=performance.now(),t=prepareParameterizedThermalClimate(grid,oceanMask),prepMs=performance.now()-start,months=[],prepared=[];let initial=null;
 onProgress?.({stage:'thermal-ready',prepMs});
 for(let m=0;m<monthCount;m++){const a=t.airMonths[m],begin=performance.now();onProgress?.({stage:'month-start',month:m+1});prepared[m]=prepareTwoLayer(grid,t.context,a.temperature,t.seaMonths[m],a.winds,m,a.unblockedWinds);const v=steadyMoisture(grid,t.context,a.temperature,t.seaMonths[m],a.winds,m,{prepared:prepared[m],initial,maxIterations,tolerance,unblockedWinds:a.unblockedWinds,onProgress:p=>onProgress?.({stage:'iteration',month:m+1,...p})});v.diagnostics.ms=performance.now()-begin;const sst=t.seaMonths[m];
 const snapshot={...v,sst,sstAnomaly:Float32Array.from(sst,(value,i)=>value-t.equilibriumMonths[m][i]),diagnostics:{...v.diagnostics,atmosphere:a.diagnostics,temperature:a.thermalDiagnostics,oceanHeat:t.oceanHeatDiagnostics[m]}};
 months.push(snapshot);initial=v;onMonth?.(m,snapshot);onProgress?.({stage:'month-complete',month:m+1,...v.diagnostics});}
 if(integrateLandWater&&monthCount!==12)throw Error('Land water requires full annual climate');
 let outputMonths=integrateLandWater?attachMonthlyLandWater(grid,t.context,months,{waterSteps,useSolverPet:true,separateIce:true}):months;
 let couplingPasses=1,couplingResidual=null;const couplingTimings=[];
 if(integrateLandWater){for(let pass=1;pass<6;pass++){const passStart=performance.now(),first=outputMonths;initial=null;for(let m=0;m<12;m++){const a=t.airMonths[m],sst=t.seaMonths[m];const v=steadyMoisture(grid,t.context,a.temperature,sst,a.winds,m,{prepared:prepared[m],initial:months[m],maxIterations,tolerance,unblockedWinds:a.unblockedWinds,landWaterSupply:first[m].landWater.aet});initial=v.water;months[m]={...months[m],...v,diagnostics:{...months[m].diagnostics,...v.diagnostics,initialLandPrecipitationGlobalMm:months[m].diagnostics.initialLandPrecipitationGlobalMm??months[m].diagnostics.landPrecipitationGlobalMm,initialLandRecyclingGlobalMm:months[m].diagnostics.initialLandRecyclingGlobalMm??months[m].diagnostics.landRecyclingGlobalMm}};}outputMonths=attachMonthlyLandWater(grid,t.context,months,{waterSteps,useSolverPet:true,separateIce:true});couplingPasses=pass+1;let error=0,scale=0;for(let m=0;m<12;m++)for(let i=0;i<grid.points.length;i++){const a=grid.areas[i],x=outputMonths[m].landWater.aet[i],y=months[m].landEvaporation[i];error+=a*Math.abs(x-y);scale+=a*Math.max(x,y);}couplingResidual=error/Math.max(1,scale);couplingTimings.push({pass:pass+1,ms:performance.now()-passStart,residual:couplingResidual});onProgress?.({stage:'coupling-complete',...couplingTimings[couplingTimings.length-1]});if(couplingResidual<.01)break;}}
 return {version:3,units:{temperature:'°C',sst:'°C',precipitation:'mm/month'},parameters:{version:3,method:'two-layer-block-picard',monthCount,maxIterations,tolerance,atmosphereConverged:months.every(m=>m.diagnostics.converged),oceanHeatConverged:t.oceanHeatConverged,landWaterIntegrated:integrateLandWater,landWaterSteps:integrateLandWater?waterSteps:null,landAtmosphereCoupled:integrateLandWater,landAtmospherePasses:couplingPasses,couplingTimings,landAtmosphereResidual:couplingResidual,landAtmosphereConverged:!integrateLandWater||couplingResidual<.01,permanentIceEquilibriumNotRequired:true,permanentIceIntegrated:integrateLandWater},context:t.context,ocean:t.ocean,koppen:monthCount===12&&!deferClassification?classifyMonthlyClimate(outputMonths,oceanMask,grid):null,months:outputMonths,prepMs,ms:performance.now()-start,oceanHeatResidual:t.oceanHeatResidual,oceanHeatCycles:t.oceanHeatCycles,oceanHeatConverged:t.oceanHeatConverged,oceanHeatDiagnostics:t.oceanHeatDiagnostics};
}
