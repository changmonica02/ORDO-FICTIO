import {categoricalRegions} from '../../src/features/worldMap/core/categoricalRegions.mjs';
import {ECOSYSTEMS,HABITATS,classifyPotentialHabitat,terrainWaterCapacity} from './ecosystem-water.mjs';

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
 for(let i=0;i<n;i++){
  const t=hydrology.monthly.map(m=>m.temperature[i]),p=hydrology.monthly.map(m=>m.precipitation[i]),water=hydrology.water[i];
  const terrain=terrainWaterCapacity(pack,i),capacity=water.capacityMm??150;
  const wetMonths=water.soil.filter(x=>x>=capacity*.85).length;
  const nearby=[i,...pack.neighbors[i]],nearWater=nearby.some(j=>river.has(j)||hydrology.lakeWet[j]);
  const perennial=nearby.some(j=>{const r=river.get(j);return r?.monthlyDischargeM3s?.every(q=>q>=1);});
  const annualP=p.reduce((s,x)=>s+x,0),annualPET=water.pet.reduce((s,x)=>s+x,0);
  const persistentSaturation=wetMonths>=8&&terrain.relativeHeightM<=0&&terrain.slope<.002;
  const wetland=!ocean(i)&&terrain.slope<.008&&terrain.relativeHeightM<=10&&(persistentSaturation||nearWater&&(wetMonths>=6&&annualP>=annualPET*.8||perennial&&terrain.relativeHeightM<=0&&terrain.slope<.002));
  const lake=Boolean(hydrology.lakeWet[i]);
  const code=classifyPotentialHabitat(t,p,water,{ocean:ocean(i),depth:-pack.heights[i],elevation:pack.heights[i],lake,wetland});
  if(!habitatIds.has(code))throw Error('Unknown habitat: '+code);
  habitat[i]=habitatIds.get(code);surface[i]=biomeIds.get(HABITATS[habitat[i]][4]);seabed[i]=ocean(i)&&pack.heights[i]< -200?biomeIds.get('M3'):surface[i];
  if(lake){const l=hydrology.lakes[hydrology.lakeAt[i]];if(l?.months?.length&&l.months.every(m=>m.dry))evidence[i]|=1;}
  if(!ocean(i)&&!lake)evidence[i]|=2;
 }
 const diagnostics=habitatDiagnostics(pack,habitat);
 const landSurface=extendRealm(pack,habitat,i=>!ocean(i)),seaSurface=extendRealm(pack,habitat,i=>ocean(i));
 const seaFloor=Uint8Array.from(seaSurface,h=>HABITATS[h][4]==='M2'?habitatIds.get('deep-floor'):h);
 const colors=HABITATS.map(h=>h[3]),landRegions=categoricalRegions(pack,landSurface,colors),seaRegions=categoricalRegions(pack,seaSurface,colors),floorRegions=categoricalRegions(pack,seaFloor,colors);
 return {diagnostics,landRegions,seaRegions,floorRegions,version:2,level:2,riverHabitats:hydrology.rivers.map(r=>({id:r.id,biome:'F1'})),scheme:'IUCN GET potential functional biomes',surface,seabed,evidence,catalog:ECOSYSTEMS,habitat,habitatCatalog:HABITATS,landSurface,seaSurface,seaFloor,subterraneanInferred:false};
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
