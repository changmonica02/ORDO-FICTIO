// Presentation-only streamline sampling of the existing annual vector field.
const dot=(a,b)=>a.reduce((s,v,k)=>s+v*b[k],0);
const unit=a=>{const n=Math.hypot(...a);return n>1e-12?a.map(v=>v/n):[0,0,0];};
const distance=(a,b)=>Math.acos(Math.max(-1,Math.min(1,dot(a,b))));
const project=p=>[Math.atan2(p[1],p[0])*180/Math.PI,Math.asin(Math.max(-1,Math.min(1,p[2])))*180/Math.PI];
export function traceOceanStreams(grid,ocean){
 const {points,neighbors,heights}=grid,{vectors}=ocean;
 if(!neighbors||!vectors?.length)return [];
 const wet=i=>ocean.oceanMask?Boolean(ocean.oceanMask[i]):heights[i]<0;
 const speeds=vectors.map(v=>Math.hypot(...v));
 // Walk the connected mesh to locate the nearest cell; interpolation is
 // tangent-projected and uses only wet neighbours, never across land.
 function nearest(p,start){
  let cell=start,score=dot(p,points[cell]);
  for(let j=0;j<20;j++){
   let best=cell;
   for(const i of neighbors[cell]){const d=dot(p,points[i]);if(d>score+1e-12){score=d;best=i;}}
   if(best===cell)break;cell=best;
  }
  return cell;
 }
 function sample(p,hint){
  const cell=nearest(p,hint);if(!wet(cell))return null;
  const sum=[0,0,0];let weight=0;
  for(const i of [cell,...neighbors[cell]])if(wet(i)){
   const w=1/Math.max(1e-8,2-2*dot(p,points[i]));
   weight+=w;for(let k=0;k<3;k++)sum[k]+=vectors[i][k]*w;
  }
  if(!weight)return null;
  const v=sum.map(x=>x/weight),radial=dot(v,p),tangent=v.map((x,k)=>x-radial*p[k]),speed=Math.hypot(...tangent);
  return speed>=.015?{cell,speed,direction:unit(tangent)}:null;
 }
 const advance=(p,v,h)=>unit(p.map((x,k)=>x*Math.cos(h)+v[k]*Math.sin(h)));
 const seeds=points.map((p,i)=>({i,p,speed:speeds[i]})).filter(s=>wet(s.i)&&s.speed>=.015).sort((a,b)=>b.speed-a.speed||a.i-b.i);
 const occupancy=new Set(),streams=[],seedBins=new Set(),attempts=new Map();
 // Occupancy on the real mesh means opposite longitude copies cannot
 // create duplicates. Keep faster, longer continuous paths first.
 for(const {i:seed,p:start} of seeds){
  const [lon,lat]=project(start),bin=Math.floor((lon+180)/7)+':'+Math.floor((lat+90)/6);
  if(seedBins.has(bin)||occupancy.has(seed)||neighbors[seed].some(i=>occupancy.has(i)))continue;
  const count=attempts.get(bin)??0;if(count>=5)continue;attempts.set(bin,count+1);
  const cells=[],line=[],visited=new Set();let p=start,cell=seed,total=0,velocity=0;
  for(let step=0;step<180&&total<.95;step++){
   const a=sample(p,cell);if(!a||occupancy.has(a.cell))break;
   if(a.cell!==cell&&visited.has(a.cell))break;
   cell=a.cell;visited.add(cell);
   const q=project(p);if(line.length)q[0]=line.at(-1)[0]+((q[0]-line.at(-1)[0]+540)%360+360)%360-180;
   cells.push(cell);line.push(q);velocity+=a.speed;
   const spacing=Math.min(...neighbors[cell].map(i=>distance(points[cell],points[i])));
   let h=Math.max(.0005,Math.min(.012,spacing*.32)),next=null;
   // Midpoint RK2 with step reduction at coasts and sharp changes.
   for(let tries=0;tries<4;tries++,h*=.5){
    const mid=advance(p,a.direction,h/2),b=sample(mid,cell);
    if(!b||dot(a.direction,b.direction)<.45)continue;
    const tangent=unit(b.direction.map((v,k)=>v-dot(b.direction,p)*p[k]));
    const end=advance(p,tangent,h),endCell=nearest(end,b.cell);
    if(!wet(endCell)||!wet(nearest(advance(p,tangent,h*.75),b.cell)))continue;
    if(occupancy.has(endCell))continue;
    next=end;break;
   }
   if(!next||h<.0004)break;
   const movement=distance(p,next);if(movement<.0001)break;
   total+=movement;p=next;
  }
  if(line.length<8||total<.045)continue;
  seedBins.add(bin);for(const c of visited)occupancy.add(c);
  // Keep the attachment's existing {cells,line,speed} contract and wrap
  // copies. The renderer canonicalizes those copies for old and new maps.
  for(const shift of [-360,0,360])streams.push({cells,line:line.map(([x,y])=>[x+shift,y]),speed:velocity/line.length});
  if(streams.length>=750)break;
 }
 return streams;
}
