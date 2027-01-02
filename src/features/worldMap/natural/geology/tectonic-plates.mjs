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
import {deriveTectonicHistory,deriveCrustFields} from './tectonicHistory.mjs';
import {choosePlateSeeds,warpPlateCoordinates,derivePlateDomains} from './plateDomains.mjs';
import {derivePlateBoundaries,classifyLocalBoundary,segmentPlateBoundaries,unwrapSegment} from './plateBoundaries.mjs';
export {deriveTectonicHistory,deriveCrustFields,choosePlateSeeds,warpPlateCoordinates,derivePlateDomains,derivePlateBoundaries,classifyLocalBoundary,segmentPlateBoundaries};
/** Pure derivation. No stage writes authoritative mountain/land elevations. */
export function analyzeSphericalPlates(grid,{seed=1,plateCount}={}){
 assertGlobalGrid(grid);
 if(!Number.isInteger(seed)||seed<0||seed>0xffffffff)throw RangeError('Plate seed must be uint32');
 const rng=templateRng(seed^0x504c4154),count=plateCount??(6+Math.floor(rng()*7));
 if(!Number.isInteger(count)||count<6||count>12)throw RangeError('Plate count must be 6..12');
 const history=deriveTectonicHistory(grid,seed),crust=deriveCrustFields(grid,history);
 const domains=derivePlateDomains(grid,history,crust,seed,count),boundaries=derivePlateBoundaries(grid,crust,domains),boundaryMap=segmentPlateBoundaries(boundaries);
 const features=deriveGeologicFeatures(grid,{seed,history,crust,domains,boundaries,boundaryMap});
 return {version:3,plateCount:count,history,crust,crustFields:crust,domains,plateDomains:domains,boundaries,boundaryMap,
  orogenProvinces:features.orogenProvinces,features,drawing:boundaries.map(b=>unwrapSegment(b.start,b.end))};
}
