// Graph-based conservative remap prototype, not geometric swept-polygon FFSL.
// Compose the existing CFL-limited donor-cell operator into sparse mass weights.
// No pruning or renormalization: if fill-in exceeds the budget, use the reference.
import {explicitTransport} from '../../../../../experiments/spherical-grid/conservative-transport.mjs';
export function prepareCachedRemap(p,dt,{cfl=.65,maxEntriesPerCell=128,maxEntries=4000000}={}){
 if(!Number.isFinite(dt)||dt<=0||!(cfl>0&&cfl<=1)||!Number.isSafeInteger(maxEntriesPerCell)||maxEntriesPerCell<1||!Number.isSafeInteger(maxEntries)||maxEntries<1)throw Error('Invalid remap controls');
 const n=p.area.length,steps=Math.max(1,Math.ceil(dt*p.maxRate/cfl)),h=dt/steps;
 const outgoing=Array.from({length:n},()=>[]);
 for(let k=0;k<p.from.length;k++){
  const i=p.from[k],j=p.to[k],a=h*p.forward[k]/p.area[i],b=h*p.reverse[k]/p.area[j];
  if(a>0)outgoing[i].push([j,a]);if(b>0)outgoing[j].push([i,b]);
 }
 const offsets=new Uint32Array(n+1),targets=[],weights=[];
 let maxColumnError=0;
 for(let i=0;i<n;i++){
  let row=new Map([[i,1]]);
  for(let step=0;step<steps;step++){
   const next=new Map();
   for(const [j,w] of row){
    const retained=1-h*p.outgoing[j];
    if(retained<0||!Number.isFinite(retained))throw Error('Invalid donor retention');
    if(retained>0)next.set(j,(next.get(j)??0)+w*retained);
    for(const [k,f] of outgoing[j])next.set(k,(next.get(k)??0)+w*f);
   }
   if(next.size>maxEntriesPerCell)return {fallback:'stencil-budget',p,dt,cfl,steps};
   row=next;
  }
  if(targets.length+row.size>maxEntries)return {fallback:'memory-budget',p,dt,cfl,steps};
  let sum=0;
  for(const [j,w] of row){if(!Number.isFinite(w)||w<0)throw Error('Invalid remap weight');targets.push(j);weights.push(w);sum+=w;}
  maxColumnError=Math.max(maxColumnError,Math.abs(sum-1));
  offsets[i+1]=targets.length;
 }
 if(maxColumnError>1e-10)return {fallback:'weight-closure',p,dt,cfl,steps};
 return {p,dt,cfl,steps,offsets,targets:Uint32Array.from(targets),weights:Float64Array.from(weights),maxColumnError};
}
export function applyCachedRemap(cache,q,out=new Float64Array(q.length)){
 const {p,dt,offsets,targets,weights}=cache,n=p.area.length;
 if(q.length!==n||out.length!==n||q.buffer===out.buffer)throw Error('Invalid remap buffers');
 for(const v of q)if(!Number.isFinite(v)||v<0)throw Error('Invalid remap state');
 if(cache.fallback){const result=explicitTransport(p,q,dt,{cfl:cache.cfl});out.set(result.state);return {...result,state:out,fallback:cache.fallback};}
 out.fill(0);
 for(let i=0;i<n;i++){
  const mass=q[i]*p.area[i];
  for(let k=offsets[i];k<offsets[i+1];k++)out[targets[k]]+=mass*weights[k];
 }
 let before=0,after=0;
 for(let i=0;i<n;i++){before+=q[i]*p.area[i];after+=out[i];out[i]/=p.area[i];if(!Number.isFinite(out[i])||out[i]<0)throw Error('Invalid remap result');}
 return {state:out,convergence:Float64Array.from(out,(v,i)=>(v-q[i])/dt),method:'cached-donor-remap',steps:cache.steps,budgetError:Math.abs(after-before)/Math.max(1,before)};
}
// The same upper-layer cache can be reused for vapour and cloud water.
export function applyColumnRemap(lower,upper,water,vapour,cloud){
 return {lower:applyCachedRemap(lower,water),upper:applyCachedRemap(upper,vapour),cloud:applyCachedRemap(upper,cloud)};
}
