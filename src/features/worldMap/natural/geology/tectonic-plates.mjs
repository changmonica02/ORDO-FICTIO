// Prototype spherical plate analysis for Nexus.
// Algorithmic concepts (history -> crust -> domains -> boundaries) adapted from
// MapRegionizer's tectonic design; implementation is independent and runs on
// the immutable 36,002-cell spherical Grid. It never writes grid.heights.
// Reference: https://github.com/Muhv16/MapRegionizer/blob/master/docs/tectonics.md
import {assertGlobalGrid} from '../grid/global-config.mjs';
import {templateRng} from '../../core/math/seededRandom.mjs';
import {deriveGeologicFeatures} from './tectonic-features.mjs';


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
