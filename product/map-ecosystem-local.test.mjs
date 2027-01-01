import test from 'node:test';
import assert from 'node:assert/strict';
import {treelinePotential,localWaterSupport} from '../experiments/spherical-grid/ecosystem-local.mjs';
const fill=x=>Array(12).fill(x);
test('thermal treeline depends on growing season rather than elevation',()=>{
 assert.equal(treelinePotential(fill(0)).treeThermalPotential,0);
 assert.equal(treelinePotential(fill(20)).treeThermalPotential,1);
 assert.ok(treelinePotential(fill(7)).treeThermalPotential<1);
});
test('wetland requires low relief and saturation',()=>{
 const terrain={slope:0,relativeHeightM:-2},water={capacityMm:100,soil:fill(95)};
 assert.equal(localWaterSupport({terrain,water}).wetland,true);
 assert.equal(localWaterSupport({terrain:{...terrain,slope:.05},water}).wetland,false);
 assert.equal(localWaterSupport({terrain,water:{...water,soil:fill(10)}}).wetland,false);
});
test('river proximity does not imply wetland',()=>{
 const terrain={slope:0,relativeHeightM:0},water={capacityMm:100,soil:fill(10)};
 const source={distanceKm:0,heightAboveM:0,monthlyDischarge:fill(10)};
 const r=localWaterSupport({terrain,water,sources:[source]});
 assert.equal(r.riparian,1);assert.equal(r.wetland,false);
 assert.equal(localWaterSupport({terrain,water,sources:[{...source,heightAboveM:100}]}).riparian,0);
 assert.equal(localWaterSupport({terrain,water,sources:[{...source,distanceKm:100}]}).riparian,0);
});
