import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import path from 'node:path';
const load=(root,name)=>import(pathToFileURL(path.resolve(root,'experiments/spherical-grid',name+'.mjs')).href);
const old=process.argv[2], current=process.argv[3];
const {createNaturalPlanet}=await load(current,'natural-planet');
const {generateSphericalPack,createPackedCoast,toLonLat}=await load(current,'spherical-pack');
const {generateParameterizedClimate,classifyMonthlyClimate}=await load(current,'monthly-climate');
const {generateNaturalGeography,deriveHydrology,prepareBaseDrainage}=await load(current,'pack-hydrology');
const {KOPPEN_COLORS}=await load(current,'climate-display');
const settings={seed:20270101,landPercent:45,continentCores:8,gridCells:36002};
const planet=createNaturalPlanet(settings);
const grid=planet.grid,ocean=Uint8Array.from(grid.heights,h=>h<0?1:0);
const climate=generateParameterizedClimate(grid,{oceanMask:ocean});
const pack=generateSphericalPack(grid,{detail:1,oceanMask:ocean,coastSurface:createPackedCoast(grid,ocean,planet.oceanSeed)});
const baseDrainage=prepareBaseDrainage(pack);
const base=generateNaturalGeography(pack,climate,settings.seed,'zh-TW',{baseDrainage});
const hydro=deriveHydrology(pack,climate,base,{baseDrainage,repairProjection:true});
const a=await load(old,'pack-ecosystems'),b=await load(current,'pack-ecosystems');
const ea=a.derivePackEcosystems(pack,hydro),eb=b.derivePackEcosystems(pack,hydro);
const ca=(await load(old,'monthly-climate')).classifyMonthlyClimate(climate.months,ocean),cb=classifyMonthlyClimate(climate.months,ocean,grid);
const points=pack.points.map(toLonLat),gridPoints=grid.points.map(toLonLat);
const colors=e=>Array.from(e.habitat,h=>e.habitatCatalog[h][3]);
const ids=e=>Array.from(e.habitat,h=>e.habitatCatalog[h][0]);
fs.mkdirSync('comparison-output',{recursive:true});
fs.writeFileSync('comparison-output/data.json',JSON.stringify({settings,points,gridPoints,oldEco:colors(ea),newEco:colors(eb),oldIds:ids(ea),newIds:ids(eb),oldClimate:Array.from(ca),newClimate:Array.from(cb),climateColors:KOPPEN_COLORS,oldDiagnostics:ea.diagnostics,newDiagnostics:eb.diagnostics}));
console.log('Native comparison complete',points.length);

const {terrainWaterCapacity}=await load(current,'ecosystem-water');
const {localWaterSupport}=await load(current,'ecosystem-local');
const {regionalNeighborhood}=await load(current,'ecosystem-regional');
const {km}=await load(current,'geologic-fields');
const sum=a=>Array.from(a??[]).reduce((s,x)=>s+x,0);
const river=new Map();for(const r of hydro.rivers)for(const i of r.path.slice(0,-1))river.set(i,r);
const rows=[];const land=i=>!pack.oceanMask[i];
for(let i=0;i<pack.points.length;i++){if(!land(i))continue;
 const w=hydro.water[i],t=terrainWaterCapacity(pack,i),p=sum(hydro.monthly.map(m=>m.precipitation[i])),pet=sum(w.pet),aet=sum(w.aet);
 const near20=[...regionalNeighborhood(pack,i,20,land).keys()],near150=[...regionalNeighborhood(pack,i,150,land).keys()];
 const sources=near20.filter(j=>river.has(j)||hydro.lakeWet[j]).map(j=>({distanceKm:km(pack.points[i],pack.points[j]),heightAboveM:pack.heights[i]-pack.heights[j],lake:!!hydro.lakeWet[j],monthlyDischarge:river.get(j)?.monthlyDischargeM3s}));
 const local=localWaterSupport({terrain:t,water:w,sources});
 rows.push({i,area:pack.catchmentAreas[i],p,pet,aet,ai:pet>0?p/pet:null,soil:sum(w.soil)/12/w.capacityMm,groundwater:sum(w.groundwater)/12,old:ea.habitatCatalog[ea.habitat[i]][0],new:eb.habitatCatalog[eb.habitat[i]][0],near20:near20.length-1,near150:near150.length-1,sources:sources.length,slope:t.slope,effectiveSlope:t.effectiveSlope,relative:t.relativeHeightM,effectiveRelative:t.effectiveRelativeHeight,...local,budget:w.seasonalDiagnostics?.maxBudgetErrorMm,neighbors:pack.neighbors[i]});
}
fs.writeFileSync('comparison-output/audit.json',JSON.stringify({rows,monthlyDiagnostics:climate.months.map(m=>m.diagnostics),old:ea.diagnostics,new:eb.diagnostics}));

const {rising,falling}=await load(current,'ecosystem-suitability');
const {evaluatePotentialEcosystems,classifyPotentialHabitat}=await load(current,'ecosystem-water');
const {regionalCandidate}=await load(current,'ecosystem-regional');
const profiles=new Array(pack.points.length), opts=new Map(),variants={};
for(const row of rows){
 const i=row.i,w=hydro.water[i],t=terrainWaterCapacity(pack,i),temps=hydro.monthly.map(m=>m.temperature[i]),prec=hydro.monthly.map(m=>m.precipitation[i]);
 const near=[i,...pack.neighbors[i]].filter(land);
 const sources=near.filter(j=>river.has(j)||hydro.lakeWet[j]).map(j=>({distanceKm:km(pack.points[i],pack.points[j]),heightAboveM:pack.heights[i]-pack.heights[j],lake:!!hydro.lakeWet[j],monthlyDischarge:river.get(j)?.monthlyDischargeM3s}));
 const low=falling(t.effectiveSlope??t.slope,.002,.012)*falling(t.effectiveRelativeHeight??t.relativeHeightM,0,20);
 const sat=rising(row.wetMonths,4,9)*rising(row.meanSaturation,.55,.85),sf=rising(row.meanSaturation,.45,.8);
 const nearSupport=Math.max(0,...sources.map(s=>(s.lake?1:(s.monthlyDischarge??[]).filter(q=>q>=1).length/12)*falling(Math.max(0,s.heightAboveM),2,20)));
 const localOnly=low*Math.max(sat,row.riparian*sf/Math.max(low,1e-12));
 const nearOnly=low*Math.max(sat,nearSupport*low*sf);
 const both=low*Math.max(sat,nearSupport*sf);
 const base={elevation:pack.heights[i],lake:!!hydro.lakeWet[i],wetland:row.wetland,riparian:row.riparian,relativeHeightM:t.relativeHeightM};
 const counts={baseline:row.wetlandScore,removeDouble:localOnly,neighborSupport:nearOnly,both};
 for(const [k,v] of Object.entries(counts)){const c=variants[k]??(variants[k]={count:0,area:0});if(v>=.65&&!base.lake){c.count++;c.area+=row.area;}}
 const profile=evaluatePotentialEcosystems(temps,prec,w,base);if(!base.lake&&!base.wetland&&Math.max(...temps)>=10&&profile.environment.degreeDays5>=150)profiles[i]=profile;
 opts.set(i,{temps,prec,w,base,profile});
}
const regional={};for(const radius of [150,300,600]){let eligible=0,changed=0;for(const row of rows){const i=row.i,p=profiles[i];if(!p?.transition)continue;const neighbors=[...regionalNeighborhood(pack,i,radius,land)].filter(([j])=>j!==i&&profiles[j]);if(neighbors.length)eligible++;if(radius===150&&regionalCandidate(pack,i,profiles,land)!==p.best)changed++;}regional[radius]={eligible,changed:radius===150?changed:null};}
fs.writeFileSync('comparison-output/controls.json',JSON.stringify({wetland:variants,regional}));

const {prepareParameterizedThermalClimate,transportMoisture,parameterizedMoisture}=await load(current,'monthly-climate');
const {potentialEvapotranspiration,thornthwaitePET,monthlyWaterBalance}=await load(current,'ecosystem-water');
const thermal=prepareParameterizedThermalClimate(grid,ocean);
const coupled=[],fine=[];let state=null;
for(let m=0;m<12;m++){
 const a=thermal.airMonths[m],sst=thermal.seaMonths[m];
 const c=transportMoisture(grid,thermal.context,a.temperature,sst,a.winds,m,{initial:state});state=c.state;
 coupled.push(c);fine.push(parameterizedMoisture(grid,thermal.context,a.temperature,sst,a.winds,m,240));
 console.log('water control month',m+1);
}
const waterControls=[];
for(let i=0;i<grid.points.length;i++){if(ocean[i])continue;
 const t=climate.months.map(m=>m.temperature[i]),p=climate.months.map(m=>m.precipitation[i]),latitude=Math.asin(grid.points[i][2])*180/Math.PI;
 const pet=potentialEvapotranspiration(t,latitude,{relativeHumidity:climate.months.map(m=>m.relativeHumidity[i]),windMps:climate.months.map(m=>m.windMps[i]),elevationM:Math.max(0,grid.heights[i]*100)});
 const alternative=thornthwaitePET(t,latitude),radiation=potentialEvapotranspiration(t,latitude);
 const baseWater=monthlyWaterBalance(t,p,latitude,{relativeHumidity:climate.months.map(m=>m.relativeHumidity[i]),windMps:climate.months.map(m=>m.windMps[i]),elevationM:Math.max(0,grid.heights[i]*100)});
 const options={elevation:Math.max(0,grid.heights[i]*100)};
 const baselineHabitat=classifyPotentialHabitat(t,p,baseWater,options);
 const alternativeWater=monthlyWaterBalance(t,p,latitude);
 const coupledP=coupled.map(m=>m.precipitation[i]),coupledWater=monthlyWaterBalance(t,coupledP,latitude,{relativeHumidity:coupled.map(m=>m.relativeHumidity[i]),windMps:coupled.map(m=>m.windMps[i]),elevationM:options.elevation});
 waterControls.push({i,area:grid.areas[i],baseP:sum(p),fineP:sum(fine.map(m=>m.precipitation[i])),coupledP:sum(coupledP),pet:sum(pet),thornthwaite:sum(alternative),radiation:sum(radiation),coupledPET:sum(coupled.map(m=>m.landWater.pet[i])),coupledAET:sum(coupled.map(m=>m.landWater.aet[i])),baselineHabitat,radiationHabitat:classifyPotentialHabitat(t,p,alternativeWater,options),coupledHabitat:classifyPotentialHabitat(t,coupledP,coupledWater,options)});
}
fs.writeFileSync('comparison-output/water-controls.json',JSON.stringify({rows:waterControls,coupledDiagnostics:coupled.map(m=>m.diagnostics),fineDiagnostics:fine.map(m=>m.diagnostics)}));

function spatialAudit(values,areas,neighbors,allowed){
 let total=0,mean=0;for(let i=0;i<values.length;i++)if(allowed(i)&&Number.isFinite(values[i])){total+=areas[i];mean+=areas[i]*values[i];}mean/=total;
 let variance=0,cross=0,weights=0,edgeDiff=0,edgeCount=0;
 for(let i=0;i<values.length;i++)if(allowed(i)&&Number.isFinite(values[i])){
 const a=values[i]-mean;variance+=areas[i]*a*a;
 for(const j of neighbors[i])if(allowed(j)&&Number.isFinite(values[j])){const w=Math.sqrt(areas[i]*areas[j]);cross+=w*a*(values[j]-mean);weights+=w;edgeDiff+=Math.abs(values[i]-values[j]);edgeCount++;}
 }
 return {mean,moran:variance&&weights?total*cross/(weights*variance):null,meanNeighborDifference:edgeCount?edgeDiff/edgeCount:null};
}
function components(values,areas,neighbors,allowed){
 const seen=new Uint8Array(values.length),out={};let boundary=0,edges=0;
 for(let i=0;i<values.length;i++)if(allowed(i)){
 for(const j of neighbors[i])if(j>i&&allowed(j)){edges++;if(values[i]!==values[j])boundary++;}
 if(seen[i])continue;const q=[i];seen[i]=1;let area=0;
 for(let k=0;k<q.length;k++){const j=q[k];area+=areas[j];for(const v of neighbors[j])if(!seen[v]&&allowed(v)&&values[v]===values[i]){seen[v]=1;q.push(v);}}
 const c=out[values[i]]??(out[values[i]]={components:0,area:0,largest:0,isolatedArea:0});c.components++;c.area+=area;c.largest=Math.max(c.largest,area);if(q.length===1)c.isolatedArea+=area;
 }return {classes:out,boundaryEdgeFraction:edges?boundary/edges:null};
}
const gridLand=i=>!ocean[i],gridFields={};for(const key of ['baseP','fineP','coupledP','pet','radiation','thornthwaite']){
 const v=new Float64Array(grid.points.length).fill(NaN);for(const row of waterControls)v[row.i]=Math.log1p(Math.max(0,row[key]));gridFields[key]=spatialAudit(v,grid.areas,grid.neighbors,gridLand);
}
const packFields={};for(const key of ['p','pet','aet','ai','soil','wetlandScore']){const v=new Float64Array(pack.points.length).fill(NaN);for(const row of rows)if(row[key]!=null)v[row.i]=Math.log1p(Math.max(0,row[key]));packFields[key]=spatialAudit(v,pack.catchmentAreas,pack.neighbors,land);}
fs.writeFileSync('comparison-output/spatial-controls.json',JSON.stringify({gridFields,packFields,old:components(ea.habitat,pack.catchmentAreas,pack.neighbors,land),new:components(eb.habitat,pack.catchmentAreas,pack.neighbors,land),note:'area-weighted graph autocorrelation on log1p fields; boundary edge fraction is not physical boundary length'}));

const rainExperiments={};
for(const [name,options] of Object.entries({baseline:{},threshold45:{humidityThreshold:.45},threshold25:{humidityThreshold:.25},carryover:{carry:true},noRecycling:{recycling:0},reverseWind:{transportMode:'reverse'},diffusionOnly:{transportMode:'diffusion'},uniformCondensation:{condensationMode:'uniform'}})){
 let initialWater=null;const annual=new Float64Array(grid.points.length),diagnostics=[];
 for(let m=0;m<12;m++){const a=thermal.airMonths[m],res=parameterizedMoisture(grid,thermal.context,a.temperature,thermal.seaMonths[m],a.winds,m,80,{...options,initialWater:options.carry?initialWater:null});initialWater=res.finalWater;for(let i=0;i<annual.length;i++)annual[i]+=res.precipitation[i];diagnostics.push(res.diagnostics);}
 rainExperiments[name]={annual:Array.from(annual),diagnostics,spatial:spatialAudit(annual.map(x=>Math.log1p(x)),grid.areas,grid.neighbors,gridLand)};
 console.log('rain control',name);
}
fs.writeFileSync('comparison-output/rain-controls.json',JSON.stringify(rainExperiments));

const regionalControls={};
for(const radius of [150,300,600])for(const tolerance of [1,2])for(const bonus of [.08,.16]){
 let eligible=0,changed=0,area=0,accepted=0;
 for(const row of rows){const i=row.i,p=profiles[i];if(!p?.transition)continue;const e=p.environment,totals=new Map(),weights=new Map();let count=0;
 for(const [j,d] of regionalNeighborhood(pack,i,radius,land)){if(j===i||!profiles[j])continue;const v=profiles[j].environment;
 if(Math.abs(pack.heights[i]-pack.heights[j])>150*tolerance||Math.abs(e.mean-v.mean)>2*tolerance||Math.abs(e.cold-v.cold)>3*tolerance||Math.abs(e.growingSatisfaction-v.growingSatisfaction)>.12*tolerance||Math.abs(e.longestDrySeason-v.longestDrySeason)>tolerance||Math.abs((e.aridity??1)-(v.aridity??1))>.15*tolerance||Math.abs(e.riparian-v.riparian)>.2*tolerance)continue;
 const w=pack.catchmentAreas[j]*Math.exp(-d/(radius/2));if(!Number.isFinite(w)||w<=0)continue;count++;
 for(const c of profiles[j].candidates){totals.set(c.code,(totals.get(c.code)??0)+w*c.score);weights.set(c.code,(weights.get(c.code)??0)+w);}
 }
 if(count)eligible++;accepted+=count;
 const ranked=p.candidates.filter(c=>c.score>0&&p.candidates[0].score-c.score<=.12).map(c=>({code:c.code,score:c.score+bonus*(weights.has(c.code)?totals.get(c.code)/weights.get(c.code):0)})).sort((a,b)=>b.score-a.score||a.code.localeCompare(b.code));
 if((ranked[0]?.code??p.best)!==p.best){changed++;area+=row.area;}
 }
 regionalControls[`${radius}/${tolerance}/${bonus}`]={eligible,accepted,changed,area};
}
fs.writeFileSync('comparison-output/regional-controls.json',JSON.stringify(regionalControls));

const vm=await import('node:vm');
const upstream=vm.createContext({});upstream.self=upstream;
for(const name of ['noise','planet','climate']){
 const response=await fetch('https://raw.githubusercontent.com/yuuranku/planet-simulation/d09634e7306c5859d0aafa4afe3a090b641e31bc/site/core/'+name+'.js');
 if(!response.ok)throw Error('Planet source '+name+' '+response.status);
 vm.runInContext(await response.text(),upstream,{filename:name+'.js'});
}
const W=272,H=136,C=upstream.Planet.grid(W,H),elev=new Float32Array(W*H),nearest=new Int32Array(W*H);
for(let y=0;y<H;y++)for(let x=0;x<W;x++){
 const lat=(90-(y+.5)*180/H)*Math.PI/180,lon=((x+.5)*360/W-180)*Math.PI/180;
 const a=Math.cos(lat)*Math.cos(lon),b=Math.cos(lat)*Math.sin(lon),c=Math.sin(lat);let best=-Infinity,j=0;
 for(let k=0;k<grid.points.length;k++){const v=grid.points[k],d=a*v[0]+b*v[1]+c*v[2];if(d>best){best=d;j=k;}}
 const i=y*W+x;nearest[i]=j;elev[i]=grid.heights[j]*100;
}
const P={W,H,cW:W,cH:H,C,elev,downsample:upstream.Planet.downsample,upsample:upstream.Planet.upsample};
const cfg={radius:6371,tilt:23.44,flux:1361,moons:'none',day:24,retro:false,seed:settings.seed,tempBias:0,moisture:1};
const K=upstream.Climate.simulate(P,cfg,()=>{}),D=upstream.Climate.derive(P,K,cfg,()=>{});
fs.writeFileSync('comparison-output/planet-common.json',JSON.stringify({W,H,cfg,elev:Array.from(elev),nearest:Array.from(nearest),planetP:Array.from(D.Pann),planetT:Array.from(D.Tann),planetBiome:Array.from(D.biome),planetKoppen:Array.from(D.koppen),planetVeg:Array.from(D.veg),fictioP:Array.from(nearest,j=>sum(climate.months.map(m=>m.precipitation[j]))),fictioT:Array.from(nearest,j=>sum(climate.months.map(m=>m.temperature[j]))/12),fictioKoppen:Array.from(nearest,j=>cb[j])}));
