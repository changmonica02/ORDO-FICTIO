import test from 'node:test';
import assert from 'node:assert/strict';
import {rising,falling,optimum,scoreTerrestrialEcosystems,miamiNpp,vegetationGrowthPotential} from '../experiments/spherical-grid/ecosystem-suitability.mjs';
import {evaluatePotentialEcosystems} from '../experiments/spherical-grid/ecosystem-water.mjs';
test('continuous bounded response curves',()=>{
 assert.equal(rising(5,0,10),.5);assert.equal(falling(5,0,10),.5);
 assert.equal(optimum(5,0,2,8,10),1);
 assert.equal(rising(-1,0,10),0);assert.equal(rising(11,0,10),1);
});
test('representative terrestrial environments',()=>{
 const base={cold:25,hot:30,degreeDays5:7300,annual:2200,aridity:1.5,growingSatisfaction:.95,longestDrySeason:0};
 for(const [overrides,expected] of [[{},'T1'],[{cold:-20,hot:5,degreeDays5:0,aridity:null},'T6'],[{annual:20,aridity:.02,growingSatisfaction:.03,longestDrySeason:12},'T5']]){
  const r=scoreTerrestrialEcosystems({...base,...overrides});
  assert.equal(r.best,expected);assert.equal(r.candidates.length,6);
  assert.ok(r.candidates.every(c=>c.score>=0&&c.score<=1));
  assert.ok(r.margin>=0);
 }
});
test('monthly water stress is connected to scoring',()=>{
 const fill=x=>Array(12).fill(x);
 const r=evaluatePotentialEcosystems(fill(25),fill(200),{pet:fill(100),aet:fill(100),soil:fill(100),capacityMm:150});
 assert.equal(r.best,'T1');assert.equal(r.environment.aridity,2);assert.equal(r.environment.growingSatisfaction,1);
});

test('Miami NPP is limited by temperature or precipitation',()=>{
 assert.equal(miamiNpp(25,0).potential,0);
 const wet=miamiNpp(25,2000),dry=miamiNpp(25,100),cold=miamiNpp(-10,2000);
 assert.ok(wet.potential>dry.potential&&wet.potential>cold.potential);
 assert.equal(wet.potential,Math.min(wet.temperatureLimited,wet.precipitationLimited));
 assert.ok(wet.potential<3000);
 assert.throws(()=>miamiNpp(25,-1),RangeError);
});
test('woody growth is more constrained by seasonal drought than herbaceous growth',()=>{
 const e={mean:20,annual:1000,degreeDays5:3000,growingSatisfaction:.6,longestDrySeason:0};
 const wet=vegetationGrowthPotential(e),dry=vegetationGrowthPotential({...e,longestDrySeason:8});
 assert.ok(dry.woody<wet.woody);
 assert.equal(dry.herbaceous,wet.herbaceous);
 assert.ok(dry.herbaceous>dry.woody);
 const frozen=vegetationGrowthPotential({...e,degreeDays5:0});
 assert.equal(frozen.woody,0);assert.equal(frozen.herbaceous,0);
});
