import test from 'node:test';
import assert from 'node:assert/strict';
import {changeHumanGeography,emptyHuman} from './map-human.mjs';

const heights=[20,22,24,-5];
const drawing={scalarMesh:{points:[[1,0,0],[0,1,0],[-1,0,0],[0,-1,0]],neighbors:[[1,3],[0,2],[1,3],[0,2]],heights}};
const go=(state,layer,action)=>changeHumanGeography(state,drawing,layer,action);

test('NEXUS territory and road operations round-trip through the FICTIO adapter',()=>{
  const complete=go(emptyHuman(),'states',{type:'add',point:[0,0]});
  assert.deepEqual(complete.value.state,[1,1,1,0]);
  const provinces=go(complete.value,'provinces',{type:'add',point:[0,0]}).value;
  assert.equal(provinces.provinces[0].parent,1);
  assert.deepEqual(go(provinces,'states',{type:'expand'}).value.provinces,provinces.provinces);
  assert.throws(()=>go(provinces,'states',{type:'remove',id:1}),/既有省份/);
  assert.throws(()=>go(provinces,'cultures',{type:'add',point:[-90,0]}),/陸地/);
  const road=go(provinces,'roads',{type:'add',point:[0,0]});
  assert.equal(road.roadStart,0);
  assert.equal(road.value,provinces);
  const painted=go(provinces,'roads',{type:'add',point:[180,0],start:road.roadStart}).value;
  assert.deepEqual(painted.roads[0].cells,[0,1,2]);
  const reloaded=JSON.parse(JSON.stringify(painted));
  assert.equal(go(reloaded,'roads',{type:'rename',id:1,value:'商路'}).value.roads[0].name,'商路');
  assert.equal(reloaded.roads[0].name,'道路 1');
});
