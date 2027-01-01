import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const load=(root,name)=>import(pathToFileURL(path.resolve(root,'experiments/spherical-grid',name+'.mjs')).href);
const settings={seed:20270101,landPercent:45,continentCores:8,gridCells:36002};
const {createNaturalPlanet}=await load('.','natural-planet');
const {oceanConnected}=await load('.','pack');
const {generateSphericalPack,createPackedCoast,toLonLat}=await load('.','spherical-pack');
const planet=createNaturalPlanet(settings),grid=planet.grid,ocean=oceanConnected(grid,planet.oceanSeed);
const pack=generateSphericalPack(grid,{detail:1,oceanMask:ocean,coastSurface:createPackedCoast(grid,ocean,planet.oceanSeed)});
const sum=a=>Array.from(a).reduce((s,x)=>s+x,0);
const out={settings,gridPoints:grid.points.map(toLonLat),points:pack.points.map(toLonLat),ocean:Array.from(ocean),packOcean:Array.from(pack.oceanMask),areas:Array.from(grid.areas),packAreas:Array.from(pack.catchmentAreas)};
for(const [label,root] of [['old','old-version'],['new','.']]){
 const start=performance.now(),c=await load(root,'monthly-climate'),e=await load(root,'pack-ecosystems'),w=await load(root,'ecosystem-water'),h=await load(root,'pack-hydrology'),display=await load(root,'climate-display');
 const climate=c.generateParameterizedClimate(grid,{oceanMask:ocean,deferClassification:true});
 climate.koppen=c.classifyMonthlyClimate(climate.months,ocean,grid);
 const baseDrainage=h.prepareBaseDrainage(pack),base=h.generateNaturalGeography(pack,climate,settings.seed,'zh-TW',{baseDrainage}),hydro=h.deriveHydrology(pack,climate,base,{baseDrainage,repairProjection:true}),eco=e.derivePackEcosystems(pack,hydro);
 const sharedWater=await load('.','ecosystem-water');
 const cover=pack.points.map((_,i)=>{if(pack.oceanMask[i]||hydro.lakeWet[i])return null;const v=sharedWater.evaluatePotentialEcosystems(hydro.monthly.map(m=>m.temperature[i]),hydro.monthly.map(m=>m.precipitation[i]),hydro.water[i]).vegetation;return v.cover??null;});
 out[label]={rain:grid.points.map((_,i)=>sum(climate.months.map(m=>m.precipitation[i]))),pet:pack.points.map((_,i)=>sum(hydro.water[i].pet)),aet:pack.points.map((_,i)=>sum(hydro.water[i].aet)),climate:Array.from(climate.koppen),climateColors:display.KOPPEN_COLORS,eco:Array.from(eco.habitat,i=>eco.habitatCatalog[i][3]),ids:Array.from(eco.habitat,i=>eco.habitatCatalog[i][0]),cover,diagnostics:climate.months.map(m=>m.diagnostics),habitats:eco.diagnostics,ms:performance.now()-start};
 fs.mkdirSync('comparison-output',{recursive:true});fs.writeFileSync('comparison-output/data.json',JSON.stringify(out));console.log(label,out[label].ms);
}
