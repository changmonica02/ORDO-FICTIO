export type ContourPoint=[number,number];
type Point=ContourPoint;
type Segment=readonly (readonly number[])[];
const wrap=(x:number)=>((x+180)%360+360)%360-180;
const key=(p:readonly number[])=>[wrap(p[0]).toFixed(7),p[1].toFixed(7)].join(',');
const distance=(a:Point,b:Point)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
const mix=(a:Point,b:Point,t:number):Point=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
const cross=(a:Point,b:Point,c:Point)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);

/** System-only cartographic LOD; do not imply new horizontal terrain resolution. */
export function contourIntervals(level:number){
 return level<=0?{land:1000,sea:1000}:level===1?{land:500,sea:1000}:level===2?{land:200,sea:500}:{land:100,sea:500};
}
export function contourMajor(height:number,interval=100){return height!==0&&Math.abs(height)%(interval*5)===0;}
/** Compatibility for segment-only drawings. New drawings join by mesh edge before projection. */
export function stitchContours(lines:readonly Segment[]):Point[][]{
 const edges=lines.filter(l=>l.length===2&&key(l[0])!==key(l[1])).map(l=>l.map(p=>[p[0],p[1]] as Point));
 const graph=new Map<string,number[]>(),used=new Set<number>(),out:Point[][]=[];
 edges.forEach((e,i)=>e.forEach(p=>{const k=key(p);const list=graph.get(k)??[];list.push(i);graph.set(k,list);}));
 function walk(i:number,start:Point){const path=[start];let p=start;
  while(!used.has(i)){used.add(i);const e=edges[i],r=key(e[0])===key(p)?e[1]:e[0];p=[p[0]+wrap(r[0]-p[0]),r[1]];path.push(p);
   const next=graph.get(key(p))??[];if(next.length!==2)break;const n=next.find(j=>!used.has(j));if(n===undefined)break;i=n;}
  return path;
 }
 for(const [k,ids] of graph)if(ids.length!==2)for(const i of ids)if(!used.has(i))out.push(walk(i,edges[i].find(p=>key(p)===k)!));
 edges.forEach((e,i)=>{if(!used.has(i))out.push(walk(i,e[0]));});return out;
}
export function simplifyContour(points:Point[]):Point[]{return points.filter((p,i)=>i===0||i===points.length-1||distance(p,points[i-1])>1e-10);}
type Edge={a:Point;b:Point;owner:number;active:boolean};
function intersects(a:Point,b:Point,c:Point,d:Point){
 if(Math.max(a[0],b[0])+1e-10<Math.min(c[0],d[0])||Math.max(c[0],d[0])+1e-10<Math.min(a[0],b[0])||Math.max(a[1],b[1])+1e-10<Math.min(c[1],d[1])||Math.max(c[1],d[1])+1e-10<Math.min(a[1],b[1]))return false;
 return cross(a,b,c)*cross(a,b,d)<=1e-20&&cross(c,d,a)*cross(c,d,b)<=1e-20;
}
function buckets(a:Point,b:Point){
 const keys:string[]=[];
 for(let x=Math.floor(Math.min(a[0],b[0])/2);x<=Math.floor(Math.max(a[0],b[0])/2);x++)
  for(let y=Math.floor(Math.min(a[1],b[1])/2);y<=Math.floor(Math.max(a[1],b[1])/2);y++)keys.push(((x%180)+180)%180+':'+y);
 return keys;
}
/** Constrained local corner rounding and simplification. Each accepted edit replaces only
 * two edges and becomes part of the shared periodic spatial index immediately.
 * If a proposal crosses another contour or itself, reduce only this corner's displacement.
 * Original endpoints (including polar winding) are preserved; no fabricated closure. */
export function smoothContourBands<T extends {lines:readonly Segment[];curves?:Point[][]}>(bands:readonly T[],scale=4){
 const groups=bands.map(b=>(b.curves??stitchContours(b.lines)).map(c=>simplifyContour(c).map(p=>[...p] as Point)));
 const curves=groups.flat(),index=new Map<string,Edge[]>();
 const add=(a:Point,b:Point,owner:number):Edge=>{const e={a,b,owner,active:true};for(const k of buckets(a,b)){const list=index.get(k)??[];list.push(e);index.set(k,list);}return e;};
 const edges=curves.map((p,owner)=>p.slice(1).map((b,i)=>add(p[i],b,owner)));
 const clear=(a:Point,b:Point,owner:number,skip:Edge[])=>{
  const seen=new Set<Edge>();for(const k of buckets(a,b))for(const e of index.get(k)??[]){
   if(!e.active||skip.includes(e)||seen.has(e))continue;seen.add(e);
   const shift=Math.round((a[0]-e.a[0])/360)*360,c:Point=[e.a[0]+shift,e.a[1]],d:Point=[e.b[0]+shift,e.b[1]];
   if(e.owner===owner){
    // Allow the unchanged adjacent endpoint only, not an overlapping reversal.
    const sharedA=distance(a,c)<1e-9||distance(a,d)<1e-9,sharedB=distance(b,c)<1e-9||distance(b,d)<1e-9;
    if(sharedA!==sharedB){
     const shared=sharedA?a:b,other=sharedA?b:a,edgeOther=distance(shared,c)<1e-9?d:c;
     const collinear=Math.abs(cross(shared,other,edgeOther))<1e-10;
     const sameDirection=(other[0]-shared[0])*(edgeOther[0]-shared[0])+(other[1]-shared[1])*(edgeOther[1]-shared[1])>0;
     if(!collinear||!sameDirection)continue;
    }
   }
   if(intersects(a,b,c,d))return false;
  }return true;
 };
 const tolerance=Math.min(.08,.55/Math.max(scale,1));
 curves.forEach((p,owner)=>{
  const e=edges[owner];if(p.length<4)return;
  // Round each original corner by replacing its two incident edges with a sampled
  // quadratic arc. Descending traversal leaves newly inserted samples untouched.
  for(let i=p.length-2;i>=1;i--){
   const a=p[i-1],b=p[i],c=p[i+1],ab=distance(a,b),bc=distance(b,c);
   if(ab<1e-8||bc<1e-8||Math.abs(b[1])>88)continue;
   const turn=Math.abs(Math.atan2(cross(a,b,c),(b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1])));
   if(turn<.045||turn>Math.PI-.02)continue;
   const skip=[e[i-1],e[i]],cut=Math.min(ab*.4,bc*.4,tolerance*2/Math.max(.2,Math.sin(turn/2)));
   for(let length=cut;length>=cut/8;length/=2){
    if(length<1e-8)break;
    const u=mix(b,a,length/ab),v=mix(b,c,length/bc);
    const samples=Math.max(2,Math.min(8,Math.ceil(Math.sqrt(length*scale*turn)*2)));
    const q:Point[]=[];for(let j=0;j<=samples;j++){const t=j/samples;q.push(mix(mix(u,b,t),mix(b,v,t),t));}
    const path=[a,...q,c];
    if(path.slice(1).some((point,j)=>!clear(path[j],point,owner,skip)))continue;
    skip.forEach(edge=>edge.active=false);e.splice(i-1,2,...path.slice(1).map((point,j)=>add(path[j],point,owner)));p.splice(i,1,...q);break;
   }
  }
  // Remove shallow bends only if the replacement is within the same screen/error budget.
  for(let i=1;i<p.length-1;){
   if(p.length<=4)break;
   const a=p[i-1],b=p[i],c=p[i+1],ac=distance(a,c);
   if(ac<1e-9||Math.abs(cross(a,c,b))/ac>tolerance*.35||(b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1])<0){i++;continue;}
   const skip=[e[i-1],e[i]];
   if(!clear(a,c,owner,skip)){i++;continue;}
   skip.forEach(v=>v.active=false);e.splice(i-1,2,add(a,c,owner));p.splice(i,1);i++;
  }
 });
 return bands.map((b,i)=>({...b,curves:groups[i]}));
}
export type ContourArc={points:Point[];lengths:number[];total:number};
export function contourArc(points:Point[]):ContourArc{
 const lengths=[0];for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+distance(points[i-1],points[i]));
 return {points,lengths,total:lengths.at(-1)??0};
}
export function pointOnContour(arc:ContourArc,d:number):Point{
 const {points,lengths,total}=arc;d=Math.max(0,Math.min(total,d));let lo=0,hi=lengths.length-1;
 while(hi-lo>1){const m=(lo+hi)>>1;if(lengths[m]<=d)lo=m;else hi=m;}
 return mix(points[lo],points[hi]??points[lo],(d-lengths[lo])/(lengths[hi]-lengths[lo]||1));
}
export type ContourAnchor={x:number;y:number;angle:number;distance:number;score:number};
/** Curvature/straightness across the whole label footprint, not a single segment tangent.
 * Stable groups are anchored in arc-length space at a quantized display scale. */
export function contourAnchorGroups(arc:ContourArc,scale:number,textWidth=36,spacing=300):ContourAnchor[][]{
 if(arc.total*scale<Math.max(90,textWidth*2))return [];
 const step=spacing/Math.max(1,2**Math.floor(Math.log2(Math.max(scale,1)))),half=(textWidth/2+5)/scale;
 const count=Math.max(1,Math.ceil(arc.total/step)),groups:ContourAnchor[][]=[];
 for(let slot=0;slot<count;slot++){
  const start=slot*step,end=Math.min(arc.total,start+step),center=(start+end)/2,options:ContourAnchor[]=[];
  for(let j=0;j<13;j++){
   const d=start+(end-start)*(j+.5)/13;if(d<half||d>arc.total-half)continue;
   const a=pointOnContour(arc,d-half),p=pointOnContour(arc,d),b=pointOnContour(arc,d+half);
   const chord=distance(a,b),deviation=chord?Math.abs(cross(a,b,p))/chord:Infinity;
   if(chord<1.7*half||deviation*scale>2.4)continue;
   const angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
   const score=(chord/(2*half))*4-deviation*scale-Math.abs(Math.sin(angle))*.45-Math.abs(d-center)/Math.max(step,1)*.3;
   options.push({x:p[0],y:p[1],angle,distance:d,score});
  }
  groups.push(options.sort((a,b)=>b.score-a.score));
 }
 return groups;
}
export function contourAnchors(points:Point[],scale:number,spacing=300){return contourAnchorGroups(contourArc(points),scale,36,spacing).flatMap(g=>g.slice(0,1));}
/** Emit only the visible portions of this arc, with label gaps in its own length space. */
export function contourParts(arc:ContourArc,gaps:readonly [number,number][]):Point[][]{
 const ranges=gaps.map(([a,b])=>[Math.max(0,a),Math.min(arc.total,b)] as [number,number]).filter(([a,b])=>b>a).sort((a,b)=>a[0]-b[0]);
 const out:Point[][]=[];let cursor=0;
 const part=(a:number,b:number)=>{if(b-a<1e-9)return;const points=[pointOnContour(arc,a)];for(let i=1;i<arc.lengths.length-1;i++)if(arc.lengths[i]>a&&arc.lengths[i]<b)points.push(arc.points[i]);points.push(pointOnContour(arc,b));out.push(points);};
 for(const [a,b] of ranges){if(a>cursor)part(cursor,a);cursor=Math.max(cursor,b);}
 if(cursor<arc.total)part(cursor,arc.total);return out;
}

/** Periodic spatial lookup used by label scoring. Nearby other contour lines
 * reduce legibility even when there is no competing text box. */
export function contourClearance(curves:readonly {id:string;arc:ContourArc}[]){
 type Neighbor={id:string;a:Point;b:Point};
 const index=new Map<string,Neighbor[]>();
 for(const {id,arc} of curves)for(let i=1;i<arc.points.length;i++){
  const a=arc.points[i-1],b=arc.points[i],entry={id,a,b};
  for(const k of buckets(a,b)){const list=index.get(k)??[];list.push(entry);index.set(k,list);}
 }
 return (id:string,x:number,y:number,radius:number)=>{
  let best=radius;const seen=new Set<Neighbor>();
  for(const k of buckets([x-radius,y-radius],[x+radius,y+radius]))for(const e of index.get(k)??[]){
   if(e.id===id||seen.has(e))continue;seen.add(e);
   const shift=Math.round((x-e.a[0])/360)*360,ax=e.a[0]+shift,ay=e.a[1],dx=e.b[0]-e.a[0],dy=e.b[1]-e.a[1];
   const t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1)));
   best=Math.min(best,Math.hypot(x-ax-t*dx,y-ay-t*dy));
  }return best;
 };
}
