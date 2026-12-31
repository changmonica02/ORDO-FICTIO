type Point=[number,number];
type Segment=readonly (readonly number[])[];
const key=(p:readonly number[])=>p.map(v=>v.toFixed(7)).join(',');
export function stitchContours(lines:readonly Segment[]):Point[][]{
 const edges=lines.map(l=>l.map(p=>[p[0],p[1]] as Point));
 const graph=new Map<string,number[]>(),used=new Set<number>();
 edges.forEach((e,i)=>e.forEach(p=>{const k=key(p);graph.set(k,[...(graph.get(k)??[]),i]);}));
 const out:Point[][]=[];
 function walk(i:number,start:Point){const path=[start];let p=start;
 while(!used.has(i)){used.add(i);const e=edges[i];p=key(e[0])===key(p)?e[1]:e[0];path.push(p);const next=graph.get(key(p))??[];if(next.length!==2)break;const n=next.find(j=>!used.has(j));if(n===undefined)break;i=n;}return path;}
 for(const [k,ids] of graph)if(ids.length!==2)for(const i of ids)if(!used.has(i))out.push(walk(i,edges[i].find(p=>key(p)===k)!));
 edges.forEach((e,i)=>{if(!used.has(i))out.push(walk(i,e[0]));});return out;
}
export function contourMajor(height:number){return Math.abs(height)>=500&&Math.abs(height)%500===0;}
export function contourAnchors(points:Point[],scale:number,spacing=300){
 const lengths=points.slice(1).map((p,i)=>Math.hypot(p[0]-points[i][0],p[1]-points[i][1]));
 const total=lengths.reduce((a,b)=>a+b,0),out:{x:number;y:number;angle:number}[]=[];
 if(total*scale<100)return out;
 const count=Math.max(1,Math.floor(total*scale/spacing));let i=0,base=0;
 for(let j=0;j<count;j++){const target=total*(j+.5)/count;while(i<lengths.length-1&&base+lengths[i]<target)base+=lengths[i++];const a=points[i],b=points[i+1],t=(target-base)/(lengths[i]||1);if(!lengths[i])continue;out.push({x:a[0]+(b[0]-a[0])*t,y:a[1]+(b[1]-a[1])*t,angle:Math.atan2(b[1]-a[1],b[0]-a[0])});}return out;
}
// Remove only redundant collinear vertices; preserves the original contour locus.
export function simplifyContour(points:Point[]):Point[]{return points.filter((p,i)=>{if(i===0||i===points.length-1)return true;const a=points[i-1],b=points[i+1],u=[p[0]-a[0],p[1]-a[1]],v=[b[0]-p[0],b[1]-p[1]];return Math.abs(u[0]*v[1]-u[1]*v[0])>1e-12||u[0]*v[0]+u[1]*v[1]<0;});}

type Edge={a:Point;b:Point;owner:number};
const cross=(a:Point,b:Point,c:Point)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function intersects(a:Point,b:Point,c:Point,d:Point){
 if(Math.max(a[0],b[0])+1e-9<Math.min(c[0],d[0])||Math.max(c[0],d[0])+1e-9<Math.min(a[0],b[0])||Math.max(a[1],b[1])+1e-9<Math.min(c[1],d[1])||Math.max(c[1],d[1])+1e-9<Math.min(a[1],b[1]))return false;
 return cross(a,b,c)*cross(a,b,d)<=1e-18&&cross(c,d,a)*cross(c,d,b)<=1e-18;
}
const mix=(a:Point,b:Point,t:number):Point=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
// Sample quadratic corner curves, retaining endpoints and closed rings.
export function smoothContourBands<T extends {lines:readonly Segment[]}>(bands:readonly T[]){
 const groups=bands.map(b=>stitchContours(b.lines).map(simplifyContour));
 const curves=groups.flat(),index=new Map<string,Edge[]>();
 const buckets=(a:Point,b:Point)=>{const keys:string[]=[];for(let x=Math.floor(Math.min(a[0],b[0]));x<=Math.floor(Math.max(a[0],b[0]));x++)for(let y=Math.floor(Math.min(a[1],b[1]));y<=Math.floor(Math.max(a[1],b[1]));y++)keys.push(x+':'+y);return keys;};
 const add=(p:Point[],owner:number)=>{for(let i=1;i<p.length;i++){const e={a:p[i-1],b:p[i],owner};for(const k of buckets(e.a,e.b)){const list=index.get(k);if(list)list.push(e);else index.set(k,[e]);}}};
 curves.forEach(add);
 const result=curves.map((p,owner)=>{
  if(p.length<3||p.some((v,i)=>i>0&&Math.abs(v[0]-p[i-1][0])>180))return p;
  const closed=key(p[0])===key(p[p.length-1]),n=closed?p.length-1:p.length;
  if(n<3)return p;
  const q:Point[]=[];
  if(!closed)q.push(p[0]);
  for(let i=closed?0:1;i<(closed?n:n-1);i++){
   const a=mix(p[i],p[(i+n-1)%n],.2),b=p[i],c=mix(b,p[(i+1)%n],.2);
   for(let j=0;j<=4;j++){const t=j/4;q.push(mix(mix(a,b,t),mix(b,c,t),t));}
  }
  q.push(closed?q[0]:p[n-1]);
  const local=new Map<string,{a:Point;b:Point;i:number}[]>();
  for(let i=1;i<q.length;i++){
   const a=q[i-1],b=q[i];
   for(const k of buckets(a,b)){
    if(index.get(k)?.some(e=>e.owner!==owner&&intersects(a,b,e.a,e.b)))return p;
    const list=local.get(k)??[];
    if(list.some(e=>i-e.i>1&&!(closed&&i===q.length-1&&e.i===1)&&intersects(a,b,e.a,e.b)))return p;
    list.push({a,b,i});local.set(k,list);
   }
  }
  add(q,owner);return q;
 });
 let offset=0;return bands.map((band,i)=>({...band,curves:result.slice(offset,offset+=groups[i].length)}));
}
