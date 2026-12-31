import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyHuman,validateHuman} from '../src/features/worldMap/humanGeography.ts';
import {paintCustomLayer,validateCustomLayers,resolveCustomLayer,paintReferencedCustomLayer,manageCustomLayers} from '../src/features/worldMap/customMapLayers.ts';

test('互斥筆刷轉移未鎖定疆域並保護鎖定項目',()=>{
 const layer={id:'test',name:'測試',distribution:'exclusive',mode:'free',reference:null,entries:[
 {id:1,name:'甲',color:'#112233',cells:[0]},
 {id:2,name:'乙',color:'#223344',cells:[1]},
 {id:3,name:'丙',color:'#334455',cells:[2],locked:true}]};
 const before=structuredClone(layer);
 const next=paintCustomLayer(layer,1,[1,2,3],4);
 assert.deepEqual(next.entries.map(e=>e.cells),[[0,1,3],[],[2]]);
 assert.deepEqual(layer,before);
 assert.throws(()=>paintCustomLayer(layer,3,[0],4),/鎖定/);
 assert.deepEqual(paintCustomLayer(next,1,[1],4,true).entries[0].cells,[0,3]);
 const overlap=paintCustomLayer({...layer,distribution:'overlap'},1,[1,2],4);
 assert.deepEqual(overlap.entries.map(e=>e.cells),[[0,1,2],[1],[2]]);
 assert.throws(()=>validateCustomLayers([{...overlap,distribution:'exclusive'}],4),/分布/);
 assert.throws(()=>paintCustomLayer(layer,1,[4],4),/地格/);
});

test('限制筆刷遵循國界，連動分布隨國界更新',()=>{
 const h={...emptyHuman(),states:[{id:1},{id:2}],state:[1,1,2,0]};
 const layer={id:'ref',name:'參照',distribution:'exclusive',mode:'restricted',reference:'states',entries:[
 {id:1,name:'甲',color:'#112233',cells:[0],referenceIds:[1]}]};
 assert.deepEqual(paintReferencedCustomLayer(layer,h,1,[1,2,3],4).entries[0].cells,[0,1]);
 const linked={...layer,mode:'linked'};
 assert.deepEqual(resolveCustomLayer(linked,h,4).entries[0].cells,[0,1]);
 assert.deepEqual(resolveCustomLayer(linked,{...h,state:[1,2,2,1]},4).entries[0].cells,[0,3]);
 assert.throws(()=>paintReferencedCustomLayer(linked,h,1,[1],4),/連動/);
 assert.throws(()=>resolveCustomLayer(linked,{...h,states:[{id:2}]},4),/不存在/);
});

test('自訂圖層管理保留原始快照並相容舊資料契約',()=>{
 const layer={id:'new',name:'新圖層',distribution:'exclusive',mode:'free',reference:null,entries:[]};
 const initial=manageCustomLayers([],{type:'createLayer',layer},4);
 const added=manageCustomLayers(initial,{type:'createEntry',layerId:'new',entry:{id:1,name:'甲',color:'#123456',cells:[0],locked:true}},4);
 assert.equal(initial[0].entries.length,0);
 assert.throws(()=>manageCustomLayers(added,{type:'removeLayer',layerId:'new'},4),/鎖定/);
 const unlocked=manageCustomLayers(added,{type:'patchEntry',layerId:'new',entryId:1,patch:{locked:false}},4);
 const renamed=manageCustomLayers(unlocked,{type:'renameLayer',layerId:'new',name:'新名稱'},4);
 assert.equal(renamed[0].name,'新名稱');
 const restored=JSON.parse(JSON.stringify({...emptyHuman(),customLayers:renamed}));
 assert.doesNotThrow(()=>validateHuman(restored,4));
 assert.doesNotThrow(()=>validateHuman(emptyHuman(),4));
 assert.deepEqual(manageCustomLayers(renamed,{type:'removeLayer',layerId:'new'},4),[]);
 assert.throws(()=>validateHuman({...restored,customLayers:[layer,layer]},4),/圖層/);
});

import {changeCustomGeography,changeHumanGeography} from './map-human.mjs';
test('刪除國家後清理連動圖層的參照及分布',()=>{
 const h={...emptyHuman(),states:[{id:1,name:'甲',color:'#112233',center:0,parent:0}],state:[1,1,0,0],customLayers:[{id:'ref',name:'連動',distribution:'exclusive',mode:'linked',reference:'states',entries:[{id:1,name:'甲',color:'#112233',cells:[0,1],referenceIds:[1]}]}]};
 const next=changeHumanGeography(h,{scalarMesh:{heights:[1,1,1,1],neighbors:[[1],[0,2],[1,3],[2]]}},'states',{type:'remove',id:1}).value;
 assert.deepEqual(next.customLayers[0].entries[0].referenceIds,[]);
 assert.deepEqual(next.customLayers[0].entries[0].cells,[]);
 assert.deepEqual(h.customLayers[0].entries[0].cells,[0,1]);
});

 test('自訂圖層備註遵循鎖定及資料驗證',()=>{
 const layer={id:'notes',name:'文化',distribution:'exclusive',mode:'free',reference:null,entries:[{id:1,name:'甲',color:'#123456',cells:[0]}]};
 const action={type:'patchEntry',layerId:'notes',entryId:1,patch:{notes:'世界觀備註'}};
 const next=manageCustomLayers([layer],action,4);
 assert.equal(next[0].entries[0].notes,'世界觀備註');
 assert.equal(layer.entries[0].notes,undefined);
 assert.throws(()=>manageCustomLayers(next,{...action,patch:{notes:'甲'.repeat(10001)}},4),/項目/);
 const locked=manageCustomLayers(next,{...action,patch:{locked:true}},4);
 assert.throws(()=>manageCustomLayers(locked,action,4),/鎖定/);
 });
