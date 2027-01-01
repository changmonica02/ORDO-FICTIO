import fs from 'node:fs';
import {planNaturalGeography,createNaturalLand} from '../experiments/spherical-grid/natural-land.mjs';
import {createNaturalPlanet} from '../experiments/spherical-grid/natural-planet.mjs';
import {oceanConnected} from '../experiments/spherical-grid/pack.mjs';
import {toLonLat} from '../experiments/spherical-grid/spherical-pack.mjs';
const settings={landPercent:32,continentCores:8};
const candidates=Array.from({length:1000},(_,i)=>{const seed=20270101+i,p=planNaturalGeography(seed,settings);const north=p.cores.filter(c=>c.center[2]>0).length/p.cores.length;return {seed,proxy:Math.abs(north-.68)+(p.structure==='balanced'?0:.2)};}).sort((a,b)=>a.proxy-b.proxy||a.seed-b.seed).slice(0,50);
function measure(g,ocean){
 const a=g.areas,total=a.reduce((s,v)=>s+v,0),land=a.reduce((s,v,i)=>s+(!ocean[i]?v:0),0);
 let north=0,polarN=0,polarS=0,coast=0;const seen=new Uint8Array(a.length),components=[];
 for(let i=0;i<a.length;i++)if(!ocean[i]){
 const z=g.points[i][2];if(z>0)north+=a[i];if(z>.866)polarN+=a[i];if(z<-.866)polarS+=a[i];
 if(g.neighbors[i].some(j=>ocean[j]))coast+=a[i];
 if(!seen[i]){const q=[i];seen[i]=1;let size=0;for(let k=0;k<q.length;k++){const c=q[k];size+=a[c];for(const j of g.neighbors[c])if(!ocean[j]&&!seen[j]){seen[j]=1;q.push(j);}}components.push(size/land);}
 }
 components.sort((a,b)=>b-a);
 const metrics={land:land/total,north:north/land,polarN:polarN/land,polarS:polarS/land,largest:components[0],coast:coast/land,components:components.filter(x=>x>.02).length};
 const score=15*Math.abs(metrics.land-.292)/.1+25*Math.abs(metrics.north-.68)+20*Math.abs(metrics.largest-.57)+15*Math.abs(metrics.polarS-.09)+10*metrics.polarN+10*Math.abs(metrics.components-4)/4+5*Math.abs(metrics.coast-.2);
 return {score,metrics};
}
fs.mkdirSync('earth-output',{recursive:true});
const ranked=[],failures=[];
for(const {seed} of candidates){try{const p=createNaturalLand({...settings,seed}),o=oceanConnected(p.grid,p.oceanSeed);ranked.push({seed,...measure(p.grid,o)});}catch(e){failures.push({seed,error:String(e)});}console.log('screen',seed);}
ranked.sort((a,b)=>a.score-b.score);
const finalists=[];
for(const {seed} of ranked.slice(0,10)){try{const p=createNaturalPlanet({...settings,seed}),o=oceanConnected(p.grid,p.oceanSeed);finalists.push({seed,...measure(p.grid,o),points:p.grid.points.map(toLonLat),heights:Array.from(p.grid.heights),ocean:Array.from(o)});}catch(e){failures.push({seed,error:String(e)});}}
finalists.sort((a,b)=>a.score-b.score);
fs.writeFileSync('earth-output/seeds.json',JSON.stringify({settings,screened:1000,ranked,failures,finalists:finalists.slice(0,5)}));
if(finalists.length<5)throw Error('Insufficient finalists');
