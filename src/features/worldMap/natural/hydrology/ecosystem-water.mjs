import {treelinePotential} from '../ecosystem/ecosystem-local.mjs';
import {scoreTerrestrialEcosystems,rising,falling} from '../ecosystem/ecosystem-suitability.mjs';
import {km} from '../../core/grid/sphericalField.mjs';
// Monthly radiation-based PET + soil bucket, units mm/month.
// Method / limitations: https://doi.org/10.5194/essd-14-163-2022
import {MONTH_DAYS,thermalIndicators,aridityIndicators} from '../climate/environment-indicators.mjs';
export {MONTH_DAYS};
export function thornthwaitePET(temperature,latitude){
 const I=temperature.reduce((s,t)=>s+(Math.max(0,t)/5)**1.514,0),a=6.75e-7*I**3-7.71e-5*I**2+.01792*I+.49239;
 return temperature.map((t,m)=>{
  if(t<=0||!I)return 0;
  const decl=23.44*Math.PI/180*Math.sin(2*Math.PI*(m-2.5)/12),lat=latitude*Math.PI/180;
  const length=24/Math.PI*Math.acos(Math.max(-1,Math.min(1,-Math.tan(lat)*Math.tan(decl))));
  const normal=t<26.5?16*(10*t/I)**a:-415.85+32.24*Math.min(t,38)-.43*Math.min(t,38)**2+Math.max(0,t-38)*6;
  return Math.max(0,normal*length/12*MONTH_DAYS[m]/30);
 });
}
// Priestley–Taylor-style equilibrium evaporation with estimated net radiation.
// Optional humidity and wind forcing use a reference-surface Penman–Monteith approximation.
// Reference-surface forcing: modeled circulation is not a measured 2 m wind.
export const PET_PARAMETERS=Object.freeze({netRadiationFraction:.45,referenceWindFactor:.65,maxReferenceWindMps:8});
export function referenceWindMps(wind){return Math.max(0,Math.min(PET_PARAMETERS.maxReferenceWindMps,wind*PET_PARAMETERS.referenceWindFactor));}
export function netRadiationFraction(rh=.65,cloudCover=0,snowCover=0){
 const albedo=.23*(1-snowCover)+.75*snowCover;
 return Math.max(0,(1-albedo)*(.75-.35*cloudCover)-.12*(.35+.65*(1-rh))*(1-.65*cloudCover));
}
export function potentialEvapotranspiration(temperature,latitude,{relativeHumidity,windMps,cloudCover,snowCover,elevationM=0}={}){
 const lat=latitude*Math.PI/180,pressure=101.3*Math.pow(Math.max(.1,(293-.0065*Math.max(0,elevationM))/293),5.26),gamma=.000665*pressure;
 return temperature.map((t,m)=>{
  if(t<=0)return 0;
  const decl=23.44*Math.PI/180*Math.sin(2*Math.PI*(m-2.5)/12);
  const h=Math.acos(Math.max(-1,Math.min(1,-Math.tan(lat)*Math.tan(decl))));
  const ra=Math.max(0,1361*86400/1e6/Math.PI*(h*Math.sin(lat)*Math.sin(decl)+Math.cos(lat)*Math.cos(decl)*Math.sin(h)));
  const rn=netRadiationFraction(relativeHumidity?.[m]??.65,cloudCover?.[m]??0,snowCover?.[m]??0)*ra,es=.6108*Math.exp(17.27*t/(t+237.3)),delta=4098*es/(t+237.3)**2;
  const rh=relativeHumidity?.[m],u=windMps?.[m];
  const daily=Number.isFinite(rh)&&Number.isFinite(u)?
   (.408*delta*rn+gamma*900/(t+273)*referenceWindMps(u)*es*(1-Math.max(0,Math.min(1,rh))))/(delta+gamma*(1+.34*referenceWindMps(u))):
   1.26*.408*delta*rn/(delta+gamma);
  return Math.max(0,daily)*MONTH_DAYS[m];
 });
}
export function soilMoistureStress(storage,capacity){
 return Math.max(0,Math.min(1,storage/(.5*capacity)));
}
// Climatological snow water equivalent, not glacier dynamics.
export const SEASONAL_WATER_PARAMETERS=Object.freeze({maxYears:8,closureMm:.1,snowTemperature:-2,rainTemperature:2,meltDegreeDay:2});
export function snowfallFraction(t){
 const p=SEASONAL_WATER_PARAMETERS;
 return Math.max(0,Math.min(1,(p.rainTemperature-t)/(p.rainTemperature-p.snowTemperature)));
}
export function monthlySolarRadiation(latitude,m){
 const lat=latitude*Math.PI/180,decl=23.44*Math.PI/180*Math.sin(2*Math.PI*(m-2.5)/12);
 const a=Math.sin(lat)*Math.sin(decl),b=Math.cos(lat)*Math.cos(decl);
 const h=b<1e-12?(a>0?Math.PI:0):Math.acos(Math.max(-1,Math.min(1,-a/b)));
 return Math.max(0,1361*86400/1e6/Math.PI*(h*a+b*Math.sin(h)));
}
// Monthly-scale terrain proxies; no storm intensity or surveyed aquifer data.
export const LAND_WATER_PARAMETERS=Object.freeze({minimumQuickFraction:.03,slopeGain:.25,saturationGain:.45,frozenGain:.35,rechargeDays:90,baseflowDays:120,fieldCapacityFraction:.6});
export function prepareLayeredLandWaterCoefficients(capacity,temperature,slope,days,tree=.25){
 const p=LAND_WATER_PARAMETERS,rootCapacity=capacity*.65,deepCapacity=capacity-rootCapacity;
 const frozen=Math.max(0,Math.min(1,-temperature/5));
 return {rootCapacity,deepCapacity,frozen,quickBase:p.minimumQuickFraction+p.slopeGain*Math.max(0,Math.min(1,slope/.08)),fieldCapacity:rootCapacity*p.fieldCapacityFraction,capillaryLimit:rootCapacity*.005*days,rechargeFraction:1-Math.exp(-days/p.rechargeDays),baseflowFraction:1-Math.exp(-days/p.baseflowDays),deepReturnLimit:deepCapacity*(.015+.06*tree)*days,deepTarget:rootCapacity*.6,deepDrainFraction:-Math.expm1(-days/90)};
}
export function landWaterStep(storage,groundwater,water,pet,capacity,temperature,slope,days,prepared=null,out={},deferRelease=false){
 const p=LAND_WATER_PARAMETERS;
 const saturation=Math.max(0,Math.min(1,storage/capacity)),frozen=prepared?.frozen??Math.max(0,Math.min(1,-temperature/5));
 const quickBase=prepared?.quickBase??(p.minimumQuickFraction+p.slopeGain*Math.max(0,Math.min(1,slope/.08)));
 const quickFraction=Math.min(.95,quickBase+p.saturationGain*saturation**3+p.frozenGain*frozen);
 const quick=water*quickFraction,infiltration=water-quick;
 storage+=infiltration;
 const overflow=Math.max(0,storage-capacity);storage-=overflow;
 const fieldCapacity=prepared?.fieldCapacity??capacity*p.fieldCapacityFraction;
 const capillaryReturn=Math.min(groundwater,Math.max(0,fieldCapacity-storage),prepared?.capillaryLimit??capacity*.005*days)*(1-frozen);
 groundwater-=capillaryReturn;storage+=capillaryReturn;
 const aet=Math.min(storage,pet*soilMoistureStress(storage,capacity));storage-=aet;
 const recharge=Math.max(0,storage-fieldCapacity)*(prepared?.rechargeFraction??(1-Math.exp(-days/p.rechargeDays)))*(1-frozen);
 storage-=recharge;
 const baseflow=deferRelease?0:groundwater*(prepared?.baseflowFraction??(1-Math.exp(-days/p.baseflowDays)));
 groundwater+=recharge-baseflow;
 out.storage=storage;out.groundwater=groundwater;out.aet=aet;out.quick=quick;out.overflow=overflow;out.infiltration=infiltration;out.recharge=recharge;out.baseflow=baseflow;out.capillaryReturn=capillaryReturn;out.runoff=quick+overflow+baseflow;
 return out;
}
export function layeredLandWaterStep(storage,deep,groundwater,water,pet,capacity,temperature,slope,days,tree=.25,prepared=null,out={},deferRelease=false){
 const c=prepared??prepareLayeredLandWaterCoefficients(capacity,temperature,slope,days,tree);
 const {rootCapacity,deepCapacity}=c;
 const deepReturn=Math.min(deep,Math.max(0,c.deepTarget-storage),c.deepReturnLimit)*(1-c.frozen);
 deep-=deepReturn;storage+=deepReturn;
 const result=landWaterStep(storage,groundwater,water,pet,rootCapacity,temperature,slope,days,c,out,deferRelease);
 const deepInput=Math.min(result.recharge+result.overflow,Math.max(0,deepCapacity-deep));
 const fromRecharge=Math.min(result.recharge,deepInput),fromOverflow=deepInput-fromRecharge;
 deep+=deepInput;result.groundwater-=fromRecharge;result.recharge-=fromRecharge;result.overflow-=fromOverflow;result.runoff-=fromOverflow;
 result.deep=deep;result.deepReturn=deepReturn;
 if(!deferRelease)releaseDeepDrain(result,c.deepDrainFraction);
 return result;
}
function releaseDeepDrain(result,fraction){
 const drain=result.deep*fraction;result.deep-=drain;result.groundwater+=drain;result.recharge+=drain;
}
export function releaseSlowLandWater(result,baseflowFraction,deepDrainFraction){
 const base=result.groundwater*baseflowFraction;result.groundwater-=base;result.baseflow+=base;result.runoff+=base;
 releaseDeepDrain(result,deepDrainFraction);return result;
}
export function monthlyWaterBalance(temperature,precipitation,latitude,{capacityMm=150,...forcing}={}){
 const capacity=Math.max(60,Math.min(240,capacityMm)),p=SEASONAL_WATER_PARAMETERS;
 const pet=forcing.petOverride?Array.from(forcing.petOverride):potentialEvapotranspiration(temperature,latitude,forcing),runoff=Array(12).fill(0),aet=Array(12).fill(0),soil=Array(12).fill(0),snow=Array(12).fill(0),storageChange=Array(12).fill(0),snowChange=Array(12).fill(0);
 const groundwater=Array(12).fill(0),groundwaterChange=Array(12).fill(0),quickRunoff=Array(12).fill(0),overflowRunoff=Array(12).fill(0),infiltration=Array(12).fill(0),recharge=Array(12).fill(0),baseflow=Array(12).fill(0);
 if(pet.length!==12||pet.some(v=>!Number.isFinite(v)||v<0))throw Error('Invalid monthly PET');
 const waterSteps=forcing.waterSteps??80;if(!Number.isInteger(waterSteps)||waterSteps<1||waterSteps>80)throw Error('Invalid water steps');
 const slope=Math.max(0,forcing.effectiveSlope??forcing.slope??0);
 const rootSoil=Array(12).fill(0),deepSoil=Array(12).fill(0),capillaryReturn=Array(12).fill(0),deepReturn=Array(12).fill(0);
 const snowfall=Array(12).fill(0),rainfall=Array(12).fill(0),snowmelt=Array(12).fill(0),budgetError=Array(12).fill(0);
 const meltPotential=temperature.map((t,m)=>Math.max(0,t)*MONTH_DAYS[m]*p.meltDegreeDay*(.5+Math.min(1,monthlySolarRadiation(latitude,m)/40)));
 const permanentIce=Array(12).fill(0),permanentIceChange=Array(12).fill(0),minimumSnowByMonth=Array(12).fill(0),iceMelt=Array(12).fill(0);
 const separateIce=forcing.separateIce===true;
 let ice=0;
 let storage=capacity/2,deep=0,snowpack=0,groundwaterStorage=0,groundwaterClosure=0,years=0,converged=false,soilClosure=0,snowClosure=0,previousAccumulation=null,previousMinimum=null,perennialAccumulation=false;
 for(let year=0;year<p.maxYears;year++){
  const startRoot=storage,startDeep=deep,startSnow=snowpack,startGroundwater=groundwaterStorage;let minimumSnow=snowpack;
  for(let m=0;m<12;m++){
   const initialSoil=storage+deep,initialSnow=snowpack,initialGroundwater=groundwaterStorage,initialIce=ice,precip=precipitation[m];
   snowfall[m]=precip*snowfallFraction(temperature[m]);rainfall[m]=precip-snowfall[m];
   const steps=waterSteps,dt=MONTH_DAYS[m]/steps;
   let monthMinimum=snowpack;iceMelt[m]=0;
   for(const field of [aet,runoff,quickRunoff,overflowRunoff,infiltration,recharge,baseflow,capillaryReturn,deepReturn,snowmelt])field[m]=0;
   for(let sub=0;sub<steps;sub++){
    snowpack+=snowfall[m]/steps;
    const melt=Math.min(snowpack,meltPotential[m]/steps);snowpack-=melt;snowmelt[m]+=melt;
    const thaw=separateIce?Math.min(ice,Math.max(0,meltPotential[m]/steps-melt)*2):0;ice-=thaw;iceMelt[m]+=thaw;monthMinimum=Math.min(monthMinimum,snowpack);
    const step=layeredLandWaterStep(storage,deep,groundwaterStorage,rainfall[m]/steps+melt+thaw,pet[m]/steps,capacity,temperature[m],slope,dt);
    storage=step.storage;deep=step.deep;groundwaterStorage=step.groundwater;
    aet[m]+=step.aet;runoff[m]+=step.runoff;quickRunoff[m]+=step.quick;overflowRunoff[m]+=step.overflow;infiltration[m]+=step.infiltration;recharge[m]+=step.recharge;baseflow[m]+=step.baseflow;capillaryReturn[m]+=step.capillaryReturn;deepReturn[m]+=step.deepReturn;
    minimumSnow=Math.min(minimumSnow,snowpack);
   }
   permanentIce[m]=ice;permanentIceChange[m]=ice-initialIce;
   // Minimum seasonal stock within the month, before annual firn transfer.
   minimumSnowByMonth[m]=monthMinimum;
   rootSoil[m]=storage;deepSoil[m]=deep;groundwater[m]=groundwaterStorage;groundwaterChange[m]=groundwaterStorage-initialGroundwater;
   soil[m]=storage+deep;snow[m]=snowpack;storageChange[m]=storage+deep-initialSoil;snowChange[m]=snowpack-initialSnow;
   budgetError[m]=precip-aet[m]-runoff[m]-storageChange[m]-snowChange[m]-groundwaterChange[m]-permanentIceChange[m];
   minimumSnow=Math.min(minimumSnow,snowpack);
  }
  if(separateIce){const transfer=Math.max(0,minimumSnow);snowpack-=transfer;ice+=transfer;snow[11]=snowpack;snowChange[11]-=transfer;permanentIce[11]=ice;permanentIceChange[11]+=transfer;}
  years=year+1;groundwaterClosure=Math.abs(groundwaterStorage-startGroundwater);soilClosure=Math.abs(storage-startRoot)+Math.abs(deep-startDeep);const accumulation=snowpack-startSnow;snowClosure=Math.abs(accumulation);
  // Stable positive annual accumulation is a separate regime, not periodic snow closure.
  perennialAccumulation=previousAccumulation!==null&&previousMinimum>p.closureMm&&minimumSnow>p.closureMm&&accumulation>p.closureMm&&Math.abs(accumulation-previousAccumulation)<=p.closureMm;
  converged=soilClosure<=p.closureMm&&groundwaterClosure<=p.closureMm&&snowClosure<=p.closureMm;
  if(converged||(soilClosure<=p.closureMm&&groundwaterClosure<=p.closureMm&&perennialAccumulation))break;
  previousAccumulation=accumulation;previousMinimum=minimumSnow;
 }
 const result={capacityMm:capacity,permanentIce,permanentIceChange,minimumSnow:minimumSnowByMonth,iceMelt,pet,aet,runoff,soil,rootSoil,deepSoil,capillaryReturn,deepReturn,snow,storageChange,snowChange,snowfall,rainfall,snowmelt,groundwater,groundwaterChange,quickRunoff,overflowRunoff,infiltration,recharge,baseflow,annualDeficit:pet.reduce((s,x,m)=>s+Math.max(0,x-aet[m]),0),snowAccumulationMm:snowChange.reduce((s,x)=>s+x,0),seasonalDiagnostics:{years,converged,perennialAccumulation,soilClosureMm:soilClosure,groundwaterClosureMm:groundwaterClosure,snowClosureMm:snowClosure,maxBudgetErrorMm:Math.max(...budgetError.map(Math.abs))}};
 result.waterIndicators=ecologicalWaterIndicators(temperature,precipitation,result);return result;
}
// This is a Level-2 potential-ecosystem model, not a surveyed GET assignment.
// Azgaar's 13 classes inform climate / river moisture concepts only, not IDs.
export const ECOSYSTEMS=[
 ['T1','Tropical-subtropical forests','熱帶與亞熱帶森林','#268447'],['T2','Temperate-boreal forests and woodlands','溫帶與寒帶森林及疏林','#508356'],
 ['T3','Shrublands and shrubby woodlands','灌叢與灌木疏林','#b1a66c'],['T4','Savannas and grasslands','莽原與草原','#b8c47d'],['T5','Deserts and semi-deserts','沙漠與半沙漠','#dcc18d'],['T6','Polar-alpine','極地與高山生態','#c5cccf'],
 ['F1','Rivers and streams','河流與溪流','#278ec2'],['F2','Lakes','湖泊','#4e9ec3'],['M1','Marine shelf','海洋大陸棚','#76bac8'],['M2','Pelagic ocean waters','遠洋水域','#376e9d'],['M3','Deep sea floors','深海海床','#264964'],['S1','Subterranean lithic','地下岩石生態系統','#8d7a8b'],['TF1','Palustrine wetlands','內陸沼澤濕地','#589e8a']
];
export function ecologicalThermalIndicators(t){
 const {growingDays,degreeDays5,warmMonths,hot,cold}=thermalIndicators(t);
 return {growingDays,degreeDays5,warmMonths,hot,cold};
}
// Monthly actual water availability, with a precipitation proxy for legacy inputs.
export function vegetationWaterStress(t,p,water){
 const capacity=water.capacityMm??150;
 const actual=water.aet?.length===12&&Array.from(water.aet).every(x=>Number.isFinite(x)&&x>=0);
 const soil=water.soil?.length===12&&Array.from(water.soil).every(x=>Number.isFinite(x)&&x>=0);
 let demand=0,supply=0,activeDays=0,stressDays=0,severity=0,dryMonths=0,severeMonths=0,streak=0,longest=0;
 const stress=Array.from(t,(temp,m)=>{
  const pet=water.evaporativeDemand?.[m]??water.pet[m],aet=actual?Math.min(pet,water.aet[m]):Math.min(pet,p[m]);
  const ratio=pet>1?aet/pet:1,saturation=soil?Math.min(1,water.soil[m]/Math.max(1,capacity)):null;
  const active=temp>5&&pet>1;
  if(active){demand+=pet;supply+=aet;activeDays+=MONTH_DAYS[m];stressDays+=MONTH_DAYS[m]*(1-ratio);severity+=pet*(1-ratio)**2;}
  const dry=active&&ratio<.75&&(saturation===null||saturation<.5);
  if(dry)dryMonths++;
  if(active&&ratio<.5)severeMonths++;
  return dry;
 });
 for(let m=0;m<24;m++){streak=stress[m%12]?Math.min(12,streak+1):0;longest=Math.max(longest,streak);}
 return {activeDays,stressDays,droughtSeverity:demand>1?severity/demand:0,growingSatisfaction:demand>1?supply/demand:1,dryMonths,severeMonths,longestDrySeason:longest,actual};
}
// Diagnostic scoring is independent of the legacy categorical result.
export function evaluatePotentialEcosystems(t,p,water,options={}){
 const thermal=thermalIndicators(t),hydro=aridityIndicators(p,water.pet),moisture=vegetationWaterStress(t,p,water);
 const environment={...thermal,...hydro,...moisture,...treelinePotential(t),riparian:options.riparian??0};
 return {...scoreTerrestrialEcosystems(environment),environment};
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

/** Terrain proxy, not a soil survey. Heights are metres; distances are km. */
// Diagnostic indicators; classification thresholds remain unchanged.
export function ecologicalWaterIndicators(temperature,precipitation,water){
 const sum=a=>a.reduce((s,x)=>s+x,0),{annualPET:pet,annualAET:aet,annual:p,aridity}=aridityIndicators(precipitation,water.pet,water.aet);
 let growingPET=0,growingAET=0,streak=0,longest=0;
 for(let m=0;m<24;m++){const i=m%12;if(m<12&&temperature[i]>=5){growingPET+=water.pet[i];growingAET+=water.aet[i];}streak=water.pet[i]>0&&water.aet[i]<.5*water.pet[i]?Math.min(12,streak+1):0;longest=Math.max(longest,streak);}
 return {aridity,annualDemandSatisfaction:pet>0?aet/pet:null,growingDemandSatisfaction:growingPET>0?growingAET/growingPET:null,meanSoilSaturation:sum(water.soil)/12/water.capacityMm,consecutiveDeficitMonths:longest,snowmeltFraction:p>0?sum(water.snowmelt)/p:null,baseflowFraction:sum(water.runoff)>0?sum(water.baseflow)/sum(water.runoff):null};
}
export function terrainWaterCapacity(pack,i){
 const h=pack.heights[i],neighbors=pack.neighbors[i].filter(j=>pack.oceanMask?!pack.oceanMask[j]:pack.heights[j]>=0);
 if(!neighbors.length)return {capacityMm:150,slope:0,relativeHeightM:0,elevationM:h};
 const slope=Math.max(...neighbors.map(j=>Math.abs(h-pack.heights[j])/Math.max(1,km(pack.points[i],pack.points[j])*1000)));
 const relativeHeightM=h-neighbors.reduce((s,j)=>s+pack.heights[j],0)/neighbors.length;
 const samples=neighbors.map(j=>({height:pack.heights[j],distance:Math.max(1,km(pack.points[i],pack.points[j])*1000)}));
 const weight=samples.reduce((s,v)=>s+1/v.distance,0);
 const effectiveSlope=Math.sqrt(samples.reduce((s,v)=>s+((h-v.height)/v.distance)**2/v.distance,0)/weight);
 const effectiveRelativeHeight=h-samples.reduce((s,v)=>s+v.height/v.distance,0)/weight;
 const capacityMm=Math.max(60,Math.min(240,180-2200*effectiveSlope-Math.max(0,effectiveRelativeHeight)*.07+Math.min(60,Math.max(0,-effectiveRelativeHeight)*.12)));
 return {capacityMm,slope,relativeHeightM,effectiveSlope,effectiveRelativeHeight,elevationM:h};
}
// Climate-estimated habitat descriptions, deliberately distinct from official
// GET Level 3 identifiers: fire, soils, species and land use are not observed.
export const HABITATS=[
 ['rainforest','Tropical rainforests','熱帶雨林','#19743b','T1'],
 ['seasonal-forest','Tropical seasonal forests','熱帶季雨林','#52933c','T1'],
 ['montane-forest','Moist subtropical montane forests','濕潤亞熱帶山地森林','#397d67','T1'],
 ['boreal','Boreal and cold montane forests','寒帶與寒冷山地針葉林','#486f61','T2'],
 ['temperate-rainforest','Cool temperate rainforests','冷溫帶雨林','#327e6c','T2'],
 ['deciduous','Temperate broadleaf forests','溫帶落葉闊葉林','#669653','T2'],
 ['evergreen','Warm temperate evergreen forests','暖溫帶常綠闊葉林','#42894c','T2'],
 ['dry-shrub','Warm dry shrublands','暖地乾燥灌叢','#a49a58','T3'],
 ['seasonal-shrub','Seasonally dry temperate shrublands','溫帶季節乾燥灌叢','#aca373','T3'],
 ['woodland','Seasonal open woodlands','季節性疏林','#94a766','T4'],
 ['savanna','Tropical savannas','熱帶莽原','#bdbe6b','T4'],
 ['steppe','Dry temperate steppes','溫帶乾燥草原','#b8b38a','T4'],
 ['grassland','Subhumid grasslands','半濕潤草原','#a9bd79','T4'],
 ['hot-desert','Hot deserts','熱沙漠','#dcc18d','T5'],
 ['cold-desert','Cold deserts','寒冷沙漠','#c9bc9e','T5'],
 ['semi-desert','Semi-deserts','半沙漠','#c6be8a','T5'],
 ['tundra','Polar tundra','極地苔原','#a5b9a8','T6'],
 ['alpine','Alpine tundra and meadows','高山苔原與草甸','#9aaf9b','T6'],
 ['snow-ice','Persistent snow and ice','持續積雪與冰原','#e6ecec','T6'],
 ['wetland','Water-supported wetlands','河湖補水與沼澤濕地','#589e8a','TF1'],
 ['lake','Lakes','湖泊','#4e9ec3','F2'],
 ['shelf','Marine shelf','海洋大陸棚','#76bac8','M1'],
 ['ocean','Pelagic ocean waters','遠洋水域','#376e9d','M2'],
 ['deep-floor','Deep sea floors','深海海床','#264964','M3'],
];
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
