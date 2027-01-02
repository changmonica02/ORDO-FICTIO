// Experimental finite-volume transport. Areas and edge coefficients must share units.
// State is mass per area; every edge transfer is applied with opposite signs.
export function prepareTransport(area,from,to,flux,mix){
 const n=area.length,m=from.length;
 if(to.length!==m||flux.length!==m||mix.length!==m)throw Error('Edge length mismatch');
 const outgoing=new Float64Array(n),forward=new Float64Array(m),reverse=new Float64Array(m);
 const incoming=Array.from({length:n},()=>[]);
 for(const a of area)if(!(a>0&&Number.isFinite(a)))throw Error('Invalid area');
 for(let k=0;k<m;k++){
  const i=from[k],j=to[k],f=flux[k],d=mix[k];
  if(!Number.isInteger(i)||!Number.isInteger(j)||i<0||j<0||i>=n||j>=n||i===j||!Number.isFinite(f)||!Number.isFinite(d)||d<0)throw Error('Invalid edge');
  const a=forward[k]=Math.max(f,0)+d,b=reverse[k]=Math.max(-f,0)+d;
  outgoing[i]+=a/area[i];outgoing[j]+=b/area[j];
  if(a>0)incoming[j].push([i,a/area[j]]);
  if(b>0)incoming[i].push([j,b/area[i]]);
 }
 // Order by directed advection dependencies; cycles remain in the iterative solve.
 const degree=new Uint32Array(n),down=Array.from({length:n},()=>[]);
 for(let k=0;k<m;k++)if(flux[k]!==0){const i=flux[k]>0?from[k]:to[k],j=flux[k]>0?to[k]:from[k];degree[j]++;down[i].push(j);}
 const order=[],seen=new Uint8Array(n);
 for(let i=0;i<n;i++)if(!degree[i])order.push(i);
 for(let k=0;k<order.length;k++){const i=order[k];seen[i]=1;for(const j of down[i])if(--degree[j]===0)order.push(j);}
 const cyclicCells=n-order.length;
 for(let i=0;i<n;i++)if(!seen[i])order.push(i);
 return {area,from,to,forward,reverse,outgoing,incoming,order,cyclicCells,maxRate:outgoing.reduce((a,b)=>Math.max(a,b),0)};
}
function check(p,q,dt){if(q.length!==p.area.length||!Number.isFinite(dt)||dt<=0)throw Error('Invalid transport step');for(const v of q)if(!Number.isFinite(v)||v<0)throw Error('Invalid transport state');}
function transfer(p,q,dt,out,net){
 out.set(q);net.fill(0);
 for(let k=0;k<p.from.length;k++){
  const i=p.from[k],j=p.to[k],x=dt*(p.forward[k]*q[i]-p.reverse[k]*q[j]);
  out[i]-=x/p.area[i];out[j]+=x/p.area[j];net[i]-=x/p.area[i];net[j]+=x/p.area[j];
 }
}
export function explicitTransport(p,q,dt,{cfl=.65}={}){
 check(p,q,dt);if(!(cfl>0&&cfl<=1))throw Error('Invalid CFL');
 const steps=Math.max(1,Math.ceil(dt*p.maxRate/cfl)),h=dt/steps;
 let state=Float64Array.from(q),next=new Float64Array(q.length);
 const net=new Float64Array(q.length),convergence=new Float64Array(q.length);
 for(let s=0;s<steps;s++){transfer(p,state,h,next,net);for(let i=0;i<q.length;i++)convergence[i]+=net[i]/dt;[state,next]=[next,state];}
 return {state,convergence,steps,method:'explicit'};
}
// Backward Euler, solved by ordered Gauss-Seidel. Reconstruct from shared
// edge fluxes only after convergence; reject rather than clip negative mass.
export function implicitTransport(p,q,dt,{tolerance=1e-10,maxIterations=200,ordered=true}={}){
 check(p,q,dt);if(!(tolerance>0&&Number.isFinite(tolerance)&&Number.isInteger(maxIterations)&&maxIterations>0))throw Error('Invalid iteration controls');
 const n=q.length,x=Float64Array.from(q),out=new Float64Array(n),net=new Float64Array(n);
 const diagonal=Float64Array.from(p.outgoing,v=>1+dt*v);
 let scale=0;for(const v of q)scale=Math.max(scale,v);scale=Math.max(1,scale);
 for(let iter=1;iter<=maxIterations;iter++){
  for(let k=0;k<n;k++){const i=ordered?p.order[k]:k;let rhs=q[i];for(const [j,a] of p.incoming[i])rhs+=dt*a*x[j];x[i]=rhs/diagonal[i];}
  transfer(p,x,dt,out,net);
  // transfer starts from x; replace its base with the old state.
  let residual=0,valid=true;
  for(let i=0;i<n;i++){out[i]=q[i]+net[i];residual=Math.max(residual,Math.abs(out[i]-x[i]));if(!Number.isFinite(out[i])||out[i]<0)valid=false;}
  if(valid&&residual<=tolerance*scale)return {state:out,convergence:Float64Array.from(net,v=>v/dt),iterations:iter,residual,method:'implicit'};
 }
 return null;
}
// Conservative pairwise exact exchange, split by edges. A local edge update
// synchronizes both endpoints immediately. This is operator splitting, not LTS.
export function splitTransport(p,q,dt,{steps=1}={}){
 check(p,q,dt);if(!Number.isInteger(steps)||steps<1)throw Error('Invalid split steps');
 const state=Float64Array.from(q),h=dt/steps;
 for(let s=0;s<steps;s++)for(let pass=0;pass<2;pass++)for(let k=0;k<p.from.length;k++){
  const e=pass?p.from.length-1-k:k,i=p.from[e],j=p.to[e],ai=p.area[i],aj=p.area[j],a=p.forward[e]/ai,b=p.reverse[e]/aj,r=a+b;
  if(!r)continue;
  const mi=state[i]*ai,mj=state[j]*aj,move=(a*mi-b*mj)/r*(-Math.expm1(-h*r/2));
  state[i]=(mi-move)/ai;state[j]=(mj+move)/aj;
 }
 return {state,convergence:Float64Array.from(state,(v,i)=>(v-q[i])/dt),steps,method:'split'};
}
export function solveTransport(p,q,dt,{method='explicit',...options}={}){
 if(method==='explicit')return explicitTransport(p,q,dt,options);
 if(method==='split')return splitTransport(p,q,dt,options);
 if(method==='implicit'){const result=implicitTransport(p,q,dt,options);if(result)return result;return {...explicitTransport(p,q,dt,options),fallback:'implicit-not-converged'};}
 throw Error('Unknown transport method');
}
