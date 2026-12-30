import test from 'node:test';
import assert from 'node:assert/strict';
import {changeHumanGeography,emptyHuman} from './map-human.mjs';

const heights=[20,22,24,-5];
const drawing={scalarMesh:{points:[[1,0,0],[0,1,0],[-1,0,0],[0,-1,0]],neighbors:[[1,3],[0,2],[1,3],[0,2]],heights}};
const go=(state,layer,action)=>changeHumanGeography(state,drawing,layer,action);

test('NEXUS territory and road operations round-trip through the FICTIO adapter',()=>{
  const complete=go(emptyHuman(),'states',{type:'add',point:[0,0]});
  assert.deepEqual(complete.value.state,[1,0,0,0]);
  const expanded=go(complete.value,'states',{type:'expand'}).value;
  assert.deepEqual(expanded.state,[1,1,1,0]);
  assert.deepEqual(complete.value.state,[1,0,0,0]);
  const provinces=go(expanded,'provinces',{type:'add',point:[0,0]}).value;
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

test('宗教分布可重疊，城鎮解除配置與關聯修改保留各自正文',()=>{
 let value=go(emptyHuman(),'religions',{type:'create',name:'海神信仰'}).value;
 value=go(value,'religions',{type:'create',name:'星象信仰'}).value;
 for(const id of [1,2])value=go(value,'religions',{type:'paint',id,points:[[0,0]],radius:2}).value;
 assert.deepEqual(value.religions.map(entry=>entry.cells),[[0],[0]]);
 value=go(value,'religions',{type:'paint',id:1,points:[[0,0]],radius:2,erase:true}).value;
 assert.deepEqual(value.religions.map(entry=>entry.cells),[[],[0]]);
 value=go(value,'landmarks',{type:'create',name:'海港',kind:'town'}).value;
 assert.equal(value.landmarks[0].center,null);
 value=go(value,'landmarks',{type:'place',id:1,point:[0,0]}).value;
 assert.equal(value.landmarks[0].center,0);
 assert.throws(()=>go(value,'landmarks',{type:'place',id:1,point:[-90,0]}),/陸地/);
 value=go(value,'landmarks',{type:'patch',id:1,patch:{locked:true,body:'城鎮歷史'}}).value;
 assert.throws(()=>go(value,'landmarks',{type:'unplace',id:1}),/鎖定/);
 value=go(value,'landmarks',{type:'patch',id:1,patch:{locked:false}}).value;
 value=go(value,'landmarks',{type:'unplace',id:1}).value;
 assert.equal(value.landmarks[0].body,'城鎮歷史');
 value=go(value,'landmarks',{type:'link',id:1,target:{layer:'religions',id:2}}).value;
 assert.deepEqual(value.religions[1].references,[{layer:'landmarks',id:1}]);
 assert.deepEqual(value.landmarks[0].references,[{layer:'religions',id:2}]);
 const restored=JSON.parse(JSON.stringify(value));
 const removed=go(restored,'religions',{type:'remove',id:2}).value;
 assert.deepEqual(removed.landmarks[0].references,[]);
 assert.equal(removed.landmarks[0].body,'城鎮歷史');
});
