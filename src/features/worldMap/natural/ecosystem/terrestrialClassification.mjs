import {thermalIndicators,aridityIndicators} from '../climate/environment-indicators.mjs';
import {vegetationWaterStress} from '../vegetation/waterStress.mjs';
import {treelinePotential} from './ecosystem-local.mjs';
import {ECOSYSTEM_CATALOG} from './classificationCatalog.mjs';
const majorByDetail=Uint8Array.from([0,...ECOSYSTEM_CATALOG.flatMap(m=>m.details.map(d=>d.majorId))]);
// Potential natural vegetation: structural thresholds are provisional, not surveyed biome boundaries.
export function classifyTerrestrialDetail(t,p,water,v,{elevation=0,relativeHeightM=0,coastal=false,wetland=false,bedrockExposure=0,soilDepth=1}={}){
 const e=thermalIndicators(t),a=aridityIndicators(p,water.pet),s=vegetationWaterStress(t,p,water);
 const {tree,shrub,grass,low,bare}=v.fractions,cover=1-bare,ai=a.aridity;
 const ice=water.waterIndicators?.permanentIcePotential??0;
 const alpine=elevation>=1500&&treelinePotential(t).treeThermalPotential<.5;
 const seasonal=s.longestDrySeason>=3||s.growingSatisfaction<.7;
 const dry=ai!==null&&ai<.5;
 if(ice>=.5||(e.hot<=0&&a.annual>0))return 24;
 if(wetland)return coastal?26:25;
 if(cover<.2&&bedrockExposure>=.5)return 20;
 if(e.hot<10||e.degreeDays5<150){
  if(cover<.08&&a.annual<100&&e.hot>0)return 18;
  if(alpine&&grass>=.18&&grass>low)return 16;
  return alpine?23:22;
 }
 if(dry&&cover<.3)return cover>=.12?19:e.mean>=18?17:18;
 if(cover<.12)return bedrockExposure>=.35||soilDepth<.08?20:21;
 if(tree>=.4){
  if(e.cold>=18)return seasonal?2:1;
  if(e.cold>=5&&e.hot>=22)return seasonal?4:3;
  if(e.cold<=-8&&e.degreeDays5<1800)return 7;
  return seasonal?6:5;
 }
 if(tree>=.15&&tree>=shrub&&tree>=grass*.65)return e.cold>=10?8:9;
 if(shrub>=grass&&shrub>=low&&shrub>=.12)return e.cold< -5||e.degreeDays5<450?12:dry?10:11;
 if(alpine&&grass>=low)return 16;
 if(low>grass&&e.degreeDays5<450)return alpine?23:22;
 if(e.cold>=18)return 13;
 return dry||seasonal?14:15;
}
export function ecosystemMajorForDetail(id){return majorByDetail[id];}
