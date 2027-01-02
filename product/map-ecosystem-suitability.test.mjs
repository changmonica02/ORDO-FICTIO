import test from 'node:test';
import assert from 'node:assert/strict';
import {rising,falling,optimum,miamiNpp} from '../experiments/spherical-grid/ecosystem-suitability.mjs';
import {vegetationWaterStress} from '../experiments/spherical-grid/ecosystem-water.mjs';
test('continuous bounded response curves',()=>{
 assert.equal(rising(5,0,10),.5);assert.equal(falling(5,0,10),.5);
 assert.equal(optimum(5,0,2,8,10),1);
 assert.equal(rising(-1,0,10),0);assert.equal(rising(11,0,10),1);
});
test('Miami NPP is limited by temperature or precipitation',()=>{
 assert.equal(miamiNpp(25,0).potential,0);
 const wet=miamiNpp(25,2000),dry=miamiNpp(25,100),cold=miamiNpp(-10,2000);
 assert.ok(wet.potential>dry.potential&&wet.potential>cold.potential);
 assert.equal(wet.potential,Math.min(wet.temperatureLimited,wet.precipitationLimited));
 assert.ok(wet.potential<3000);
 assert.throws(()=>miamiNpp(25,-1),RangeError);
});
test('growing-season stress distinguishes severe drought and wraps year boundary',()=>{
 const fill=x=>Array(12).fill(x),aet=fill(100);aet[11]=0;aet[0]=0;
 const s=vegetationWaterStress(fill(20),fill(100),{pet:fill(100),aet,soil:fill(0)});
 assert.equal(s.longestDrySeason,2);assert.equal(s.stressDays,62);
 assert.equal(s.activeDays,365);assert.equal(s.droughtSeverity,2/12);
});
