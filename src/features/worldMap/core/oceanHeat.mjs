// Conservative edge heat exchange. Area and dual-face geometry make transport
// respond to physical distance, rather than a fixed weight per grid neighbor.
export function prepareSeaSurfaceTemperatureTransport(grid,ocean,{days=120,relaxationDays=35,diffusivity=150}={}){
 if(!(days>0&&Number.isFinite(days))||!(relaxationDays>0)||!Number.isFinite(diffusivity)||diffusivity<0)throw Error('Invalid ocean heat parameters');
 const n=grid.points.length,rates=new Float64Array(n);
 const edgeCount=ocean.edges.length,from=new Uint32Array(edgeCount),to=new Uint32Array(edgeCount);
 const flux=new Float64Array(edgeCount),diffusion=new Float64Array(edgeCount);
 const areas=grid.areas;
 for(let k=0;k<edgeCount;k++){
  const e=ocean.edges[k],i=e.i,j=e.j;
  from[k]=i;to[k]=j;flux[k]=e.flux*86.4;diffusion[k]=diffusivity*(e.exchangeWidth??e.width)/e.d;
  const upstream=flux[k]>=0?i:j;
  rates[upstream]+=Math.abs(flux[k])/areas[upstream];rates[i]+=diffusion[k]/areas[i];rates[j]+=diffusion[k]/areas[j];
 }
 const maxRate=Math.max(...rates),steps=Math.ceil(days/Math.min(1,maxRate>0?.8/maxRate:1)),dt=days/steps,relax=1-Math.exp(-dt/relaxationDays);
 const wet=[];
 let totalArea=0;
 for(let i=0;i<n;i++)if(ocean.oceanMask?ocean.oceanMask[i]:grid.heights[i]<0){wet.push(i);totalArea+=areas[i];}
 // The current, diffusion coefficients and stable step size are shared
 // across months. Only the equilibrium temperature changes.
 return (equilibrium,initial=equilibrium)=>{
  let t=Float64Array.from(initial),initialHeat=0,restoredHeat=0;
  for(const i of wet)initialHeat+=t[i]*areas[i];
  let next=new Float64Array(n);
  for(let step=0;step<steps;step++){
   next.set(t);
   for(let k=0;k<edgeCount;k++){
    const i=from[k],j=to[k],f=flux[k],heat=dt*(f*(f>=0?t[i]:t[j])+diffusion[k]*(t[i]-t[j]));
    next[i]-=heat/areas[i];next[j]+=heat/areas[j];
   }
   for(const i of wet){const delta=relax*(equilibrium[i]-next[i]);next[i]+=delta;restoredHeat+=delta*areas[i];}
   const old=t;t=next;next=old; // All edge exchanges use the same previous state.
  }
  let finalHeat=0;for(const i of wet)finalHeat+=t[i]*areas[i];
  const result=Float32Array.from(t,(v,i)=>(ocean.oceanMask?ocean.oceanMask[i]:grid.heights[i]<0)?v:equilibrium[i]);
  result.diagnostics={steps,cfl:maxRate*dt,heatBudgetErrorPerArea:totalArea?Math.abs(finalHeat-initialHeat-restoredHeat)/totalArea:0};
  return result;
 };
}

export function transportSeaSurfaceTemperature(grid,ocean,equilibrium,options){
 return prepareSeaSurfaceTemperatureTransport(grid,ocean,options)(equilibrium);
}
