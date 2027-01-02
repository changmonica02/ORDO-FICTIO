import {ECOSYSTEM_CATALOG} from './classificationCatalog.mjs';
import {classifyTerrestrialDetail,ecosystemMajorForDetail} from './terrestrialClassification.mjs';
import {createEnvironmentField} from '../contracts/environmentFields.mjs';
import {vegetationAt} from '../vegetation/packVegetation.mjs';
import {regionalNeighborhood,regionalCandidate} from './ecosystem-regional.mjs';
import {localWaterSupport} from './ecosystem-local.mjs';
import {km} from '../../core/grid/sphericalField.mjs';
import {categoricalRegions} from '../../core/categoricalRegions.mjs';
import {ECOSYSTEMS,HABITATS} from './ecosystemCatalog.mjs';
import {classifyPotentialHabitat,evaluatePotentialEcosystems} from './ecosystemClassification.mjs';
import {terrainWaterCapacity} from '../hydrology/terrainWaterCapacity.mjs';

// Extend each realm's existing classifications into the opposite realm solely
// for clipping onto the detailed shared shoreline. No ecology is reassigned.
export function extendRealm(pack,values,isSource){
 const result=values.slice(),seen=new Uint8Array(values.length),queue=[];
 for(let i=0;i<values.length;i++)if(isSource(i)){seen[i]=1;queue.push(i);}
 for(let k=0;k<queue.length;k++)for(const j of pack.neighbors[queue[k]])if(!seen[j]){seen[j]=1;result[j]=result[queue[k]];queue.push(j);}
 return result;
}
export function derivePackEcosystems(pack,hydrology,vegetation=null,soil=null){
 const ocean=i=>pack.oceanMask?!!pack.oceanMask[i]:pack.heights[i]<0;
 const n=pack.points.length,surface=new Uint8Array(n),seabed=new Uint8Array(n),evidence=new Uint8Array(n),habitat=new Uint8Array(n),river=new Map();
 for(const r of hydrology.rivers)for(const i of r.path.slice(0,-1))river.set(i,r);
 const modern=!!(vegetation&&soil);
 const palette=['#267448','#428b59','#68985e','#496e68','#93a56a','#aca477','#bec77d','#d5ba8c','#a49a91','#a6b9ad','#dce5e9','#589e8a'];
 const detailColors=['#17673c','#418a4e','#36794e','#619c61','#4d855b','#86a76b','#496e68','#a0b46c','#879b77','#b2a36b','#a49a78','#939c8c','#d0c36d','#c0b783','#a9c080','#9ebd99','#dfba83','#c6b6a2','#cbbd91','#8e8985','#b5a18c','#a6b9ad','#8da99e','#e6edef','#589e8a','#479c9d'];
 const catalog=modern?[...ECOSYSTEM_CATALOG.map(m=>[m.key,m.key,m.label,palette[m.id-1]]),...ECOSYSTEMS.filter(c=>['F1','F2','M1','M2','M3'].includes(c[0]))]:ECOSYSTEMS;
 const habitatCatalog=modern?[...ECOSYSTEM_CATALOG.flatMap(m=>m.details.map(d=>[d.key,d.key,d.label,detailColors[d.id-1],m.key])),...HABITATS.filter(c=>['F2','M1','M2','M3'].includes(c[4]))]:HABITATS;
 const biomeIds=new Map(catalog.map((c,i)=>[c[0],i])),habitatIds=new Map(habitatCatalog.map((c,i)=>[c[0],i]));
 const profiles=new Array(n),inputs=new Array(n);
 const ecosystemMajor=createEnvironmentField('classification','pack','ecosystemMajor',n),ecosystemDetail=createEnvironmentField('classification','pack','ecosystemDetail',n);
 const land=i=>!ocean(i);
 for(let i=0;i<n;i++){
  const t=hydrology.monthly.map(m=>m.temperature[i]),p=hydrology.monthly.map(m=>m.precipitation[i]),water=hydrology.water[i];
  const terrain=terrainWaterCapacity(pack,i);
  const localRadius=ocean(i)?0:Math.max(20,...pack.neighbors[i].filter(land).map(j=>km(pack.points[i],pack.points[j])));
  const sourceCells=ocean(i)?[]:[...new Set([i,...regionalNeighborhood(pack,i,localRadius,land).keys(),...pack.neighbors[i].filter(land)])];
  const sources=sourceCells.filter(j=>!ocean(j)&&(river.has(j)||hydrology.lakeWet[j])).map(j=>({
   distanceKm:Math.max(0,km(pack.points[i],pack.points[j])-Math.sqrt(pack.catchmentAreas[j]/Math.PI)),heightAboveM:pack.heights[i]-pack.heights[j],
   lake:Boolean(hydrology.lakeWet[j]),monthlyDischarge:river.get(j)?.monthlyDischargeM3s
  }));
  const local=ocean(i)?{wetland:false,riparian:0}:localWaterSupport({terrain,water,sources});
  const wetland=!ocean(i)&&local.wetland;
  const lake=Boolean(hydrology.lakeWet[i]);
  const options={vegetation:vegetation?vegetationAt(vegetation,i):undefined,ocean:ocean(i),depth:-pack.heights[i],elevation:pack.heights[i],lake,wetland,riparian:local.riparian,relativeHeightM:terrain.relativeHeightM};
  inputs[i]={t,p,water,options};
  if(vegetation&&soil&&!ocean(i)&&!lake){const coastal=pack.neighbors[i].some(ocean)&&terrain.relativeHeightM<20&&pack.heights[i]<30;
   const id=classifyTerrestrialDetail(t,p,water,options.vegetation,{...options,coastal,bedrockExposure:soil.bedrockExposure[i],soilDepth:soil.soilDepth[i]});ecosystemDetail[i]=id;ecosystemMajor[i]=ecosystemMajorForDetail(id);
  }
  if(!modern&&!options.ocean&&!lake&&!wetland&&Math.max(...t)>=10){
   const profile=evaluatePotentialEcosystems(t,p,water,options);
   if(profile.environment.degreeDays5>=150)profiles[i]=profile;
  }
 }
 let regionalChanges=0;
 for(let i=0;i<n;i++){
  const {t,p,water,options}=inputs[i],lake=options.lake;
  const regional=modern?null:regionalCandidate(pack,i,profiles,land);
  if(regional&&regional!==profiles[i]?.best)regionalChanges++;
  const code=modern&&ecosystemDetail[i]?habitatCatalog[ecosystemDetail[i]-1][0]:classifyPotentialHabitat(t,p,water,{...options,regionalBiome:regional,scoredProfile:profiles[i]});
  if(!habitatIds.has(code))throw Error('Unknown habitat: '+code);
  habitat[i]=habitatIds.get(code);surface[i]=biomeIds.get(habitatCatalog[habitat[i]][4]);seabed[i]=ocean(i)&&pack.heights[i]< -200?biomeIds.get('M3'):surface[i];
  if(lake){const l=hydrology.lakes[hydrology.lakeAt[i]];if(l?.months?.length&&l.months.every(m=>m.dry))evidence[i]|=1;}
  if(!ocean(i)&&!lake)evidence[i]|=2;
 }
 // One synchronous pass: only near-tied terrestrial candidates may change.
 // Never smooth across water, strong environmental gradients or hard exclusions.
 const original=modern?habitat:habitat.slice();
 let coherenceChanges=0,coherenceEligible=0,coherenceRejectedSupport=0;
 for(let i=0;!modern&&i<n;i++){
  const profile=profiles[i];if(!profile)continue;
  const current=HABITATS[original[i]][4],env=profile.environment;
  const votes=new Map(),counts=new Map();let total=0,eligibleArea=0,eligibleCount=0;
  for(const j of pack.neighbors[i]){
   const other=profiles[j];if(!other)continue;
   const e=other.environment;
   if(Math.abs(env.mean-e.mean)>3||Math.abs(env.growingSatisfaction-e.growingSatisfaction)>.15||Math.abs(pack.heights[i]-pack.heights[j])>400)continue;
   const w=pack.catchmentAreas[j]/Math.max(1,km(pack.points[i],pack.points[j]));
   eligibleArea+=pack.catchmentAreas[j];eligibleCount++;
   const code=HABITATS[original[j]][4];votes.set(code,(votes.get(code)??0)+w);counts.set(code,(counts.get(code)??0)+1);total+=w;
  }
  if(!total)continue;
  if(eligibleCount<3||eligibleArea<pack.catchmentAreas[i]){coherenceRejectedSupport++;continue;}
  coherenceEligible++;
  const ranked=[...votes].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  const [candidate,support]=ranked[0];
  if(candidate===current||(counts.get(candidate)??0)<3||support/total<.75||(votes.get(current)??0)>0)continue;
  const score=profile.candidates.find(c=>c.code===candidate)?.score??0;
  if(score<=0||profile.candidates[0].score-score>.08)continue;
  const {t,p,water,options}=inputs[i];
  const code=classifyPotentialHabitat(t,p,water,{...options,regionalBiome:candidate,scoredProfile:profile});
  const id=habitatIds.get(code);if(id===undefined||id===original[i])continue;
  habitat[i]=id;surface[i]=biomeIds.get(HABITATS[id][4]);seabed[i]=surface[i];coherenceChanges++;
 }
 const diagnostics={...habitatDiagnostics(pack,habitat),regionalChanges,coherenceChanges,coherenceEligible,coherenceRejectedSupport,isolatedBeforeCoherence:habitatDiagnostics(pack,original).isolated};
 const landSurface=extendRealm(pack,habitat,i=>!ocean(i)),seaSurface=extendRealm(pack,habitat,i=>ocean(i));
 const seaFloor=Uint8Array.from(seaSurface,h=>habitatCatalog[h][4]==='M2'?habitatIds.get('deep-floor'):h);
 const colors=habitatCatalog.map(h=>h[3]),landRegions=categoricalRegions(pack,landSurface,colors),seaRegions=categoricalRegions(pack,seaSurface,colors),floorRegions=categoricalRegions(pack,seaFloor,colors);
 return {ecosystemMajor,ecosystemDetail,vegetation,diagnostics,landRegions,seaRegions,floorRegions,version:3,level:2,riverHabitats:hydrology.rivers.map(r=>({id:r.id,biome:'F1'})),scheme:modern?'Potential natural ecosystems':'IUCN GET potential functional biomes',surface,seabed,evidence,catalog,habitat,habitatCatalog,landSurface,seaSurface,seaFloor,subterraneanInferred:false};
}

// Report isolated classifications without erasing genuine local habitats.
export function habitatDiagnostics(pack,habitat){
 const counts={},areasKm2={},isolated={};
 for(let i=0;i<habitat.length;i++){
  const id=habitat[i],area=pack.catchmentAreas[i];
  if(!Number.isFinite(area)||area<=0)throw Error('Invalid habitat area');
  counts[id]=(counts[id]??0)+1;areasKm2[id]=(areasKm2[id]??0)+area;
  if(pack.neighbors[i].length&&pack.neighbors[i].every(j=>habitat[j]!==id))isolated[id]=(isolated[id]??0)+1;
 }
 return {version:1,counts,areasKm2,isolated};
}
