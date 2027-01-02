// Static lithology inference, not geological evolution.
// References: Landlab Lithology (JOSS 10.21105/joss.00979) for rock ID/property separation;
// Badlands and TISC for basin formation concepts. Independent implementation.
import {valueNoise3} from '../../core/math/valueNoise.mjs';
import {createEnvironmentField} from '../contracts/environmentFields.mjs';
import {sphericalField} from '../../core/grid/sphericalField.mjs';
const clamp=x=>Math.max(0,Math.min(1,x));
const influence=(d,r)=>Math.exp(-((d/r)**2));
export const BEDROCK=Object.freeze({felsicPlutonic:1,maficPlutonic:2,felsicVolcanic:3,maficVolcanic:4,clastic:5,carbonate:6,metamorphic:7});
// Relative weatherability, resistance, nutrient potential; effective fractured-rock
// conductivity (mm/h). Heuristic initial values, not measured lithology constants.
export const ROCK_PROPERTIES=Object.freeze([
 null,[.35,.85,.35,.3],[.55,.8,.65,.2],[.5,.65,.45,.8],[.75,.65,.8,1.5],
 [.65,.45,.5,2],[.8,.55,.65,8],[.4,.85,.4,.4]
]);
export function deriveBedrock(grid,model){
 const n=grid.points.length,{history,crust,features}=model,seed=history.seed;
 const out={};
 for(const name of ['bedrockType','crustType','crustAgeMa','weatherability','rockPermeability','orogenInfluence','riftInfluence','volcanicInfluence','basinPotential','rockResistance','mineralPotential'])out[name]=createEnvironmentField('geology','grid',name,n);
 const mountains=[],ancient=[],arcs=features.arcCells,hotspots=features.volcanoes.filter(v=>v.kind.startsWith('hotspot')).map(v=>v.cell);
 const elevation=Float32Array.from(grid.heights,h=>Math.max(0,h)*100);
 // Regional relief at several grid spacings; do not confuse high plateaus with ridges.
 let regional=elevation.slice();
 for(let pass=0;pass<8;pass++){
  const next=regional.slice();
  for(let i=0;i<n;i++)if(grid.heights[i]>=0){
   let sum=regional[i],weight=1;
   for(const j of grid.neighbors[i])if(grid.heights[j]>=0){sum+=regional[j];weight++;}
   next[i]=sum/weight;
  }
  regional=next;
 }
 for(let i=0;i<n;i++)if(grid.heights[i]>=0){
  if(history.mountainMemory[i])mountains.push(i);
  // Inferred eroded belts: coherent low-frequency bands on old continental crust.
  if(crust.continentalAgeMa[i]>1000&&Math.abs(valueNoise3(grid.points[i],5,seed^0x74a1))<.09&&!history.cratonHints[i])ancient.push(i);
 }
 const mountainDistance=sphericalField(grid,mountains).distance;
 const ancientDistance=sphericalField(grid,ancient,{allowed:i=>grid.heights[i]>=0}).distance;
 const arcDistance=sphericalField(grid,arcs).distance;
 const hotspotDistance=sphericalField(grid,hotspots).distance;
 const islandKind=new Map();for(const island of features.islands)for(const i of island.cells)islandKind.set(i,island.kind);
 for(let i=0;i<n;i++){
  const p=grid.points[i],land=grid.heights[i]>=0,h=grid.heights[i]*100;
  const noise=clamp(.5+.5*valueNoise3(p,12,seed^0x6b31));
  const broad=clamp(.5+.5*valueNoise3(p,4,seed^0x6b32));
  const oldBelt=.72*influence(ancientDistance[i],300);
  const orogen=Math.max(influence(mountainDistance[i],350),oldBelt);
  const rift=influence(features.riftField.distance[i],350);
  const arc=Math.max(features.volcanism[i],influence(arcDistance[i],220),islandKind.get(i)==='volcanic-arc'?1:0);
  const hotspot=Math.max(influence(hotspotDistance[i],180),islandKind.get(i)==='hotspot'?1:0);
  const riftVolcanic=rift*clamp((broad-.35)/.65)*.8;
  const volcanic=Math.max(arc,hotspot,riftVolcanic,land?0:features.heatFlow[i]);
  const rough=grid.neighbors[i].reduce((sum,j)=>sum+Math.abs(grid.heights[j]*100-h),0)/grid.neighbors[i].length;
  const flat=clamp(1-rough/900),depression=clamp(.5+(regional[i]-elevation[i])/800);
  const coast=influence(crust.distanceToCoastKm[i],500);
  const interior=clamp(.5+.5*valueNoise3(p,6,seed^0x62b1));
  const platform=clamp((crust.continentalAgeMa[i]-500)/1500);
  const subsidence=Math.max(rift*.8,features.subsidence[i],platform*interior*.65);
  const foreland=orogen*(1-orogen)*4*depression;
  const basin=land?clamp((.38*subsidence+.24*depression+.18*flat+.12*foreland+.08*coast)*(1-.45*orogen)):clamp(.35+.4*coast+.25*features.subsidence[i]);
  // Ancient shallow marine platforms are inferred, not reconstructed sea levels.
  const marineMemory=clamp(.5+.5*valueNoise3(p,5,seed^0x83c1));
  const carbonatePotential=clamp(.45*marineMemory+.25*platform+.15*flat+.15*coast-.25*orogen-.25*volcanic);
  let type;
  if(!land)type=volcanic>.55||features.heatFlow[i]>.55?BEDROCK.maficVolcanic:coast>.5&&noise>.65?BEDROCK.carbonate:basin>.55?BEDROCK.clastic:BEDROCK.maficPlutonic;
  else if(volcanic>.48)type=hotspot>=arc||riftVolcanic>=arc?BEDROCK.maficVolcanic:noise>.35?BEDROCK.felsicVolcanic:BEDROCK.maficVolcanic;
  else if(basin>.43+.08*(noise-.5))type=carbonatePotential>.58?BEDROCK.carbonate:BEDROCK.clastic;
  else if(orogen>.48)type=noise>.64?BEDROCK.felsicPlutonic:BEDROCK.metamorphic;
  else type=broad>.72?BEDROCK.maficPlutonic:noise>.25?BEDROCK.felsicPlutonic:BEDROCK.metamorphic;
  const [weatherability,resistance,nutrients,conductivity]=ROCK_PROPERTIES[type];
  out.bedrockType[i]=type;out.crustType[i]=crust.crust[i];
  out.crustAgeMa[i]=land?crust.continentalAgeMa[i]:features.oceanicAgeMa[i];
  out.orogenInfluence[i]=orogen;out.riftInfluence[i]=rift;out.volcanicInfluence[i]=volcanic;out.basinPotential[i]=basin;
  out.weatherability[i]=weatherability;out.rockResistance[i]=resistance;out.mineralPotential[i]=nutrients;out.rockPermeability[i]=conductivity;
 }
 return out;
}
export function samplePackBedrock(pack,bedrock){
 return Object.fromEntries(Object.entries(bedrock).map(([name,values])=>[name,values.constructor.from(pack.gridRefs,i=>values[i])]));
}
