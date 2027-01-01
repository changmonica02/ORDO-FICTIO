import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyKoppen,koppenTransitionIndicators} from '../experiments/spherical-grid/koppen-climate.mjs';
import {climateIndicators,aridityIndicators,thermalIndicators} from '../experiments/spherical-grid/environment-indicators.mjs';
const fill=x=>Array(12).fill(x);
test('representative Koppen climates',()=>{
 for(const [t,p,code] of [[fill(25),fill(100),'Af'],[fill(25),fill(0),'BWh'],[fill(15),fill(100),'Cfb'],[fill(5),fill(100),'ET'],[fill(-5),fill(100),'EF'],[fill(25),[20,...Array(11).fill(200)],'Am']])assert.equal(classifyKoppen(t,p),code);
});
test('mirrored hemispheres retain seasonal classification',()=>{
 const t=[5,6,9,13,18,23,25,24,20,15,10,6],p=[100,100,80,50,20,10,5,10,20,50,80,100];
 const rotate=a=>a.slice(6).concat(a.slice(0,6));
 assert.equal(classifyKoppen(t,p,{latitude:40}),'Csa');
 assert.equal(classifyKoppen(rotate(t),rotate(p),{latitude:-40}),'Csa');
 assert.equal(climateIndicators(fill(20),p,{latitude:-40}).summer[0],9);
});
test('signed boundaries and zero demand',()=>{
 assert.equal(koppenTransitionIndicators(fill(18),fill(60)).tropicalMarginC,0);
 assert.equal(koppenTransitionIndicators(fill(18),fill(60)).rainforestMarginMm,0);
 assert.equal(aridityIndicators(fill(0),fill(0)).aridity,null);
 assert.equal(thermalIndicators(fill(10)).degreeDays5,1825);
 assert.throws(()=>climateIndicators(fill(10),fill(10),{latitude:91}),RangeError);
});
