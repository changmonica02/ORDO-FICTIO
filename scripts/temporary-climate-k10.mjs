import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createNaturalPlanet} from '../experiments/spherical-grid/natural-planet.mjs';
import {oceanConnected} from '../experiments/spherical-grid/pack.mjs';
import {generateParameterizedClimate} from '../experiments/spherical-grid/monthly-climate.mjs';
import {generateSteadyClimate} from '../experiments/spherical-grid/steady-climate.mjs';
const seed=Number(process.argv[2]),method=process.argv[3],p=createNaturalPlanet({seed,landPercent:32,continentCores:8}),grid=p.grid,ocean=oceanConnected(grid,p.oceanSeed);
assert.equal(grid.points.length,36002);
const hash=createHash('sha256').update(JSON.stringify([grid.points,Array.from(grid.heights),Array.from(ocean)])).digest('hex');
const start=performance.now(),c=method==='steady'?generateSteadyClimate(grid,ocean):generateParameterizedClimate(grid,{oceanMask:ocean,moistureSweeps:40,hydrologyStride:4,transportMethod:'explicit',deferClassification:true}),ms=performance.now()-start;
const rain=Array.from(grid.points,(_,i)=>c.months.reduce((s,m)=>s+m.precipitation[i],0));
let land=0,sum=0,dry=0,high=0,max=0;
for(let i=0;i<rain.length;i++){assert.ok(Number.isFinite(rain[i])&&rain[i]>=0);if(ocean[i])continue;const a=grid.areas[i],v=rain[i];land+=a;sum+=a*v;if(v<100)dry+=a;if(v>3000)high+=a*v;max=Math.max(max,v);}
const summary={seed,method,hash,ms,prepMs:c.prepMs,landMeanRain:sum/land,landMaxRain:max,dryArea:dry/land,highRainShare:high/sum,parameters:c.parameters,monthly:c.months.map(m=>m.diagnostics)};
fs.mkdirSync('k10-results',{recursive:true});fs.writeFileSync('k10-results/'+seed+'-'+method+'.json',JSON.stringify({summary,points:grid.points,ocean:Array.from(ocean),rain}));console.log(JSON.stringify(summary));
if(method==='steady')assert.ok(c.months.every(m=>m.diagnostics.converged&&m.diagnostics.relativeBudgetError<1e-7),'Steady residual failed');
