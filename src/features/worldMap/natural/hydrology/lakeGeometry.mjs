import {dot,cross} from '../../core/grid/sphericalField.mjs';
import {toLonLat,fromLonLat} from '../grid/spherical-pack.mjs';
import {isOcean} from './packDrainage.mjs';
export function lakeRimForBed(pack,bed){
 const selected=new Set(bed.map(b=>pack.findCell(b.position))),rim=new Set();
 for(const i of selected)for(const j of pack.neighbors[i])if(!selected.has(j))rim.add(j);
 return [...rim].map(i=>({position:toLonLat(pack.points[i]),heightM:pack.heights[i]}));
}
export function lakeFootprint(pack,lake){
 const projected=new Map();
 for(const bed of lake.bed){
  const center=fromLonLat(bed.position),corners=bed.ring.map(fromLonLat),normals=corners.map((p,k)=>{const n=cross(p,corners[(k+1)%corners.length]);return dot(n,center)<0?n.map(v=>-v):n;});
  const first=pack.findCell(bed.position),queue=[first],seen=new Set([first]);
  for(let k=0;k<queue.length;k++){const i=queue[k];if(i!==first&&!normals.every(n=>dot(n,pack.points[i])>=-1e-9))continue;
   if(!projected.has(i)||bed.floorM<projected.get(i).floorM)projected.set(i,bed);
   for(const j of pack.neighbors[i])if(!seen.has(j)){seen.add(j);queue.push(j);}
  }
 }
 const ids=[...projected.keys()],selected=new Set(ids);
 let spill=Infinity,outside=-1,inside=-1;
 for(const i of ids){if(isOcean(pack,i))throw Error('Lake basin overlaps ocean');for(const j of pack.neighbors[i])if(!selected.has(j)&&pack.heights[j]<spill){spill=pack.heights[j];outside=j;inside=i;}}
 if(lake.rim?.length)spill=Math.min(...lake.rim.map(r=>r.heightM));
 if(!Number.isFinite(spill)||outside<0||isOcean(pack,outside))throw Error('Lake basin has no closed terrestrial rim');
 if(!Number.isFinite(lake.waterLevelM)||lake.waterLevelM>spill+.01||lake.waterLevelM<=Math.min(...lake.bed.map(b=>b.floorM)))throw Error('Lake level must lie above its bed and at or below the lowest spill rim');
 return {ids,selected,projected,spillM:spill,outside,inside};
}
export function validateLakeLevel(pack,lake){return lakeFootprint(pack,lake).spillM;}
export function discoverLakes(pack,routing,seed){
 const wet=pack.heights.map((h,i)=>!isOcean(pack,i)&&routing.filled[i]-h>5?1:0),seen=new Uint8Array(wet.length),candidates=[];
 for(let i=0;i<wet.length;i++)if(wet[i]&&!seen[i]){
  const q=[i];seen[i]=1;for(let k=0;k<q.length;k++)for(const j of pack.neighbors[q[k]])if(wet[j]&&!seen[j]&&Math.abs(routing.filled[j]-routing.filled[i])<1){seen[j]=1;q.push(j);}
  const area=q.reduce((s,j)=>s+pack.catchmentAreas[j],0);if(area<80||q.length>300)continue;
  const center=q.reduce((a,b)=>pack.heights[a]<pack.heights[b]?a:b),id=`lake-${seed}-${pack.gridRefs[center]}`;
  const bed=q.map(j=>({position:toLonLat(pack.points[j]),floorM:Math.round(pack.heights[j]*100)/100,areaKm2:pack.catchmentAreas[j],ring:pack.rings[j].map(toLonLat)}));
  const lake={id,rim:lakeRimForBed(pack,bed),name:'',notes:'',bed,waterLevelM:Math.round(routing.filled[i]*100)/100,inletIds:[],outletId:null};
  try{lake.waterLevelM=lakeFootprint(pack,{...lake,waterLevelM:Math.min(lake.waterLevelM,routing.filled[i]-.001)}).spillM;candidates.push({lake,area});}catch{/* No artificial basin if the rim is invalid. */}
 }
 const unique=new Set();return candidates.sort((a,b)=>b.area-a.area).filter(x=>{if(unique.has(x.lake.id))return false;unique.add(x.lake.id);return true;}).filter(x=>x.lake.rim.length<=1000).slice(0,128).map((x,i)=>({...x.lake,name:`湖泊 ${i+1}`}));
}
