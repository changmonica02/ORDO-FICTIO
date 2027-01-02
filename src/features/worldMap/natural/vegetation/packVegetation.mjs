import {createEnvironmentField} from '../contracts/environmentFields.mjs';
import {thermalIndicators} from '../climate/environment-indicators.mjs';
import {vegetationWaterStress} from './waterStress.mjs';
import {miamiNpp,rising,falling} from '../ecosystem/ecosystem-suitability.mjs';
import {treelinePotential} from '../ecosystem/ecosystem-local.mjs';
const clamp=x=>Math.max(0,Math.min(1,x));
export function vegetationSuitability(t,p,w,depth,nutrient){
 const e=thermalIndicators(t),s=vegetationWaterStress(t,p,w),h=treelinePotential(t),m=clamp(s.growingSatisfaction),d=s.longestDrySeason;
 const deep=rising(depth,.05,.5);
 const wt=m+deep*(s.woodyMoisture-m),ct=m+.5*deep*(s.woodyMoisture-m),sh=m+deep*(s.shrubMoisture-m),gr=clamp(s.grassMoisture),lv=clamp(s.lowMoisture);
 const absolute=[
 Math.min(h.warm,rising(wt,.15,.70),rising(depth,.05,.30)),
 Math.min(h.cold,rising(ct,.15,.65),rising(depth,.03,.25)),
 Math.min(rising(e.degreeDays5,50,450),rising(sh,.03,.35)*(.25+.75*falling(sh,.35,.85)),rising(depth,.02,.2)),
 Math.min(rising(e.degreeDays5,20,250),rising(gr,.02,.25)*(.45+.55*falling(gr,.65,1)),rising(depth,.01,.1)),
 Math.min(rising(e.hot,0,6),rising(lv,.02,.35),rising(depth,0,.03))];
 const factors=[(1-.3*rising(d,3,9))*(.75+.25*nutrient)*1.3,(1-.5*rising(d,2,6))*(.85+.15*nutrient)*1.3*falling(e.cold,-10,10),(.75+.25*rising(d,1,5))*(.9+.1*nutrient),(.85+.15*rising(d,1,4))*(.8+.2*nutrient)*1.15,(.95+.05*nutrient)*(.2+.8*falling(e.degreeDays5,150,650))];
 const scores=absolute.map((x,i)=>x*factors[i]),winner=scores[1]>scores[0]?1:0;
 return {e,s,coldDominant:winner===1,limits:[absolute[winner],...absolute.slice(2)],scores:[scores[winner],...scores.slice(2)]};
}
// Independent canopy strata; shared water stress is a bounded proxy, not a second water balance.
export function layeredVegetation(cover,limits,scores,waterSatisfaction,groundCover=cover,grassMoisture=waterSatisfaction,lowMoisture=waterSatisfaction){
 const tree=Math.min(cover,limits[0],scores[0]/1.3);
 const light=1-.85*tree;
 const competition=1-.35*tree*(1-clamp(waterSatisfaction));
 const shrubBase=Math.min(groundCover,limits[1],scores[1])*(.4+.6*light)*competition;
 const grassBase=Math.min(groundCover,limits[2],scores[2]/1.15)*(.2+.8*light)*competition;
 const shortage=1-clamp(grassMoisture);
 const shrub=shrubBase*(1-.3*grassBase*shortage);
 const grass=grassBase*(1-.5*shrubBase*shortage);
 const low=Math.min(groundCover,limits[3],scores[3],clamp(lowMoisture/.35))*competition;
 return [tree,shrub,grass,low];
}
export function derivePackVegetation(pack,hydrology,soil){
 const n=pack.points.length,fields={};
 for(const key of ['potentialNpp','treePotential','shrubPotential','grassPotential','lowVegetationPotential','treeCover','shrubCover','grassCover','lowVegetationCover','bareCover'])fields[key]=createEnvironmentField('vegetation','pack',key,n);
 for(let i=0;i<n;i++){
  if(pack.oceanMask[i]||hydrology.lakeWet[i])continue;
  const t=hydrology.monthly.map(m=>m.temperature[i]),p=hydrology.monthly.map(m=>m.precipitation[i]),w=hydrology.water[i];
  const depth=soil.soilDepth[i]*soil.rootableFraction[i],nutrient=soil.nutrientPotential[i];
  const q=vegetationSuitability(t,p,w,depth,nutrient),npp=miamiNpp(q.e.mean,p.reduce((a,b)=>a+b,0));
  const ice=w.waterIndicators?.permanentIcePotential??0;
  const cover=ice>=.5||q.e.hot<=0?0:Math.min(rising(q.e.hot,0,10),clamp((q.s.growingSatisfaction-.02)/.58),1-ice,1-soil.bedrockExposure[i]);
  const groundCover=ice>=.5||q.e.hot<=0?0:Math.min(1-ice,1-soil.bedrockExposure[i]);
  const substrate=groundCover;
  const local=layeredVegetation(substrate>0?cover/substrate:0,q.limits,q.scores,q.s.woodyMoisture,substrate>0?1:0,q.s.grassMoisture,q.s.lowMoisture);
  const [tc,sc,gc,lc]=local.map(x=>x*substrate);
  const [tree,shrub,grass,low]=q.scores.map(clamp);
  const values={potentialNpp:npp.potential,treePotential:tree,shrubPotential:shrub,grassPotential:grass,lowVegetationPotential:low,treeCover:tc,shrubCover:sc,grassCover:gc,lowVegetationCover:lc,bareCover:clamp(1-substrate+substrate*local.reduce((a,x)=>a*(1-x),1))};
  for(const [key,v] of Object.entries(values))fields[key][i]=v;
 }
 return fields;
}
export function vegetationAt(fields,i){
 const fractions={tree:fields.treeCover[i],shrub:fields.shrubCover[i],grass:fields.grassCover[i],low:fields.lowVegetationCover[i],bare:fields.bareCover[i]};
 return {npp:{potential:fields.potentialNpp[i]},cover:1-fractions.bare,woody:fields.treePotential[i],shrub:fields.shrubPotential[i],herbaceous:fields.grassPotential[i],low:fields.lowVegetationPotential[i],fractions};
}
