import assert from 'node:assert/strict';
import {generate} from '../experiments/spherical-grid/grid.mjs';
import {prepareParameterizedThermalClimate,transportMoisture,generateParameterizedClimate} from '../experiments/spherical-grid/monthly-climate.mjs';
import {layeredLandWaterStep,releaseSlowLandWater,prepareLayeredLandWaterCoefficients} from '../experiments/spherical-grid/ecosystem-water.mjs';
const c=prepareLayeredLandWaterCoefficients(150,15,.02,1,.25);
for(const deferred of [false,true]){
 const v=layeredLandWaterStep(40,30,20,10,3,150,15,.02,1,.25,c,{},deferred);
 if(deferred)releaseSlowLandWater(v,c.baseflowFraction,c.deepDrainFraction);
 assert.ok(Math.abs(100-v.storage-v.deep-v.groundwater-v.aet-v.runoff)<1e-9);
}
console.log('Water closure passed');
const grid=generate(5);
grid.heights=Int8Array.from(grid.points,p=>p[0]>.15?25:-20);
const oceanMask=Uint8Array.from(grid.heights,h=>h<0?1:0);
const t=prepareParameterizedThermalClimate(grid,oceanMask);
for(const method of ['explicit','ffsl'])for(const stride of [1,4]){
 const start=performance.now(),a=t.airMonths[0];
 const m=transportMoisture(grid,t.context,a.temperature,t.seaMonths[0],a.winds,0,{sweeps:20,transportMethod:method,hydrologyStride:stride});
 console.log(JSON.stringify({method,stride,ms:performance.now()-start,diagnostics:m.diagnostics}));
 for(const k of ['relativeBudgetError','coupledBudgetError','lastStepBudgetError'])assert.ok(Number.isFinite(m.diagnostics[k])&&m.diagnostics[k]<1e-7,k);
 assert.ok(m.precipitation.every(v=>Number.isFinite(v)&&v>=0));
}
const annual=generateParameterizedClimate(grid,{oceanMask,maxClimateCycles:2,moistureSweeps:20,diagnose:true});
assert.equal(annual.months.length,12);
console.log(JSON.stringify({annual:annual.parameters,cycles:annual.cycleDiagnostics}));
