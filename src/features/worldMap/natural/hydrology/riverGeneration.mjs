import {isOcean} from './packDrainage.mjs';
import {toLonLat} from '../grid/spherical-pack.mjs';
import {MONTH_DAYS} from '../climate/environment-indicators.mjs';
export function generateRiverEntities(pack,h,base,lakes,seed,language){
 const n=pack.points.length,channel=new Uint8Array(n),indegree=new Uint16Array(n);
 const annualFlow=Float64Array.from(pack.points,(_,i)=>h.flows.reduce((s,q,m)=>s+q[i]*MONTH_DAYS[m],0)/365);
 let totalLandArea=0,landCount=0;
 for(let i=0;i<n;i++)if(!isOcean(pack,i)){totalLandArea+=pack.catchmentAreas[i];landCount++;}
 // Locate convergent terrain before seeding channels. Low-relief plains
 // and large catchments still carry rivers without a locally incised valley.
 const valleySupport=Uint8Array.from(pack.heights,(height,i)=>{
  if(isOcean(pack,i))return 0;
  let sum=0,count=0,low=height,high=height;
  for(const j of pack.neighbors[i])if(!isOcean(pack,j)){
   const h=pack.heights[j];sum+=h;count++;low=Math.min(low,h);high=Math.max(high,h);
  }
  const relief=high-low;
  return count&&(relief<80||sum/count-height>=Math.max(5,relief*.06))?1:0;
 });
 // Allow headwaters slightly uphill from a supported valley.
 const valleyDistance=new Uint8Array(n).fill(255);
 for(let k=h.order.length-1;k>=0;k--){
  const i=h.order[k],j=h.receiver[i];
  if(valleySupport[i])valleyDistance[i]=0;
  else if(j>=0&&valleyDistance[j]<2)valleyDistance[i]=valleyDistance[j]+1;
 }
 // Channel initiation is resolution-aware and permits recurring seasonal flow.
 const meanCellArea=totalLandArea/Math.max(1,landCount);
 const minimumArea=Math.max(1000,meanCellArea*1.5);
 for(let i=0;i<n;i++){
  if(isOcean(pack,i)||h.lakeAt[i]>=0||h.receiver[i]<0)continue;
  const area=h.accumulatedArea[i],wetMonths=h.flows.reduce((s,q)=>s+(q[i]>=1?1:0),0);
  const supported=valleyDistance[i]<=2||area>=minimumArea*2;
  if(area>=minimumArea&&supported&&(annualFlow[i]>=2||wetMonths>=2&&annualFlow[i]>=.25))channel[i]=1;
 }
 // Retain physically selected branches; visual density belongs to the renderer.
 // A lake outlet is seeded only if its reservoir actually releases water.
 for(let i=0;i<n;i++)if(h.lakeAt[i]>=0){
  const j=h.receiver[i];if(j>=0&&h.lakeAt[j]<0&&!isOcean(pack,j)&&h.lakes[h.lakeAt[i]].months.some((m,k)=>m.outflowM3/(MONTH_DAYS[k]*86400)>=.05)&&h.flows.some(q=>q[i]>=.05))channel[j]=1;
 }
 for(const i of h.order){const j=h.receiver[i];if(channel[i]&&j>=0&&!isOcean(pack,j)&&h.lakeAt[j]<0)channel[j]=1;}
 for(let i=0;i<n;i++){const j=h.receiver[i];if(channel[i]&&j>=0&&channel[j])indegree[j]++;}
 const cellToRiver=new Map(),ends=[],dominant=new Int32Array(n);dominant.fill(-1);
 const annual=i=>annualFlow[i];
 for(let i=0;i<n;i++){const j=h.receiver[i];if(channel[i]&&j>=0&&channel[j]&&(dominant[j]<0||annual(i)>annual(dominant[j])))dominant[j]=i;}
 for(let i=0;i<n;i++)if(channel[i]&&indegree[i]===0){
  const path=[i];let current=i,j=h.receiver[i];while(j>=0){path.push(j);if(!channel[j]||dominant[j]!==current)break;current=j;j=h.receiver[j];}
  if(path.length<2)continue;const id=`river-${seed}-${pack.keys[i]}`;ends.push(path.at(-1));
  for(const c of path.slice(0,-1))cellToRiver.set(c,id);
  base.rivers.push({id,name:language==='zh-TW'?`河流 ${base.rivers.length+1}`:`River ${base.rivers.length+1}`,notes:'',geometry:path.map(k=>toLonLat(pack.points[k])),parentId:null,sourceLakeId:null,mouthLakeId:h.lakeAt[path.at(-1)]>=0?lakes[h.lakeAt[path.at(-1)]].id:null});
 }
 for(let k=0;k<base.rivers.length;k++){const r=base.rivers[k];r.parentId=cellToRiver.get(ends[k])??null;const first=pack.findCell(r.geometry[0]);for(let li=0;li<lakes.length;li++)if(!h.lakes[li].closed&&lakes[li].bed.some(b=>{const i=pack.findCell(b.position);return h.lakeAt[i]===li&&h.receiver[i]===first&&h.flows.some(q=>q[i]>=.05);}))r.sourceLakeId=lakes[li].id;}
 // Persist the strongest channels within the authored geography contract.
 // Unselected channels still participate in physical drainage.
 const lakeVertices=lakes.reduce((sum,l)=>sum+l.bed.reduce((n,b)=>n+b.ring.length,0),0);
 let vertices=lakeVertices;
 const ranked=base.rivers.slice().sort((a,b)=>annualFlow[pack.findCell(b.geometry[0])]-annualFlow[pack.findCell(a.geometry[0])]||a.id.localeCompare(b.id));
 const selected=new Set();
 for(const r of ranked){if(selected.size>=2000)break;if(r.geometry.length>1000||vertices+r.geometry.length>100000)continue;selected.add(r.id);vertices+=r.geometry.length;}
 base.rivers=base.rivers.filter(r=>selected.has(r.id));
 for(const r of base.rivers)if(r.parentId&&!selected.has(r.parentId))r.parentId=null;
 for(const l of lakes){l.inletIds=base.rivers.filter(r=>r.mouthLakeId===l.id).map(r=>r.id);l.outletId=base.rivers.find(r=>r.sourceLakeId===l.id)?.id??null;}

 return base;
}
