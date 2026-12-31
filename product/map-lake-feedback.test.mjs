import test from 'node:test';
import assert from 'node:assert/strict';
import {buildLakeFeedback,lakeFeedbackResidual} from '../experiments/spherical-grid/pack-hydrology.mjs';
test('lake evaporation transfer preserves volume across parent grid',()=>{
 const grid={points:[[1,0,0],[0,1,0]],areas:[10,20]};
 const pack={sources:[[0,1]],sourceAreas:[[5,10]],findCell:()=>0};
 const base={lakes:[{id:'a',bed:[{position:[0,0],floorM:0}]}]};
 const hydro={lakeAt:[0],lakes:[{id:'a',months:Array.from({length:12},()=>({waterLevelM:1,storageM3:100,evaporationM3:30000}))}]};
 const f=buildLakeFeedback(grid,pack,base,hydro);
 for(const m of f){assert.equal(m.evaporationMm[0]*10000+m.evaporationMm[1]*20000,30000);assert.deepEqual([...m.wetFraction],[.5,.5]);}
 assert.equal(lakeFeedbackResidual(f,f).converged,true);
 assert.equal(lakeFeedbackResidual(null,f).converged,false);
});
