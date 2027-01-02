import {clamp,km,sphericalField} from '../../core/grid/sphericalField.mjs';
import {annualInsolation} from './insolation.mjs';
import {tangent,localBasis} from '../ocean/surfaceOcean.mjs';
import {prepareAtmosphericTerrain} from '../atmosphere/surfaceAtmosphere.mjs';
export function climateContext(grid,oceanMask=grid.heights.map(h=>h<0?1:0)){
 const ocean=[];for(let i=0;i<grid.points.length;i++)if(oceanMask[i])ocean.push(i);
 const sea=sphericalField(grid,ocean),latitude=Float64Array.from(grid.points,p=>Math.asin(clamp(p[2]))*180/Math.PI);
 const insolationMean=Float64Array.from(latitude,annualInsolation);
 // Precompute the fixed spherical geometry once for all twelve months.
 // Keep each cell's neighbour order so sums use the original rounding order.
 const offsets=new Uint32Array(grid.points.length+1);
 for(let i=0;i<grid.points.length;i++)offsets[i+1]=offsets[i]+grid.neighbors[i].length;
 const adjacent=new Uint32Array(offsets.at(-1)),distance=new Float64Array(adjacent.length),directions=new Float64Array(adjacent.length*3),edges=[];
 for(let i=0;i<grid.points.length;i++){
  const p=grid.points[i],neighbors=grid.neighbors[i];
  for(let k=0;k<neighbors.length;k++){
   const j=neighbors[k],edge=offsets[i]+k,d=km(p,grid.points[j]),ti=tangent(p,grid.points[j]);
   adjacent[edge]=j;distance[edge]=d;directions.set(ti,edge*3);
   if(j>i)edges.push({i,j,d,ti,tj:tangent(grid.points[j],p)});
  }
 }
 // Preserve undirected edge order and retain object edges for atmospheric consumers.
 const edgeFrom=Uint32Array.from(edges,e=>e.i),edgeTo=Uint32Array.from(edges,e=>e.j);
 const bases=grid.points.map(localBasis);
 const context={oceanMask,sea,latitude,insolationMean,edges,edgeFrom,edgeTo,bases,offsets,adjacent,distance,directions};
 context.atmosphericTerrain=prepareAtmosphericTerrain(grid,context);
 return context;
}
