import {validateCustomLayers,type CustomMapLayer} from './customMapLayers.ts';
import type {GlobalMapDrawing} from './globalMapGeometry';
export type TerritoryLayer='states'|'provinces';
export type AnnotationLayer='landmarks';
export type HumanLayer=TerritoryLayer|'roads'|AnnotationLayer;
export type AnnotationReference={layer:AnnotationLayer;id:number};
export type MapAnnotation={id:number;name:string;color:string;summary:string;body:string;aliases:string[];references?:AnnotationReference[]};
export type Landmark=MapAnnotation&{center:number|null;kind:'town'|'site';locked:boolean};
export type HumanEntity={id:number;lock?:'none'|'generation'|'full';name:string;notes?:string;color:string;center:number;parent:number};
export type Road={id:number;name:string;geometry:number[][];notes?:string;lock?:'none'|'generation'|'full'};
export type HumanGeography={version:1;states:HumanEntity[];provinces:HumanEntity[];state:number[];province:number[];roads:Road[];landmarks?:Landmark[];customLayers?:CustomMapLayer[]};
export const emptyHuman=():HumanGeography=>({version:1,states:[],provinces:[],state:[],province:[],roads:[]});
export const administrativePalette=['#f3e6a1','#ebc6a9','#e6b9c9','#c8bedf','#b9cfe5','#aed8d5','#b9d8ae','#d6dfa8','#e8d0b7','#d8c4d6','#c4d4e0','#c9d8c4','#e9d5a2','#d9b8a8','#c6c2e8','#b2d9c4'] as const;
export function defaultCountryColor(id:number){return administrativePalette[((id-1)%administrativePalette.length+administrativePalette.length)%administrativePalette.length];}
export function provinceDisplayColor(p:HumanEntity,states:HumanEntity[]){const base=states.find(s=>s.id===p.parent)?.color??defaultCountryColor(p.id);const t=[-.18,.12,-.08,.24,-.26,.04,.34][((p.id-1)%7+7)%7];return '#'+[1,3,5].map(i=>{const v=parseInt(base.slice(i,i+2),16);return Math.round(t<0?v*(1+t):v+(255-v)*t).toString(16).padStart(2,'0');}).join('');}
function colorDistance(a:string,b:string){const rgb=(s:string)=>[1,3,5].map(i=>parseInt(s.slice(i,i+2),16));const x=rgb(a),y=rgb(b),mean=(x[0]+y[0])/2;return Math.sqrt((2+mean/256)*(x[0]-y[0])**2+4*(x[1]-y[1])**2+(2+(255-mean)/256)*(x[2]-y[2])**2);}
function colorTerritories(entities:HumanEntity[],owners:number[],neighbors:readonly (readonly number[])[]|undefined,options:(e:HumanEntity)=>readonly string[],fixed:Set<number>){const graph=new Map(entities.map(e=>[e.id,new Set<number>()]));if(neighbors)for(let i=0;i<owners.length;i++){const a=owners[i];if(!graph.has(a))continue;for(const j of neighbors[i]??[]){const b=owners[j];if(a!==b&&graph.has(b)){graph.get(a)!.add(b);graph.get(b)!.add(a);}}}const colors=new Map(entities.filter(e=>fixed.has(e.id)).map(e=>[e.id,e.color]));const pending=entities.filter(e=>!fixed.has(e.id));while(pending.length){const adjacent=(e:HumanEntity)=>Array.from(graph.get(e.id)!).map(id=>colors.get(id)).filter((c):c is string=>!!c);pending.sort((a,b)=>new Set(adjacent(b)).size-new Set(adjacent(a)).size||graph.get(b.id)!.size-graph.get(a.id)!.size||a.id-b.id);const e=pending.shift()!,near=adjacent(e),palette=options(e);let best=palette[0],score=-Infinity;for(const c of palette){const d=near.length?Math.min(...near.map(n=>colorDistance(c,n))):0;if(d>score){score=d;best=c;}}colors.set(e.id,best);}return entities.map(e=>({...e,color:colors.get(e.id)??e.color}));}
export function assignNewCountryColors(h:HumanGeography,d:GlobalMapDrawing,newIds:readonly number[]):HumanGeography{const ids=new Set(newIds);return {...h,states:colorTerritories(h.states,h.state,d.scalarMesh?.neighbors,e=>{const preferred=defaultCountryColor(e.id);return [preferred,...administrativePalette.filter(c=>c!==preferred)];},new Set(h.states.filter(e=>!ids.has(e.id)).map(e=>e.id)))};}
export function withProvinceDisplayColors(h:HumanGeography,neighbors?:readonly (readonly number[])[]):HumanGeography{const options=(p:HumanEntity)=>Array.from({length:7},(_,i)=>provinceDisplayColor({...p,id:p.id+i},h.states));return {...h,provinces:colorTerritories(h.provinces,h.province,neighbors,options,new Set())};}
export const assignment={states:'state',provinces:'province'} as const;
class Queue {a:[number,number,number][]=[];push(v:[number,number,number]){let i=this.a.length;this.a.push(v);while(i){const p=(i-1)>>1;if(this.a[p][0]<=v[0])break;this.a[i]=this.a[p];i=p;}this.a[i]=v;}pop(){const out=this.a[0],v=this.a.pop()!;if(this.a.length){let i=0;while(i*2+1<this.a.length){let c=i*2+1;if(c+1<this.a.length&&this.a[c+1][0]<this.a[c][0])c++;if(this.a[c][0]>=v[0])break;this.a[i]=this.a[c];i=c;}this.a[i]=v;}return out;}}
export function nearestCell(d:GlobalMapDrawing,lon:number,lat:number){const a=lon*Math.PI/180,b=lat*Math.PI/180,p=[Math.cos(b)*Math.cos(a),Math.cos(b)*Math.sin(a),Math.sin(b)];let best=-Infinity,id=-1;d.scalarMesh?.points.forEach((v,i)=>{const dot=v.reduce((s,x,j)=>s+x*p[j],0);if(dot>best){best=dot;id=i;}});return id;}
export function expandHuman(h:HumanGeography,d:GlobalMapDrawing,layer:TerritoryLayer){const m=d.scalarMesh;if(!m?.neighbors||!m.heights)throw Error('地格資料尚未準備完成');const key=assignment[layer],owners=Array(m.points.length).fill(0),cost=new Float64Array(m.points.length).fill(Infinity),q=new Queue();const locked=new Set(h[layer].filter(e=>e.lock&&e.lock!=='none').map(e=>e.id));for(let i=0;i<owners.length;i++){if(locked.has(h[key][i])||layer==='states'&&h.province[i]){owners[i]=h[key][i];cost[i]=0;}}for(const e of h[layer]){if(locked.has(e.id))continue;if(locked.has(owners[e.center]))throw Error('中心與鎖定領土衝突');if(m.heights[e.center]<0)continue;if(layer==='provinces'&&h.state[e.center]!==e.parent)continue;cost[e.center]=0;owners[e.center]=e.id;q.push([0,e.center,e.id]);}const entities=new Map(h[layer].map(e=>[e.id,e]));while(q.a.length){const [c,i,id]=q.pop();if(c!==cost[i]||owners[i]!==id)continue;const e=entities.get(id)!;for(const j of m.neighbors[i]){if(locked.has(owners[j])||layer==='states'&&h.province[j]||m.heights[j]<0||layer==='provinces'&&h.state[j]!==e.parent)continue;const next=c+1+Math.abs(m.heights[j]-m.heights[i])*.2+Math.max(0,m.heights[j]-10)*.08;if(next<cost[j]){cost[j]=next;owners[j]=id;q.push([next,j,id]);}}}return {...h,[key]:owners};}
export function roadPath(d:GlobalMapDrawing,start:number,end:number){const m=d.scalarMesh;if(!m?.neighbors||!m.heights||m.heights[start]<0||m.heights[end]<0)throw Error('道路起點與終點必須位於陸地');const dist=new Float64Array(m.points.length).fill(Infinity),prev=new Int32Array(m.points.length).fill(-1),q=new Queue();dist[start]=0;q.push([0,start,0]);while(q.a.length){const [c,i]=q.pop();if(c!==dist[i])continue;if(i===end){const path=[i];while(path[0]!==start)path.unshift(prev[path[0]]);return path;}for(const j of m.neighbors[i]){if(m.heights[j]<0)continue;const n=c+1+Math.abs(m.heights[j]-m.heights[i])*.6+Math.max(0,m.heights[j]-15)*.1;if(n<dist[j]){dist[j]=n;prev[j]=i;q.push([n,j,0]);}}}throw Error('兩點之間沒有相連的陸路');}
export function validateHuman(h:HumanGeography,n:number){if(!h||h.version!==1)throw Error('Invalid human geography');const cell=(i:number)=>Number.isInteger(i)&&i>=0&&i<n;for(const layer of ['states','provinces'] as const){const es=h[layer],a=h[assignment[layer]];if(!Array.isArray(es)||es.length>512||!Array.isArray(a)||(a.length!==0&&a.length!==n))throw Error('Invalid human layer');const ids=new Set(es.map(e=>e.id));if(ids.size!==es.length||es.some(e=>!Number.isSafeInteger(e.id)||e.id<1||typeof e.name!=='string'||e.name.length>100||(e.notes!==undefined&&(typeof e.notes!=='string'||e.notes.length>10000))||(e.lock!==undefined&&!['none','generation','full'].includes(e.lock))||!/^#[0-9a-f]{6}$/i.test(e.color)||!cell(e.center)||!Number.isInteger(e.parent))||a.some(i=>i!==0&&!ids.has(i)))throw Error('Invalid human entity');if(layer==='provinces'&&es.some(e=>!h.states.some(s=>s.id===e.parent)||h.state[e.center]!==e.parent))throw Error('Invalid province parent');}const provinceParents=new Map(h.provinces.map(p=>[p.id,p.parent]));if(h.province.some((id,i)=>id!==0&&h.state[i]!==provinceParents.get(id)))throw Error('Invalid province territory parent');if(!Array.isArray(h.roads)||h.roads.length>512||h.roads.some(r=>!Number.isSafeInteger(r.id)||typeof r.name!=='string'||r.name.length>100||(r.notes!==undefined&&(typeof r.notes!=='string'||r.notes.length>10000))||(r.lock!==undefined&&!['none','generation','full'].includes(r.lock))||(!Array.isArray(r.geometry)||r.geometry.length<2||r.geometry.length>1000||r.geometry.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||Math.abs(p[0])>180||Math.abs(p[1])>90))))throw Error('Invalid road');validateAnnotations(h,n);if(h.customLayers!==undefined)validateCustomLayers(h.customLayers,n);}
/** Farthest-point centers are deterministic and cover disconnected land first. */
export function generateHuman(h:HumanGeography,d:GlobalMapDrawing,layer:TerritoryLayer,count:number,append=false){const m=d.scalarMesh;if(!m?.heights||!m.neighbors)throw Error('地格資料尚未準備完成');const retained=h[layer].filter(e=>append||e.lock&&e.lock!=='none'||layer==='states'&&h.provinces.some(p=>p.parent===e.id)),lockedIds=new Set(retained.map(e=>e.id)),offset=Math.max(0,...h[layer].map(e=>e.id));const land=m.points.map((_,i)=>i).filter(i=>!lockedIds.has(h[assignment[layer]][i])&&!(layer==='states'&&h.province[i])&&!retained.some(e=>e.center===i)&&m.heights![i]>=0&&(layer!=='provinces'||h.state[i]));if(!land.length)throw Error(layer==='provinces'?'請先建立國家':'沒有可用陸地');const centers:number[]=[],distance=new Float64Array(m.points.length).fill(Infinity);const wanted=Math.max(0,Math.min(128,512-retained.length,Math.floor(count)));if(!wanted)throw Error('已達物件數量上限');for(let k=0;k<wanted&&k<land.length;k++){let next=land[0];for(const i of land)if(!centers.includes(i)&&distance[i]>distance[next])next=i;if(centers.includes(next))next=land.find(i=>!centers.includes(i))!;centers.push(next);const q=new Queue();q.push([0,next,0]);const local=new Float64Array(m.points.length).fill(Infinity);local[next]=0;while(q.a.length){const [c,i]=q.pop();if(c!==local[i])continue;distance[i]=Math.min(distance[i],c);for(const j of m.neighbors[i]){if(m.heights[j]<0||layer==='provinces'&&h.state[j]!==h.state[next])continue;const n=c+1+Math.abs(m.heights[j]-m.heights[i])*.2;if(n<local[j]){local[j]=n;q.push([n,j,0]);}}}}const entities=centers.map((center,i)=>({id:offset+i+1,center,parent:layer==='provinces'?h.state[center]:0,name:`${layer==='states'?'國家':'省份'} ${i+1}`,color:defaultCountryColor(offset+i+1)}));const staged={...h,[layer]:[...retained.map(e=>append?{...e,lock:'generation' as const}:e),...entities]};const expanded=expandHuman(staged,d,layer);const result={...expanded,[layer]:[...retained,...entities]};return layer==='states'?assignNewCountryColors(result,d,entities.map(e=>e.id)):result;}
export function paintHuman(h:HumanGeography,d:GlobalMapDrawing,layer:TerritoryLayer,id:number,points:[number,number][],radius:number,erase=false,free=false){const m=d.scalarMesh;if(!m?.heights)throw Error('地格資料尚未準備完成');const key=assignment[layer],entity=h[layer].find(e=>e.id===id);if(entity?.lock==='full')throw Error('請先解除完整鎖定');if(id&&!entity)throw Error('請先選擇項目');const owners=h[key].length?h[key].slice():Array(m.points.length).fill(0),state=h.state.slice(),nationalCenters=new Set(h.states.map(e=>e.center)),fullStates=new Set(h.states.filter(e=>e.lock==='full').map(e=>e.id)),protectedCells=new Set(h[layer].map(e=>e.center)),fullIds=new Set(h[layer].filter(e=>e.lock==='full').map(e=>e.id)),limit=Math.cos(Math.max(.25,Math.min(10,radius))*Math.PI/180),samples=points.flatMap((p,i)=>{if(!i)return [p];const a=points[i-1],dx=((p[0]-a[0]+540)%360)-180,dy=p[1]-a[1],n=Math.max(1,Math.ceil(Math.hypot(dx,dy)/Math.max(.1,radius/2)));return Array.from({length:n},(_,j)=>[a[0]+dx*(j+1)/n,a[1]+dy*(j+1)/n]);}),centers=samples.map(([lon,lat])=>{const a=lon*Math.PI/180,b=lat*Math.PI/180;return [Math.cos(b)*Math.cos(a),Math.cos(b)*Math.sin(a),Math.sin(b)];});m.points.forEach((p,i)=>{if((erase&&owners[i]!==id)||fullIds.has(owners[i])||m.heights![i]<0||protectedCells.has(i)||layer==='states'&&h.province[i]||layer==='provinces'&&id&&h.state[i]!==entity!.parent&&(!free||erase||nationalCenters.has(i)||fullStates.has(h.state[i])||fullStates.has(entity!.parent))||layer==='provinces'&&fullStates.has(h.state[i])&&h.state[i]!==entity!.parent)return;if(centers.some(c=>p[0]*c[0]+p[1]*c[1]+p[2]*c[2] >=limit)){owners[i]=erase?0:id;if(layer==='provinces'&&free&&!erase)state[i]=entity!.parent;}});return {...h,[key]:owners,...(layer==='provinces'&&free?{state}: {})};}

export function isAnnotationLayer(layer:HumanLayer|undefined):layer is AnnotationLayer{
 return layer==='landmarks';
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
 const lists=[h.landmarks??[]];
 for(const entries of lists){
  if(!Array.isArray(entries)||entries.length>256||new Set(entries.map(entry=>entry?.id)).size!==entries.length)
   throw new Error('地圖條目數量或識別碼無效');
  for(const entry of entries){
   if(!entry||!Number.isSafeInteger(entry.id)||entry.id<1||!sized(entry.name,100)||!sized(entry.summary,1000)||
      !sized(entry.body,16000)||!/^#[0-9a-f]{6}$/i.test(entry.color)||!Array.isArray(entry.aliases)||
      entry.aliases.length>20||!entry.aliases.every(alias=>sized(alias,100)))throw new Error('地圖條目資料無效');
  }
 }
 for(const layer of ['landmarks'] as const){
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

 for(const landmark of h.landmarks??[]){
  if(!['town','site'].includes(landmark.kind)||typeof landmark.locked!=='boolean'||
     landmark.center!==null&&!cell(landmark.center))throw new Error('地標位置或種類無效');
 }
}
