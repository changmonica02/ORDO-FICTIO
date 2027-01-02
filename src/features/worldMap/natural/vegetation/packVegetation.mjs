import {createEnvironmentField} from '../contracts/environmentFields.mjs';
import {thermalIndicators} from '../climate/environment-indicators.mjs';
import {vegetationWaterStress} from './waterStress.mjs';
import {miamiNpp,rising,falling} from '../ecosystem/ecosystem-suitability.mjs';
import {treelinePotential} from '../ecosystem/ecosystem-local.mjs';
const clamp=x=>Math.max(0,Math.min(1,x));
export function derivePackVegetation(pack,hydrology,soil){
 const n=pack.points.length,fields={};
 for(const key of ['potentialNpp','treePotential','shrubPotential','grassPotential','lowVegetationPotential','treeCover','shrubCover','grassCover','lowVegetationCover','bareCover'])fields[key]=createEnvironmentField('vegetation','pack',key,n);
 for(let i=0;i<n;i++){
  if(pack.oceanMask[i]||hydrology.lakeWet[i])continue;
  const t=hydrology.monthly.map(m=>m.temperature[i]),p=hydrology.monthly.map(m=>m.precipitation[i]),w=hydrology.water[i];
  const e=thermalIndicators(t),stress=vegetationWaterStress(t,p,w),npp=miamiNpp(e.mean,p.reduce((a,b)=>a+b,0));
  const moisture=clamp(stress.growingSatisfaction),depth=soil.soilDepth[i]*soil.rootableFraction[i],nutrient=.55+.45*soil.nutrientPotential[i];
  const ice=w.waterIndicators?.permanentIcePotential??0,permafrost=w.waterIndicators?.permafrostPotential??0;
  const substrate=(1-soil.bedrockExposure[i])*(1-ice);
  const tree=rising(e.degreeDays5,250,1200)*rising(moisture,.15,.8)*falling(stress.longestDrySeason,3,10)*treelinePotential(t).treeThermalPotential*rising(depth,.08,.65)*(1-.8*permafrost)*nutrient;
  const shrub=rising(e.degreeDays5,70,500)*rising(moisture,.04,.55)*rising(depth,.02,.25)*(.5+.5*falling(moisture,.65,1))*nutrient;
  const grass=rising(e.degreeDays5,30,400)*rising(moisture,.02,.5)*rising(depth,.01,.15)*nutrient;
  const low=rising(e.hot,0,8)*rising(moisture,.01,.4)*(.35+.65*falling(e.degreeDays5,200,900));
  const cover=clamp(Math.min(rising(npp.temperatureLimited,10,850),rising(moisture,.01,.65),rising(e.hot,0,8))*substrate);
  // Allocate projected ground cover by structural priority, not population competition.
  const tc=cover*clamp(tree),sc=(cover-tc)*clamp(shrub),gc=(cover-tc-sc)*clamp(grass),lc=(cover-tc-sc-gc)*clamp(low);
  const values={potentialNpp:npp.potential,treePotential:tree,shrubPotential:shrub,grassPotential:grass,lowVegetationPotential:low,treeCover:tc,shrubCover:sc,grassCover:gc,lowVegetationCover:lc,bareCover:clamp(1-tc-sc-gc-lc)};
  for(const [key,v] of Object.entries(values))fields[key][i]=v;
 }
 return fields;
}
export function vegetationAt(fields,i){
 const fractions={tree:fields.treeCover[i],shrub:fields.shrubCover[i],grass:fields.grassCover[i],low:fields.lowVegetationCover[i],bare:fields.bareCover[i]};
 return {npp:{potential:fields.potentialNpp[i]},cover:1-fractions.bare,woody:fields.treePotential[i],shrub:fields.shrubPotential[i],herbaceous:fields.grassPotential[i],low:fields.lowVegetationPotential[i],fractions};
}
