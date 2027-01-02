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
import {performance} from 'node:perf_hooks';
import inspector from 'node:inspector';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
fs.mkdirSync('k8-results',{recursive:true});
const arr=v=>Array.from(v);
const [seedArg,methodArg,mode,sweepArg='80',strideArg='1']=process.argv.slice(2);
const moistureSweeps=Number(sweepArg),hydrologyStride=Number(strideArg);
assert.ok(['explicit','ffsl'].includes(methodArg)&&['normal','diagnostic'].includes(mode)&&['20270321','20270762'].includes(seedArg));
for(const seed of [Number(seedArg)]){
 const p=createNaturalPlanet({seed,landPercent:32,continentCores:8}),grid=p.grid,ocean=oceanConnected(grid,p.oceanSeed);
 assert.equal(grid.points.length,36002);
 const terrainHash=createHash('sha256').update(JSON.stringify([grid.points,arr(grid.heights),arr(ocean)])).digest('hex');
 const pack=generateSphericalPack(grid,{detail:1,oceanMask:ocean,coastSurface:createPackedCoast(grid,ocean,p.oceanSeed)});
 const baseDrainage=h.prepareBaseDrainage(pack);
 for(const transportMethod of [methodArg]){
 const prefix='k8-results/'+seed+'-'+transportMethod+'-'+mode+'-'+moistureSweeps+'-'+hydrologyStride;
 console.log('Starting K8',seed,transportMethod); const stages=[];let start=performance.now();
 const session=mode==='diagnostic'?new inspector.Session():null;
 const post=(method,params={})=>new Promise((resolve,reject)=>session.post(method,params,(err,res)=>err?reject(err):resolve(res)));
 if(session){session.connect();await post('Profiler.enable');await post('Profiler.setSamplingInterval',{interval:1000});await post('Profiler.start');}
 start=performance.now();
 const climate=c.generateParameterizedClimate(grid,{oceanMask:ocean,transportMethod,moistureSweeps,hydrologyStride,deferClassification:false,diagnose:!!session,onProgress:x=>stages.push({...x,ms:performance.now()-start})});
 const ms=performance.now()-start,counts=new Map();
 if(session){const {profile}=await post('Profiler.stop');session.disconnect();fs.writeFileSync(prefix+'.cpuprofile',JSON.stringify(profile));const byId=new Map(profile.nodes.map(n=>[n.id,n.callFrame]));for(let i=0;i<profile.samples.length;i++){const f=byId.get(profile.samples[i]);const k=f.functionName+' '+f.url+':'+(f.lineNumber+1);counts.set(k,(counts.get(k)??0)+(profile.timeDeltas[i]??0));}}
 const diagnostic=climate,diagnosticMs=session?ms:null;
 const monthly=climate.months.map(m=>arr(m.precipitation)),rain=grid.points.map((_,i)=>monthly.reduce((s,m)=>s+m[i],0));
 const temperature=grid.points.map((_,i)=>climate.months.reduce((s,m)=>s+m.temperature[i],0)/12);
 assert.ok(rain.every(v=>Number.isFinite(v)&&v>=0)&&temperature.every(Number.isFinite));
 const fields=climate.months.map(m=>({temperature:arr(m.temperature),rain:arr(m.precipitation),sst:arr(m.sst),snow:arr(m.landWater.snow),ice:arr(m.landWater.permanentIce),soil:arr(m.landWater.soil),wind:arr(m.windMps)}));
 const land=rain.map((_,i)=>i).filter(i=>!ocean[i]),area=land.reduce((s,i)=>s+grid.areas[i],0),sum=ids=>ids.reduce((s,i)=>s+rain[i]*grid.areas[i],0),high=land.filter(i=>rain[i]>3000),dry=land.filter(i=>rain[i]<100),ranked=land.slice().sort((a,b)=>rain[a]-rain[b]);let accum=0;const median=ranked.find(i=>(accum+=grid.areas[i])>=area/2);
 const summary={seed,transportMethod,moistureSweeps,hydrologyStride,terrainHash,mode,ms,diagnosticMs,annualIterations:climate.parameters.spinupYears+1,msPerAnnualIteration:ms/(climate.parameters.spinupYears+1),stages,landMeanRain:sum(land)/area,landMedianRain:rain[median],landMaxRain:Math.max(...land.map(i=>rain[i])),dryArea:dry.reduce((s,i)=>s+grid.areas[i],0)/area,highArea:high.reduce((s,i)=>s+grid.areas[i],0)/area,highRainShare:sum(high)/sum(land),parameters:diagnostic.parameters,cycles:diagnostic.cycleDiagnostics,monthly:diagnostic.months.map(m=>m.diagnostics),cpu:[...counts].sort((a,b)=>b[1]-a[1]).slice(0,40)};
 fs.writeFileSync(prefix+'-summary.json',JSON.stringify(summary,null,2));
 const base=h.generateNaturalGeography(pack,climate,seed,'zh-TW',{baseDrainage}),hydro=h.deriveHydrology(pack,climate,base,{baseDrainage,repairProjection:true}),eco=e.derivePackEcosystems(pack,hydro);
 fs.writeFileSync(prefix+'.json',JSON.stringify({seed,gridPoints:grid.points.map(toLonLat),points:pack.points.map(toLonLat),areas:arr(grid.areas),packAreas:arr(pack.catchmentAreas),ocean:arr(ocean),packOcean:arr(pack.oceanMask),heights:arr(grid.heights),rain,monthly,temperature,climate:arr(climate.koppen),climateColors:display.KOPPEN_COLORS,eco:Array.from(eco.habitat,i=>eco.habitatCatalog[i][3]),fields}));
 console.log(JSON.stringify({seed,transportMethod,ms,diagnosticMs,landMeanRain:summary.landMeanRain,landMaxRain:summary.landMaxRain,dryArea:summary.dryArea,highRainShare:summary.highRainShare}));
 }
}
