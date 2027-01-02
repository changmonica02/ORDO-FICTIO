import {derivePackVegetation} from '../src/features/worldMap/natural/vegetation/packVegetation.mjs';
import {derivePackSoil} from '../src/features/worldMap/natural/soil/soilProperties.mjs';
import {deriveBedrock,samplePackBedrock} from '../src/features/worldMap/natural/geology/bedrock.mjs';
import {analyzePlanetGeology} from '../src/features/worldMap/natural/geology/emergent-islands.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {generate,RADIUS_KM} from '../experiments/spherical-grid/grid.mjs';
import {oceanConnected} from '../experiments/spherical-grid/pack.mjs';
import {generateSphericalPack,samplePackClimate} from '../experiments/spherical-grid/spherical-pack.mjs';
import {generateParameterizedClimate,climateContext,transportMoisture,regionalRainResponse} from '../experiments/spherical-grid/monthly-climate.mjs';
import {localBasis,regionalAtmosphere} from '../src/features/worldMap/core/surfaceAtmosphere.mjs';
import {generateSurfaceOcean} from '../src/features/worldMap/core/surfaceOcean.mjs';
import {deriveHydrology,generateNaturalGeography,prepareBaseDrainage,prepareHydrologyTopology} from '../experiments/spherical-grid/pack-hydrology.mjs';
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
test('F4 atmosphere and land water budgets close without lake feedback',()=>{
 const {grid,ocean,basin}=fixture(),context=climateContext(grid,ocean);
 const n=grid.points.length,temperature=new Float64Array(n).fill(25),winds=grid.points.map(p=>localBasis(p).east.map(v=>v*3));
 const initial={water:new Float64Array(n).fill(100),surface:new Float64Array(n),ground:new Float64Array(n),snow:new Float64Array(n),pending:new Float64Array(n)};
 const r=transportMoisture(grid,context,temperature,temperature,winds,0,{sweeps:32,initial});
 assert.ok(r.precipitation[basin]>0);
 assert.ok(r.landWater.aet[basin]>=0);
 assert.ok(r.landWater.runoff[basin]>=0);
 assert.ok(!('lakePrecipitation' in r.landWater));
 assert.ok(r.diagnostics.coupledBudgetError<1e-10);
 assert.ok(r.diagnostics.relativeBudgetError<1e-10);
 console.log('F4',JSON.stringify({precipitation:r.precipitation[basin],atmosphereError:r.diagnostics.relativeBudgetError,combinedError:r.diagnostics.coupledBudgetError}));
});
test('F5/F6/F7/F9 single-pass synthetic terrain, routing closure and attachment',async()=>{
 const {grid,ocean}=fixture(),t0=performance.now();
 const pack=generateSphericalPack(grid,{oceanMask:ocean});
 const climate=generateParameterizedClimate(grid,{oceanMask:ocean});
 const baselineMs=performance.now()-t0;
 const base=generateNaturalGeography(pack,climate,721);
 const hydro=deriveHydrology(pack,climate,base);
 const baseDrainage=prepareBaseDrainage(pack),originalReceivers=baseDrainage.routing.receivers.slice();
 const topology=prepareHydrologyTopology(pack,base,{baseDrainage});
 const freshTopology=prepareHydrologyTopology(pack,base);
 assert.deepEqual(topology.receiver,freshTopology.receiver);
 assert.deepEqual(topology.order,freshTopology.order);
 assert.deepEqual(topology.lakeAt,freshTopology.lakeAt);
 assert.deepEqual(topology.streamOrder,freshTopology.streamOrder);
 assert.deepEqual(baseDrainage.routing.receivers,originalReceivers);
 assert.throws(()=>prepareHydrologyTopology({...pack},base,{baseDrainage}),/Base drainage input mismatch/);
 const reused=deriveHydrology(pack,climate,base,{preparedWater:hydro.preparedWater,preparedRouting:hydro.preparedRouting});
 assert.equal(reused.routingReused,true);
 assert.deepEqual(reused.flows,hydro.flows);
 assert.deepEqual(reused.lakes,hydro.lakes);
 assert.deepEqual(reused.routingBudget,hydro.routingBudget);
 const invalid=deriveHydrology(pack,climate,base,{preparedWater:hydro.preparedWater,preparedRouting:{...hydro.preparedRouting,lakeKey:'invalid'}});
 assert.equal(invalid.routingReused,false);
 assert.deepEqual(invalid.flows,hydro.flows);

 assert.ok(base.lakes.length>0);
 assert.equal(climate.months.length,12);
 assert.ok(hydro.lakes.every(l=>l.months.length===12));
 assert.equal(hydro.order.length,pack.points.length);
 for(const b of hydro.routingBudget){assert.ok(Math.abs(b.residualM3)<Math.max(1,b.inputM3*1e-10));assert.ok(Math.abs(b.transferResidualM3)<Math.max(1,b.inputM3*1e-10));}
 assert.ok(climate.months.every(m=>m.diagnostics.relativeBudgetError<1e-10));
 const ecosystem=deriveTestEcosystems(grid,pack,climate,hydro);
 assert.ok(Math.abs(sum(Object.values(ecosystem.diagnostics.areasKm2))/sum(pack.catchmentAreas)-1)<1e-10);
 const drawing=projectNaturalGeography(pack,base,hydro,ecosystem);
 const result={climate:projectClimate(grid,climate,[]),natural:drawing};
 const {reference,blob}=await encodeEnvironment('fixture-721',result);
 const restored=await decodeEnvironment(reference,blob,'fixture-721');
 assert.equal(restored.coupling,undefined);
 assert.equal(restored.natural.lakes.length,base.lakes.length);
 console.log('F5/F9',JSON.stringify({gridCells:grid.points.length,packCells:pack.points.length,rivers:base.rivers.length,lakes:base.lakes.length,baselineMs,bytes:blob.size,rssMiB:process.memoryUsage().rss/1048576,maxRoutingResidualM3:Math.max(...hydro.routingBudget.map(b=>Math.abs(b.residualM3))),maxTransferResidualM3:Math.max(...hydro.routingBudget.map(b=>Math.abs(b.transferResidualM3)))}));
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

test('initial geology reuse invalidates changed land and preserves submerged depth changes',async()=>{
 const {canReuseInitialGeology}=await import('../experiments/spherical-grid/emergent-islands.mjs');
 const land=Float64Array.from([12,-1,25,-1]);
 const grid={heights:Float64Array.from([12,-80,25,-4])};
 assert.equal(canReuseInitialGeology(grid,null,land),true);
 grid.heights[1]=3;
 assert.equal(canReuseInitialGeology(grid,null,land),false);
 assert.equal(canReuseInitialGeology(grid,{cells:[1]},land),true);
 grid.heights[2]=26;
 assert.equal(canReuseInitialGeology(grid,{cells:[1]},land),false);
 assert.equal(canReuseInitialGeology(grid,null,new Float64Array(2)),false);
});

test('full-grid geology is invariant to submerged depth changes',async()=>{
 const {createGlobalGrid}=await import('../experiments/spherical-grid/global-config.mjs');
 const {analyzePlanetGeology,canReuseInitialGeology}=await import('../experiments/spherical-grid/emergent-islands.mjs');
 const grid=createGlobalGrid();
 for(let i=0;i<grid.points.length;i++)grid.heights[i]=grid.points[i][0]>.2?12+Math.max(0,grid.points[i][2])*20:-1;
 const land=Float64Array.from(grid.heights,h=>h<0?-1:h);
 const before=analyzePlanetGeology(grid,null);
 for(let i=0;i<grid.heights.length;i++)if(grid.heights[i]<0)grid.heights[i]=-10-(i%50);
 assert.equal(canReuseInitialGeology(grid,null,land),true);
 assert.deepEqual(analyzePlanetGeology(grid,null),before);
});

test('full-resolution single-pass climate hydrology ecology and attachment', {timeout:900000},async()=>{
 const start=performance.now(),grid=generate(60);
 grid.heights=Float64Array.from(grid.points,([x,y,z])=>x>.25?12+16*Math.max(0,1-Math.abs(y)*3):-25);
 const ocean=oceanConnected(grid,grid.heights.findIndex(h=>h===-25));
 assert.equal(grid.points.length,36002);
 const mark=(stage)=>console.log('FULL-NATURE',JSON.stringify({stage,ms:performance.now()-start,rssMiB:process.memoryUsage().rss/1048576}));
 const climate=generateParameterizedClimate(grid,{oceanMask:ocean});mark('climate');assert.equal(climate.months.length,12);
 const pack=generateSphericalPack(grid,{oceanMask:ocean});mark('pack');
 let preparedWater,preparedRouting;const baseDrainage=prepareBaseDrainage(pack);
 const base=generateNaturalGeography(pack,climate,721,undefined,{baseDrainage,onPreparedWater:v=>preparedWater=v,onPreparedRouting:v=>preparedRouting=v});mark('geography');
 const hydro=deriveHydrology(pack,climate,base,{baseDrainage,preparedWater,preparedRouting});mark('hydrology');
 for(const b of hydro.routingBudget){assert.ok(Math.abs(b.residualM3)<Math.max(1,b.inputM3*1e-10));assert.ok(Math.abs(b.transferResidualM3)<Math.max(1,b.inputM3*1e-10));}
 const natural=projectNaturalGeography(pack,base,hydro,deriveTestEcosystems(grid,pack,climate,hydro));mark('ecology');
 const {reference,blob}=await encodeEnvironment('full-grid-721',{climate:projectClimate(grid,climate,[]),natural});mark('attachment');
 const restored=await decodeEnvironment(reference,blob,'full-grid-721');assert.equal(restored.natural.lakes.length,base.lakes.length);mark('complete');
 console.log('FULL-NATURE-RESULT',JSON.stringify({cells:grid.points.length,packCells:pack.points.length,rivers:base.rivers.length,lakes:base.lakes.length,bytes:blob.size,ms:performance.now()-start}));
});

test('parameterized climate monthly fields and separate water budgets',()=>{
 const {grid,ocean}=fixture(),climate=generateParameterizedClimate(grid,{oceanMask:ocean});
 assert.equal(climate.months.length,12);
 assert.equal(climate.ocean.diagnostics.iterations,0);
 assert.ok(climate.ocean.edges.every(e=>ocean[e.i]&&ocean[e.j]));
 for(const m of climate.months){
  assert.ok(m.diagnostics.relativeBudgetError<1e-10);
  for(let i=0;i<grid.points.length;i++){
   assert.ok(Number.isFinite(m.temperature[i])&&m.precipitation[i]>=0&&m.relativeHumidity[i]>=0&&m.relativeHumidity[i]<=1);
   if(!ocean[i]){
    const w=m.landWater;
    assert.ok(Math.abs(m.precipitation[i]-w.aet[i]-w.runoff[i]-w.storageChange[i]-w.snowChange[i]-w.groundwaterChange[i])<1e-7);
   }
  }
 }
 console.log('PARAMETERIZED-CLIMATE',JSON.stringify({classes:Array.from(new Set(climate.koppen)),monthlyMeanRain:climate.months.map(m=>m.diagnostics.meanDailyMm),maxAtmosphereError:Math.max(...climate.months.map(m=>m.diagnostics.relativeBudgetError))}));
});

test('parameterized climate on varied full-resolution terrain seeds',{timeout:900000},()=>{
 for(const seed of [137,907]){
  const start=performance.now(),grid=generate(60);
  grid.heights=Float64Array.from(grid.points,([x,y,z])=>{
   const a=Math.sin(x*5+seed)*Math.cos(y*4-seed)+.45*Math.sin(z*7+seed);
   return a>.15?8+35*a:-25;
  });
  const ocean=oceanConnected(grid,grid.heights.findIndex(h=>h<0));
  const climate=generateParameterizedClimate(grid,{oceanMask:ocean});
  const pack=generateSphericalPack(grid,{oceanMask:ocean}),base=generateNaturalGeography(pack,climate,seed),hydro=deriveHydrology(pack,climate,base);
  const eco=deriveTestEcosystems(grid,pack,climate,hydro);
  assert.equal(climate.months.length,12);
  assert.ok(climate.months.every(m=>m.diagnostics.relativeBudgetError<1e-10));
  for(const b of hydro.routingBudget){assert.ok(Math.abs(b.residualM3)<Math.max(1,b.inputM3*1e-10));assert.ok(Math.abs(b.transferResidualM3)<Math.max(1,b.inputM3*1e-10));}
  assert.ok(Math.abs(sum(Object.values(eco.diagnostics.areasKm2))/sum(pack.catchmentAreas)-1)<1e-10);
  let tropical=0,polar=0,nt=0,np=0;
  const classes=new Set();
  for(let i=0;i<grid.points.length;i++)if(!ocean[i]){
   const lat=Math.abs(grid.points[i][2]),t=sum(climate.months.map(m=>m.temperature[i]))/12;
   classes.add(climate.koppen[i]);
   if(lat<.25){tropical+=t;nt++;}if(lat>.9){polar+=t;np++;}
  }
  assert.ok(nt>0&&np>0&&tropical/nt>polar/np);
  assert.ok(classes.size>1);
  console.log('CLIMATE-SEED',JSON.stringify({seed,cells:grid.points.length,classes:classes.size,tropicalC:tropical/nt,polarC:polar/np,rivers:base.rivers.length,lakes:base.lakes.length,ms:performance.now()-start,rssMiB:process.memoryUsage().rss/1048576}));
 }
});

function deriveTestEcosystems(grid,pack,climate,hydro){
 const bedrock=samplePackBedrock(pack,deriveBedrock(grid,analyzePlanetGeology(grid)));
 const soil=derivePackSoil(pack,bedrock,climate,prepareBaseDrainage(pack).routing);
 return derivePackEcosystems(pack,hydro,derivePackVegetation(pack,hydro,soil),soil);
}
