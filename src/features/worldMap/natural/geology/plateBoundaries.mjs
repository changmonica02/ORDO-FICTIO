// Prototype spherical plate analysis for Nexus.
// Algorithmic concepts (history -> crust -> domains -> boundaries) adapted from
// MapRegionizer's tectonic design; implementation is independent and runs on
// the immutable 36,002-cell spherical Grid. It never writes grid.heights.
// Reference: https://github.com/Muhv16/MapRegionizer/blob/master/docs/tectonics.md
import {assertGlobalGrid} from '../grid/global-config.mjs';
import {templateRng} from '../../core/math/seededRandom.mjs';
import {valueNoise3} from '../../core/math/valueNoise.mjs';
import {sphericalField,dot,cross,FieldHeap} from '../../core/grid/sphericalField.mjs';
import {deriveGeologicFeatures} from './tectonic-features.mjs';

const unit=a=>{const n=Math.hypot(...a);return a.map(x=>x/n);};
const clamp=(v,lo=-1,hi=1)=>Math.min(hi,Math.max(lo,v));
const sphereDistance=(a,b)=>Math.acos(clamp(dot(a,b)));
const CRUST=Object.freeze({oceanic:0,continental:1,shelf:2,arc:3,rift:4,terrane:5});
const TYPES=Object.freeze({convergent:'convergent',divergent:'divergent',transform:'transform',inactive:'inactive'});
const hashNoise=(seed,id)=>{
 let v=(Math.imul(id+1,0x9e3779b1)^(seed>>>0))>>>0;
 v=Math.imul(v^(v>>>16),0x85ebca6b)>>>0;
 v=Math.imul(v^(v>>>13),0xc2b2ae35)>>>0;
 return ((v^(v>>>16))>>>0)/4294967296;
};
function circumcenter(a,b,c){
 const ab=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],ac=[c[0]-a[0],c[1]-a[1],c[2]-a[2]];
 let p=unit(cross(ab,ac));if(dot(p,a)<0)p=p.map(x=>-x);return p;
}
/** Dual Voronoi edges between cells of different plate IDs. */
export function derivePlateBoundaries(grid,fields,domains){
 const edgeToFirst=new Map(),boundaries=[];
 const centers=grid.triangles.map(face=>circumcenter(...face.map(id=>grid.points[id])));
 for(let fi=0;fi<grid.triangles.length;fi++){
  const face=grid.triangles[fi];
  for(let k=0;k<3;k++){
   const a=face[k],b=face[(k+1)%3],low=Math.min(a,b),high=Math.max(a,b);
   if(domains.owners[a]===domains.owners[b])continue;
   const key=low*grid.points.length+high,first=edgeToFirst.get(key);
   if(first===undefined){edgeToFirst.set(key,fi);continue;}
   edgeToFirst.delete(key);
   const pa=domains.owners[low],pb=domains.owners[high],p=grid.points[low],q=grid.points[high];
   const normal=unit(q.map((v,i)=>v-p[i])).map(v=>pa<pb?v:-v);
   boundaries.push({type:'',mode:'',preciseMode:'',activity:0,normalMotion:0,tangentMotion:0,a:low,b:high,plates:[Math.min(pa,pb),Math.max(pa,pb)],normal,
    center:unit(p.map((v,i)=>v+q[i])),vertexA:first,vertexB:fi,start:centers[first],end:centers[fi]});
  }
 }
 if(edgeToFirst.size)throw Error('Unpaired spherical boundary mesh edges');
 const at=new Map();boundaries.forEach((b,i)=>{for(const v of [b.vertexA,b.vertexB]){if(!at.has(v))at.set(v,[]);at.get(v).push(i);}});
 // Smooth the plate-pair oriented normal over a SHORT local chain. Raw hex
 // edge directions alternate by 60 degrees and falsely alternate collision /
 // transform modes on what is one physically continuous local boundary.
 for(let index=0;index<boundaries.length;index++){
  const b=boundaries[index],queue=[{id:index,depth:0}],seen=new Set([index]),sum=[0,0,0];
  for(let h=0;h<queue.length;h++){
   const {id,depth}=queue[h],edge=boundaries[id],weight=1/(1+depth);
   for(let k=0;k<3;k++)sum[k]+=edge.normal[k]*weight;
   if(depth>=3)continue;
   for(const v of [edge.vertexA,edge.vertexB])for(const j of at.get(v)){
    const other=boundaries[j];if(!seen.has(j)&&other.plates[0]===b.plates[0]&&other.plates[1]===b.plates[1]){seen.add(j);queue.push({id:j,depth:depth+1});}
   }
  }
  const normal=unit(sum.map((v,k)=>v-b.center[k]*dot(sum,b.center)));
  Object.assign(b,classifyLocalBoundary(grid,fields,domains,b,normal));
 }
 return boundaries;
}
export function classifyLocalBoundary(grid,fields,domains,b,normal){
 const [pa,pb]=b.plates,sideA=domains.owners[b.a]===pa?b.a:b.b,sideB=sideA===b.a?b.b:b.a;
 const va=cross(domains.plates[pa].pole,b.center).map(v=>v*domains.plates[pa].angularSpeed);
 const vb=cross(domains.plates[pb].pole,b.center).map(v=>v*domains.plates[pb].angularSpeed);
 const relative=vb.map((v,k)=>v-va[k]),normalMotion=dot(relative,normal),tangentMotion=Math.hypot(...relative.map((v,k)=>v-normalMotion*normal[k]));
 const type=Math.abs(normalMotion)<.004&&tangentMotion<.004?TYPES.inactive:normalMotion<-.007?TYPES.convergent:normalMotion>.007?TYPES.divergent:TYPES.transform;
 const oceanA=fields.crust[sideA]===CRUST.oceanic||fields.crust[sideA]===CRUST.arc;
 const oceanB=fields.crust[sideB]===CRUST.oceanic||fields.crust[sideB]===CRUST.arc;
 const mode=type==='convergent'?(oceanA||oceanB?'subduction':'collision'):type==='divergent'?(oceanA&&oceanB?'mid-ocean-ridge':'rift'):type==='transform'?'transform':'diffuse';
 const activity=clamp(Math.hypot(normalMotion,tangentMotion)/.06,0,1);
 const preciseMode=mode==='subduction'?(tangentMotion>Math.abs(normalMotion)*1.2?'oblique-subduction':oceanA&&oceanB?'ocean-ocean-subduction':'ocean-continent-subduction'):
  mode==='collision'?'continental-collision':mode==='rift'?'continental-rift':mode==='transform'?(normalMotion<-.003?'transpression':normalMotion>.003?'transtension':'pure-transform'):mode;
 let subductingPlate=null,overridingPlate=null,subductingCell=null,overridingCell=null,subductingOceanicAgeMa=null;
 if(mode==='subduction'){
  const aSinks=oceanA&&(!oceanB||fields.oceanicAgeMa[sideA]>=fields.oceanicAgeMa[sideB]);
  subductingCell=aSinks?sideA:sideB;overridingCell=aSinks?sideB:sideA;
  subductingPlate=domains.owners[subductingCell];overridingPlate=domains.owners[overridingCell];subductingOceanicAgeMa=fields.oceanicAgeMa[subductingCell];
 }
 return {type,mode,preciseMode,activity,normalMotion,tangentMotion,smoothedNormal:normal,subductingPlate,overridingPlate,subductingCell,overridingCell,subductingOceanicAgeMa};
}
const deg=p=>[Math.atan2(p[1],p[0])*180/Math.PI,Math.asin(clamp(p[2]))*180/Math.PI];
export function unwrapSegment(a,b){
 const x=deg(a),y=deg(b);
 while(y[0]-x[0]>180)y[0]-=360;
 while(y[0]-x[0]<-180)y[0]+=360;
 return [x,y];
}
/** Contiguous local segments, not one classification for a whole plate pair. */
export function segmentPlateBoundaries(boundaries){
 const at=new Map();boundaries.forEach((b,i)=>{for(const v of [b.vertexA,b.vertexB]){if(!at.has(v))at.set(v,[]);at.get(v).push(i);}});
 const seen=new Uint8Array(boundaries.length),segments=[];
 for(let i=0;i<boundaries.length;i++){
  if(seen[i])continue;const b=boundaries[i],q=[i];seen[i]=1;
  for(let h=0;h<q.length;h++)for(const v of [boundaries[q[h]].vertexA,boundaries[q[h]].vertexB])for(const j of at.get(v)){
   const c=boundaries[j];if(!seen[j]&&c.plates[0]===b.plates[0]&&c.plates[1]===b.plates[1]&&c.preciseMode===b.preciseMode&&c.subductingPlate===b.subductingPlate){seen[j]=1;q.push(j);}
  }
  const id=segments.length;
  for(const j of q)boundaries[j].segmentId=id;
  segments.push({id,diagnosticOnly:q.length<3,subductingPlate:b.subductingPlate,overridingPlate:b.overridingPlate,plates:b.plates,mode:b.mode,preciseMode:b.preciseMode,boundaryIndices:q,
   activity:q.reduce((s,j)=>s+boundaries[j].activity,0)/q.length,
   lengthKm:q.reduce((s,j)=>s+sphereDistance(boundaries[j].start,boundaries[j].end)*6371,0)});
 }
 return {version:2,segments};
}
