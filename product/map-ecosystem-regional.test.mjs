import test from 'node:test';
import assert from 'node:assert/strict';
import {regionalNeighborhood,regionalCandidate} from '../experiments/spherical-grid/ecosystem-regional.mjs';
const point=x=>[Math.cos(x/6371),Math.sin(x/6371),0];
const pack={points:[point(0),point(10),point(19),point(40)],neighbors:[[1],[0,2],[1,3],[2]],heights:[0,0,0,0],catchmentAreas:[1,1,1,1]};
const e={mean:20,cold:15,growingSatisfaction:.7,longestDrySeason:3,aridity:.6,riparian:0};
const profile=(a,b,environment=e)=>({best:a>=b?'T2':'T4',transition:Math.abs(a-b)<=.12,environment,candidates:[{code:'T2',score:a},{code:'T4',score:b}].sort((x,y)=>y.score-x.score)});
test('physical distance reaches multiple rings without crossing excluded cells',()=>{
 assert.deepEqual([...regionalNeighborhood(pack,0,20,()=>true).keys()],[0,1,2]);
 assert.deepEqual([...regionalNeighborhood(pack,0,20,i=>i!==1).keys()],[0]);
});
test('regional context only resolves locally viable close candidates',()=>{
 const neighbors=[profile(.1,.95),profile(.1,.95),profile(.1,.95)];
 assert.equal(regionalCandidate(pack,0,[profile(.71,.70),...neighbors],()=>true),'T4');
 assert.equal(regionalCandidate(pack,0,[profile(.9,.1),...neighbors],()=>true),'T2');
 assert.equal(regionalCandidate(pack,0,[profile(.71,.70),...neighbors.map(()=>profile(.1,.95,{...e,mean:5}))],()=>true),'T2');
 assert.equal(regionalCandidate(pack,0,[profile(.71,.70),...neighbors],i=>i!==1),'T2');
});
