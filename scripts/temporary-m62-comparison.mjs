import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const load=(root,name)=>import(pathToFileURL(path.resolve(root,'experiments/spherical-grid',name+'.mjs')).href);
const settings={seed:20270101,landPercent:45,continentCores:8,gridCells:36002};
const {createNaturalPlanet}=await load('.','natural-planet');
const {oceanConnected}=await load('.','pack');
const {generateSphericalPack,createPackedCoast,toLonLat}=await load('.','spherical-pack');
const planet=createNaturalPlanet(settings),grid=planet.grid,ocean=oceanConnected(grid,planet.oceanSeed);
const out={settings,gridPoints:grid.points.map(toLonLat),ocean:Array.from(ocean),areas:Array.from(grid.areas),neighbors:grid.neighbors.map(x=>Array.from(x))};
for(const [label,root] of [['old','old-version'],['new','.']]){
 const start=performance.now(),c=await load(root,'monthly-climate');
 const climate=c.generateParameterizedClimate(grid,{oceanMask:ocean,deferClassification:true});
 const monthly=climate.months.map(m=>Array.from(m.precipitation));
 if(monthly.some(m=>m.some(v=>!Number.isFinite(v)||v<0)))throw Error('Invalid precipitation '+label);
 out[label]={monthly,rain:grid.points.map((_,i)=>monthly.reduce((s,m)=>s+m[i],0)),diagnostics:climate.months.map(m=>m.diagnostics),ms:performance.now()-start};
 fs.mkdirSync('comparison-output',{recursive:true});fs.writeFileSync('comparison-output/data.json',JSON.stringify(out));console.log(label,out[label].ms);
}
