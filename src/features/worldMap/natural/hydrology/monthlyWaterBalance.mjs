import {MONTH_DAYS} from '../climate/environment-indicators.mjs';
import {potentialEvapotranspiration} from '../climate/evapotranspiration.mjs';
import {monthlySolarRadiation} from '../climate/solarRadiation.mjs';
import {SEASONAL_WATER_PARAMETERS,snowfallFraction} from '../cryosphere/seasonalSnow.mjs';
import {layeredLandWaterStep,prepareLayeredLandWaterCoefficients} from './landWater.mjs';
import {ecologicalWaterIndicators} from './waterIndicators.mjs';
export function monthlyWaterBalance(temperature,precipitation,latitude,{capacityMm=150,...forcing}={}){
 const profile=forcing.soilProfile,capacity=profile?Math.max(1,1000*(profile.porosity-profile.wiltingPoint)*profile.depth*profile.rootable):Math.max(60,Math.min(240,capacityMm)),p=SEASONAL_WATER_PARAMETERS;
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
 const rootLiquid=Array(12).fill(0),deepLiquid=Array(12).fill(0),rootFrozen=Array(12).fill(0),deepFrozen=Array(12).fill(0),deepDrainage=Array(12).fill(0);
 const coefficients=temperature.map((t,m)=>{const dt=MONTH_DAYS[m]/waterSteps,c=prepareLayeredLandWaterCoefficients(capacity,t,slope,dt);if(profile){const rootShare=Math.min(1,.6/profile.depth);c.rootCapacity=capacity*rootShare;c.deepCapacity=capacity-c.rootCapacity;c.fieldCapacity=c.rootCapacity*(profile.fieldCapacity-profile.wiltingPoint)/(profile.porosity-profile.wiltingPoint);c.deepTarget=c.fieldCapacity;c.capillaryLimit=c.rootCapacity*.005*dt;c.deepReturnLimit=c.deepCapacity*.03*dt;c.infiltrationLimit=profile.conductivity*24*dt*(1-.95*c.frozen);c.deepDrainFraction=-Math.expm1(-dt*Math.min(1,profile.conductivity/5)/90)*(1-c.frozen);const rock=Math.max(.01,profile.rockPermeability??1);c.rechargeFraction*=Math.min(1,rock/2)*(1-c.frozen);c.deepDrainFraction*=Math.min(1,rock/2);c.baseflowFraction=-Math.expm1(-dt/(120+180/(1+rock)));}return c;});
 let ice=0, frozenRoot=0,frozenDeep=0;
 let storage=Math.min(capacity/2,coefficients[0].rootCapacity),deep=0,snowpack=0,groundwaterStorage=0,groundwaterClosure=0,years=0,converged=false,soilClosure=0,snowClosure=0,previousAccumulation=null,previousMinimum=null,perennialAccumulation=false;
 for(let year=0;year<p.maxYears;year++){
  const startFrozenRoot=frozenRoot,startFrozenDeep=frozenDeep,startRoot=storage,startDeep=deep,startSnow=snowpack,startGroundwater=groundwaterStorage;let minimumSnow=snowpack;
  for(let m=0;m<12;m++){
   const initialSoil=storage+deep,initialSnow=snowpack,initialGroundwater=groundwaterStorage,initialIce=ice,precip=precipitation[m];
   snowfall[m]=precip*snowfallFraction(temperature[m]);rainfall[m]=precip-snowfall[m];
   const steps=waterSteps,dt=MONTH_DAYS[m]/steps;
   let monthMinimum=snowpack;iceMelt[m]=0;
   for(const field of [aet,runoff,quickRunoff,overflowRunoff,infiltration,recharge,baseflow,capillaryReturn,deepReturn,snowmelt,deepDrainage])field[m]=0;
   for(let sub=0;sub<steps;sub++){
    snowpack+=snowfall[m]/steps;
    const melt=Math.min(snowpack,meltPotential[m]/steps);snowpack-=melt;snowmelt[m]+=melt;
    const thaw=separateIce?Math.min(ice,Math.max(0,meltPotential[m]/steps-melt)*2):0;ice-=thaw;iceMelt[m]+=thaw;monthMinimum=Math.min(monthMinimum,snowpack);
    const c=coefficients[m],target=c.frozen,rate=-Math.expm1(-dt/10);
    const rootTransfer=(storage*target-frozenRoot)*rate,deepTransfer=(deep*target-frozenDeep)*rate*.35;
    frozenRoot+=rootTransfer;frozenDeep+=deepTransfer;
    const active={...c,rootCapacity:Math.max(1e-6,c.rootCapacity-frozenRoot),deepCapacity:Math.max(0,c.deepCapacity-frozenDeep),fieldCapacity:Math.max(0,c.fieldCapacity-frozenRoot),deepTarget:Math.max(0,c.deepTarget-frozenRoot),frozen:0};
    const step=layeredLandWaterStep(storage-frozenRoot,deep-frozenDeep,groundwaterStorage,rainfall[m]/steps+melt+thaw,pet[m]/steps,capacity,temperature[m],slope,dt,.25,active);
    step.storage+=frozenRoot;step.deep+=frozenDeep;
    storage=step.storage;deep=step.deep;groundwaterStorage=step.groundwater;
    aet[m]+=step.aet;runoff[m]+=step.runoff;quickRunoff[m]+=step.quick;overflowRunoff[m]+=step.overflow;infiltration[m]+=step.infiltration;recharge[m]+=step.recharge;baseflow[m]+=step.baseflow;capillaryReturn[m]+=step.capillaryReturn;deepReturn[m]+=step.deepReturn;deepDrainage[m]+=step.deepDrainage??0;
    minimumSnow=Math.min(minimumSnow,snowpack);
   }
   permanentIce[m]=ice;permanentIceChange[m]=ice-initialIce;
   // Minimum seasonal stock within the month, before annual firn transfer.
   minimumSnowByMonth[m]=monthMinimum;
   rootSoil[m]=storage;deepSoil[m]=deep;rootFrozen[m]=frozenRoot;deepFrozen[m]=frozenDeep;rootLiquid[m]=storage-rootFrozen[m];deepLiquid[m]=deep-deepFrozen[m];groundwater[m]=groundwaterStorage;groundwaterChange[m]=groundwaterStorage-initialGroundwater;
   soil[m]=storage+deep;snow[m]=snowpack;storageChange[m]=storage+deep-initialSoil;snowChange[m]=snowpack-initialSnow;
   budgetError[m]=precip-aet[m]-runoff[m]-storageChange[m]-snowChange[m]-groundwaterChange[m]-permanentIceChange[m];
   minimumSnow=Math.min(minimumSnow,snowpack);
  }
  if(separateIce){const transfer=Math.max(0,minimumSnow);snowpack-=transfer;ice+=transfer;snow[11]=snowpack;snowChange[11]-=transfer;permanentIce[11]=ice;permanentIceChange[11]+=transfer;}
  years=year+1;groundwaterClosure=Math.abs(groundwaterStorage-startGroundwater);soilClosure=Math.abs(storage-startRoot)+Math.abs(deep-startDeep)+Math.abs(frozenRoot-startFrozenRoot)+Math.abs(frozenDeep-startFrozenDeep);const accumulation=snowpack-startSnow;snowClosure=Math.abs(accumulation);
  // Stable positive annual accumulation is a separate regime, not periodic snow closure.
  perennialAccumulation=previousAccumulation!==null&&previousMinimum>p.closureMm&&minimumSnow>p.closureMm&&accumulation>p.closureMm&&Math.abs(accumulation-previousAccumulation)<=p.closureMm;
  converged=soilClosure<=p.closureMm&&groundwaterClosure<=p.closureMm&&snowClosure<=p.closureMm;
  if(converged||(soilClosure<=p.closureMm&&groundwaterClosure<=p.closureMm&&perennialAccumulation))break;
  previousAccumulation=accumulation;previousMinimum=minimumSnow;
 }
 const result={capacityMm:capacity,rootCapacityMm:coefficients[0].rootCapacity,deepCapacityMm:coefficients[0].deepCapacity,rootLiquid,deepLiquid,rootFrozen,deepFrozen,deepDrainage,permanentIce,permanentIceChange,minimumSnow:minimumSnowByMonth,iceMelt,pet,aet,runoff,soil,rootSoil,deepSoil,capillaryReturn,deepReturn,snow,storageChange,snowChange,snowfall,rainfall,snowmelt,groundwater,groundwaterChange,quickRunoff,overflowRunoff,infiltration,recharge,baseflow,annualDeficit:pet.reduce((s,x,m)=>s+Math.max(0,x-aet[m]),0),snowAccumulationMm:snowChange.reduce((s,x)=>s+x,0),seasonalDiagnostics:{years,converged,perennialAccumulation,soilClosureMm:soilClosure,groundwaterClosureMm:groundwaterClosure,snowClosureMm:snowClosure,maxBudgetErrorMm:Math.max(...budgetError.map(Math.abs))}};
 result.waterIndicators=ecologicalWaterIndicators(temperature,precipitation,result);return result;
}
