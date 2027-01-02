import {thermalIndicators,aridityIndicators} from '../climate/environment-indicators.mjs';
import {treelinePotential} from './ecosystem-local.mjs';
import {scoreTerrestrialEcosystems,rising,falling} from './ecosystem-suitability.mjs';
import {vegetationWaterStress} from '../vegetation/waterStress.mjs';
export function ecologicalThermalIndicators(t){
 const {growingDays,degreeDays5,warmMonths,hot,cold}=thermalIndicators(t);
 return {growingDays,degreeDays5,warmMonths,hot,cold};
}
// Diagnostic scoring is independent of the legacy categorical result.
export function evaluatePotentialEcosystems(t,p,water,options={}){
 const thermal=thermalIndicators(t),hydro=aridityIndicators(p,water.pet),moisture=vegetationWaterStress(t,p,water);
 const environment={...thermal,...hydro,...moisture,...treelinePotential(t),riparian:options.riparian??0};
 return {...scoreTerrestrialEcosystems(environment,options.vegetation),environment};
}
export function classifyLegacyPotentialEcosystem(t,p,water,{ocean=false,depth=0,lake=false,river=false,wetland=false}={}){
 if(ocean)return depth<=200?'M1':'M2';if(lake)return 'F2';if(river)return 'F1';
 const hot=Math.max(...t),cold=Math.min(...t),mean=t.reduce((s,x)=>s+x,0)/12,annual=p.reduce((s,x)=>s+x,0),pet=water.pet.reduce((s,x)=>s+x,0),aridity=pet>1?annual/pet:Infinity;
 // Growing-season moisture matters more than winter rain/snow: a wet winter
 // must not turn summer-dry lowlands into evergreen forest.
 const thermal=ecologicalThermalIndicators(t),growing=Array.from(t,(x,m)=>x>5?m:-1).filter(m=>m>=0),warm=thermal.warmMonths;
 const moisture=vegetationWaterStress(t,p,water),growingRatio=moisture.growingSatisfaction;
 const dry=moisture.dryMonths;
 const deficit=Number.isFinite(water.annualDeficit)?water.annualDeficit/Math.max(1,pet):Math.max(0,1-aridity);
 if(hot<10||thermal.degreeDays5<150)return 'T6';
 if(wetland)return 'TF1';
 // Include cold deserts even where low PET alone suggests abundant moisture.
 const seasonalThreshold=Math.max(100,20*mean+140);
 if((aridity<.25&&growingRatio<.55)||(annual<seasonalThreshold*.5&&growingRatio<.55)||(aridity<.4&&deficit>.55&&moisture.severeMonths>=3))return 'T5';
 const tropical=cold>=18&&warm>=10;
 if(tropical){
  if(aridity>=.65&&growingRatio>=.78&&moisture.longestDrySeason<=5&&moisture.severeMonths<=3&&annual>=800)return 'T1';
  return aridity<.5&&annual<350?'T5':'T4';
 }
 if(thermal.degreeDays5<350)return 'T6';
 if(dry>=3&&(growingRatio<.8||deficit>.3)&&cold>=0&&hot>=18&&aridity>=.45)return 'T3';
 if(growingRatio<.72||aridity<.45||moisture.longestDrySeason>=5)return 'T4';
 return 'T2';
}

// Keep aquatic and extreme thermal rules; compare terrestrial candidates otherwise.
export function classifyPotentialEcosystem(t,p,water,options={}){
 const {ocean=false,depth=0,lake=false,river=false,wetland=false}=options;
 if(ocean)return depth<=200?'M1':'M2';if(lake)return 'F2';if(river)return 'F1';
 const thermal=thermalIndicators(t);
 if(thermal.hot<10||thermal.degreeDays5<150)return 'T6';
 if(wetland)return 'TF1';
 const result=options.scoredProfile??evaluatePotentialEcosystems(t,p,water,options);
 if(options.regionalBiome&&result.candidates.some(c=>c.code===options.regionalBiome&&c.score>0&&result.candidates[0].score-c.score<=.12))return options.regionalBiome;
 return result.best??classifyLegacyPotentialEcosystem(t,p,water,options);
}
export function classifyPotentialHabitat(t,p,water,options={}){
 const biome=classifyPotentialEcosystem(t,p,water,options),hot=Math.max(...t),cold=Math.min(...t),mean=t.reduce((s,x)=>s+x,0)/12,annual=p.reduce((s,x)=>s+x,0),pet=water.pet.reduce((s,x)=>s+x,0),aridity=annual/Math.max(1,pet),moisture=vegetationWaterStress(t,p,water),dry=moisture.dryMonths;
 const elevation=options.elevation??0;
 if(biome==='M1')return 'shelf';if(biome==='M2')return 'ocean';if(biome==='F2')return 'lake';if(biome==='TF1')return 'wetland';
 if(biome==='T6')return hot<=0||(water.snow?.length===12&&water.snow.every(x=>x>50)&&hot<5)?'snow-ice':(options.relativeHeightM??0)>50||elevation>=1500?'alpine':'tundra';
 const vegetation=(options.scoredProfile??evaluatePotentialEcosystems(t,p,water,options)).vegetation;
 if(biome==='T5')return vegetation.cover>=.18?'semi-desert':mean<12?'cold-desert':'hot-desert';
 if(biome==='T1'||biome==='T2'){
  const wet=rising(moisture.growingSatisfaction,.55,.95)*falling(moisture.longestDrySeason,1,6);
  const thermal=ecologicalThermalIndicators(t);
  const candidates=biome==='T1'?[
   ['rainforest',wet*rising(cold,15,22)*falling(elevation,600,1800)],
   ['seasonal-forest',(.3+.7*(1-wet))*rising(cold,12,19)],
   ['montane-forest',rising(elevation,500,1800)*rising(moisture.growingSatisfaction,.35,.8)*(.3+.7*wet)]
  ]:[
   ['boreal',falling(cold,-8,2)*falling(thermal.degreeDays5,700,1800)],
   ['temperate-rainforest',wet*rising(aridity,.7,1.5)*falling(hot,20,28)],
   ['evergreen',rising(cold,3,12)*rising(hot,16,25)],
   ['deciduous',(.35+.65*falling(cold,3,12))*rising(thermal.degreeDays5,400,1400)]
  ];
  const ranked=candidates.sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
  return ranked[0][1]>0?ranked[0][0]:biome==='T1'?'seasonal-forest':cold<0?'boreal':'deciduous';
 }
 if(biome==='T3')return cold>=12?'dry-shrub':'seasonal-shrub';
 const f=vegetation.fractions;
 const tropical=rising(cold,10,18),seasonal=rising(dry,0,4);
 const candidates=[
 ['woodland',f.tree*rising(hot,10,18)*(.5+.5*seasonal)],
 ['savanna',f.grass*tropical*(.6+.4*seasonal)],
 ['steppe',f.grass*(1-tropical)*falling(moisture.growingSatisfaction,.35,.75)],
 ['grassland',f.grass*(1-tropical)*rising(moisture.growingSatisfaction,.35,.75)]
 ];
 return candidates.sort((a,b)=>b[1]-a[1])[0][0];
}
