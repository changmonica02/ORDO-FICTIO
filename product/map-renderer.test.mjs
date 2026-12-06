import test from 'node:test';
import assert from 'node:assert/strict';
import {drawMap,requestMap} from './map.mjs';

test('地圖顯示可切換風格、地形色帶、河流與湖泊',()=>{
  const calls=[];
  const context={
    fillRect(...args){calls.push(['fillRect',...args]);},beginPath(){calls.push(['beginPath']);},
    moveTo(...args){calls.push(['moveTo',...args]);},lineTo(...args){calls.push(['lineTo',...args]);},
    closePath(){calls.push(['closePath']);},fill(){calls.push(['fill',this.fillStyle]);},
    stroke(){calls.push(['stroke',this.strokeStyle]);},
  };
  const canvas={width:360,height:180,getContext:()=>context};
  const drawing={land:[[[0,0],[20,0],[20,20]]],relief:[{color:'#123456',rings:[[[0,0],[5,0],[5,5]]]}],
    natural:{lakes:[{rings:[[[1,1],[2,1],[2,2]]]}],rivers:[{lines:[[[0,0],[2,2]]]}]},coast:{coast:[]}};
  drawMap(canvas,drawing,{style:'blueprint',relief:false,rivers:false,lakes:true});
  assert.ok(calls.some(call=>call[0]==='fillRect'));
  assert.ok(calls.some(call=>call[0]==='fill'&&call[1]==='#173f5f'));
  assert.ok(calls.some(call=>call[0]==='fill'&&call[1]==='#3689a8'));
  assert.ok(!calls.some(call=>call[0]==='stroke'&&call[1]==='#60cae5'));
});

test('陸地預覽與確認生成共用一個 Worker 並沿用預覽設定',async()=>{
  const original=globalThis.Worker;
  const instances=[];
  globalThis.Worker=class {
    constructor(){instances.push(this);this.messages=[];}
    postMessage(message){
      this.messages.push(message);
      queueMicrotask(()=>this.onmessage({data:message.action==='preview'
        ?{id:message.id,project:null,drawing:{land:[]}}
        :{id:message.id,project:message.action==='generate'?{settings:message.settings}:message.project,drawing:{land:[]}}}));
    }
    terminate(){}
  };
  try{
    const settings={seed:23,landPercent:45,continentCores:8,gridCells:36002};
    await requestMap('preview',settings);
    const result=await requestMap('generate',settings);
    const project={terrain:{version:2}};
    const stroke={brush:{tool:'raise',radius:5,strength:20,mode:'preserve',target:'land'},points:[[0,0],[1,1]]};
    await requestMap('editHeight',project,undefined,{stroke});
    assert.equal(instances.length,1);
    assert.deepEqual(instances[0].messages.map(message=>message.action),['preview','generate','editHeight']);
    assert.deepEqual(instances[0].messages.slice(0,2).map(message=>message.settings),[settings,settings]);
    assert.equal(instances[0].messages[0].project,undefined);
    assert.equal(instances[0].messages[2].project,project);
    assert.deepEqual(instances[0].messages[2].stroke,stroke);
    assert.deepEqual(result.project.settings,settings);
  }finally{globalThis.Worker=original;}
});
