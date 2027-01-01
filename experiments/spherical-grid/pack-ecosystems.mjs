import {regionalNeighborhood,regionalCandidate} from './ecosystem-regional.mjs';
import {localWaterSupport} from './ecosystem-local.mjs';
import {km} from './geologic-fields.mjs';
import {categoricalRegions} from '../../src/features/worldMap/core/categoricalRegions.mjs';
import {ECOSYSTEMS,HABITATS,classifyPotentialHabitat,terrainWaterCapacity,evaluatePotentialEcosystems} from './ecosystem-water.mjs';

// Extend each realm's existing classifications into the opposite realm solely
// for clipping onto the detailed shared shoreline. No ecology is reassigned.
export function extendRealm(pack,values,isSource){
 const result=values.slice(),seen=new Uint8Array(values.length),queue=[];
 for(let i=0;i<values.length;i++)if(isSource(i)){seen[i]=1;queue.push(i);}
 for(let k=0;k<queue.length;k++)for(const j of pack.neighbors[queue[k]])if(!seen[j]){seen[j]=1;result[j]=result[queue[k]];queue.push(j);}
 return result;
}
export function derivePackEcosystems(pack,hydrology){
 const ocean=i=>pack.oceanMask?!!pack.oceanMask[i]:pack.heights[i]<0;
 const n=pack.points.length,surface=new Uint8Array(n),seabed=new Uint8Array(n),evidence=new Uint8Array(n),habitat=new Uint8Array(n),river=new Map();
 for(const r of hydrology.rivers)for(const i of r.path.slice(0,-1))river.set(i,r);
 const biomeIds=new Map(ECOSYSTEMS.map((c,i)=>[c[0],i])),habitatIds=new Map(HABITATS.map((c,i)=>[c[0],i]));
 const profiles=new Array(n),inputs=new Array(n);
 const land=i=>!ocean(i);
 for(let i=0;i<n;i++){
  const t=hydrology.monthly.map(m=>m.temperature[i]),p=hydrology.monthly.map(m=>m.precipitation[i]),water=hydrology.water[i];
  const terrain=terrainWaterCapacity(pack,i);
  const localRadius=Math.max(20,...pack.neighbors[i].filter(land).map(j=>km(pack.points[i],pack.points[j])));
  const sourceCells=ocean(i)?[]:[...new Set([i,...regionalNeighborhood(pack,i,localRadius,land).keys(),...pack.neighbors[i].filter(land)])];
  const sources=sourceCells.filter(j=>!ocean(j)&&(river.has(j)||hydrology.lakeWet[j])).map(j=>({
   distanceKm:Math.max(0,km(pack.points[i],pack.points[j])-Math.sqrt(pack.catchmentAreas[j]/Math.PI)),heightAboveM:pack.heights[i]-pack.heights[j],
   lake:Boolean(hydrology.lakeWet[j]),monthlyDischarge:river.get(j)?.monthlyDischargeM3s
  }));
  const local=localWaterSupport({terrain,water,sources});
  const wetland=!ocean(i)&&local.wetland;
  const lake=Boolean(hydrology.lakeWet[i]);
  const options={ocean:ocean(i),depth:-pack.heights[i],elevation:pack.heights[i],lake,wetland,riparian:local.riparian,relativeHeightM:terrain.relativeHeightM};
  inputs[i]={t,p,water,options};
  if(!options.ocean&&!lake&&!wetland&&Math.max(...t)>=10){
   const profile=evaluatePotentialEcosystems(t,p,water,options);
   if(profile.environment.degreeDays5>=150)profiles[i]=profile;
  }
 }
 let regionalChanges=0;
 for(let i=0;i<n;i++){
  const {t,p,water,options}=inputs[i],lake=options.lake;
  const regional=regionalCandidate(pack,i,profiles,land);
  if(regional&&regional!==profiles[i]?.best)regionalChanges++;
  const code=classifyPotentialHabitat(t,p,water,{...options,regionalBiome:regional,scoredProfile:profiles[i]});
  if(!habitatIds.has(code))throw Error('Unknown habitat: '+code);
  habitat[i]=habitatIds.get(code);surface[i]=biomeIds.get(HABITATS[habitat[i]][4]);seabed[i]=ocean(i)&&pack.heights[i]< -200?biomeIds.get('M3'):surface[i];
  if(lake){const l=hydrology.lakes[hydrology.lakeAt[i]];if(l?.months?.length&&l.months.every(m=>m.dry))evidence[i]|=1;}
  if(!ocean(i)&&!lake)evidence[i]|=2;
 }
 const diagnostics={...habitatDiagnostics(pack,habitat),regionalChanges};
 const landSurface=extendRealm(pack,habitat,i=>!ocean(i)),seaSurface=extendRealm(pack,habitat,i=>ocean(i));
 const seaFloor=Uint8Array.from(seaSurface,h=>HABITATS[h][4]==='M2'?habitatIds.get('deep-floor'):h);
 const colors=HABITATS.map(h=>h[3]),landRegions=categoricalRegions(pack,landSurface,colors),seaRegions=categoricalRegions(pack,seaSurface,colors),floorRegions=categoricalRegions(pack,seaFloor,colors);
 return {diagnostics,landRegions,seaRegions,floorRegions,version:3,level:2,riverHabitats:hydrology.rivers.map(r=>({id:r.id,biome:'F1'})),scheme:'IUCN GET potential functional biomes',surface,seabed,evidence,catalog:ECOSYSTEMS,habitat,habitatCatalog:HABITATS,landSurface,seaSurface,seaFloor,subterraneanInferred:false};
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
