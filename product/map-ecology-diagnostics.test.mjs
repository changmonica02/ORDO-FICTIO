import test from 'node:test';
import assert from 'node:assert/strict';
import {habitatDiagnostics} from '../experiments/spherical-grid/pack-ecosystems.mjs';
import {vegetationWaterStress,ecologicalThermalIndicators} from '../experiments/spherical-grid/ecosystem-water.mjs';
test('habitat diagnostics preserve isolated habitats and area',()=>{
 const pack={catchmentAreas:[10,20,30],neighbors:[[1],[0,2],[1]]};
 const habitat=Uint8Array.of(1,1,2);
 const d=habitatDiagnostics(pack,habitat);
 assert.deepEqual(d.counts,{1:2,2:1});
 assert.deepEqual(d.areasKm2,{1:30,2:30});
 assert.deepEqual(d.isolated,{2:1});
 assert.deepEqual([...habitat],[1,1,2]);
});
test('dry season spans the year boundary',()=>{
 const t=Array(12).fill(25),p=Array(12).fill(100),pet=Array(12).fill(100),aet=pet.slice(),soil=Array(12).fill(100);
 for(const m of [10,11,0,1]){aet[m]=20;soil[m]=10;}
 const d=vegetationWaterStress(t,p,{pet,aet,soil,capacityMm:150});
 assert.equal(d.longestDrySeason,4);
 assert.equal(d.severeMonths,4);
});
test('monthly growing degree days use calendar days',()=>{
 assert.equal(ecologicalThermalIndicators(Array(12).fill(10)).degreeDays5,1825);
});
