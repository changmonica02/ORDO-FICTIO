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
 const mountains=[],volcanoes=features.volcanoes.map(v=>v.cell);
 for(let i=0;i<n;i++)if(history.mountainMemory[i])mountains.push(i);
 const mountainDistance=sphericalField(grid,mountains).distance;
 const volcanoDistance=sphericalField(grid,volcanoes).distance;
 const islandKind=new Map();for(const island of features.islands)for(const i of island.cells)islandKind.set(i,island.kind);
 for(let i=0;i<n;i++){
  const p=grid.points[i],land=grid.heights[i]>=0,h=grid.heights[i]*100;
  const noise=clamp(.5+.5*valueNoise3(p,12,seed^0x6b31));
  const broad=clamp(.5+.5*valueNoise3(p,4,seed^0x6b32));
  const orogen=influence(mountainDistance[i],450);
  const rift=influence(features.riftField.distance[i],350);
  const volcanic=Math.max(features.volcanism[i],influence(volcanoDistance[i],220),islandKind.get(i)==='hotspot'||islandKind.get(i)==='volcanic-arc'?1:0);
  const rough=grid.neighbors[i].reduce((sum,j)=>sum+Math.abs(grid.heights[j]*100-h),0)/grid.neighbors[i].length;
  const low=clamp(1-Math.max(0,h)/1800),flat=clamp(1-rough/900);
  const coast=influence(crust.distanceToCoastKm[i],500);
  const basin=land?clamp(low*(.35+.65*flat)*(.35+.35*coast+.3*rift+.25*broad)*(1-.65*orogen)):clamp(.35+.4*coast+.25*features.subsidence[i]);
  let type;
  if(!land)type=volcanic>.55||features.heatFlow[i]>.55?BEDROCK.maficVolcanic:coast>.5&&noise>.65?BEDROCK.carbonate:basin>.55?BEDROCK.clastic:BEDROCK.maficPlutonic;
  else if(volcanic>.48)type=islandKind.get(i)==='hotspot'||rift>.55?BEDROCK.maficVolcanic:noise>.4?BEDROCK.felsicVolcanic:BEDROCK.maficVolcanic;
  else if(basin>.43+.12*(noise-.5))type=coast>.35&&broad>.58?BEDROCK.carbonate:BEDROCK.clastic;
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
