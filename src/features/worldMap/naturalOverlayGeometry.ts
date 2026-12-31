import {joinMapSegments} from './core/mapLinework.mjs';
import {insideProjectedRing,shorelineIntersection} from './core/coastSurface.mjs';
import type {GlobalMapDrawing} from './globalMapGeometry';
import type {MapDetailLevel} from './mapDetailLevel';

type Point=number[];
type Line=Point[];
type Boundary={mode:string;lines:Line[];activity?:number;segmentId?:number;plates?:number[];lower?:number|null;upper?:number|null};
export const plateColors:Record<string,string>={subduction:'#a52938',collision:'#8c3b84','mid-ocean-ridge':'#007c91',rift:'#007c91',transform:'#aa6d18',diffuse:'#777'};
export const geologyColors={ridge:'#087f91',trench:'#263e70',volcano:'#c55d2d',island:'#8846a0'};
export const currentColors={warm:'#b75b4b',cold:'#4279aa',neutral:'#59858b'};
const longitude=(x:number)=>((x+180)%360+360)%360-180;
const key=(p:Point)=>Math.round(longitude(p[0])*1e6)+':'+Math.round(p[1]*1e6);
const length=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
export function canonicalLine(points:Line):Line{
 const out:Line=[];
 for(const p of points){
  if(!Number.isFinite(p[0])||!Number.isFinite(p[1]))continue;
  const x=out.length?out.at(-1)![0]+longitude(p[0]-out.at(-1)![0]):longitude(p[0]);
  const q=[x,p[1]];if(!out.length||length(q,out.at(-1)!)>1e-8)out.push(q);
 }
 return out;
}
export function lineLength(line:Line){return line.reduce((sum,p,i)=>sum+(i?length(p,line[i-1]):0),0);}
export function periodicCopies(line:Line):Line[]{
 if(!line.length)return [];
 let west=Infinity,east=-Infinity;for(const [x] of line){west=Math.min(west,x);east=Math.max(east,x);}
 const copies:Line[]=[];
 for(let shift=Math.ceil((-180-east)/360)*360;shift<=Math.floor((180-west)/360)*360;shift+=360)copies.push(line.map(([x,y])=>[x+shift,y]));
 return copies;
}
function append(path:Path2D,line:Line){line.forEach(([x,y],i)=>i?path.lineTo(x,y):path.moveTo(x,y));}
export function periodicPath(lines:Line[]){const path=new Path2D();for(const line of lines)for(const copy of periodicCopies(line))append(path,copy);return path;}
export function oceanPredicate(surface:GlobalMapDrawing['surface']){
 if(!surface)return (_a:Point,_b:Point)=>true;
 const rings=surface.land.map(r=>{let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;for(const [x,y] of r){west=Math.min(west,x);east=Math.max(east,x);south=Math.min(south,y);north=Math.max(north,y);}return {r,west,east,south,north};});
 function sea(p:Point){
  const x=longitude(p[0]),y=p[1];let land=surface!.inverse;
  for(const {r,west,east,south,north} of rings){if(y<south||y>north)continue;for(let shift=Math.ceil((west-x)/360)*360;shift<=Math.floor((east-x)/360)*360;shift+=360)if(insideProjectedRing([x+shift,y],r))land=!land;}
  return !land;
 }
 return (a:Point,b:Point)=>sea(a)&&sea(b)&&!shorelineIntersection(a,b,surface.coast);
}
const cross=(a:Point,b:Point,c:Point)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
function crosses(a:Point,b:Point,c:Point,d:Point){
 return cross(a,b,c)*cross(a,b,d)<-1e-12&&cross(c,d,a)*cross(c,d,b)<-1e-12;
}
// Bounded local vertex relaxation and simplification. Endpoints and closure
// remain fixed. Rejected edits retain the original local geometry.
export function refineLine(raw:Line,level:MapDetailLevel,allowed?:(a:Point,b:Point)=>boolean):Line{
 const line=canonicalLine(raw);if(line.length<3)return line;
 const valid=allowed??(()=>true),out=line.map(p=>p.slice()),closed=key(line[0])===key(line.at(-1)!);
 const maxMove=.20/2**level,tolerance=.07/2**level;
 function safe(a:Point,b:Point,i:number,j:number){
  if(!valid(a,b))return false;
  for(let k=1;k<out.length;k++){if(k>=i&&k<=j)continue;const c=out[k-1],d=out[k];if(crosses(a,b,c,d))return false;}
  return true;
 }
 for(let i=1;i<out.length-1;i++){
  const a=out[i-1],b=out[i],c=out[i+1];
  const dx=(a[0]+c[0])/2-b[0],dy=(a[1]+c[1])/2-b[1],move=Math.min(.22,Math.min(maxMove,Math.min(length(a,b),length(b,c))*.16)/(Math.hypot(dx,dy)||1));
  const q=[b[0]+dx*move,b[1]+dy*move];
  if(safe(a,q,i,i+1)&&safe(q,c,i,i+1))out[i]=q;
 }
 for(let i=1;i<out.length-1;){
  const a=out[i-1],b=out[i],c=out[i+1],dx=c[0]-a[0],dy=c[1]-a[1],t=Math.max(0,Math.min(1,((b[0]-a[0])*dx+(b[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
  if((!closed||out.length>4)&&length(b,[a[0]+t*dx,a[1]+t*dy])<=tolerance&&safe(a,c,i,i+1))out.splice(i,1);else i++;
 }
 return out;
}
export function boundaryGroups(edges:Boundary[]){
 const counts=new Map<string,number>(),groups=new Map<string,{mode:string;activity:number;count:number;segments:Line[]}>();
 for(const edge of edges)for(const line of edge.lines){
  if(line.length!==2)continue;
  for(const p of line)counts.set(key(p),(counts.get(key(p))??0)+1);
  const id=[edge.mode,edge.segmentId??'',...(edge.plates??[]),edge.lower??'',edge.upper??''].join(':');
  const group=groups.get(id)??{mode:edge.mode,activity:0,count:0,segments:[]};
  group.activity+=edge.activity??0;group.count++;group.segments.push(line);groups.set(id,group);
 }
 const stops=new Set([...counts].filter(([,n])=>n!==2).map(([k])=>k));
 return [...groups].flatMap(([id,g])=>(joinMapSegments(g.segments,stops) as Line[]).map((line,i)=>({id:id+':'+i,mode:g.mode,activity:g.activity/g.count,line:canonicalLine(line)})));
}
// Reject new crossings against other geologic contacts. Shared endpoints
// remain legal. A conservative envelope keeps displacements on the real edge.
export function boundaryGuard(groups:{id:string;line:Line}[]){
 const buckets=new Map<string,{a:Point;b:Point;id:string}[]>(),size=3;
 const slots=(a:Point,b:Point)=>{
  const out:string[]=[];for(let x=Math.floor(Math.min(a[0],b[0])/size);x<=Math.floor(Math.max(a[0],b[0])/size);x++)for(let y=Math.floor(Math.min(a[1],b[1])/size);y<=Math.floor(Math.max(a[1],b[1])/size);y++)out.push(x+':'+y);return out;
 };
 for(const group of groups)for(const line of periodicCopies(group.line))for(let i=1;i<line.length;i++){
  const a=line[i-1],b=line[i],edge={a,b,id:group.id};for(const k of slots(a,b)){const list=buckets.get(k)??[];list.push(edge);buckets.set(k,list);}
 }
 return (id:string,a:Point,b:Point)=>{
  for(const [c,d] of periodicCopies([a,b]))for(const k of slots(c,d))for(const edge of buckets.get(k)??[])if(edge.id!==id&&crosses(c,d,edge.a,edge.b))return false;
  return true;
 };
}
export function canonicalCurrents(climate:GlobalMapDrawing['climate']){
 const seen=new Set<string>(),out:{id:string;line:Line;cells:number[];speed:number;length:number}[]=[];
 for(const stream of climate?.streams??[]){
  const line=canonicalLine(stream.line),cells=Array.from(stream.cells) as number[];
  if(line.length<2||!cells.length||!Number.isFinite(stream.speed))continue;
  const id=line.map(key).join(';');if(seen.has(id))continue;seen.add(id);
  out.push({id,line,cells,speed:stream.speed,length:lineLength(line)});
 }
 return out.sort((a,b)=>b.length*Math.sqrt(Math.max(.01,b.speed))-a.length*Math.sqrt(Math.max(.01,a.speed))||a.id.localeCompare(b.id));
}
// Nested geographic spacing: higher detail retains lower-detail choices.
// Selection is independent of pan, month, and screen pixel origin.
export function nestedSelection<T>(items:T[],position:(item:T)=>Point,level:MapDetailLevel,spacing:number):T[]{
 const accepted:T[]=[],used=new Set<T>();
 for(let tier=0;tier<=level;tier++){
  const threshold=spacing/2**tier,bins=new Map<string,Point[]>();
  const cols=Math.ceil(360/threshold),rows=Math.ceil(180/threshold);
  const slot=(p:Point)=>[Math.floor((longitude(p[0])+180)/360*cols)%cols,Math.max(0,Math.min(rows-1,Math.floor((p[1]+90)/180*rows)))];
  const add=(p:Point)=>{const [x,y]=slot(p),k=x+':'+y;const list=bins.get(k)??[];list.push(p);bins.set(k,list);};
  for(const item of accepted)add(position(item));
  for(const item of items){if(used.has(item))continue;const p=position(item),[x,y]=slot(p);let blocked=false;
   for(let dx=-2;dx<=2&&!blocked;dx++)for(let dy=-2;dy<=2&&!blocked;dy++)for(const q of bins.get(((x+dx+cols)%cols)+':'+(y+dy))??[])if(Math.hypot(longitude(q[0]-p[0]),q[1]-p[1])<threshold){blocked=true;break;}
   if(!blocked){accepted.push(item);used.add(item);add(p);}
  }
 }
 return accepted;
}
export function selectCurrentRoutes(items:ReturnType<typeof canonicalCurrents>,level:MapDetailLevel){
 const accepted:typeof items=[],used=new Set<string>();
 for(let tier=0;tier<=level;tier++){
  const spacing=8/2**tier,bins=new Set<string>(),cols=Math.ceil(360/spacing),rows=Math.ceil(180/spacing);
  const trace=(line:Line)=>{
   const keys=new Set<string>();
   for(let i=1;i<line.length;i++){const a=line[i-1],b=line[i],n=Math.max(1,Math.ceil(length(a,b)/(spacing*.4)));for(let j=0;j<=n;j++){const t=j/n,x=longitude(a[0]+(b[0]-a[0])*t),y=a[1]+(b[1]-a[1])*t;keys.add(Math.floor((x+180)/360*cols)+':'+Math.min(rows-1,Math.floor((y+90)/180*rows)));}}
   return keys;
  };
  for(const item of accepted)for(const k of trace(item.line))bins.add(k);
  for(const item of items){if(used.has(item.id))continue;const keys=trace(item.line);let overlap=0;for(const k of keys)if(bins.has(k))overlap++;
   if(!keys.size||overlap/keys.size>.22)continue;accepted.push(item);used.add(item.id);for(const k of keys)bins.add(k);
  }
 }
 return accepted;
}
export function arcAnchor(line:Line,fraction:number){
 const total=lineLength(line);let distance=total*fraction;
 for(let i=1;i<line.length;i++){const a=line[i-1],b=line[i],len=length(a,b);if(!len)continue;if(distance<=len||i===line.length-1){const t=Math.max(0,Math.min(1,distance/len));return {point:[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t],direction:[(b[0]-a[0])/len,(b[1]-a[1])/len]};}distance-=len;}
 return null;
}
export function currentColor(cells:number[],anomaly:ArrayLike<number>){
 let sum=0,n=0;for(const i of cells)if(Number.isFinite(anomaly[i])){sum+=anomaly[i];n++;}
 const t=n?sum/n/10:0;return t>.5?currentColors.warm:t<-.5?currentColors.cold:currentColors.neutral;
}
