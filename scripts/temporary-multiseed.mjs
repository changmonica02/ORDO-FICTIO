import fs from 'node:fs';
import {createNaturalPlanet} from '../experiments/spherical-grid/natural-planet.mjs';
import {prepareParameterizedThermalClimate,parameterizedMoisture} from '../experiments/spherical-grid/monthly-climate.mjs';
import {buildIrregularSphere} from '../src/features/worldMap/core/irregularSphere.mjs';
function resample(source,freq){
 const t=buildIrregularSphere(freq),heights=new Float32Array(t.points.length);
 for(let i=0;i<t.points.length;i++){const [x,y,z]=t.points[i];let best=-Infinity,j=0;for(let k=0;k<source.points.length;k++){const p=source.points[k],d=x*p[0]+y*p[1]+z*p[2];if(d>best){best=d;j=k;}}heights[i]=source.heights[j];}
 return {...t,heights};
}
function stats(grid,ocean,p){let a=0,s=0,zero=0,dry=0,max=0;const vals=[];for(let i=0;i<p.length;i++)if(!ocean[i]){const w=grid.areas[i];a+=w;s+=w*p[i];if(p[i]===0)zero+=w;if(p[i]<100)dry+=w;max=Math.max(max,p[i]);vals.push([p[i],w]);}vals.sort((a,b)=>a[0]-b[0]);let acc=0,median=0;for(const [v,w] of vals){acc+=w;if(acc>=a/2){median=v;break;}}return {area:a,mean:s/a,median,zero:zero/a,dry:dry/a,max};}
const output=[];
for(const seed of [20270101,20270102,20270103]){
 const native=createNaturalPlanet({seed,landPercent:45,continentCores:8,gridCells:36002}).grid;
 for(const freq of [30,60]){
 const grid=freq===60?native:resample(native,freq),ocean=Uint8Array.from(grid.heights,h=>h<0?1:0),thermal=prepareParameterizedThermalClimate(grid,ocean);
 for(const [name,sweeps,options] of [['baseline',80,{}],['fine',240,{}],['threshold',80,{humidityThreshold:.45}],['uniform',80,{condensationMode:'uniform'}]]){
 const p=new Float64Array(grid.points.length);let budget=0;
 for(let m=0;m<12;m++){const a=thermal.airMonths[m],r=parameterizedMoisture(grid,thermal.context,a.temperature,thermal.seaMonths[m],a.winds,m,sweeps,options);for(let i=0;i<p.length;i++)p[i]+=r.precipitation[i];budget=Math.max(budget,r.diagnostics.relativeBudgetError);}
 const row={seed,freq,cells:p.length,name,...stats(grid,ocean,p),budget};output.push(row);console.log(JSON.stringify(row));fs.mkdirSync('comparison-output',{recursive:true});fs.writeFileSync('comparison-output/multiseed.json',JSON.stringify(output));
 }
 }
}
