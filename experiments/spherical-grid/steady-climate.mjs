import {prepareParameterizedThermalClimate,prepareMonthlyMoistureCoefficients,prepareOceanExchange} from './monthly-climate.mjs';
const days=[31,28,31,30,31,30,31,31,30,31,30,31];
// Positive nonlinear local sinks; paired edge fluxes cancel exactly globally.
// Single column prototype: empirical land recycling is not coupled hydrology.
export function steadyMoisture(grid,context,temperature,sst,winds,month,{initial=null,maxIterations=3000,tolerance=1e-7}={}){
 const n=grid.points.length,area=grid.areas,c=prepareMonthlyMoistureCoefficients(grid,context,temperature,winds,month,days[month]);
 const diag=new Float64Array(n),incoming=Array.from({length:n},()=>[]),rate=new Float64Array(n),eq=new Float64Array(n),exchange=new Float64Array(n),recycle=new Float64Array(n);
 for(let k=0;k<context.edges.length;k++){
  const {i,j}=context.edges[k],f=Math.max(0,c.flux[k])+c.mix[k],b=Math.max(0,-c.flux[k])+c.mix[k];
  diag[i]+=f/area[i];diag[j]+=b/area[j];incoming[i].push(j,b/area[i]);incoming[j].push(i,f/area[j]);
 }
 for(let i=0;i<n;i++){
  rate[i]=-Math.log1p(-Math.min(1-1e-12,c.fraction[i]));
  if(context.oceanMask[i]){const e=prepareOceanExchange(sst[i],temperature[i],c.speed[i]);eq[i]=e.equilibrium;exchange[i]=e.rate;}
  else recycle[i]=.25+.45*Math.max(0,Math.min(1,temperature[i]/20));
 }
 const w=initial?Float64Array.from(initial):Float64Array.from(c.capacity,v=>v*.5);
 const rain=(i,v)=>v*rate[i]*Math.min(1,v/Math.max(1e-9,c.capacity[i]))**3+Math.max(0,v-c.capacity[i])/.75;
 const source=(i,v)=>exchange[i]*Math.max(0,eq[i]-v);
 let iterations=0,residual=Infinity,relativeBudgetError=Infinity;
 const total=area.reduce((a,v)=>a+v,0);
 for(;iterations<maxIterations;iterations++){
  for(let k=0;k<n;k++){
   const i=iterations%2?k:n-1-k,neighbors=incoming[i];let input=0;
   for(let j=0;j<neighbors.length;j+=2)input+=neighbors[j+1]*w[neighbors[j]];
   // Picard: freeze the nonlinear rain coefficient, not the rain amount.
   // Solve the ocean exchange active set exactly for this frozen coefficient.
   const old=w[i],capacity=Math.max(1e-9,c.capacity[i]);
   const humidity=Math.min(1,old/capacity);
   const sink=(1-recycle[i])*(rate[i]*humidity*humidity*humidity+
     (old>c.capacity[i]&&old>0?(1-c.capacity[i]/old)/.75:0));
   const denominator=diag[i]+sink;
   const g=exchange[i], equilibrium=eq[i];
   const activeDenominator=denominator+g;
   let candidate=activeDenominator>0?(input+g*equilibrium)/activeDenominator:old;
   if(candidate>equilibrium&&denominator>0)candidate=input/denominator;
   if(!Number.isFinite(candidate)||candidate<0)throw new Error('Invalid steady moisture candidate at cell '+i);
   // Under-relaxation stabilizes the quartic sub-saturation sink.
   w[i]=old+.35*(candidate-old);
  }
  if(iterations%5===4||iterations===maxIterations-1){
   let abs=0,net=0,scale=0;
   for(let i=0;i<n;i++){let input=0;const a=incoming[i];for(let j=0;j<a.length;j+=2)input+=a[j+1]*w[a[j]];const p=(1-recycle[i])*rain(i,w[i]),e=source(i,w[i]);abs+=area[i]*Math.abs(input-diag[i]*w[i]+e-p);net+=area[i]*(e-p);scale+=area[i]*(e+p);}
   residual=abs/Math.max(1,scale);relativeBudgetError=Math.abs(net)/Math.max(1,scale);
   if(residual<tolerance){iterations++;break;}
  }
 }
 const precipitation=Float64Array.from(w,(v,i)=>rain(i,v)*days[month]);
 let oceanEvap=0,landEvap=0,precip=0;for(let i=0;i<n;i++){oceanEvap+=area[i]*source(i,w[i])*days[month];landEvap+=area[i]*recycle[i]*precipitation[i];precip+=area[i]*precipitation[i];}
 return {water:w,precipitation,temperature,relativeHumidity:Float32Array.from(w,(v,i)=>Math.min(1,v/Math.max(1e-9,c.capacity[i]))),windMps:c.speed,diagnostics:{solver:'picard-algebraic',relaxation:.35,iterations,residual,relativeBudgetError,converged:residual<tolerance,oceanEvaporationGlobalMm:oceanEvap/total,landRecyclingGlobalMm:landEvap/total,precipitationGlobalMm:precip/total}};
}
export function generateSteadyClimate(grid,oceanMask){
 const start=performance.now(),t=prepareParameterizedThermalClimate(grid,oceanMask),prepMs=performance.now()-start,months=[];let initial=null;
 for(let m=0;m<12;m++){const a=t.airMonths[m],begin=performance.now(),v=steadyMoisture(grid,t.context,a.temperature,t.seaMonths[m],a.winds,m,{initial});v.diagnostics.ms=performance.now()-begin;months.push(v);initial=v.water;}
 return {months,prepMs,ms:performance.now()-start};
}
