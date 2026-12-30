import type {NaturalGeography,NaturalFeaturePatch} from './globalMapProject';
type River=NaturalGeography['rivers'][number];
const same=(a:number[],b:number[])=>a.every((x,i)=>Math.abs(x-b[i])<1e-6);
export function patchSessionRiver(base:NaturalGeography,patch:NaturalFeaturePatch):NaturalGeography {
 const river=base.rivers.find(r=>r.id===patch.id);if(!river)throw Error('找不到河流');
 if(patch.lock!==undefined)return {...base,rivers:base.rivers.map(r=>r.id===patch.id?{...r,lock:patch.lock}:r)};
 if(river.lock==='full')return base;
 if(patch.name!==undefined&&patch.name.length>160||patch.notes!==undefined&&patch.notes.length>10000)throw Error('資料過長');
 if(patch.geometry&&base.rivers.some(r=>r.lock==='full'&&r.parentId===river.id&&!patch.geometry!.some(p=>same(p,r.geometry.at(-1)!))))throw Error('此操作會移動鎖定支流的匯流點');
 if(patch.geometry&&(patch.geometry.length<2||patch.geometry.length>1000||patch.geometry.some(p=>p.length!==2||!p.every(Number.isFinite)||Math.abs(p[0])>180||Math.abs(p[1])>90)))throw Error('河道控制點無效');
 const next:River={...river,...(patch.name!==undefined?{name:patch.name}:{}),...(patch.notes!==undefined?{notes:patch.notes}:{}),...(patch.geometry?{geometry:patch.geometry.map(p=>[...p])}:{})};
 return {...base,rivers:base.rivers.map(r=>{
  if(r.id===river.id)return next;
  if(!patch.geometry||r.parentId!==river.id)return r;
  const index=river.geometry.findIndex(p=>same(p,r.geometry.at(-1)!));
  if(r.lock==='full'||index<0||patch.geometry.length!==river.geometry.length)return r;
  return {...r,geometry:r.geometry.map((p,i)=>i===r.geometry.length-1?[...patch.geometry![index]]:p)};
 })};
}
export function deleteSessionRiver(base:NaturalGeography,id:string):NaturalGeography {
 if(base.rivers.some(r=>r.lock==='full'&&(r.id===id||r.parentId===id)))return base;
 if(!base.rivers.some(r=>r.id===id))throw Error('找不到河流');
 return {...base,rivers:base.rivers.filter(r=>r.id!==id).map(r=>r.parentId===id?{...r,parentId:null}:r),lakes:base.lakes.map(l=>({...l,inletIds:l.inletIds.filter(i=>i!==id),outletId:l.outletId===id?null:l.outletId}))};
}
export function addSessionRiver(base:NaturalGeography,id:string,geometry:number[][],parentId:string|null=null):NaturalGeography {
 if(!id.trim()||id.length>160||base.rivers.length>=2000||base.rivers.some(r=>r.id===id))throw Error('無法新增河流');
 const points=geometry.map(p=>[...p]);
 if(parentId){const parent=base.rivers.find(r=>r.id===parentId);if(!parent)throw Error('找不到下游河流');const end=points.at(-1);if(!end)throw Error('請先繪製河道');const point=parent.geometry.reduce((a,b)=>distance(a,end)<distance(b,end)?a:b);points[points.length-1]=[...point];}
 const river:River={id,name:`新增河流 ${base.rivers.length+1}`,notes:'',geometry:points,parentId,sourceLakeId:null,mouthLakeId:null};
 const next={...base,rivers:[...base.rivers,river]};return patchSessionRiver(next,{id,geometry:points});
}
function distance(a:number[],b:number[]){const lat=(a[1]+b[1])*Math.PI/360,lon=((a[0]-b[0]+540)%360)-180;return (lon*Math.cos(lat))**2+(a[1]-b[1])**2;}

/** Screen-scale hysteresis; preserve lake connections and reject cycles. */
export function snapSessionRiver(base:NaturalGeography,id:string,point:number[],attach:number,detach:number,insert=true):NaturalGeography {
 const river=base.rivers.find(r=>r.id===id);if(!river||river.mouthLakeId||river.lock==='full')return base;
 const legal=(target:River)=>{const seen=new Set([id]);let cursor:River|undefined=target;while(cursor){if(seen.has(cursor.id))return false;seen.add(cursor.id);cursor=base.rivers.find(r=>r.id===cursor!.parentId);}return true;};
 const delta=(a:number,b:number)=>((a-b+540)%360)-180;
 let best:{river:River;index:number;point:number[];distance:number;t:number}|undefined;
 for(const target of base.rivers){if(!legal(target))continue;const limit=target.id===river.parentId?detach:attach;
 for(let i=1;i<target.geometry.length;i++){const a=target.geometry[i-1],b=target.geometry[i],dx=delta(b[0],a[0]),dy=b[1]-a[1],t=Math.max(0,Math.min(1,(delta(point[0],a[0])*dx+(point[1]-a[1])*dy)/(dx*dx+dy*dy||1))),p=[((a[0]+t*dx+540)%360)-180,a[1]+t*dy],d=Math.hypot(delta(point[0],p[0]),point[1]-p[1]);if((target.lock!=='full'&&target.geometry.length<1000||t<1e-6||t>1-1e-6)&&d<=limit&&(!best||(target.id===river.parentId&&best.river.id!==river.parentId)||(target.id===river.parentId)===(best.river.id===river.parentId)&&d<best.distance))best={river:target,index:i,point:p,distance:d,t};}}
 const end=best?.point??point;
 const next=patchSessionRiver(base,{id,geometry:river.geometry.map((p,i)=>i===river.geometry.length-1?end:p)});
 return {...next,rivers:next.rivers.map(r=>{if(r.id===id)return {...r,parentId:best?.river.id??null};if(insert&&best&&r.id===best.river.id&&r.lock!=='full'&&r.geometry.length<1000&&best.t>1e-6&&best.t<1-1e-6&&!r.geometry.some(p=>same(p,end))){const geometry=r.geometry.slice();geometry.splice(best.index,0,end);return {...r,geometry};}return r;})};
}
