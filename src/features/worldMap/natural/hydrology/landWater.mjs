export function soilMoistureStress(storage,capacity){
 return Math.max(0,Math.min(1,storage/(.5*capacity)));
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
 const saturation=Math.max(0,Math.min(1,storage/Math.max(1e-6,capacity))),frozen=prepared?.frozen??Math.max(0,Math.min(1,-temperature/5));
 const quickBase=prepared?.quickBase??(p.minimumQuickFraction+p.slopeGain*Math.max(0,Math.min(1,slope/.08)));
 const quickFraction=Math.min(.95,quickBase+p.saturationGain*saturation**3+p.frozenGain*frozen);
 const infiltration=Math.min(water*(1-quickFraction),prepared?.infiltrationLimit??Infinity),quick=water-infiltration;
 storage+=infiltration;
 const overflow=Math.max(0,storage-capacity);storage-=overflow;
 const fieldCapacity=prepared?.fieldCapacity??capacity*p.fieldCapacityFraction;
 const capillaryReturn=Math.min(groundwater,Math.max(0,fieldCapacity-storage),prepared?.capillaryLimit??capacity*.005*days)*(1-frozen);
 groundwater-=capillaryReturn;storage+=capillaryReturn;
 const aet=Math.min(storage*(1-frozen),pet*soilMoistureStress(storage*(1-frozen),Math.max(1e-6,prepared?.fieldCapacity??capacity)));storage-=aet;
 const recharge=Math.max(0,storage-fieldCapacity)*(prepared?.rechargeFraction??(1-Math.exp(-days/p.rechargeDays)))*(1-frozen);
 storage-=recharge;
 const baseflow=deferRelease?0:groundwater*(prepared?.baseflowFraction??(1-Math.exp(-days/p.baseflowDays)));
 groundwater+=recharge-baseflow;
 out.deepDrainage=0;out.storage=storage;out.groundwater=groundwater;out.aet=aet;out.quick=quick;out.overflow=overflow;out.infiltration=infiltration;out.recharge=recharge;out.baseflow=baseflow;out.capillaryReturn=capillaryReturn;out.runoff=quick+overflow+baseflow;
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
 const drain=result.deep*fraction;result.deep-=drain;result.groundwater+=drain;result.recharge+=drain;result.deepDrainage=(result.deepDrainage??0)+drain;
}
export function releaseSlowLandWater(result,baseflowFraction,deepDrainFraction){
 const base=result.groundwater*baseflowFraction;result.groundwater-=base;result.baseflow+=base;result.runoff+=base;
 releaseDeepDrain(result,deepDrainFraction);return result;
}
