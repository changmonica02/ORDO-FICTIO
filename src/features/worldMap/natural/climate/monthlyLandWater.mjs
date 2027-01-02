import {monthlyWaterBalance} from '../hydrology/monthlyWaterBalance.mjs';
import {prepareLandWaterTerrain} from './moistureTransport.mjs';
export function attachMonthlyLandWater(grid,context,months,{waterSteps=80,useSolverPet=false,separateIce=false}={}){
 if(months.length!==12)throw Error('Land water requires twelve months');
 const n=grid.points.length,{landCapacity,slope}=context.landWaterTerrain??(context.landWaterTerrain=prepareLandWaterTerrain(grid,context));
 const keys=['pet','aet','runoff','soil','snow','storageChange','snowChange','snowfall','rainfall','snowmelt','groundwater','groundwaterChange','quickRunoff','overflowRunoff','infiltration','recharge','baseflow','rootSoil','deepSoil','capillaryReturn','deepReturn','evaporativeDemand','permanentIce','permanentIceChange','minimumSnow','iceMelt'];
 const result=months.map(m=>({...m,landWater:{...Object.fromEntries(keys.map(k=>[k,new Float64Array(n)])),capacityMm:landCapacity},aet:new Float32Array(n)}));
 for(let i=0;i<n;i++)if(!context.oceanMask[i]){
  const w=monthlyWaterBalance(months.map(m=>m.temperature[i]),months.map(m=>m.precipitation[i]),context.latitude[i],{capacityMm:landCapacity[i],effectiveSlope:slope[i],elevationM:Math.max(0,grid.heights[i]*100),relativeHumidity:months.map(m=>m.relativeHumidity[i]),windMps:months.map(m=>m.windMps[i]),waterSteps,separateIce,...(useSolverPet?{petOverride:months.map(m=>m.pet[i])}:{})});
  for(let m=0;m<12;m++){for(const k of keys)result[m].landWater[k][i]=(k==='evaporativeDemand'?w.pet:w[k])[m];result[m].aet[i]=w.aet[m];}
 }
 for(let m=0;m<12;m++){
  let balance=0,recyclingMismatch=0,absoluteMismatch=0,maxMismatch=0,total=0,maxCellError=0,iceChange=0,iceStock=0;
  const evaporationMismatch=new Float64Array(n),waterBalanceResidual=new Float64Array(n);
  for(let i=0;i<n;i++)if(!context.oceanMask[i]){const w=result[m].landWater,a=grid.areas[i],error=months[m].precipitation[i]-w.aet[i]-w.runoff[i]-w.storageChange[i]-w.snowChange[i]-w.groundwaterChange[i]-w.permanentIceChange[i];if(!Number.isFinite(error)||Math.abs(error)>1e-6)throw Error('Invalid land water closure at '+i);iceChange+=a*w.permanentIceChange[i];iceStock+=a*w.permanentIce[i];balance+=a*error;maxCellError=Math.max(maxCellError,Math.abs(error));const mismatch=w.aet[i]-(months[m].landEvaporation?.[i]??0);evaporationMismatch[i]=mismatch;waterBalanceResidual[i]=error;recyclingMismatch+=a*mismatch;absoluteMismatch+=a*Math.abs(mismatch);maxMismatch=Math.max(maxMismatch,Math.abs(mismatch));if(useSolverPet&&Math.abs(w.pet[i]-months[m].pet[i])>1e-9)throw Error('Inconsistent solver PET '+i);total+=a;}
  result[m].landWaterDiagnostics={evaporationMismatch,waterBalanceResidual};
  result[m].diagnostics={...result[m].diagnostics,permanentIceMeanMm:iceStock/Math.max(1,total),permanentIceChangeMeanMm:iceChange/Math.max(1,total),landWaterBudgetMeanMm:balance/Math.max(1,total),landWaterMaxCellErrorMm:maxCellError,landAtmosphereEvaporationMismatchMm:recyclingMismatch/Math.max(1,total),landAtmosphereAbsoluteMismatchMm:absoluteMismatch/Math.max(1,total),landAtmosphereMaxCellMismatchMm:maxMismatch};
 }
 return result;
}
