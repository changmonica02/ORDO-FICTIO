import {categoricalRegions} from './core/categoricalRegions.mjs';
import {createCoastSurface} from './core/coastSurface.mjs';
import {smoothDisplayHeights,traceScalarLoops} from './core/scalarBands.mjs';
export type NaturalMapDrawing={
 routingBudget?:{inputM3:number;expectedM3:number;transferResidualM3:number;outletM3:number;evaporationM3:number;storageChangeM3:number;residualM3:number}[];
 pack:{cells:number;gridParents:Uint32Array;rings:number[][][];detail:number};
 physical?:{bedrock:Record<string,Float32Array|Uint8Array>;soil:Record<string,Float32Array|Uint8Array>;water:Record<string,Float32Array[]>;riverFlow:Float32Array[]};
 ecosystems:{ecosystemMajor?:Uint8Array;ecosystemDetail?:Uint8Array;vegetation?:Record<string,Float32Array>;landRegions?:{color:string;rings:number[][][];inverse:boolean}[];seaRegions?:{color:string;rings:number[][][];inverse:boolean}[];floorRegions?:{color:string;rings:number[][][];inverse:boolean}[];habitat?:Uint8Array;habitatCatalog?:string[][];landSurface?:Uint8Array;seaSurface?:Uint8Array;seaFloor?:Uint8Array;surface:Uint8Array;seabed:Uint8Array;evidence:Uint8Array;catalog:string[][];scheme:string;level:number;subterraneanInferred:boolean};
 rivers:{id:string;name:string;parentId:string|null;pending?:boolean;streamOrder?:number;segmentFlows?:number[][];lines:number[][][];monthly:number[];catchmentAreaKm2:number;lengthKm:number;basinId:string}[];
 lakes:{id:string;name:string;rings:number[][][];shorelines?:number[][][];shoreRings?:number[][][];shoreInverse?:boolean;waterLevelM:number;spillM:number;areaKm2:number;months:{inflowM3:number;evaporationM3:number;outflowM3:number;storageM3:number;storageChangeM3:number;balanceErrorM3:number;dry:boolean}[]}[];
};
import {projectClimate} from './natural/climate/climate-display.mjs';
import {createTectonicSymbols} from './natural/geology/tectonic-drawing.mjs';
/** Spherical Voronoi cell polygons, projected only for display; no heights are changed. */
export type GlobalMapDrawing={human?:import('./humanGeography').HumanGeography;scalarMesh?:{areas?:ArrayLike<number>;points:number[][];triangles:number[][];heights?:ArrayLike<number>;tintHeights?:Float64Array;cellRings?:number[][][];oceanMask?:Uint8Array;neighbors?:number[][]};surface?:ReturnType<typeof createCoastSurface>;contours?:{height:number;lines:number[][][];curves?:[number,number][][]}[];land:number[][][];coast:number[][][];landPercent:number;natural?:NaturalMapDrawing;climate?:ReturnType<typeof projectClimate>;plateBoundaries?:number[][][];plateCount?:number;tectonicSymbols?:ReturnType<typeof createTectonicSymbols>;relief?:{color:string;rings:number[][][]}[];plates?:{id:number;areaPercent:number;color:string;rings:number[][][];inverse?:boolean}[];
 geology?:{segments:{mode:string;activity:number;lines:number[][][];segmentId?:number;plates?:number[];lower?:number|null;upper?:number|null}[];volcanoes:number[][];islandChains:number[][][];activeMountains:number;historicalMountains:number}};
type Grid={points:number[][];triangles:number[][];areas:Float64Array;neighbors?:number[][];heights?:ArrayLike<number>};
const dot=(a:number[],b:number[])=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a:number[],b:number[])=>a.map((v,i)=>v-b[i]);
const cross=(a:number[],b:number[])=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const unit=(a:number[])=>{const n=Math.hypot(...a);return a.map(v=>v/n);};
const project=(p:number[])=>[Math.atan2(p[1],p[0])*180/Math.PI,Math.asin(Math.max(-1,Math.min(1,p[2])))*180/Math.PI];
export function unwrapRing(points:number[][],pole?:number){
 const out=points.map(p=>[...p]);
 for(let i=1;i<out.length;i++){
  while(out[i][0]-out[i-1][0]>180)out[i][0]-=360;
  while(out[i][0]-out[i-1][0]<-180)out[i][0]+=360;
 }
 if(pole!==undefined&&out.length&&Math.abs(out.at(-1)![0]-out[0][0])>180)
  out.push([out.at(-1)![0],pole],[out[0][0],pole]);
 const shift=Math.floor((out.reduce((s,p)=>s+p[0],0)/out.length+180)/360)*360;
 return out.map(([x,y])=>[x-shift,y]);
}
type TectonicDrawingInput={version:number;domains:{owners:Int16Array;plates:{id:number;areaPercent?:number;areaKm2:number;seedCell:number;pole:number[];angularSpeed:number}[]};
 boundaries:{type:string;normal?:number[];smoothedNormal?:number[];center?:number[];plates:number[];subductingPlate?:number|null;overridingPlate?:number|null;mode:string;activity?:number;segmentId?:number;start:number[];end:number[]}[];
 features?:{displaySegmentIds:number[];volcanoes:{cell:number}[];islandChains:{cells:number[]}[];orogenProvinces:{activeCells:number;historicalCells:number}}};
export function createGlobalMapDrawing(grid:Grid,ocean:Uint8Array,_coast:{start:number[];end:number[]}[],tectonics?:TectonicDrawingInput,climate?:Parameters<typeof projectClimate>[1],packedCoast?:ReturnType<typeof createCoastSurface>):GlobalMapDrawing {
 const around:number[][][]=Array.from({length:grid.points.length},()=>[]);
 for(const face of grid.triangles){
  const [a,b,c]=face.map(i=>grid.points[i]);let center=unit(cross(sub(b,a),sub(c,a)));
  if(dot(center,a)<0)center=center.map(v=>-v);
  for(const i of face)around[i].push(center);
 }
 const cellRings:number[][][]=new Array(grid.points.length);
 const land:number[][][]=[];let area=0,total=0;
 const palette=['#17364e','#20506b','#2b6b86','#418fa6','#76b6c6','#b3d6d4','#8eb57a','#b4bf85','#bba776','#9e876c','#d1c6b5','#eeeae2'];
 const relief=palette.map(color=>({color,rings:[] as number[][][]}));
 const totalArea=grid.areas.reduce((s,a)=>s+a,0);
 const plates=tectonics?.domains.plates.map(p=>({id:p.id,areaPercent:p.areaPercent??100*p.areaKm2/totalArea,
  color:`hsl(${Math.round(p.id*137.508)%360} 48% 65%)`,rings:[] as number[][][],inverse:false}));
 for(let i=0;i<grid.points.length;i++){
  total+=grid.areas[i];if(!ocean[i])area+=grid.areas[i];
  if(ocean[i]&&!grid.heights&&!plates)continue;
  const p=grid.points[i],x=unit(Math.abs(p[2])<.9?cross([0,0,1],p):cross([0,1,0],p)),y=cross(p,x);
  around[i].sort((a,b)=>Math.atan2(dot(a,y),dot(a,x))-Math.atan2(dot(b,y),dot(b,x)));
  const ring=unwrapRing(around[i].map(project),p[2]>0?90:-90);
  cellRings[i]=ring;
  if(!ocean[i])land.push(ring);

  if(grid.heights){
   const h=grid.heights[i];
   const band=h<0?(h< -65?0:h< -45?1:h< -25?2:h< -10?3:h< -3?4:5):6+[2,5,10,20,40].filter(level=>h>=level).length;
   relief[band].rings.push(ring);
  }
 }
 // Trace exact unsmoothed ownership rings; their Voronoi vertices are the
 // same as the physical boundary graph, including triple junctions.
 if(plates&&tectonics)for(const region of categoricalRegions(grid,tectonics.domains.owners,plates.map(p=>p.color))){
  const plate=plates[region.value];if(plate){plate.rings=region.rings;plate.inverse=region.inverse;}
 }
 const displayIds=new Set(tectonics?.features?.displaySegmentIds??[]);
 const geology=tectonics?.features?{
  segments:tectonics.boundaries.filter(b=>['subduction','mid-ocean-ridge'].includes(b.mode)&&displayIds.has(b.segmentId!)).map(b=>({mode:b.mode,activity:b.activity??0,segmentId:b.segmentId,plates:b.plates,lower:b.subductingPlate,upper:b.overridingPlate,lines:[unwrapRing([project(b.start),project(b.end)])]})),
  volcanoes:tectonics.features.volcanoes.map(v=>project(grid.points[v.cell])),
  islandChains:tectonics.features.islandChains.map(c=>unwrapRing(c.cells.map(i=>project(grid.points[i])))),
  activeMountains:tectonics.features.orogenProvinces.activeCells,historicalMountains:tectonics.features.orogenProvinces.historicalCells}:undefined;
 const surface=packedCoast??createCoastSurface(grid,ocean);
 const tintHeights=grid.heights?smoothDisplayHeights(grid,grid.heights):undefined;
 return {land,surface,scalarMesh:grid.heights||climate?{areas:grid.areas,points:grid.points,triangles:grid.triangles,heights:grid.heights,tintHeights,cellRings,oceanMask:ocean,neighbors:grid.neighbors}:undefined,plates,geology,contours:grid.heights?createHeightContours(grid,1000,1000,tintHeights):undefined,climate:climate?projectClimate(grid,climate,cellRings):undefined,tectonicSymbols:tectonics?.version===3?createTectonicSymbols(grid,tectonics):undefined,relief:grid.heights?relief:undefined,coast:surface.coast,landPercent:area/total*100};
}

/** Fixed intervals in metres. The source height unit is 100 m; display heights are derived, never persisted. */
export function createHeightContours(grid:Pick<Grid,'points'|'triangles'|'heights'>,landStep=1000,seaStep=1000,values=grid.heights){
 const bands:{height:number;lines:number[][][];curves:[number,number][][]}[]=[];
 if(!values||!values.length)return bands;
 let low=Infinity,high=-Infinity;
 for(let i=0;i<values.length;i++){low=Math.min(low,values[i]*100);high=Math.max(high,values[i]*100);}
 const levels:number[]=[];
 for(let h=Math.ceil(low/seaStep)*seaStep;h<0;h+=seaStep)levels.push(h);
 if(low<=0&&high>=0)levels.push(0);
 for(let h=landStep;h<=high;h+=landStep)levels.push(h);
 const samples=Array.from(values);
 for(const height of levels){
  const curves=(traceScalarLoops(grid,samples,height/100,true) as number[][][]).map(loop=>unwrapRing(loop.map(project)) as [number,number][]);
  // Keep the legacy segment contract for other consumers; the renderer uses complete rings.
  const lines=curves.flatMap(curve=>curve.slice(1).map((p,i)=>[curve[i],p]));
  bands.push({height,lines,curves});
 }
 return bands;
}
