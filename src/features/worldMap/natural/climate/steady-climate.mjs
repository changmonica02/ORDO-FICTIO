import {classifyMonthlyClimate,attachMonthlyLandWater,prepareParameterizedThermalClimate,prepareMonthlyMoistureCoefficients,prepareOceanExchange} from './monthly-climate.mjs';
export const STEADY_RAIN_PARAMETERS=Object.freeze({humidityThreshold:.5,convectiveThreshold:.75,condensationDays:1.5,supersaturationDays:.75,softRate:35});
export const STEADY_CIRCULATION_PARAMETERS=Object.freeze({stormMixGain:1,backgroundMixGain:1.5,oceanCondensationEfficiency:.75,convergenceGain:.35,convergenceScale:.8,descentGain:.35});
const days=[31,28,31,30,31,30,31,31,30,31,30,31];
export const STEADY_TERRAIN_PARAMETERS=Object.freeze({localWeight:.25,regionalWeight:.5,broadWeight:.25,regionalDiffusionKm2:20000,broadDiffusionKm2:80000,leeGainPerMps:8});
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
export function steadyMoisture(grid,context,temperature,sst,winds,month,{initial=null,maxIterations=3000,tolerance=1e-7,onProgress=null,unblockedWinds=winds,landWaterSupply=null}={}){
 const n=grid.points.length,area=grid.areas,c=prepareMonthlyMoistureCoefficients(grid,context,temperature,winds,month,days[month]);
 const terrainVelocity=steadyTerrainVelocity(grid,context,unblockedWinds),circulation=STEADY_CIRCULATION_PARAMETERS;
 const storm=c.steadyRainDrivers.stormTrack,shadow=regionalRainShadow(grid,context,winds,terrainVelocity);
 let baseMixSum=0,stormMixSum=0;
 const diag=new Float64Array(n),eq=new Float64Array(n),exchange=new Float64Array(n),recycle=new Float64Array(n);
 const invArea=Float64Array.from(area,v=>1/v),invCapacity=Float64Array.from(c.capacity,v=>1/Math.max(1e-9,v));
 const background=new Float64Array(n),frontal=new Float64Array(n),convective=new Float64Array(n),orographic=new Float64Array(n),convergence=new Float64Array(n),oceanOffer=new Float64Array(n),baseActive=new Float64Array(n);
 // CSR adjacency: each physical edge contributes two paired coefficients.
 const offsets=new Uint32Array(n+1);
 for(const {i,j} of context.edges){offsets[i+1]++;offsets[j+1]++;}
 for(let i=0;i<n;i++)offsets[i+1]+=offsets[i];
 const cursor=offsets.slice(),neighbors=new Uint32Array(offsets[n]),weights=new Float64Array(offsets[n]);
 const downstream=Array.from({length:n},()=>[]),indegree=new Uint32Array(n);
 for(let k=0;k<context.edges.length;k++){
  const {i,j}=context.edges[k],flux=c.flux[k];
  // Symmetric enhancement of existing barrier-aware diffusion, not rainfall blur.
  const activity=Math.max(0,Math.min(1,.5*(storm[i]+storm[j])));
  const mixing=c.mix[k]*(circulation.backgroundMixGain+circulation.stormMixGain*activity);
  baseMixSum+=c.mix[k];stormMixSum+=mixing;
  const f=Math.max(0,flux)+mixing,b=Math.max(0,-flux)+mixing;
  diag[i]+=f*invArea[i];diag[j]+=b*invArea[j];
  let p=cursor[i]++;neighbors[p]=j;weights[p]=b*invArea[i];
  p=cursor[j]++;neighbors[p]=i;weights[p]=f*invArea[j];
  if(flux!==0){const u=flux>0?i:j,v=flux>0?j:i;downstream[u].push(v);indegree[v]++;}
 }
 // Upstream-first traversal; break circulation cycles deterministically.
 const queue=[],order=new Uint32Array(n),visited=new Uint8Array(n);
 for(let i=0;i<n;i++)if(!indegree[i])queue.push(i);
 let head=0,count=0,seed=0;
 while(count<n){
  if(head===queue.length){while(seed<n&&visited[seed])seed++;if(seed===n)break;queue.push(seed);}
  const i=queue[head++];if(visited[i])continue;visited[i]=1;order[count++]=i;
  for(const j of downstream[i])if(!visited[j]&&indegree[j]>0&&--indegree[j]===0)queue.push(j);
 }
 const natural=Uint32Array.from({length:n},(_,i)=>i);
 const orders=[order,order.slice().reverse(),natural,natural.slice().reverse()];
 for(let i=0;i<n;i++){
  if(context.oceanMask[i]){
   // SST already includes current-driven heat transport. No extra warmth multiplier.
   const e=prepareOceanExchange(sst[i],temperature[i],c.speed[i],{surfacePressure:c.columns.surfacePressure[i],lower:{airMass:c.columns.lower.airMass[i]}});
   if(!Number.isFinite(e.equilibrium)||e.equilibrium<0||!Number.isFinite(e.rate)||e.rate<0)throw Error('Invalid ocean exchange at '+i);
   eq[i]=e.equilibrium;exchange[i]=e.rate;
  }
  else recycle[i]=(.25+.45*Math.max(0,Math.min(1,temperature[i]/20)))*(1-c.snowFraction[i]);
  // Horizontal mass convergence comes from the same signed finite-volume
  // face fluxes used by the transport operator, not a second moisture source.
  let incomingAdvection=0,outgoingAdvection=0;
  // Net transport of a uniform tracer equals incoming minus outgoing;
  // symmetric diffusion cancels in this diagnostic.
  for(let j=offsets[i];j<offsets[i+1];j++)incomingAdvection+=weights[j];
  outgoingAdvection=diag[i];
  const d=outgoingAdvection-incomingAdvection,v=terrainVelocity[i];
  const lee=1/(1+STEADY_TERRAIN_PARAMETERS.leeGainPerMps*shadow[i]);
  const down=Math.exp(-Math.min(3,c.steadyRainDrivers.subsidence[i]+circulation.descentGain*Math.max(0,d-c.steadyRainDrivers.subsidence[i])))*lee;
  background[i]=c.steadyRainDrivers.background*down;
  frontal[i]=c.rainRates.frontal[i]*down;
  convective[i]=c.rainRates.convective[i]*down;
  orographic[i]=1.2*(-Math.expm1(-12*Math.max(0,v)/1.2))*down;
  convergence[i]=circulation.convergenceScale*(-Math.expm1(-circulation.convergenceGain*Math.max(0,-d)/circulation.convergenceScale))*lee;
  oceanOffer[i]=exchange[i]*eq[i];baseActive[i]=diag[i]+exchange[i];
 }
 const w=initial?Float64Array.from(initial):Float64Array.from(c.capacity,v=>v*.5);
 const p=STEADY_RAIN_PARAMETERS;
 // Rates are mm/day. Soft condensation leaves unused moisture in the column.
 const rain=(i,v)=>{
  const rh=Math.max(0,v*invCapacity[i]),wet=Math.min(1,rh/p.humidityThreshold),deep=Math.min(1,rh/p.convectiveThreshold);
  const ordinary=(context.oceanMask[i]?circulation.oceanCondensationEfficiency:1)*v*Math.min(1/p.condensationDays,(background[i]+frontal[i])*wet*wet+orographic[i]*wet+Math.max(convective[i],convergence[i])*deep*deep);
  const excess=Math.max(0,v-c.capacity[i]),requested=Math.max(ordinary,excess/p.supersaturationDays);
  const softened=p.softRate*Math.log1p(requested/p.softRate);
  const emergency=-Math.expm1(-Math.max(0,excess*invCapacity[i]-.25));
  return softened+(requested-softened)*emergency;
 };
 // Daily PET uses the existing reference radiation and aerodynamic terms.
 // Freeze PET during each Picard update; recompute from final humidity for closure.
 const petBase=new Float64Array(n),petDry=new Float64Array(n);
 for(let i=0;i<n;i++)if(!context.oceanMask[i]&&temperature[i]>0&&c.petDenominator[i]>0){
  petBase[i]=c.petRadiation[i]/c.petDenominator[i];
  petDry[i]=c.petWind[i]/c.petDenominator[i];
 }
 const pet=(i,v)=>Math.max(0,petBase[i]+petDry[i]*(1-Math.min(1,Math.max(0,v*invCapacity[i]))));
 const landEvaporation=(i,v,rainRate)=>Math.min(landWaterSupply?landWaterSupply[i]/days[month]:recycle[i]*rainRate,pet(i,v));
 const source=(i,v)=>exchange[i]*Math.max(0,eq[i]-v);
 let iterations=0,residual=Infinity,relativeBudgetError=Infinity;
 const total=area.reduce((a,v)=>a+v,0);
 for(;iterations<maxIterations;iterations++){
  const scan=orders[iterations%orders.length];
  for(let k=0;k<n;k++){
   const i=scan[k];let input=0;
   for(let j=offsets[i];j<offsets[i+1];j++)input+=weights[j]*w[neighbors[j]];
   // Picard: freeze the nonlinear rain coefficient, not the rain amount.
   // Solve the ocean exchange active set exactly for this frozen coefficient.
   const old=w[i];
   const kRain=old>0?rain(i,old)/old:0;
   let candidate=old;
   if(context.oceanMask[i]){
    const denominator=diag[i]+kRain,activeDenominator=baseActive[i]+kRain;
    candidate=activeDenominator>0?(input+oceanOffer[i])/activeDenominator:old;
    if(candidate>eq[i]&&denominator>0)candidate=input/denominator;
   }else{
    const limit=pet(i,old),denominator=diag[i]+(1-recycle[i])*kRain;
    candidate=denominator>0?input/denominator:old;
    if(landWaterSupply){if(diag[i]+kRain>0)candidate=(input+Math.min(limit,landWaterSupply[i]/days[month]))/(diag[i]+kRain);}else if(recycle[i]*kRain*candidate>limit&&diag[i]+kRain>0)candidate=(input+limit)/(diag[i]+kRain);
   }
   if(!Number.isFinite(candidate)||candidate<0)throw new Error('Invalid steady moisture candidate at cell '+i);
   // Under-relaxation stabilizes the quartic sub-saturation sink.
   w[i]=old+.35*(candidate-old);
  }
  if(iterations%5===4||iterations===maxIterations-1){
   let abs=0,net=0,scale=0;
   for(let i=0;i<n;i++){let input=0;for(let j=offsets[i];j<offsets[i+1];j++)input+=weights[j]*w[neighbors[j]];const gross=rain(i,w[i]),p=gross-landEvaporation(i,w[i],gross),e=source(i,w[i]);abs+=area[i]*Math.abs(input-diag[i]*w[i]+e-p);net+=area[i]*(e-p);scale+=area[i]*(e+p);}
   residual=abs/Math.max(1,scale);relativeBudgetError=Math.abs(net)/Math.max(1,scale);
   if(onProgress&&(iterations%50===49||residual<tolerance||iterations===maxIterations-1))onProgress({iterations:iterations+1,residual,relativeBudgetError});
   if(residual<tolerance){iterations++;break;}
  }
 }
 const precipitation=Float64Array.from(w,(v,i)=>rain(i,v)*days[month]);
 let oceanEvap=0,landEvap=0,precip=0,landPet=0,petLimitedArea=0,oceanArea=0,oceanSst=0,oceanRain=0,landRain=0,iceOceanArea=0;const oceanEvapMonthly=new Float64Array(n);const petMonthly=new Float64Array(n),landEvapMonthly=new Float64Array(n);for(let i=0;i<n;i++){const gross=rain(i,w[i]),limit=pet(i,w[i]);petMonthly[i]=limit*days[month];landEvapMonthly[i]=landEvaporation(i,w[i],gross)*days[month];oceanEvapMonthly[i]=source(i,w[i])*days[month];oceanEvap+=area[i]*oceanEvapMonthly[i];if(context.oceanMask[i]){oceanArea+=area[i];oceanSst+=area[i]*sst[i];oceanRain+=area[i]*precipitation[i];iceOceanArea+=area[i]*(1-Math.max(0,Math.min(1,(sst[i]+1.8)/2)));}else landRain+=area[i]*precipitation[i];landEvap+=area[i]*landEvapMonthly[i];landPet+=area[i]*petMonthly[i];if(recycle[i]*gross>limit)petLimitedArea+=area[i];precip+=area[i]*precipitation[i];}
 return {water:w,precipitation,oceanEvaporation:oceanEvapMonthly,pet:petMonthly,landEvaporation:landEvapMonthly,temperature,relativeHumidity:Float32Array.from(w,(v,i)=>Math.min(1,v/Math.max(1e-9,c.capacity[i]))),windMps:c.speed,diagnostics:{solver:'picard-algebraic',rainModel:'separated-soft-condensation',terrainModel:'multiscale-lee',circulationModel:'paired-storm-diffusion-flux-convergence',stormMixMultiplier:baseMixSum>0?stormMixSum/baseMixSum:1,scan:'upstream-reverse-natural-reverse',adjacency:'csr',relaxation:.35,iterations,residual,relativeBudgetError,converged:residual<tolerance,oceanEvaporationGlobalMm:oceanEvap/total,oceanEvaporationMeanMm:oceanEvap/Math.max(1,oceanArea),oceanMeanSstC:oceanSst/Math.max(1,oceanArea),oceanIceProxyFraction:iceOceanArea/Math.max(1,oceanArea),oceanPrecipitationGlobalMm:oceanRain/total,landPrecipitationGlobalMm:landRain/total,waterBudgetSignedGlobalMm:(oceanEvap+landEvap-precip)/total,landRecyclingGlobalMm:landEvap/total,landPetGlobalMm:landPet/total,petLimitedGlobalAreaFraction:petLimitedArea/total,precipitationGlobalMm:precip/total}};
}
export function generateSteadyClimate(grid,oceanMask,{monthCount=12,maxIterations=3000,tolerance=1e-7,onProgress=null,onMonth=null,integrateLandWater=false,waterSteps=12,deferClassification=false}={}){
 if(!Number.isInteger(monthCount)||monthCount<1||monthCount>12)throw Error('Invalid monthCount');
 const start=performance.now(),t=prepareParameterizedThermalClimate(grid,oceanMask),prepMs=performance.now()-start,months=[];let initial=null;
 onProgress?.({stage:'thermal-ready',prepMs});
 for(let m=0;m<monthCount;m++){const a=t.airMonths[m],begin=performance.now();onProgress?.({stage:'month-start',month:m+1});const v=steadyMoisture(grid,t.context,a.temperature,t.seaMonths[m],a.winds,m,{initial,maxIterations,tolerance,unblockedWinds:a.unblockedWinds,onProgress:p=>onProgress?.({stage:'iteration',month:m+1,...p})});v.diagnostics.ms=performance.now()-begin;const sst=t.seaMonths[m];
 const snapshot={...v,sst,sstAnomaly:Float32Array.from(sst,(value,i)=>value-t.equilibriumMonths[m][i]),diagnostics:{...v.diagnostics,atmosphere:a.diagnostics,temperature:a.thermalDiagnostics,oceanHeat:t.oceanHeatDiagnostics[m]}};
 months.push(snapshot);initial=v.water;onMonth?.(m,snapshot);onProgress?.({stage:'month-complete',month:m+1,...v.diagnostics});}
 if(integrateLandWater&&monthCount!==12)throw Error('Land water requires full annual climate');
 let outputMonths=integrateLandWater?attachMonthlyLandWater(grid,t.context,months,{waterSteps,useSolverPet:true,separateIce:true}):months;
 if(integrateLandWater){for(let pass=1;pass<3;pass++){const first=outputMonths;initial=null;for(let m=0;m<12;m++){const a=t.airMonths[m],sst=t.seaMonths[m];const v=steadyMoisture(grid,t.context,a.temperature,sst,a.winds,m,{initial,maxIterations,tolerance,unblockedWinds:a.unblockedWinds,landWaterSupply:first[m].landWater.aet});initial=v.water;months[m]={...months[m],...v,diagnostics:{...months[m].diagnostics,...v.diagnostics,initialLandPrecipitationGlobalMm:months[m].diagnostics.initialLandPrecipitationGlobalMm??months[m].diagnostics.landPrecipitationGlobalMm,initialLandRecyclingGlobalMm:months[m].diagnostics.initialLandRecyclingGlobalMm??months[m].diagnostics.landRecyclingGlobalMm}};}outputMonths=attachMonthlyLandWater(grid,t.context,months,{waterSteps,useSolverPet:true,separateIce:true});}}
 return {version:3,units:{temperature:'°C',sst:'°C',precipitation:'mm/month'},parameters:{version:3,method:'steady-picard',monthCount,maxIterations,tolerance,atmosphereConverged:months.every(m=>m.diagnostics.converged),oceanHeatConverged:t.oceanHeatConverged,landWaterIntegrated:integrateLandWater,landWaterSteps:integrateLandWater?waterSteps:null,landAtmosphereCoupled:integrateLandWater,landAtmospherePasses:integrateLandWater?3:1,permanentIceEquilibriumNotRequired:true,permanentIceIntegrated:integrateLandWater},context:t.context,ocean:t.ocean,koppen:monthCount===12&&!deferClassification?classifyMonthlyClimate(outputMonths,oceanMask,grid):null,months:outputMonths,prepMs,ms:performance.now()-start,oceanHeatResidual:t.oceanHeatResidual,oceanHeatCycles:t.oceanHeatCycles,oceanHeatConverged:t.oceanHeatConverged,oceanHeatDiagnostics:t.oceanHeatDiagnostics};
}
