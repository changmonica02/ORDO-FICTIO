import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createNaturalPlanet} from '../experiments/spherical-grid/natural-planet.mjs';
import {oceanConnected} from '../experiments/spherical-grid/pack.mjs';
import {generateSteadyClimate} from '../experiments/spherical-grid/steady-climate.mjs';
import {generateSphericalPack} from '../experiments/spherical-grid/spherical-pack.mjs';
import {prepareBaseDrainage,generateNaturalGeography,deriveHydrology} from '../experiments/spherical-grid/pack-hydrology.mjs';
import {derivePackEcosystems} from '../experiments/spherical-grid/pack-ecosystems.mjs';
import {projectClimate} from '../experiments/spherical-grid/climate-display.mjs';
const seed=Number(process.argv[2]),monthCount=Number(process.argv[3]??1),method='k11',p=createNaturalPlanet({seed,landPercent:32,continentCores:8}),grid=p.grid,ocean=oceanConnected(grid,p.oceanSeed);
assert.equal(grid.points.length,36002);
const hash=createHash('sha256').update(JSON.stringify([grid.points,Array.from(grid.heights),Array.from(ocean)])).digest('hex');
fs.mkdirSync('k11-results',{recursive:true});
const start=performance.now(),c=generateSteadyClimate(grid,ocean,{monthCount,integrateLandWater:monthCount===12,onProgress:p=>console.log(JSON.stringify(p)),onMonth:(m,v)=>{
 const d=v.diagnostics;
 fs.writeFileSync('k11-results/month-'+(m+1)+'.json',JSON.stringify({month:m+1,diagnostics:d,rain:Array.from(v.precipitation)}));
 for(let i=0;i<v.water.length;i++){
  assert.ok(Number.isFinite(v.water[i])&&v.water[i]>=0);
  assert.ok(Number.isFinite(v.precipitation[i])&&v.precipitation[i]>=0);
  assert.ok(v.landEvaporation[i]>=0&&v.landEvaporation[i]<=v.pet[i]+1e-9&&v.landEvaporation[i]<=v.precipitation[i]+1e-9);
 }
}}),ms=performance.now()-start;
const rain=Array.from(grid.points,(_,i)=>c.months.reduce((s,m)=>s+m.precipitation[i],0));
let land=0,sum=0,dry=0,high=0,max=0;
for(let i=0;i<rain.length;i++){assert.ok(Number.isFinite(rain[i])&&rain[i]>=0);if(ocean[i])continue;const a=grid.areas[i],v=rain[i];land+=a;sum+=a*v;if(v<100)dry+=a;if(v>3000)high+=a*v;max=Math.max(max,v);}
const summary={seed,method,monthCount,hash,ms,prepMs:c.prepMs,landMeanRain:sum/land,landMaxRain:max,dryArea:dry/land,highRainShare:high/sum,oceanHeatResidual:c.oceanHeatResidual,oceanHeatConverged:c.oceanHeatConverged,monthly:c.months.map(m=>m.diagnostics)};
fs.mkdirSync('k11-results',{recursive:true});fs.writeFileSync('k11-results/'+seed+'-'+method+'.json',JSON.stringify({summary,points:grid.points,ocean:Array.from(ocean),rain}));console.log(JSON.stringify(summary));
assert.ok(c.months.every(m=>m.diagnostics.converged&&m.diagnostics.relativeBudgetError<1e-7),'Steady residual failed');

if(monthCount===12){
 const begin=performance.now();
 assert.ok(c.koppen?.length===36002);
 assert.ok(c.months.every(m=>m.diagnostics.landWaterMaxCellErrorMm<=1e-6));
 const pack=generateSphericalPack(grid,{oceanMask:ocean}),baseDrainage=prepareBaseDrainage(pack);
 let preparedWater,preparedRouting;
 const geography=generateNaturalGeography(pack,c,seed,'zh-TW',{baseDrainage,onPreparedWater:v=>preparedWater=v,onPreparedRouting:v=>preparedRouting=v});
 const hydro=deriveHydrology(pack,c,geography,{baseDrainage,preparedWater,preparedRouting});
 const eco=derivePackEcosystems(pack,hydro),projection=projectClimate(grid,c,[]);
 assert.equal(projection.months.length,12);
 assert.equal(eco.surface.length,pack.points.length);
 assert.ok(hydro.water.every(w=>w.runoff.every(v=>Number.isFinite(v)&&v>=0)));
 const report={...summary,fullMs:performance.now()-start,downstreamMs:performance.now()-begin,packCells:pack.points.length,rivers:hydro.rivers.length,lakes:hydro.lakes.length,ecosystemCells:eco.surface.length,landWaterMaxCellErrorMm:Math.max(...c.months.map(m=>m.diagnostics.landWaterMaxCellErrorMm)),iceChangeMeanMm:c.months.reduce((s,m)=>s+m.diagnostics.permanentIceChangeMeanMm,0),evaporationMismatchMeanMm:c.months.reduce((s,m)=>s+m.diagnostics.landAtmosphereEvaporationMismatchMm,0)};
 fs.writeFileSync('k11-results/product-summary.json',JSON.stringify(report));console.log(JSON.stringify(report));
}
