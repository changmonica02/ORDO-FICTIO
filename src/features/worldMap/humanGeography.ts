import type {GlobalMapDrawing} from './globalMapGeometry';
export type TerritoryLayer='cultures'|'states'|'provinces';
export type AnnotationLayer='religions'|'landmarks';
export type HumanLayer=TerritoryLayer|'roads'|AnnotationLayer;
export type AnnotationReference={layer:AnnotationLayer;id:number};
export type MapAnnotation={id:number;name:string;color:string;summary:string;body:string;aliases:string[];references?:AnnotationReference[]};
export type Religion=MapAnnotation&{cells:number[];visible:boolean};
export type Landmark=MapAnnotation&{center:number|null;kind:'town'|'site';locked:boolean};
export type HumanEntity={id:number;lock?:'none'|'generation'|'full';name:string;notes?:string;color:string;center:number;parent:number};
export type HumanGeography={version:1;cultures:HumanEntity[];states:HumanEntity[];provinces:HumanEntity[];culture:number[];state:number[];province:number[];roads:{id:number;name:string;cells:number[]}[];religions?:Religion[];landmarks?:Landmark[]};
export const emptyHuman=():HumanGeography=>({version:1,cultures:[],states:[],provinces:[],culture:[],state:[],province:[],roads:[]});
export const assignment={cultures:'culture',states:'state',provinces:'province'} as const;
class Queue {a:[number,number,number][]=[];push(v:[number,number,number]){let i=this.a.length;this.a.push(v);while(i){const p=(i-1)>>1;if(this.a[p][0]<=v[0])break;this.a[i]=this.a[p];i=p;}this.a[i]=v;}pop(){const out=this.a[0],v=this.a.pop()!;if(this.a.length){let i=0;while(i*2+1<this.a.length){let c=i*2+1;if(c+1<this.a.length&&this.a[c+1][0]<this.a[c][0])c++;if(this.a[c][0]>=v[0])break;this.a[i]=this.a[c];i=c;}this.a[i]=v;}return out;}}
export function nearestCell(d:GlobalMapDrawing,lon:number,lat:number){const a=lon*Math.PI/180,b=lat*Math.PI/180,p=[Math.cos(b)*Math.cos(a),Math.cos(b)*Math.sin(a),Math.sin(b)];let best=-Infinity,id=-1;d.scalarMesh?.points.forEach((v,i)=>{const dot=v.reduce((s,x,j)=>s+x*p[j],0);if(dot>best){best=dot;id=i;}});return id;}
export function expandHuman(h:HumanGeography,d:GlobalMapDrawing,layer:TerritoryLayer){const m=d.scalarMesh;if(!m?.neighbors||!m.heights)throw Error('地格資料尚未準備完成');const key=assignment[layer],owners=Array(m.points.length).fill(0),cost=new Float64Array(m.points.length).fill(Infinity),q=new Queue();const locked=new Set(h[layer].filter(e=>e.lock&&e.lock!=='none').map(e=>e.id));for(let i=0;i<owners.length;i++){if(locked.has(h[key][i])){owners[i]=h[key][i];cost[i]=0;}}for(const e of h[layer]){if(locked.has(e.id))continue;if(locked.has(owners[e.center]))throw Error('中心與鎖定領土衝突');if(m.heights[e.center]<0)continue;if(layer==='provinces'&&h.state[e.center]!==e.parent)continue;cost[e.center]=0;owners[e.center]=e.id;q.push([0,e.center,e.id]);}const entities=new Map(h[layer].map(e=>[e.id,e]));while(q.a.length){const [c,i,id]=q.pop();if(c!==cost[i]||owners[i]!==id)continue;const e=entities.get(id)!;for(const j of m.neighbors[i]){if(locked.has(owners[j])||m.heights[j]<0||layer==='provinces'&&h.state[j]!==e.parent)continue;const cultural=layer==='states'&&h.culture[j]!==h.culture[e.center]?4:0;const next=c+1+Math.abs(m.heights[j]-m.heights[i])*.2+Math.max(0,m.heights[j]-10)*.08+cultural;if(next<cost[j]){cost[j]=next;owners[j]=id;q.push([next,j,id]);}}}return {...h,[key]:owners,...(layer==='states'?{provinces:[],province:[]}: {})};}
export function roadPath(d:GlobalMapDrawing,start:number,end:number){const m=d.scalarMesh;if(!m?.neighbors||!m.heights||m.heights[start]<0||m.heights[end]<0)throw Error('道路起點與終點必須位於陸地');const dist=new Float64Array(m.points.length).fill(Infinity),prev=new Int32Array(m.points.length).fill(-1),q=new Queue();dist[start]=0;q.push([0,start,0]);while(q.a.length){const [c,i]=q.pop();if(c!==dist[i])continue;if(i===end){const path=[i];while(path[0]!==start)path.unshift(prev[path[0]]);return path;}for(const j of m.neighbors[i]){if(m.heights[j]<0)continue;const n=c+1+Math.abs(m.heights[j]-m.heights[i])*.6+Math.max(0,m.heights[j]-15)*.1;if(n<dist[j]){dist[j]=n;prev[j]=i;q.push([n,j,0]);}}}throw Error('兩點之間沒有相連的陸路');}
export function validateHuman(h:HumanGeography,n:number){if(!h||h.version!==1)throw Error('Invalid human geography');const cell=(i:number)=>Number.isInteger(i)&&i>=0&&i<n;for(const layer of ['cultures','states','provinces'] as const){const es=h[layer],a=h[assignment[layer]];if(!Array.isArray(es)||es.length>512||!Array.isArray(a)||(a.length!==0&&a.length!==n))throw Error('Invalid human layer');const ids=new Set(es.map(e=>e.id));if(ids.size!==es.length||es.some(e=>!Number.isSafeInteger(e.id)||e.id<1||typeof e.name!=='string'||e.name.length>100||(e.notes!==undefined&&(typeof e.notes!=='string'||e.notes.length>10000))||(e.lock!==undefined&&!['none','generation','full'].includes(e.lock))||!/^#[0-9a-f]{6}$/i.test(e.color)||!cell(e.center)||!Number.isInteger(e.parent))||a.some(i=>i!==0&&!ids.has(i)))throw Error('Invalid human entity');if(layer==='provinces'&&es.some(e=>!h.states.some(s=>s.id===e.parent)||h.state[e.center]!==e.parent))throw Error('Invalid province parent');}if(!Array.isArray(h.roads)||h.roads.length>512||h.roads.some(r=>!Number.isSafeInteger(r.id)||typeof r.name!=='string'||r.name.length>100||!Array.isArray(r.cells)||r.cells.length<2||r.cells.length>n||!r.cells.every(cell)))throw Error('Invalid road');validateAnnotations(h,n);}
/** Farthest-point centers are deterministic and cover disconnected land first. */
export function generateHuman(h:HumanGeography,d:GlobalMapDrawing,layer:TerritoryLayer,count:number,append=false){const m=d.scalarMesh;if(!m?.heights||!m.neighbors)throw Error('地格資料尚未準備完成');const retained=h[layer].filter(e=>append||e.lock&&e.lock!=='none'),lockedIds=new Set(retained.map(e=>e.id)),offset=Math.max(0,...h[layer].map(e=>e.id));const land=m.points.map((_,i)=>i).filter(i=>!lockedIds.has(h[assignment[layer]][i])&&!retained.some(e=>e.center===i)&&m.heights![i]>=0&&(layer!=='provinces'||h.state[i]));if(!land.length)throw Error(layer==='provinces'?'請先建立國家':'沒有可用陸地');const centers:number[]=[],distance=new Float64Array(m.points.length).fill(Infinity);const wanted=Math.max(0,Math.min(128,512-retained.length,Math.floor(count)));if(!wanted)throw Error('已達物件數量上限');for(let k=0;k<wanted&&k<land.length;k++){let next=land[0];for(const i of land)if(!centers.includes(i)&&distance[i]>distance[next])next=i;if(centers.includes(next))next=land.find(i=>!centers.includes(i))!;centers.push(next);const q=new Queue();q.push([0,next,0]);const local=new Float64Array(m.points.length).fill(Infinity);local[next]=0;while(q.a.length){const [c,i]=q.pop();if(c!==local[i])continue;distance[i]=Math.min(distance[i],c);for(const j of m.neighbors[i]){if(m.heights[j]<0||layer==='provinces'&&h.state[j]!==h.state[next])continue;const n=c+1+Math.abs(m.heights[j]-m.heights[i])*.2;if(n<local[j]){local[j]=n;q.push([n,j,0]);}}}}const entities=centers.map((center,i)=>({id:offset+i+1,center,parent:layer==='provinces'?h.state[center]:0,name:`${layer==='states'?'國家':layer==='cultures'?'文化':'省份'} ${i+1}`,color:'#'+(((i+1)*2654435761)>>>8).toString(16).padStart(6,'0').slice(-6)}));const staged={...h,[layer]:[...retained.map(e=>append?{...e,lock:'generation' as const}:e),...entities]};const expanded=expandHuman(staged,d,layer);return {...expanded,[layer]:[...retained,...entities]};}
export function paintHuman(h:HumanGeography,d:GlobalMapDrawing,layer:TerritoryLayer,id:number,points:[number,number][],radius:number,erase=false){const m=d.scalarMesh;if(!m?.heights)throw Error('地格資料尚未準備完成');const key=assignment[layer],entity=h[layer].find(e=>e.id===id);if(entity?.lock==='full')throw Error('請先解除完整鎖定');if(id&&!entity)throw Error('請先選擇項目');const owners=h[key].length?h[key].slice():Array(m.points.length).fill(0),protectedCells=new Set(h[layer].map(e=>e.center)),fullIds=new Set(h[layer].filter(e=>e.lock==='full').map(e=>e.id)),limit=Math.cos(Math.max(.25,Math.min(10,radius))*Math.PI/180),samples=points.flatMap((p,i)=>{if(!i)return [p];const a=points[i-1],dx=((p[0]-a[0]+540)%360)-180,dy=p[1]-a[1],n=Math.max(1,Math.ceil(Math.hypot(dx,dy)/Math.max(.1,radius/2)));return Array.from({length:n},(_,j)=>[a[0]+dx*(j+1)/n,a[1]+dy*(j+1)/n]);}),centers=samples.map(([lon,lat])=>{const a=lon*Math.PI/180,b=lat*Math.PI/180;return [Math.cos(b)*Math.cos(a),Math.cos(b)*Math.sin(a),Math.sin(b)];});m.points.forEach((p,i)=>{if((erase&&owners[i]!==id)||fullIds.has(owners[i])||m.heights![i]<0||protectedCells.has(i)||layer==='provinces'&&id&&h.state[i]!==entity!.parent)return;if(centers.some(c=>p[0]*c[0]+p[1]*c[1]+p[2]*c[2] >=limit))owners[i]=erase?0:id;});return {...h,[key]:owners,...(layer==='states'?{provinces:[],province:[]}: {})};}

export function isAnnotationLayer(layer:HumanLayer|undefined):layer is AnnotationLayer{
 return layer==='religions'||layer==='landmarks';
}

export function landBrushCells(drawing:GlobalMapDrawing,points:[number,number][],radius:number){
 const mesh=drawing.scalarMesh;
 if(!mesh?.heights)throw new Error('地格資料尚未準備完成');
 const threshold=Math.cos(Math.max(.25,Math.min(10,radius))*Math.PI/180);
 const centers=points.map(([lon,lat])=>{
  const a=lon*Math.PI/180,b=lat*Math.PI/180;
  return [Math.cos(b)*Math.cos(a),Math.cos(b)*Math.sin(a),Math.sin(b)];
 });
 return mesh.points.flatMap(([x,y,z],i)=>mesh.heights![i]>=0&&centers.some(([a,b,c])=>x*a+y*b+z*c>=threshold)?[i]:[]);
}

function validateAnnotations(h:HumanGeography,cellCount:number){
 const cell=(value:number)=>Number.isInteger(value)&&value>=0&&value<cellCount;
 const sized=(value:unknown,limit:number)=>typeof value==='string'&&value.length<=limit;
 const lists=[h.religions??[],h.landmarks??[]];
 for(const entries of lists){
  if(!Array.isArray(entries)||entries.length>256||new Set(entries.map(entry=>entry?.id)).size!==entries.length)
   throw new Error('地圖條目數量或識別碼無效');
  for(const entry of entries){
   if(!entry||!Number.isSafeInteger(entry.id)||entry.id<1||!sized(entry.name,100)||!sized(entry.summary,1000)||
      !sized(entry.body,16000)||!/^#[0-9a-f]{6}$/i.test(entry.color)||!Array.isArray(entry.aliases)||
      entry.aliases.length>20||!entry.aliases.every(alias=>sized(alias,100)))throw new Error('地圖條目資料無效');
  }
 }
 for(const layer of ['religions','landmarks'] as const){
  for(const entry of h[layer]??[]){
   const refs=entry.references??[];
   if(!Array.isArray(refs)||refs.length>100)throw new Error('地圖條目關聯無效');
   const keys=new Set<string>();
   for(const ref of refs){
    if(!ref||!isAnnotationLayer(ref.layer)||ref.layer===layer&&ref.id===entry.id)throw new Error('地圖條目關聯無效');
    const other=h[ref.layer]?.find(target=>target.id===ref.id);
    const key=ref.layer+':'+ref.id;
    if(keys.has(key)||!other?.references?.some(reverse=>reverse.layer===layer&&reverse.id===entry.id))
     throw new Error('地圖條目關聯無效');
    keys.add(key);
   }
  }
 }
 for(const faith of h.religions??[]){
  if(typeof faith.visible!=='boolean'||!Array.isArray(faith.cells)||faith.cells.length>cellCount||
     !faith.cells.every(cell)||new Set(faith.cells).size!==faith.cells.length)throw new Error('宗教分布無效');
 }
 for(const landmark of h.landmarks??[]){
  if(!['town','site'].includes(landmark.kind)||typeof landmark.locked!=='boolean'||
     landmark.center!==null&&!cell(landmark.center))throw new Error('地標位置或種類無效');
 }
}
