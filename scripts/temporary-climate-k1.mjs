import fs from 'node:fs';
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {createNaturalPlanet} from '../experiments/spherical-grid/natural-planet.mjs';
import {oceanConnected} from '../experiments/spherical-grid/pack.mjs';
import {generateParameterizedClimate as candidate} from '../experiments/spherical-grid/monthly-climate.mjs';
import {generateParameterizedClimate as baseline} from '../k1-baseline/experiments/spherical-grid/monthly-climate.mjs';
import {layeredLandWaterStep as oldSoil} from '../k1-baseline/experiments/spherical-grid/ecosystem-water.mjs';
import {layeredLandWaterStep as newSoil,prepareLayeredLandWaterCoefficients} from '../experiments/spherical-grid/ecosystem-water.mjs';
fs.mkdirSync('k1-results',{recursive:true});
let cases=0;const out={};
for(const cap of [60,150,240])for(const t of [-15,-2,0,15,35])for(const slope of [0,.04,.2])for(const days of [.16,.35,.3875])for(const tree of [0,.25,1])for(const water of [0,1,100]){
 const args=[cap*.3,cap*.2,20,water,3,cap,t,slope,days,tree];
 assert.deepEqual(newSoil(...args,prepareLayeredLandWaterCoefficients(cap,t,slope,days,tree),out),oldSoil(...args));cases++;
}
const results={soilCases:cases,seeds:[]};
for(const seed of [20270321,20270762]){
 const p=createNaturalPlanet({seed,landPercent:32,continentCores:8}),grid=p.grid,ocean=oceanConnected(grid,p.oceanSeed);
 const run=fn=>{const start=performance.now();const result=fn(grid,{oceanMask:ocean,deferClassification:true,diagnose:false});return {result,ms:performance.now()-start};};
 const a=seed===20270321?run(baseline):null,b=run(candidate),old=a??run(baseline);
 const diffs={};let mismatches=0;
 function compare(x,y,key){
  if(ArrayBuffer.isView(x)||Array.isArray(x)){assert.equal(x.length,y.length,key);for(let i=0;i<x.length;i++)compare(x[i],y[i],key);return;}
  if(x&&typeof x==='object'){for(const k of Object.keys(x))compare(x[k],y[k],key+'.'+k);return;}
  if(typeof x==='number'){assert.ok(Number.isFinite(x)&&Number.isFinite(y),key);const d=Math.abs(x-y);diffs[key]=Math.max(diffs[key]??0,d);if(!Object.is(x,y))mismatches++;}
  else assert.equal(x,y,key);
 }
 for(let m=0;m<12;m++){const x=old.result.months[m],y=b.result.months[m];for(const k of ['temperature','precipitation','relativeHumidity','windMps','aet','sst','sstAnomaly','moistureFluxConvergence','landWater','diagnostics'])compare(x[k],y[k],k);}
 compare(old.result.parameters,b.result.parameters,'parameters');
 const row={seed,baselineMs:old.ms,candidateMs:b.ms,speedup:old.ms/b.ms,mismatches,diffs};
 results.seeds.push(row);fs.writeFileSync('k1-results/summary.json',JSON.stringify(results,null,2));console.log(JSON.stringify(row));
}
assert.equal(results.seeds.reduce((s,r)=>s+r.mismatches,0),0,'K1 numeric equivalence');
