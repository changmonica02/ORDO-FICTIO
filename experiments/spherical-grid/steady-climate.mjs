import {prepareParameterizedThermalClimate,prepareMonthlyMoistureCoefficients,prepareOceanExchange} from './monthly-climate.mjs';
export const STEADY_RAIN_PARAMETERS=Object.freeze({humidityThreshold:.5,convectiveThreshold:.75,condensationDays:1.5,supersaturationDays:.75,softRate:35});
const days=[31,28,31,30,31,30,31,31,30,31,30,31];
// Positive nonlinear local sinks; paired edge fluxes cancel exactly globally.
// Single column prototype: PET-limited same-month liquid rain recycling, not coupled hydrology.
export function steadyMoisture(grid,context,temperature,sst,winds,month,{initial=null,maxIterations=3000,tolerance=1e-7}={}){
 const n=grid.points.length,area=grid.areas,c=prepareMonthlyMoistureCoefficients(grid,context,temperature,winds,month,days[month]);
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
  const {i,j}=context.edges[k],flux=c.flux[k],f=Math.max(0,flux)+c.mix[k],b=Math.max(0,-flux)+c.mix[k];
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
  if(context.oceanMask[i]){const e=prepareOceanExchange(sst[i],temperature[i],c.speed[i]);eq[i]=e.equilibrium;exchange[i]=e.rate;}
  else recycle[i]=(.25+.45*Math.max(0,Math.min(1,temperature[i]/20)))*(1-c.snowFraction[i]);
  const d=c.dynamics.divergence[i]*86400,v=c.steadyRainDrivers.orographicVelocity[i];
  const down=Math.exp(-Math.min(3,c.steadyRainDrivers.subsidence[i]+.35*Math.max(0,d)+8*Math.max(0,-v)));
  background[i]=c.steadyRainDrivers.background*down;
  frontal[i]=c.rainRates.frontal[i]*down;
  convective[i]=c.rainRates.convective[i]*down;
  orographic[i]=1.2*(-Math.expm1(-12*Math.max(0,v)/1.2))*down;
  convergence[i]=.8*(-Math.expm1(-.35*Math.max(0,-d)/.8))*down;
  oceanOffer[i]=exchange[i]*eq[i];baseActive[i]=diag[i]+exchange[i];
 }
 const w=initial?Float64Array.from(initial):Float64Array.from(c.capacity,v=>v*.5);
 const p=STEADY_RAIN_PARAMETERS;
 // Rates are mm/day. Soft condensation leaves unused moisture in the column.
 const rain=(i,v)=>{
  const rh=Math.max(0,v*invCapacity[i]),wet=Math.min(1,rh/p.humidityThreshold),deep=Math.min(1,rh/p.convectiveThreshold);
  const ordinary=v*Math.min(1/p.condensationDays,(background[i]+frontal[i])*wet*wet+orographic[i]*wet+(convective[i]+convergence[i])*deep*deep);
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
 const landEvaporation=(i,v,rainRate)=>Math.min(recycle[i]*rainRate,pet(i,v));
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
    if(recycle[i]*kRain*candidate>limit&&diag[i]+kRain>0)candidate=(input+limit)/(diag[i]+kRain);
   }
   if(!Number.isFinite(candidate)||candidate<0)throw new Error('Invalid steady moisture candidate at cell '+i);
   // Under-relaxation stabilizes the quartic sub-saturation sink.
   w[i]=old+.35*(candidate-old);
  }
  if(iterations%5===4||iterations===maxIterations-1){
   let abs=0,net=0,scale=0;
   for(let i=0;i<n;i++){let input=0;for(let j=offsets[i];j<offsets[i+1];j++)input+=weights[j]*w[neighbors[j]];const gross=rain(i,w[i]),p=gross-landEvaporation(i,w[i],gross),e=source(i,w[i]);abs+=area[i]*Math.abs(input-diag[i]*w[i]+e-p);net+=area[i]*(e-p);scale+=area[i]*(e+p);}
   residual=abs/Math.max(1,scale);relativeBudgetError=Math.abs(net)/Math.max(1,scale);
   if(residual<tolerance){iterations++;break;}
  }
 }
 const precipitation=Float64Array.from(w,(v,i)=>rain(i,v)*days[month]);
 let oceanEvap=0,landEvap=0,precip=0,landPet=0,petLimitedArea=0;const petMonthly=new Float64Array(n),landEvapMonthly=new Float64Array(n);for(let i=0;i<n;i++){const gross=rain(i,w[i]),limit=pet(i,w[i]);petMonthly[i]=limit*days[month];landEvapMonthly[i]=landEvaporation(i,w[i],gross)*days[month];oceanEvap+=area[i]*source(i,w[i])*days[month];landEvap+=area[i]*landEvapMonthly[i];landPet+=area[i]*petMonthly[i];if(recycle[i]*gross>limit)petLimitedArea+=area[i];precip+=area[i]*precipitation[i];}
 return {water:w,precipitation,pet:petMonthly,landEvaporation:landEvapMonthly,temperature,relativeHumidity:Float32Array.from(w,(v,i)=>Math.min(1,v/Math.max(1e-9,c.capacity[i]))),windMps:c.speed,diagnostics:{solver:'picard-algebraic',rainModel:'separated-soft-condensation',scan:'upstream-reverse-natural-reverse',adjacency:'csr',relaxation:.35,iterations,residual,relativeBudgetError,converged:residual<tolerance,oceanEvaporationGlobalMm:oceanEvap/total,landRecyclingGlobalMm:landEvap/total,landPetGlobalMm:landPet/total,petLimitedGlobalAreaFraction:petLimitedArea/total,precipitationGlobalMm:precip/total}};
}
export function generateSteadyClimate(grid,oceanMask){
 const start=performance.now(),t=prepareParameterizedThermalClimate(grid,oceanMask),prepMs=performance.now()-start,months=[];let initial=null;
 for(let m=0;m<12;m++){const a=t.airMonths[m],begin=performance.now(),v=steadyMoisture(grid,t.context,a.temperature,t.seaMonths[m],a.winds,m,{initial});v.diagnostics.ms=performance.now()-begin;months.push(v);initial=v.water;}
 return {months,prepMs,ms:performance.now()-start};
}
