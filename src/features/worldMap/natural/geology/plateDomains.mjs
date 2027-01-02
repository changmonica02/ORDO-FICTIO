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
export function choosePlateSeeds(grid,crust,seed,plateCount){
 const rng=templateRng(seed^0x7ec701c),seeds=[];
 const n=grid.points.length;
 const initial=Math.floor(rng()*n);seeds.push(initial);
 // Planet's random, separated, weighted sites avoid a uniform farthest-site lattice.
 // Choose on the real sphere; the domain metric below is independently warped.
 const minAngle=.57*Math.sqrt(4*Math.PI/plateCount);
 for(let k=1;k<plateCount;k++){
  let best=-1,bestDistance=-1;
  for(let attempt=0;attempt<200;attempt++){
   const i=Math.floor(rng()*n);
   const d=Math.min(...seeds.map(j=>sphereDistance(grid.points[i],grid.points[j])));
   if(d>bestDistance){best=i;bestDistance=d;}
   if(d>minAngle){best=i;break;}
  }
  seeds.push(best);
 }
 return seeds;
}
// Multi-octave vector displacement, normalized on the sphere. Conceptually
// follows planet.js's qx/qy/qz domain warp; no projected longitude seam.
export function warpPlateCoordinates(points,seed){
 const fbm=(p,s)=>[1.7,3.4,6.8,13.6].reduce((v,f,k)=>v+valueNoise3(p,f,s)*(.5**k),0)/1.875;
 return points.map(p=>unit(p.map((v,k)=>v+.62*fbm(p,seed^[0x31ad,0x77c1,0xa92f][k]))));
}
function edgeCost(grid,crust,history,source,target,resistance,warped){
 const physical=sphereDistance(grid.points[source],grid.points[target]);
 const deformed=sphereDistance(warped[source],warped[target]);
 // The real-distance floor prevents folds becoming zero-cost shortcuts.
 const d=.18*physical+.82*deformed;
 const crossCoast=(crust[source]===CRUST.oceanic)!==(crust[target]===CRUST.oceanic);
 // Soft (not prohibitive) change in cost at crust transitions.
 const transition=crossCoast?1.18:1;
 // Plate domains are upstream of synthesized bathymetry. Only land relief
 // may affect growth cost, otherwise recalculating the seabed would move plates.
 const landSource=Math.max(0,grid.heights[source]),landTarget=Math.max(0,grid.heights[target]);
 const relief=Math.min(.22,Math.abs(landSource-landTarget)*.003);
 const lineament=(history.ridgeHints[target]?1.18:1)*(history.mountainMemory[target]?1.06:1)*(history.cratonHints[source]&&history.cratonHints[target]?.94:1);
 // Coherent lithospheric resistance bends domain growth over hundreds of
 // kilometres. Independent cell noise alone produced nearly straight Voronoi
 // sides and their polygonal ridge/trench belts. Depends only on position,
 // seed and terrestrial relief, never the synthesized ocean depth.
 return d*transition*(1+relief)*lineament*resistance[target];
}
export function derivePlateDomains(grid,history,fields,seed,plateCount){
 const sites=choosePlateSeeds(grid,fields.crust,seed,plateCount),n=grid.points.length;
 const warped=warpPlateCoordinates(grid.points,seed);
 const resistance=Float64Array.from(grid.points,p=>Math.max(.3,1+.25*valueNoise3(p,3,seed^0x94b7)+.10*valueNoise3(p,8,seed^0xa12f)));
 const rng=templateRng(seed^0x21e9),total=grid.areas.reduce((s,a)=>s+a,0);
 const initialSpeeds=sites.map((_,id)=>.68+1.15*((id+rng())/plateCount));
 // Shuffle large/small growth budgets among well-separated geological seeds.
 for(let i=initialSpeeds.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[initialSpeeds[i],initialSpeeds[j]]=[initialSpeeds[j],initialSpeeds[i]];}
 let result;
 for(let cycle=0;cycle<5;cycle++){
  const speeds=initialSpeeds.map(s=>s**(.78**cycle));
  const owners=new Int16Array(n),parents=new Int32Array(n),costs=new Float64Array(n),heap=new FieldHeap();
  owners.fill(-1);parents.fill(-1);costs.fill(Infinity);
  sites.forEach((cell,plate)=>{costs[cell]=0;heap.push({cell,plate,parent:-1,cost:0});});
  while(heap.length){
   const {cell,cost,plate,parent}=heap.pop();
   if(owners[cell]>=0||cost>costs[cell]+1e-12)continue;
   // Only settled growth fronts can claim a cell: parents always belong to
   // the same plate. Unequal speeds cannot create disconnected enclaves.
   owners[cell]=plate;parents[cell]=parent;
   for(const next of grid.neighbors[cell])if(owners[next]<0){
    const candidate=cost+edgeCost(grid,fields.crust,history,cell,next,resistance,warped)/speeds[plate];
    if(candidate+1e-12<costs[next]){costs[next]=candidate;heap.push({cell:next,parent:cell,cost:candidate,plate});}
   }
  }
  if(owners.some(id=>id<0))throw Error('Unassigned spherical plate cell');
  const motion=templateRng(seed^0x20b021);
  const plates=sites.map((site,id)=>({id,seedCell:site,pole:unit([motion()-.5,motion()-.5,motion()-.5]),
   angularSpeed:(.012+motion()*.035)*(motion()<.5?-1:1),growthRate:speeds[id],seedCrust:fields.crust[site],areaKm2:0,landAreaKm2:0,oceanAreaKm2:0,continentalCrustAreaKm2:0,oceanicCrustAreaKm2:0}));
  for(let i=0;i<n;i++){const p=plates[owners[i]];p.areaKm2+=grid.areas[i];if(grid.heights[i]>=0)p.landAreaKm2+=grid.areas[i];else p.oceanAreaKm2+=grid.areas[i];if(fields.crust[i]===CRUST.oceanic||fields.crust[i]===CRUST.arc)p.oceanicCrustAreaKm2+=grid.areas[i];else p.continentalCrustAreaKm2+=grid.areas[i];}
  for(const p of plates)p.areaPercent=100*p.areaKm2/total;
  result={version:3,owners,parents,plates,validationCycles:cycle+1};
  if(Math.min(...plates.map(p=>p.areaKm2/total))>=.0125&&Math.max(...plates.map(p=>p.areaKm2/total))<=.45)break;
 }
 if(Math.min(...result.plates.map(p=>p.areaKm2/total))<.005)throw Error('Primary plate became an accidental microplate');
 if(!result)throw Error('Missing plate domain result');
 return result;
}
