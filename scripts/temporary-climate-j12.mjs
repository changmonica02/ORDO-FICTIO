import fs from 'node:fs';
import {performance} from 'node:perf_hooks';
import inspector from 'node:inspector';
import {createNaturalPlanet} from '../experiments/spherical-grid/natural-planet.mjs';
import {oceanConnected} from '../experiments/spherical-grid/pack.mjs';
import {generateParameterizedClimate} from '../experiments/spherical-grid/monthly-climate.mjs';
fs.mkdirSync('j12',{recursive:true});
for(const seed of [20270321,20270762]){
 const p=createNaturalPlanet({seed,landPercent:32,continentCores:8}),grid=p.grid,ocean=oceanConnected(grid,p.oceanSeed);
 const session=new inspector.Session();session.connect();
 const post=(method,params={})=>new Promise((resolve,reject)=>session.post(method,params,(err,res)=>err?reject(err):resolve(res)));
 await post('Profiler.enable');await post('Profiler.setSamplingInterval',{interval:1000});await post('Profiler.start');
 const start=performance.now();
 const c=generateParameterizedClimate(grid,{oceanMask:ocean,deferClassification:true,diagnose:true});
 const ms=performance.now()-start;
 const {profile}=await post('Profiler.stop');session.disconnect();
 fs.writeFileSync('j12/'+seed+'.cpuprofile',JSON.stringify(profile));
 const byId=new Map(profile.nodes.map(n=>[n.id,n.callFrame])),counts=new Map();
 for(let i=0;i<profile.samples.length;i++){const f=byId.get(profile.samples[i]);const k=f.functionName+' '+f.url+':'+(f.lineNumber+1);counts.set(k,(counts.get(k)??0)+(profile.timeDeltas[i]??0));}
 const cpu=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,40);
 const n=grid.points.length,keys=Object.keys(c.months[0].trace);
 const fields=Object.fromEntries(keys.map(k=>[k,Array.from({length:n},(_,i)=>c.months.reduce((s,m)=>k==='maxColumnRatio'?Math.max(s,m.trace[k][i]):s+m.trace[k][i],0))]));
 const total=grid.areas.reduce((a,b)=>a+b,0),land=Array.from({length:n},(_,i)=>i).filter(i=>!ocean[i]);
 const ranked=land.slice().sort((a,b)=>fields.rain[b]-fields.rain[a]);
 const high=land.filter(i=>fields.rain[i]>3000),dry=land.filter(i=>fields.rain[i]<100);
 const summarize=ids=>{const area=ids.reduce((s,i)=>s+grid.areas[i],0);return {area,means:Object.fromEntries(keys.map(k=>[k,ids.reduce((s,i)=>s+fields[k][i]*grid.areas[i],0)/Math.max(1,area)]))}};
 const result={seed,ms,cpu,parameters:c.parameters,cycles:c.cycleDiagnostics,global:summarize(Array.from({length:n},(_,i)=>i)),land:summarize(land),high:summarize(high),dry:summarize(dry),hotspots:ranked.slice(0,30).map(i=>({i,point:grid.points[i],height:grid.heights[i],...Object.fromEntries(keys.map(k=>[k,fields[k][i]]))})),monthly:c.months.map(m=>m.diagnostics)};
 fs.writeFileSync('j12/'+seed+'-summary.json',JSON.stringify(result,null,2));
 fs.writeFileSync('j12/'+seed+'-fields.json',JSON.stringify({points:grid.points,areas:Array.from(grid.areas),ocean:Array.from(ocean),heights:Array.from(grid.heights),fields,monthly:c.months.map(m=>({trace:Object.fromEntries(keys.map(k=>[k,Array.from(m.trace[k])])),convergence:Array.from(m.moistureFluxConvergence)}))}));
 console.log(JSON.stringify(result));
}
