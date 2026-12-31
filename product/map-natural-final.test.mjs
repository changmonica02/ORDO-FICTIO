import test from 'node:test';
import assert from 'node:assert/strict';
import {generate,RADIUS_KM} from '../experiments/spherical-grid/grid.mjs';
import {oceanConnected} from '../experiments/spherical-grid/pack.mjs';
import {generateSphericalPack,samplePackClimate} from '../experiments/spherical-grid/spherical-pack.mjs';
import {generateMonthlyClimate,climateContext,transportMoisture,regionalRainResponse} from '../experiments/spherical-grid/monthly-climate.mjs';
import {localBasis,regionalAtmosphere} from '../src/features/worldMap/core/surfaceAtmosphere.mjs';
import {generateSurfaceOcean} from '../src/features/worldMap/core/surfaceOcean.mjs';
import {deriveHydrology,generateNaturalGeography,buildLakeFeedback,lakeFeedbackResidual,accelerateLakeFeedback,MAX_LAKE_COUPLING_PASSES} from '../experiments/spherical-grid/pack-hydrology.mjs';
import {derivePackEcosystems} from '../experiments/spherical-grid/pack-ecosystems.mjs';
import {classifyKoppen} from '../experiments/spherical-grid/koppen-climate.mjs';
import {monthlyWaterBalance,ecologicalThermalIndicators} from '../experiments/spherical-grid/ecosystem-water.mjs';
import {projectClimate} from '../experiments/spherical-grid/climate-display.mjs';
import {projectNaturalGeography} from '../experiments/spherical-grid/natural-display.mjs';
import {encodeEnvironment,decodeEnvironment} from '../src/features/worldMap/environmentAttachment.mjs';

const sum=a=>a.reduce((s,v)=>s+v,0);
const fixture=()=>{
 const grid=generate(6);
 // Deterministic continent with one enclosed below-sea-level depression.
 grid.heights=Float64Array.from(grid.points,([x,y,z])=>x>.25?12+16*Math.max(0,1-Math.abs(y)*3):-25);
 const basin=grid.points.reduce((best,p,i)=>p[0]>grid.points[best][0]?i:best,0);
 grid.heights[basin]=-4;
 const ocean=oceanConnected(grid,grid.heights.findIndex(h=>h===-25));
 return {grid,basin,ocean};
};
test('F2 spherical area, enclosed basin and conservative land sampling',()=>{
 const {grid,basin,ocean}=fixture();
 assert.equal(ocean[basin],0);
 assert.ok(Math.abs(sum(grid.areas)/(4*Math.PI*RADIUS_KM**2)-1)<1e-12);
 for(const detail of [1,2]){
  const pack=generateSphericalPack(grid,{detail,oceanMask:ocean});
  const parent=new Float64Array(grid.points.length);
  const field=Float64Array.from(grid.points,(_,i)=>i%13+1);
  for(let i=0;i<pack.sources.length;i++)if(!pack.oceanMask[i])for(let j=0;j<pack.sources[i].length;j++)parent[pack.sources[i][j]]+=pack.sourceAreas[i][j];
  for(let i=0;i<parent.length;i++)if(!ocean[i])assert.ok(Math.abs(parent[i]-grid.areas[i])<1e-7);
  const sampled=samplePackClimate(pack,{months:[{temperature:field,precipitation:field}]})[0];
  const source=sum(field.map((x,i)=>ocean[i]?0:x*grid.areas[i]));
  const target=sum(pack.catchmentAreas.map((a,i)=>pack.oceanMask[i]?0:a*sampled.precipitation[i]));
  assert.ok(Math.abs(target/source-1)<1e-7);
 }
});
test('F3 ocean excludes inland basin and never crosses land; seasonal pressure reverses',()=>{
 const {grid,basin,ocean}=fixture(),model=generateSurfaceOcean(grid,{oceanMask:ocean});
 assert.ok(model.edges.length>0);
 assert.ok(model.edges.every(e=>ocean[e.i]&&ocean[e.j]));
 assert.deepEqual(model.vectors[basin],[0,0,0]);
 const shallow=grid.heights.findIndex((h,i)=>ocean[i]&&grid.neighbors[i].some(j=>ocean[j]));
 grid.heights[shallow]=-.1;
 const strait=generateSurfaceOcean(grid,{oceanMask:ocean});
 assert.ok(strait.edges.some(e=>(e.i===shallow||e.j===shallow)&&e.exchangeWidth/e.width===.1));
 assert.ok(strait.diagnostics.relativeDivergence<1e-8);
 const context=climateContext(grid,ocean);
 const hot=Float64Array.from(ocean,v=>v?0:10),cold=hot.map(v=>-v);
 const summer=regionalAtmosphere(grid,context,hot,6),winter=regionalAtmosphere(grid,context,cold,0);
 assert.ok(summer.pressureAnomaly[basin]<0&&winter.pressureAnomaly[basin]>0);
 const rise=regionalRainResponse(0,.03,.2,.16),fall=regionalRainResponse(0,-.03,.2,.16);
 assert.ok(rise.fraction>fall.fraction);
 console.log('F3',JSON.stringify({ocean:model.diagnostics,summerPressure:summer.pressureAnomaly[basin],winterPressure:winter.pressureAnomaly[basin],rise:rise.fraction,fall:fall.fraction}));
});
test('F4 lake precipitation bypasses soil exactly once; atmosphere and land close',()=>{
 const {grid,ocean,basin}=fixture(),context=climateContext(grid,ocean);
 const n=grid.points.length,temperature=new Float64Array(n).fill(25),winds=grid.points.map(p=>localBasis(p).east.map(v=>v*3));
 const initial={water:new Float64Array(n).fill(30),surface:new Float64Array(n),ground:new Float64Array(n),snow:new Float64Array(n),pending:new Float64Array(n)};
 const lakeFeedback={evaporationMm:new Float64Array(n),wetFraction:new Float64Array(n)};
 lakeFeedback.wetFraction[basin]=1;lakeFeedback.evaporationMm[basin]=15;
 const r=transportMoisture(grid,context,temperature,temperature,winds,0,{sweeps:32,initial,lakeFeedback});
 assert.ok(r.precipitation[basin]>0);
 assert.ok(Math.abs(r.landWater.lakePrecipitation[basin]-r.precipitation[basin])<1e-4);
 assert.equal(r.landWater.aet[basin],0);
 assert.equal(r.landWater.runoff[basin],0);
 assert.equal(r.landWater.soil[basin],0);
 assert.ok(r.diagnostics.coupledBudgetError<1e-10);
 assert.ok(r.diagnostics.relativeBudgetError<1e-10);
 console.log('F4',JSON.stringify({precipitation:r.precipitation[basin],lakePrecipitation:r.landWater.lakePrecipitation[basin],atmosphereError:r.diagnostics.relativeBudgetError,combinedError:r.diagnostics.coupledBudgetError}));
});
test('F5/F6/F7/F9 repeatable coupled synthetic terrain, routing closure and attachment',async()=>{
 const {grid,ocean}=fixture(),t0=performance.now();
 const pack=generateSphericalPack(grid,{oceanMask:ocean});
 const climate=generateMonthlyClimate(grid,{oceanMask:ocean});
 const baselineMs=performance.now()-t0;
 const base=generateNaturalGeography(pack,climate,721);
 const first=deriveHydrology(pack,climate,base);
 assert.ok(base.lakes.length>0);
 let feedback=buildLakeFeedback(grid,pack,base,first),prior,next=climate,hydro=first,residual=lakeFeedbackResidual(null,feedback),passes=0;
 const t1=performance.now();
 for(;passes<MAX_LAKE_COUPLING_PASSES&&!residual.converged;passes++){
  next=generateMonthlyClimate(grid,{oceanMask:ocean,lakeFeedback:feedback,thermalState:climate.thermalState});
  hydro=deriveHydrology(pack,next,base);
  const output=buildLakeFeedback(grid,pack,base,hydro);residual=lakeFeedbackResidual(feedback,output);
  const trial=accelerateLakeFeedback(prior,feedback,output);prior=feedback;feedback=trial;
 }
 const coupledMs=performance.now()-t1;
 assert.ok(residual.converged,JSON.stringify(residual));
 assert.equal(hydro.order.length,pack.points.length);
 for(const b of hydro.routingBudget){assert.ok(Math.abs(b.residualM3)<Math.max(1,b.inputM3*1e-10));assert.ok(Math.abs(b.transferResidualM3)<Math.max(1,b.inputM3*1e-10));}
 assert.ok(next.months.every(m=>m.diagnostics.coupledBudgetError<1e-10));
 const ecosystem=derivePackEcosystems(pack,hydro);
 assert.ok(Math.abs(sum(Object.values(ecosystem.diagnostics.areasKm2))/sum(pack.catchmentAreas)-1)<1e-10);
 const drawing=projectNaturalGeography(pack,base,hydro,ecosystem);
 const result={climate:projectClimate(grid,next,[]),natural:drawing,coupling:residual};
 const {reference,blob}=await encodeEnvironment('fixture-721',result);
 const restored=await decodeEnvironment(reference,blob,'fixture-721');
 assert.deepEqual(restored.coupling,residual);
 assert.equal(restored.natural.lakes.length,base.lakes.length);
 console.log('F5/F9',JSON.stringify({gridCells:grid.points.length,packCells:pack.points.length,rivers:base.rivers.length,lakes:base.lakes.length,baselineMs,coupledMs,passes,bytes:blob.size,rssMiB:process.memoryUsage().rss/1048576,maxRoutingResidualM3:Math.max(...hydro.routingBudget.map(b=>Math.abs(b.residualM3))),maxTransferResidualM3:Math.max(...hydro.routingBudget.map(b=>Math.abs(b.transferResidualM3))),residual}));
});
test('F6 polar, humid tropical and dry tropical classification; snow and growing degree days',()=>{
 assert.equal(classifyKoppen(Array(12).fill(26),Array(12).fill(180)),'Af');
 assert.equal(classifyKoppen(Array(12).fill(26),Array(12).fill(2)),'BWh');
 assert.equal(classifyKoppen(Array(12).fill(-10),Array(12).fill(20)),'EF');
 const t=[-8,-6,-3,4,10,14,17,14,9,3,-3,-7],p=Array(12).fill(65),w=monthlyWaterBalance(t,p,55);
 assert.ok(w.snow[2]>0&&w.snow[7]===0);
 assert.ok(ecologicalThermalIndicators(t).degreeDays5>0);
 console.log('F6',JSON.stringify({peakSnowMm:Math.max(...w.snow),gdd5:ecologicalThermalIndicators(t).degreeDays5}));
});
