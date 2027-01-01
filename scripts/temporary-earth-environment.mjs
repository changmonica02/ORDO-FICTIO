import fs from 'node:fs';
import {createNaturalPlanet} from '../experiments/spherical-grid/natural-planet.mjs';
import {oceanConnected} from '../experiments/spherical-grid/pack.mjs';
import {generateSphericalPack,createPackedCoast,toLonLat} from '../experiments/spherical-grid/spherical-pack.mjs';
import * as c from '../experiments/spherical-grid/monthly-climate.mjs';
import * as h from '../experiments/spherical-grid/pack-hydrology.mjs';
import * as e from '../experiments/spherical-grid/pack-ecosystems.mjs';
import * as display from '../experiments/spherical-grid/climate-display.mjs';
import {evaluatePotentialEcosystems} from '../experiments/spherical-grid/ecosystem-water.mjs';
import {atmosphericDiagnostics} from '../src/features/worldMap/core/surfaceAtmosphere.mjs';
fs.mkdirSync('earth-environment',{recursive:true});
for(const seed of [20270321,20270762]){
 const p=createNaturalPlanet({seed,landPercent:32,continentCores:8}),grid=p.grid,ocean=oceanConnected(grid,p.oceanSeed);
 const pack=generateSphericalPack(grid,{detail:1,oceanMask:ocean,coastSurface:createPackedCoast(grid,ocean,p.oceanSeed)});
 const climate=c.generateParameterizedClimate(grid,{oceanMask:ocean,deferClassification:true});
 climate.koppen=c.classifyMonthlyClimate(climate.months,ocean,grid);
 const baseDrainage=h.prepareBaseDrainage(pack),base=h.generateNaturalGeography(pack,climate,seed,'zh-TW',{baseDrainage}),hydro=h.deriveHydrology(pack,climate,base,{baseDrainage,repairProjection:true}),eco=e.derivePackEcosystems(pack,hydro);
 const monthly=climate.months.map(m=>Array.from(m.precipitation)),rain=grid.points.map((_,i)=>monthly.reduce((s,m)=>s+m[i],0));
 const temperature=grid.points.map((_,i)=>climate.months.reduce((s,m)=>s+m.temperature[i],0)/12);
 if(rain.some(v=>!Number.isFinite(v)||v<0)||temperature.some(v=>!Number.isFinite(v)))throw Error('Invalid climate');
 fs.writeFileSync('earth-environment/'+seed+'.json',JSON.stringify({seed,gridPoints:grid.points.map(toLonLat),points:pack.points.map(toLonLat),areas:Array.from(grid.areas),packAreas:Array.from(pack.catchmentAreas),ocean:Array.from(ocean),packOcean:Array.from(pack.oceanMask),heights:Array.from(grid.heights),rain,monthly,temperature,climate:Array.from(climate.koppen),climateColors:display.KOPPEN_COLORS,eco:Array.from(eco.habitat,i=>eco.habitatCatalog[i][3]),ids:Array.from(eco.habitat,i=>eco.habitatCatalog[i][0]),diagnostics:climate.months.map(m=>m.diagnostics)}));
 const thermal=c.prepareParameterizedThermalClimate(grid,ocean);
 const atmosphere=thermal.airMonths.map((a,m)=>{
  const d=atmosphericDiagnostics(grid,thermal.context,a.winds);
  return {winds:a.winds,divergence:Array.from(d.divergence),uplift:Array.from(d.orographicVerticalVelocity),humidity:Array.from(climate.months[m].relativeHumidity),sst:Array.from(climate.months[m].sst),pet:Array.from(climate.months[m].landWater.pet),aet:Array.from(climate.months[m].landWater.aet),soil:Array.from(climate.months[m].landWater.soil)};
 });
 const profiles=pack.points.map((_,i)=>{
  if(pack.oceanMask[i])return null;
  const t=hydro.monthly.map(m=>m.temperature[i]),p=hydro.monthly.map(m=>m.precipitation[i]),w=hydro.water[i];
  const profile=evaluatePotentialEcosystems(t,p,w);
  return {environment:profile.environment,candidates:profile.candidates,vegetation:profile.vegetation,pet:w.pet,aet:w.aet,soil:w.soil,capacity:w.capacityMm};
 });
 fs.writeFileSync('earth-environment/'+seed+'-diagnostics.json',JSON.stringify({seed,atmosphere,profiles,parameters:climate.parameters}));
 console.log('completed',seed);
}
