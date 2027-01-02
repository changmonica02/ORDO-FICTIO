import test from 'node:test';
import assert from 'node:assert/strict';
import {regionalNeighborhood} from '../experiments/spherical-grid/ecosystem-regional.mjs';
const point=x=>[Math.cos(x/6371),Math.sin(x/6371),0];
const pack={points:[point(0),point(10),point(19),point(40)],neighbors:[[1],[0,2],[1,3],[2]],heights:[0,0,0,0],catchmentAreas:[1,1,1,1]};
test('physical distance reaches multiple rings without crossing excluded cells',()=>{
 assert.deepEqual([...regionalNeighborhood(pack,0,20,()=>true).keys()],[0,1,2]);
 assert.deepEqual([...regionalNeighborhood(pack,0,20,i=>i!==1).keys()],[0]);
});
