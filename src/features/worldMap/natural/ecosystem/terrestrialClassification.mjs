import {thermalIndicators,aridityIndicators} from '../climate/environment-indicators.mjs';
import {vegetationSuitability} from '../vegetation/packVegetation.mjs';
import {vegetationWaterStress} from '../vegetation/waterStress.mjs';
import {treelinePotential} from './ecosystem-local.mjs';
import {ECOSYSTEM_CATALOG} from './classificationCatalog.mjs';
const majorByDetail=Uint8Array.from([0,...ECOSYSTEM_CATALOG.flatMap(m=>m.details.map(d=>d.majorId))]);
// Potential natural vegetation: structural thresholds are provisional, not surveyed biome boundaries.
export function classifyTerrestrialDetail(t,p,water,v,{elevation=0,relativeHeightM=0,coastal=false,wetland=false,bedrockExposure=0,soilDepth=1,rootableFraction=1,nutrientPotential=1}={}){
 const e=thermalIndicators(t),a=aridityIndicators(p,water.pet),s=vegetationWaterStress(t,p,water);
 const {tree,shrub,grass,low,bare}=v.fractions,cover=1-bare,ai=a.aridity;
 const ice=water.waterIndicators?.permanentIcePotential??0;
 const thermal=treelinePotential(t),alpine=elevation>=1500&&thermal.treeThermalPotential<.5;
 const seasonal=s.longestDrySeason>=3||s.growingSatisfaction<.7,dry=ai!==null&&ai<.5;
 if(ice>=.5||(e.hot<=0&&a.annual>0))return 24;
 if(wetland)return coastal?26:25;
 if((bedrockExposure>=.5&&bedrockExposure>=cover)||(cover<.2&&soilDepth<.08&&bedrockExposure>=.35))return 20;
 if(thermal.treeThermalPotential<.5&&tree<.15&&(e.hot<10||low>=Math.max(grass,shrub))){
  if(cover<.08&&a.annual<100&&e.hot>0)return 18;
  if(alpine&&grass>=.1&&grass>low)return 16;
  return alpine?23:22;
 }
 if(tree>=.4){
  if(e.cold>=18)return (s.climateLongest>=3&&s.evergreenStressDays>=30)||s.woodyMoisture<.7?2:1;
  if(e.cold>=5&&e.hot>=22&&e.mean>=15&&e.warmMonths>=8)return seasonal?4:3;
  const q=vegetationSuitability(t,p,water,soilDepth*rootableFraction,nutrientPotential);
  if(q.coldDominant&&(e.cold<=-5||e.degreeDays5<900))return 7;
  return seasonal?6:5;
 }
 if(tree>=.2)return e.cold>=10?8:9;
 if(e.cold>=18&&grass>=.3&&grass>=shrub)return 13;
 if(grass>=.3&&grass>=shrub)return alpine?16:dry||seasonal?14:15;
 if(ai!==null&&ai<.2&&cover<.15&&s.grassMoisture<.25)return e.mean>=18?17:18;
 if(ai!==null&&ai<.35&&cover<.25&&grass<.1&&shrub<.1&&s.grassMoisture<.35)return 19;
 const grassWins=grass>shrub||(grass===shrub&&v.herbaceous>=v.shrub);
 if(grassWins&&grass>=.1&&grass>=low&&grass>=tree)return alpine?16:e.cold>=18?13:dry||seasonal?14:15;
 if(!grassWins&&shrub>=.1&&shrub>=low&&shrub>=tree)return e.cold< -5||e.degreeDays5<450?12:dry?10:11;

 if(cover<.12)return bedrockExposure>=.35||soilDepth<.08?20:21;
 if(low>=Math.max(tree,grass,shrub)&&thermal.treeThermalPotential<.5)return alpine?23:22;

 if(grassWins)return alpine?16:e.cold>=18?13:dry||seasonal?14:15;
 return e.cold< -5||e.degreeDays5<450?12:dry?10:11;
}
export function ecosystemMajorForDetail(id){return majorByDetail[id];}
