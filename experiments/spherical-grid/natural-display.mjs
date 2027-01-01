import {createCoastSurface} from '../../src/features/worldMap/core/coastSurface.mjs';
import {shapeRiverCourse} from '../../src/features/worldMap/core/riverCourse.mjs';
import {toLonLat,pathLength} from './spherical-pack.mjs';
const unwrap=(points,pole)=>{const q=points.map(p=>[...p]);for(let i=1;i<q.length;i++){while(q[i][0]-q[i-1][0]>180)q[i][0]-=360;while(q[i][0]-q[i-1][0]<-180)q[i][0]+=360;}if(pole!==undefined&&Math.abs(q.at(-1)[0]-q[0][0])>180)q.push([q.at(-1)[0],pole],[q[0][0],pole]);return q;};
export function projectNaturalGeography(pack,base,hydrology,ecosystems){
 const hydrologyByLake=new Map(hydrology.lakes.map((l,i)=>[l.id,i]));
 const hydrologyByRiver=new Map(hydrology.rivers.map(r=>[r.id,r]));
 const wetCellsByLake=new Map();
 if(hydrology.lakeFloorM)for(let i=0;i<pack.points.length;i++){const li=hydrology.lakeAt[i];if(li<0)continue;const h=hydrology.lakes[li];if(!h||h.dry||hydrology.lakeFloorM[i]>=h.meanWaterLevelM)continue;const cells=wetCellsByLake.get(li)??[];cells.push(i);wetCellsByLake.set(li,cells);}
 const rings=pack.rings.map((r,i)=>unwrap(r.map(toLonLat),pack.points[i][2]>0?90:-90));
 return {pack:{cells:pack.points.length,gridParents:pack.gridRefs,rings,detail:pack.detail},ecosystems,routingBudget:hydrology.routingBudget,
  rivers:base.rivers.map(r=>{const h=hydrologyByRiver.get(r.id),shaped=shapeRiverCourse(pack,r),course=shaped.points;return {id:r.id,name:r.name,parentId:r.parentId,streamOrder:h.streamOrder,segmentFlows:hydrology.flows.map(flow=>shaped.sourceSegments.map(index=>flow[pack.findCell(r.geometry[index])])),lines:course.slice(1).map((p,i)=>unwrap([course[i],p])),monthly:h.monthlyDischargeM3s,flowRegime:h.monthlyDischargeM3s.every(q=>q>=.05)?'perennial':h.monthlyDischargeM3s.some(q=>q>=.05)?'seasonal':'inactive',catchmentAreaKm2:h.catchmentAreaKm2,lengthKm:pathLength(course),basinId:h.basinId};}),
  lakes:base.lakes.map(l=>{
   const lakeIndex=hydrologyByLake.get(l.id),h=hydrology.lakes[lakeIndex],level=h?.meanWaterLevelM??l.waterLevelM;
   const mask=new Uint8Array(pack.points.length).fill(1);
   if(hydrology.lakeFloorM&&h){for(const i of wetCellsByLake.get(lakeIndex)??[])mask[i]=0;}
   else for(const b of l.bed)if(b.floorM<level&&!h?.dry)mask[pack.findCell(b.position)]=0;
   const surface=createCoastSurface(pack,mask,{voronoi:true,smooth:true});
   return {...h,id:l.id,name:l.name,shorelines:surface.shorelines,shoreRings:surface.land,shoreInverse:surface.inverse,rings:l.bed.filter(b=>!h?.dry&&b.floorM<level).map(b=>unwrap(b.ring,b.position[1]>0?90:-90)),waterLevelM:level};
  })};
}
