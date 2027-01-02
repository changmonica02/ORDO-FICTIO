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
/** Historical evidence is independent of present motion and ocean depth. */
export function deriveTectonicHistory(grid,seed){
 const n=grid.points.length,cratonHints=new Uint8Array(n),ridgeHints=new Uint8Array(n),mountainMemory=new Uint8Array(n);
 const orogenAgeMa=new Float32Array(n),coast=[];
 for(let i=0;i<n;i++)if(grid.neighbors[i].some(j=>(grid.heights[j]>=0)!==(grid.heights[i]>=0)))coast.push(i);
 const coastDistance=sphericalField(grid,coast).distance;
 for(let i=0;i<n;i++){
  const h=grid.heights[i],p=grid.points[i],near=grid.neighbors[i];
  if(h<0){
   // A coherent ocean-opening hint, not scattered random ridge cells.
   ridgeHints[i]=coastDistance[i]>650&&Math.abs(valueNoise3(p,3,seed^0x541c))<.06?1:0;
   continue;
  }
  const roughness=near.reduce((v,j)=>v+Math.abs(Math.max(0,grid.heights[j])-h),0)/near.length;
  if(coastDistance[i]>250&&roughness<2.5&&h<18)cratonHints[i]=1;
  if(h>=15){mountainMemory[i]=1;orogenAgeMa[i]=35+500*(.5+.5*valueNoise3(p,5,seed^0x071e));}
 }
 return {version:2,seed,cratonHints,ridgeHints,mountainMemory,orogenAgeMa,coastDistance};
}
export function deriveCrustFields(grid,history){
 const n=grid.points.length,crust=new Uint8Array(n),distanceToCoast=new Int16Array(n),coastalZone=new Uint8Array(n);
 const oceanicAgeMa=new Float32Array(n),continentalAgeMa=new Float32Array(n);
 const ridgeSources=[];for(let i=0;i<n;i++)if(history.ridgeHints[i])ridgeSources.push(i);
 const ridgeDistance=sphericalField(grid,ridgeSources,{allowed:i=>grid.heights[i]<0}).distance;
 for(let i=0;i<n;i++){
  const land=grid.heights[i]>=0,d=history.coastDistance[i],p=grid.points[i];
  distanceToCoast[i]=Number.isFinite(d)?Math.min(32767,Math.round(d/110)):-1;
  crust[i]=land?CRUST.continental:d<260?CRUST.shelf:CRUST.oceanic;
  if(land&&grid.heights[i]>=25&&history.orogenAgeMa[i]<140&&!history.cratonHints[i])crust[i]=CRUST.terrane;
  coastalZone[i]=d<260?1:d<700?2:0;
  if(land)continentalAgeMa[i]=500+1800*(.5+.5*valueNoise3(p,3,history.seed^0x181a));
  else oceanicAgeMa[i]=Number.isFinite(ridgeDistance[i])?Math.min(190,4+ridgeDistance[i]/35):130;
 }
 return {version:2,crust,distanceToCoast,distanceToCoastKm:history.coastDistance,coastalZone,oceanicAgeMa,continentalAgeMa};
}
