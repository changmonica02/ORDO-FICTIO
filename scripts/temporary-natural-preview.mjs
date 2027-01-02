import {monthlyAtmosphere} from '../src/features/worldMap/natural/climate/monthlyAtmosphere.mjs';
import {dailyInsolation} from '../src/features/worldMap/natural/climate/insolation.mjs';
import fs from 'node:fs';
import {gzipSync} from 'node:zlib';
import {createNaturalPlanet} from '../src/features/worldMap/natural/planet/natural-planet.mjs';
import {generateSteadyClimate} from '../src/features/worldMap/natural/climate/steady-climate.mjs';
import {deriveBedrock,samplePackBedrock} from '../src/features/worldMap/natural/geology/bedrock.mjs';
import {generateSphericalPack,toLonLat} from '../src/features/worldMap/natural/grid/spherical-pack.mjs';
import {derivePackSoil} from '../src/features/worldMap/natural/soil/soilProperties.mjs';
import {prepareBaseDrainage,generateNaturalGeography,deriveHydrology} from '../src/features/worldMap/natural/hydrology/pack-hydrology.mjs';
import {derivePackVegetation} from '../src/features/worldMap/natural/vegetation/packVegetation.mjs';
import {derivePackEcosystems} from '../src/features/worldMap/natural/ecosystem/pack-ecosystems.mjs';
import {projectClimate} from '../src/features/worldMap/natural/climate/climate-display.mjs';
import {projectNaturalGeography} from '../src/features/worldMap/natural/planet/natural-display.mjs';
import {encodeEnvironment} from '../src/features/worldMap/environmentAttachment.mjs';
import {compact} from '../src/features/worldMap/workerEnvironmentAttachment.ts';
import {compactWater} from '../src/features/worldMap/workerEnvironmentTypes.ts';
const seed=Number(process.argv[2]),detail=Number(process.argv[3]),out='map-output';
fs.mkdirSync(out,{recursive:true});
const planet=createNaturalPlanet({seed,landPercent:32,continentCores:8}),grid=planet.grid,ocean=Uint8Array.from(grid.heights,h=>h<0?1:0);
console.log('planet',seed,detail);
const climate=generateSteadyClimate(grid,ocean,{integrateLandWater:true,onProgress:p=>console.log(p.stage,p.month??'',p.stage==='coupling-complete'?JSON.stringify(p):'')});
const projection=projectClimate(grid,climate,[]);
const pack=generateSphericalPack(grid,{detail,oceanMask:ocean}),bedrock=samplePackBedrock(pack,deriveBedrock(grid,planet.tectonics)),baseDrainage=prepareBaseDrainage(pack),soil=derivePackSoil(pack,bedrock,climate,baseDrainage.routing,grid);
let preparedWater,preparedRouting;
const base=generateNaturalGeography(pack,climate,seed,'zh-TW',{baseDrainage,soil,bedrock,onPreparedWater:v=>preparedWater=v,onPreparedRouting:v=>preparedRouting=v});
const hydro=deriveHydrology(pack,climate,base,{baseDrainage,soil,bedrock,preparedWater,preparedRouting});
const vegetation=derivePackVegetation(pack,hydro,soil),eco=derivePackEcosystems(pack,hydro,vegetation,soil);
const prefix=out+'/'+seed+'-pack'+detail;
// Full-grid, full-precision diagnostics in existing temporary preview artifacts.
// Column-major Float64 LE; the manifest records ordering, units and cell count.
const monthlyDiagnostics=climate.months.map((v,m)=>{
 const columns={...v.columnDiagnostics,...v.landWaterDiagnostics,water:v.water,upper:v.upper,cloudLower:v.cloudLower,cloudUpper:v.cloudUpper,precipitation:v.precipitation,pet:v.pet,unlimitedPet:v.unlimitedPet,landEvaporation:v.landEvaporation,oceanEvaporation:v.oceanEvaporation,landAet:v.landWater.aet,runoff:v.landWater.runoff,condensation:v.condensation,cloudReevaporation:v.cloudReevaporation,rainReevaporation:v.rainReevaporation,stability:v.stability,effectiveLowerRh:v.effectiveLowerRh,effectiveUpperRh:v.effectiveUpperRh};
 const names=Object.keys(columns),cells=grid.points.length,data=Buffer.allocUnsafe(names.length*cells*8);
 for(let k=0;k<names.length;k++)for(let i=0;i<cells;i++)data.writeDoubleLE(columns[names[k]][i],(k*cells+i)*8);
 const file='m'+(m+1)+'-grid-diagnostics.f64.gz';fs.writeFileSync(prefix+'-'+file,gzipSync(data));
 return {month:m+1,file,columns:names,cells,diagnostics:v.diagnostics,format:'column-major float64 little endian, gzip',units:{water:'mm',precipitation:'mm/month',pet:'mm/month',cellResidual:'mm/day',cellWaterResidual:'mm/day',massCellResidual:'kg/m²/day',netUp:'kg/m²/day',netDown:'kg/m²/day',verticalMps:'m/s',deltaL:'K',deltaU:'K',stability:'K',evaporationMismatch:'mm/month',waterBalanceResidual:'mm/month',surfaceEnergy:'mm/day equivalent latent heat'}};
});
fs.writeFileSync(prefix+'-coupling-diagnostics.json',JSON.stringify({parameters:climate.parameters,monthlyDiagnostics,waterTransferDiagnostics:hydro.waterTransferDiagnostics},null,2));

const xy=p=>{const [lon,lat]=toLonLat(p);return [(lon+180)*3,(90-lat)*3];};
const svg=(name,points,color,radius)=>{const body=points.map((p,i)=>{const [x,y]=xy(p);return '<circle cx="'+x.toFixed(2)+'" cy="'+y.toFixed(2)+'" r="'+radius+'" fill="'+color(i)+'"/>';}).join('');fs.writeFileSync(prefix+'-'+name+'.svg','<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="540" viewBox="0 0 1080 540"><rect width="1080" height="540" fill="#8ab8d0"/>'+body+'</svg>');};
const main=['#8ab8d0','#398b55','#d5ac63','#85bcb0','#7987be','#b9c5ce'],sub=['#8ab8d0','#146a3e','#43934d','#9fbc59','#dca64e','#e1c985','#a6c77b','#72b7a5','#428d80','#ae83b0','#8285c1','#5386b8','#aebdb4','#e0e7eb'];
const ramp=(v,lo,hi,a,b)=>{const t=Math.max(0,Math.min(1,(v-lo)/(hi-lo)));return 'rgb('+a.map((x,i)=>Math.round(x+(b[i]-x)*t)).join(',')+')';};
svg('rain',grid.points,i=>ramp(climate.months.reduce((s,m)=>s+m.precipitation[i],0),0,3000,[250,252,255],[0,45,100]),4);
svg('temperature',grid.points,i=>{const t=climate.months.reduce((s,m)=>s+m.temperature[i],0)/12;return t<0?ramp(t,-40,0,[45,65,150],[230,230,230]):ramp(t,0,40,[230,230,230],[170,25,20]);},4);
svg('climate-major',grid.points,i=>main[projection.climateMajor[i]],4);
svg('eco-major',pack.points,i=>eco.catalog[eco.surface[i]][3],3);
const areaStats=(areas,mask,ids)=>{const totals={};let total=0;for(let i=0;i<areas.length;i++)if(!mask[i]){total+=areas[i];totals[ids[i]]=(totals[ids[i]]??0)+areas[i];}return Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,100*v/total]));};
const mean=(fn)=>grid.areas.reduce((s,a,i)=>s+a*fn(i),0)/grid.areas.reduce((s,a)=>s+a,0);
fs.writeFileSync(prefix+'-diagnostics.json',JSON.stringify({annualRainMm:mean(i=>climate.months.reduce((s,m)=>s+m.precipitation[i],0)),annualTemperatureC:mean(i=>climate.months.reduce((s,m)=>s+m.temperature[i],0)/12),climateLandPercent:areaStats(grid.areas,ocean,projection.climateMajor),ecosystemLandPercent:areaStats(pack.areas,pack.oceanMask,eco.ecosystemMajor),ecosystemPureLandPercent:areaStats(pack.areas,pack.oceanMask.map((x,i)=>x||hydro.lakeWet[i]),eco.ecosystemMajor),ecosystemDetailLandPercent:areaStats(pack.areas,pack.oceanMask.map((x,i)=>x||hydro.lakeWet[i]),eco.ecosystemDetail)},null,2));
const summaries={};for(let i=0;i<pack.points.length;i++){if(pack.oceanMask[i]||hydro.lakeWet[i])continue;const id=eco.ecosystemDetail[i],a=pack.areas[i],q=summaries[id]??={area:0};q.area+=a;const w=hydro.water[i],pet=w.pet.reduce((s,x)=>s+x,0),rain=hydro.monthly.reduce((s,m)=>s+m.precipitation[i],0);for(const [k,v] of Object.entries({aridity:pet>0?rain/pet:0,driestMonth:Math.min(...hydro.monthly.map(m=>m.precipitation[i])),...Object.fromEntries(Array.from({length:12},(_,m)=>[ ['rain','pet','aet','rootLiquid','deepLiquid'].map(k=>[k+'Month'+(m+1),k==='rain'?hydro.monthly[m].precipitation[i]:w[k]?.[m]??0])]).flat(2)),soilDepth:soil.soilDepth[i],bedrockExposure:soil.bedrockExposure[i],tree:vegetation.treeCover[i],shrub:vegetation.shrubCover[i],grass:vegetation.grassCover[i],low:vegetation.lowVegetationCover[i],bare:vegetation.bareCover[i]}))q[k]=(q[k]??0)+a*v;}for(const q of Object.values(summaries))for(const k of Object.keys(q))if(k!=='area')q[k]/=q.area;fs.writeFileSync(prefix+'-ecosystem-evidence.json',JSON.stringify(summaries,null,2));
const fields=['pet','aet','runoff','rootLiquid','deepLiquid','rootFrozen','deepFrozen','groundwater','snow','permanentIce','infiltration','recharge','baseflow','deepDrainage','snowmelt'];
const water=Object.fromEntries(fields.map(k=>[k,Array.from({length:12},(_,m)=>Float32Array.from(hydro.water,w=>w[k]?.[m]??0))]));
const natural={...projectNaturalGeography(pack,base,hydro,eco),physical:{bedrock,soil,water,riverFlow:hydro.flows.map(a=>Float32Array.from(a))}};
const result=compact({climate:projection,natural,tectonics:planet.tectonics,water:compactWater(climate)});
try{const encoded=await encodeEnvironment('preview',result);fs.writeFileSync(prefix+'-capacity.json',JSON.stringify({seed,detail,cells:pack.points.length,bytes:encoded.blob.size},null,2));}catch(e){fs.writeFileSync(prefix+'-capacity.json',JSON.stringify({seed,detail,cells:pack.points.length,error:String(e)},null,2));throw e;}

const diverge=(v,lim)=>v<0?ramp(v,-lim,0,[45,65,150],[240,240,240]):ramp(v,0,lim,[240,240,240],[170,25,20]);
const masked=(i,fn)=>ocean[i]?'#8ab8d0':fn(i);
svg('elevation',grid.points,i=>diverge(grid.heights[i]*100,6000),4);
for(const m of [0,6]){
 const a=monthlyAtmosphere(grid,climate.context,climate.months[m].sst,m,null,{parameterized:true}),v=climate.months[m],tag='m'+(m+1)+'-';
 const field=(name,values,lo,hi)=>svg(tag+name,grid.points,i=>ramp(values[i],lo,hi,[250,252,255],[0,45,100]),4);
 const signed=(name,values,lim)=>svg(tag+name,grid.points,i=>diverge(values[i],lim),4);
 field('insolation',climate.context.latitude.map(lat=>dailyInsolation(lat,m)),0,500);
 signed('air-temperature',v.temperature,40);
 svg(tag+'sst',grid.points,i=>ocean[i]?diverge(v.sst[i],40):'#aaa69c',4);
 signed('pressure-anomaly',a.pressureAnomaly,15);
 signed('divergence-per-day',a.divergence.map(x=>x*86400),2);
 signed('terrain-uplift',a.orographicVerticalVelocity,.1);
 field('water-column',v.water,0,60);field('relative-humidity',v.relativeHumidity,0,1);
 field('rain',v.precipitation,0,450);field('pet',v.pet,0,200);field('aet',v.landWater.aet,0,200);field('soil-water',v.landWater.soil,0,150);
 const vectors=(name,vec,mask,scale)=>{let body='';for(let i=0;i<grid.points.length;i+=37){if(!mask(i))continue;const [x,y]=xy(grid.points[i]),b=climate.context.bases[i],w=vec[i],u=w.reduce((s,z,k)=>s+z*b.east[k],0),n=w.reduce((s,z,k)=>s+z*b.north[k],0);const speed=Math.hypot(u,n);if(speed<1e-6)continue;const len=Math.min(13,speed*scale),dx=u/speed*len,dy=-n/speed*len;body+='<path d="M'+x+' '+y+'l'+dx+' '+dy+'" stroke="#17456a" stroke-width="1" marker-end="url(#a)"/>';}fs.writeFileSync(prefix+'-'+tag+name+'.svg','<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="540"><defs><marker id="a" markerWidth="4" markerHeight="4" refX="3" refY="2" orient="auto"><path d="M0 0L4 2L0 4Z" fill="#17456a"/></marker></defs><rect width="1080" height="540" fill="#fafafa"/>'+body+'</svg>');};
 vectors('wind',a.winds,()=>true,2);vectors('ocean-current',climate.ocean.vectors,i=>ocean[i],35);
 fs.writeFileSync(prefix+'-'+tag+'physical.json',JSON.stringify({diagnostics:v.diagnostics,temperatureMatchMax: v.temperature.reduce((s,x,i)=>Math.max(s,Math.abs(x-a.temperature[i])),0)},null,2));
}
