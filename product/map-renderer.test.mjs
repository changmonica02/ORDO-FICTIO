import test from 'node:test';
import assert from 'node:assert/strict';
import {drawMap,requestMap,normalizeMapView,panMapView,zoomMapView,mapLegendItems} from './map.mjs';

test('氣候圖例使用渲染色階、明確單位及 Köppen 中英文名稱',()=>{
  const temperature=mapLegendItems('temperature');
  const precipitation=mapLegendItems('precipitation');
  const koppen=mapLegendItems('koppen',['Ocean','Af','Am','Dfb']);
  assert.equal(temperature.length,8);
  assert.match(temperature[0].label,/°C/);
  assert.equal(temperature[0].color,'#49357b');
  assert.equal(precipitation.length,8);
  assert.match(precipitation[0].label,/mm\/月/);
  assert.equal(precipitation.at(-1).color,'#613f7e');
  assert.deepEqual(koppen.map(x=>x.label),[
    'Ocean｜海洋 / Ocean','Af｜熱帶雨林氣候 / Tropical rainforest','Am｜熱帶季風氣候 / Tropical monsoon',
    'Dfb｜冷帶全年濕潤型氣候（暖夏） / Continental, no dry season, warm summer',
  ]);
});

test('地圖視角縮放錨定游標並限制平移不露出空白',()=>{
  const initial={zoom:1,x:0,y:0};
  const zoomed=zoomMapView(initial,2,120,80,360,180);
  const before=[(120-180)/1+180,(80-90)/1+90];
  const after=[(120-180-zoomed.x)/zoomed.zoom+180,(80-90-zoomed.y)/zoomed.zoom+90];
  assert.deepEqual(after,before);
  assert.deepEqual(panMapView(zoomed,500,-500,360,180),{zoom:2,x:180,y:-90});
  assert.deepEqual(normalizeMapView({zoom:20,x:-9999,y:9999},360,180),{zoom:8,x:-1260,y:630});
  assert.deepEqual(zoomMapView(zoomed,0,120,80,360,180).zoom,1);
});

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

test('地圖依月份顯示氣候色帶及高度等高線／板塊圖層',()=>{
  const fills=[],strokes=[];
  const context={fillRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){fills.push(this.fillStyle);},stroke(){strokes.push(this.strokeStyle);}};
  const canvas={width:360,height:180,getContext:()=>context};
  const ring=[[0,0],[1,0],[1,1]];
  const drawing={land:[ring],coast:{coast:[]},relief:[],plates:[{color:'#c44',rings:[ring]}],
    plateBoundaries:[[[-1,0],[1,0]]],contours:[{lines:[[[0,0],[0,1]]]}],
    climate:{rings:[ring],months:[{temperature:[200],precipitation:[300]},{temperature:[-100],precipitation:[5]}],koppen:[0]}};
  drawMap(canvas,drawing,{mode:'temperature',month:0});
  assert.ok(fills.includes('#ebdf9a'));
  fills.length=0;
  drawMap(canvas,drawing,{mode:'precipitation',month:1});
  assert.ok(fills.includes('#d9cba7'));
  fills.length=0;
  drawMap(canvas,drawing,{mode:'koppen',month:0,plates:true,contours:true,boundaries:true});
  assert.ok(fills.includes('#8ab8d0'));
  assert.ok(fills.includes('#c44'));
  assert.ok(strokes.includes('#665e4f'));
  assert.ok(strokes.includes('#9d5949'));
});

test('生態使用正式岸線裁切，海岸與洋流在換日線兩側均可繪製',()=>{
  const calls=[];
  const context={
    fillRect(){},beginPath(){},moveTo(...position){calls.push(['move',...position]);},lineTo(){},closePath(){},rect(){},
    fill(){calls.push(['fill',this.fillStyle]);},clip(rule){calls.push(['clip',rule]);},
    stroke(){calls.push(['stroke',this.strokeStyle]);},save(){},restore(){},
  };
  const ring=[[179,0],[181,0],[181,1],[179,1]];
  const coast=[[179,0],[181,1]];
  const ecosystems={landRegions:[{color:'#a23',rings:[ring]}],seaRegions:[{color:'#238',rings:[ring]}],
    catalog:[['T1','Forest','森林','#a23']]};
  const drawing={land:[ring],surface:{land:[ring],coast:[coast],inverse:false},
    natural:{ecosystems},climate:{arrows:[{line:coast}]}};
  drawMap({width:360,height:180,getContext:()=>context},drawing,{mode:'ecosystems',currents:true});
  assert.equal(calls.filter(([name])=>name==='clip').length,3);
  assert.ok(calls.some(([name,color])=>name==='fill'&&color==='#a23'));
  assert.ok(calls.some(([name,color])=>name==='stroke'&&color==='#164b68'));
  assert.ok(calls.some(([name,color])=>name==='stroke'&&color==='#766248'));
  assert.ok(calls.some(([name,x])=>name==='move'&&x<0));
  assert.deepEqual(mapLegendItems('ecosystems',[],ecosystems),[{color:'#a23',label:'森林 / Forest'}]);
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

test('uses the NEXUS elevation palette and exposes occupied political and cultural display modes',async()=>{
  const {availableMapModes}=await import('./map.mjs');
  const fills=[];
  const context={fillRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){fills.push(this.fillStyle);},stroke(){}};
  const canvas={width:360,height:180,getContext:()=>context};
  const ring=[[0,0],[1,0],[1,1]];
  const drawing={land:[],scalarMesh:{cellRings:[ring,ring],heights:[-10,25],oceanMask:[1,0]},
    human:{states:[{id:1,color:'#457890'}],state:[0,1],cultures:[{id:1,color:'#885544'}],culture:[0,1]}};
  assert.ok(availableMapModes(drawing).some(([mode])=>mode==='heightmap'));
  assert.ok(availableMapModes(drawing).some(([mode])=>mode==='political'));
  assert.ok(availableMapModes(drawing).some(([mode])=>mode==='culture'));
  drawMap(canvas,drawing,{mode:'heightmap'});
  assert.deepEqual(fills,['#669aab','#f5b572']);
  drawMap(canvas,drawing,{mode:'political',human:drawing.human});
  assert.equal(fills.at(-1),'#45789088');
});

test('國界、地名和地質可彼此獨立顯示',()=>{
 const strokes=[],labels=[];
 const ctx={fillRect(){},beginPath(){},moveTo(){},lineTo(){},closePath(){},fill(){},
   stroke(){strokes.push(this.strokeStyle);},save(){},restore(){},setLineDash(){},arc(){},
   strokeText(){},measureText(){return {width:12};},fillText(name){labels.push(name);}};
 const canvas={width:360,height:180,getContext:()=>ctx};
 const sharedA=[0,0],sharedB=[1,0];
 const drawing={land:[],scalarMesh:{points:[[1,0,0],[0,1,0]],neighbors:[[1],[0]],
   cellRings:[[sharedA,sharedB,[1,1]],[sharedA,sharedB,[1,-1]]]},
   geology:{segments:[{mode:'subduction',activity:0,lines:[[sharedA,sharedB]]}],volcanoes:[],islandChains:[]}};
 const human={states:[{id:1,name:'國名',center:0}],state:[0,1]};
 drawMap(canvas,drawing,{human,borders:true});
 assert.deepEqual(strokes,['#25354b']);assert.deepEqual(labels,[]);
 strokes.length=0;
 drawMap(canvas,drawing,{human,names:true});
 assert.deepEqual(strokes,[]);assert.deepEqual(labels,['國名']);
 drawMap(canvas,drawing,{geology:true});
 assert.deepEqual(strokes,['#172b57','#a746bc']);
});
