import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareColumnThermodynamics} from '../src/features/worldMap/natural/atmosphere/columnThermodynamics.mjs';
import {verticalColumnPhysics,turbulentColumnPhysics,landEvaporativeDemand} from '../src/features/worldMap/natural/atmosphere/steadyColumnPhysics.mjs';
import {steadyMoisture,subgridCondensation,generateSteadyClimate} from '../src/features/worldMap/natural/climate/steady-climate.mjs';
import {climateContext} from '../src/features/worldMap/natural/climate/climateContext.mjs';
import {localBasis} from '../src/features/worldMap/core/surfaceAtmosphere.mjs';
import {generate} from '../experiments/spherical-grid/grid.mjs';
import {generateSphericalPack,samplePackClimate} from '../experiments/spherical-grid/spherical-pack.mjs';
import {preparePackWater} from '../src/features/worldMap/natural/hydrology/packWaterTransfer.mjs';

test('projected vertical mass has physical thermal sign and stable dry air mixes less',()=>{
 const c=prepareColumnThermodynamics(25),v=(m,prior=0)=>verticalColumnPhysics(c.lower,c.upper,c.surfacePressure,m,0,prior);
 const rise=v(150),sink=v(-150,.2),idle=v(0,.25);
 assert.ok(rise.deltaL<0&&sink.deltaL>0);
 assert.ok(rise.capL<c.lower.capacity&&sink.capL>c.lower.capacity);
 assert.equal(idle.capL,c.lower.capacity);
 const stable=turbulentColumnPhysics(20,15,.3,0,0,0,0,0),active=turbulentColumnPhysics(2,15,1,.03,.1,.3,.3,.2);
 assert.ok(active.mixing>stable.mixing&&active.sigmaL>stable.sigmaL&&active.fallL>stable.fallL);
 assert.equal(subgridCondensation(.6,stable.sigmaL,1),0);
 const pet=landEvaporativeDemand(.2,0,0,20,2,8,.45);
 assert.ok(pet.pet<=pet.energy&&pet.pet<=pet.potential);
});
function fixture(){
 const grid=generate(3);
 grid.heights=Float64Array.from(grid.points,p=>p[0]>.15?12: -25);
 const ocean=Uint8Array.from(grid.heights,h=>h<0?1:0);
 return {grid,ocean,context:climateContext(grid,ocean)};
}
test('two-layer four-reservoir local solver conserves water and respects PET/supply',()=>{
 const {grid,ocean,context}=fixture(),n=grid.points.length;
 const t=new Float64Array(n).fill(24),winds=grid.points.map(p=>localBasis(p).east.map(v=>v*3)),supply=new Float64Array(n).fill(12);
 const r=steadyMoisture(grid,context,t,t,winds,0,{landWaterSupply:supply});
 console.log('steady-local',JSON.stringify(r.diagnostics));
 assert.ok(r.diagnostics.converged);
 const unfinished=steadyMoisture(grid,context,t,t,winds,0,{maxIterations:1,landWaterSupply:supply});
 assert.equal(unfinished.diagnostics.converged,false);
 assert.throws(()=>steadyMoisture(grid,context,t,t,winds,0,{landWaterSupply:new Float64Array(n).fill(-1)}),/Invalid land water supply/);
 assert.ok(r.diagnostics.residual<1e-7&&r.diagnostics.relativeBudgetError<1e-7&&r.diagnostics.massResidual<1e-7);
 for(let i=0;i<n;i++){
  for(const field of [r.water,r.upper,r.cloudLower,r.cloudUpper,r.precipitation,r.pet,r.landEvaporation,r.oceanEvaporation])assert.ok(Number.isFinite(field[i])&&field[i]>=0);
  assert.ok(Math.abs(r.cloud[i]-r.cloudLower[i]-r.cloudUpper[i])<1e-9);
  assert.ok(r.landEvaporation[i]<=Math.min(r.pet[i],supply[i])+1e-9);
  assert.ok(r.landEvaporation[i]<=31*r.landEnergyMmPerDay[i]+1e-9);
  assert.ok(r.relativeHumidity[i]<=1);
  assert.ok(Math.abs(r.columnDiagnostics.cellWaterResidual[i])<=r.columnDiagnostics.cellResidual[i]+1e-12);
  if(ocean[i])assert.equal(r.landEvaporation[i],0);
 }
});
test('local annual coupling preserves PET and exposes grid/pack water mismatch',()=>{
 const {grid,ocean}=fixture();
 const c=generateSteadyClimate(grid,ocean,{integrateLandWater:true});
 assert.equal(c.months.length,12);
 assert.ok(c.parameters.landAtmosphereConverged&&c.parameters.landAtmosphereResidual<.01);
 for(const m of c.months){
  assert.ok(m.diagnostics.converged);
  assert.ok(m.diagnostics.landWaterMaxCellErrorMm<1e-6);
  for(let i=0;i<grid.points.length;i++){
   assert.equal(m.pet[i],m.landWater.pet[i]);
   assert.ok(m.landWater.aet[i]<=m.pet[i]+1e-9);
   assert.ok(Math.abs(m.landWaterDiagnostics.evaporationMismatch[i]-(m.landWater.aet[i]-m.landEvaporation[i]))<1e-9);
  }
 }
 const pack=generateSphericalPack(grid,{detail:1,oceanMask:ocean}),monthly=samplePackClimate(pack,c);
 const terrains=pack.points.map(()=>({capacityMm:150}));
 const transfer=preparePackWater(pack,c,monthly,terrains,null);
 assert.equal(transfer.waterTransferDiagnostics.length,12);
 console.log("pack diagnostics",JSON.stringify(transfer.waterTransferDiagnostics.map(d=>({max:d.maxCellClosureMm,pet:d.residualM3.pet}))));
 assert.ok(transfer.waterTransferDiagnostics.every(d=>d.maxIntrinsicCellClosureMm<1e-6&&Number.isFinite(d.residualM3.pet)));
 const n=pack.points.length,field=x=>new Float64Array(n).fill(x);
 const soil={soilDepth:field(.8),rootableFraction:field(.8),porosity:field(.45),fieldCapacity:field(.30),wiltingPoint:field(.12),saturatedConductivity:field(10)};
 const recomputed=preparePackWater(pack,c,monthly,terrains,null,soil);
 assert.ok(recomputed.waterTransferDiagnostics.every(d=>d.mode==='recomputed-with-pack-soil'&&d.maxIntrinsicCellClosureMm<1e-6));
 console.log('steady-annual',JSON.stringify(c.parameters));
});
