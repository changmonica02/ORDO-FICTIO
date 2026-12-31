import test from 'node:test';
import assert from 'node:assert/strict';
import {changeHumanGeography,emptyHuman} from './map-human.mjs';

const heights=[20,22,24,-5];
const drawing={scalarMesh:{points:[[1,0,0],[0,1,0],[-1,0,0],[0,-1,0]],neighbors:[[1,3],[0,2],[1,3],[0,2]],heights}};
const go=(state,layer,action)=>changeHumanGeography(state,drawing,layer,action);

test('NEXUS territory and road operations round-trip through the FICTIO adapter',()=>{
  const complete=go(emptyHuman(),'states',{type:'add',point:[0,0]});
  assert.deepEqual(complete.value.state,[1,1,1,0]);
  const expanded=go(complete.value,'states',{type:'expand'}).value;
  assert.deepEqual(expanded.state,[1,1,1,0]);
  assert.deepEqual(complete.value.state,[1,1,1,0]);
  const provinces=go(expanded,'provinces',{type:'add',point:[0,0]}).value;
  assert.equal(provinces.provinces[0].parent,1);
  assert.deepEqual(go(provinces,'states',{type:'expand'}).value.provinces,provinces.provinces);
  assert.throws(()=>go(provinces,'states',{type:'remove',id:1}),/既有省份/);
  assert.throws(()=>go(provinces,'states',{type:'add',point:[-90,0]}),/陸地/);
  const road=go(provinces,'roads',{type:'add',point:[0,0]});
  assert.equal(road.roadStart,0);
  assert.equal(road.value,provinces);
  const painted=go(provinces,'roads',{type:'add',point:[180,0],start:road.roadStart}).value;
  assert.equal(painted.roads[0].geometry.length,3);
  assert.equal('cells' in painted.roads[0],false);
  const reloaded=JSON.parse(JSON.stringify(painted));
  assert.equal(go(reloaded,'roads',{type:'rename',id:1,value:'商路'}).value.roads[0].name,'商路');
  assert.equal(reloaded.roads[0].name,'道路 1');
});

test('城鎮解除配置與地標關聯保留各自正文',()=>{
 let value=go(emptyHuman(),'landmarks',{type:'create',name:'海港',kind:'town'}).value;
 assert.equal(value.landmarks[0].center,null);
 value=go(value,'landmarks',{type:'place',id:1,point:[0,0]}).value;
 assert.equal(value.landmarks[0].center,0);
 assert.throws(()=>go(value,'landmarks',{type:'place',id:1,point:[-90,0]}),/陸地/);
 value=go(value,'landmarks',{type:'patch',id:1,patch:{locked:true,body:'城鎮歷史'}}).value;
 assert.throws(()=>go(value,'landmarks',{type:'unplace',id:1}),/鎖定/);
 value=go(value,'landmarks',{type:'patch',id:1,patch:{locked:false}}).value;
 value=go(value,'landmarks',{type:'unplace',id:1}).value;
 assert.equal(value.landmarks[0].body,'城鎮歷史');
 value=go(value,'landmarks',{type:'create',name:'燈塔',kind:'site'}).value;
 value=go(value,'landmarks',{type:'link',id:1,target:{layer:'landmarks',id:2}}).value;
 assert.deepEqual(value.landmarks[1].references,[{layer:'landmarks',id:1}]);
 assert.deepEqual(value.landmarks[0].references,[{layer:'landmarks',id:2}]);
 const restored=JSON.parse(JSON.stringify(value));
 const removed=go(restored,'landmarks',{type:'remove',id:2}).value;
 assert.deepEqual(removed.landmarks[0].references,[]);
 assert.equal(removed.landmarks[0].body,'城鎮歷史');
});

test('新增國家重新分配未鎖定領土，但不能佔用省份或生成鎖定國境',()=>{
 const first=go(emptyHuman(),'states',{type:'add',point:[0,0]}).value;
 const protectedProvince=go(first,'provinces',{type:'add',point:[90,0]}).value;
 assert.throws(()=>go(protectedProvince,'states',{type:'add',point:[90,0]}),/保護/);
 const second=go(protectedProvince,'states',{type:'add',point:[180,0]}).value;
 assert.equal(second.state[1],1);
 assert.equal(second.state[2],2);
 assert.deepEqual(second.province,protectedProvince.province);
 const locked=go(first,'states',{type:'lock',id:1,value:'generation'}).value;
 assert.throws(()=>go(locked,'states',{type:'add',point:[90,0]}),/保護/);
});

test('省份自由筆刷同步國界且保護完整鎖定國家與中心',()=>{
 const angles=[0,1,2,3,4].map(v=>v*Math.PI/180);
 const d={scalarMesh:{points:angles.map(a=>[Math.cos(a),Math.sin(a),0]),heights:[1,1,1,1,1],neighbors:[[1],[0,2],[1,3],[2,4],[3]]}};
 const one={id:1,name:'甲',color:'#888888',center:0,parent:0},two={id:2,name:'乙',color:'#999999',center:4,parent:0},province={...one,parent:1};
 const h={...emptyHuman(),states:[one,two],state:[1,1,2,2,2],provinces:[province],province:[1,0,0,0,0]};
 const paint=(value,free)=>changeHumanGeography(value,d,'provinces',{type:'paint',id:1,points:[[2,0]],radius:1.1,free}).value;
 assert.deepEqual(paint(h,false).state,h.state);
 assert.deepEqual(paint(h,true).state,[1,1,1,1,2]);
 assert.deepEqual(paint(h,true).province,[1,1,1,1,0]);
 assert.deepEqual(paint({...h,states:[one,{...two,lock:'full'}]},true).state,h.state);
});

test('路線使用可跨海的座標控制點，不儲存舊地格並支援編輯鎖定',()=>{
 const geometry=[[0,0],[-90,0],[180,0]];
 const created=go(emptyHuman(),'roads',{type:'createRoad',geometry}).value;
 assert.deepEqual(created.roads[0].geometry,geometry);
 assert.equal('cells' in created.roads[0],false);
 const changed=go(created,'roads',{type:'roadGeometry',id:1,geometry:[[0,0],[-89,1],[170,5]]}).value;
 assert.deepEqual(changed.roads[0].geometry[1],[-89,1]);
 const locked=go(changed,'roads',{type:'lock',id:1,value:'full'}).value;
 assert.throws(()=>go(locked,'roads',{type:'roadGeometry',id:1,geometry}),/鎖定/);
 assert.throws(()=>go(locked,'roads',{type:'remove',id:1}),/鎖定/);
});

 test('省份中心合法但其他地格跨越國界時拒絕無效資料',()=>{
 const first=go(emptyHuman(),'states',{type:'add',point:[0,0]}).value;
 const second=go(first,'states',{type:'add',point:[180,0]}).value;
 const valid=go(second,'provinces',{type:'add',point:[0,0]}).value;
 const invalid={...valid,province:valid.province.map((id,i)=>i===2?1:id)};
 assert.throws(()=>go(invalid,'provinces',{type:'rename',id:1,value:'測試'}),/Invalid province territory parent/);
 assert.equal(go(valid,'provinces',{type:'rename',id:1,value:'測試'}).value.provinces[0].name,'測試');
 });

test('obsolete built-in layers are unavailable',()=>{
 const value=emptyHuman();
 for(const layer of ['cultures','religions']){assert.equal(layer in value,false);assert.throws(()=>go(value,layer,{type:'create',name:'舊圖層'}),/人文圖層無效/);}
 assert.equal('culture' in value,false);
});
