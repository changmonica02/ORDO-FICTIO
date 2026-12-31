import test from 'node:test';
import assert from 'node:assert/strict';
import {CHARACTER_GRID_COLUMNS,CHARACTER_BASE_FONT_SIZE,placeCharacterComponents,characterGridPatch,characterLayoutSize,characterPointerDelta,characterGridPaths,characterGroupMove} from './character-grid.mjs';

test('版面保留固定位置並讓不同高度的元件獨立緊密排列', () => {
  const placed=placeCharacterComponents([
    {id:'short',span:4,height:16}, {id:'tall',span:4,height:40},
    {id:'following',span:4,height:16},
    {id:'fixed',span:4,height:40,position:{fixed:true,x:8,y:0}},
    {id:'collision',span:4,height:8,position:{x:8,y:3}},
  ],12);
  assert.deepEqual(placed.get('fixed'),{x:8,y:0,w:4,h:5});
  assert.deepEqual(placed.get('collision'),{x:8,y:5,w:4,h:1});
  assert.deepEqual(placed.get('following'),{x:0,y:2,w:4,h:2});
});

test('三個縮放控制點固定左上角且只修改指定方向',()=>{
 const box={x:2,y:4,w:4,h:21};
 assert.deepEqual(characterGridPatch(box,12,'resize-width',2,9),{x:2,y:4,w:6});
 assert.deepEqual(characterGridPatch(box,12,'resize-height',3,-2),{x:2,y:4,height:144});
 assert.deepEqual(characterGridPatch(box,12,'resize',2,3),{x:2,y:4,w:6,height:184});
 assert.deepEqual(characterGridPatch(box,12,'resize',2,0),{x:2,y:4,w:6});
 assert.equal(characterGridPatch(box,12,'resize-width',0,3),null);
 assert.equal(characterGridPatch(box,12,'resize-height',3,0),null);
 assert.deepEqual(characterGridPatch(box,12,'resize-width',99,0),{x:2,y:4,w:10});
});

test('等距方格的定位、碰撞與縮放採同一單位',()=>{
 const items=[{id:'a',span:5,height:48,position:{x:2,y:2,w:5}},{id:'b',span:5,height:32,position:{x:2,y:3,w:5}}];
 const placed=placeCharacterComponents(items,24,16);
 assert.deepEqual(placed.get('a'),{x:2,y:2,w:5,h:3});
 assert.deepEqual(placed.get('b'),{x:2,y:5,w:5,h:2});
 assert.deepEqual(characterGridPatch(placed.get('a'),24,'resize',2,1,16,true),{x:2,y:2,w:7,h:4,height:null});
 assert.deepEqual(characterGridPatch(placed.get('a'),24,'move',1,1,16,true),{x:3,y:3,w:5});
});

test('圖片等比例縮放只儲存寬度，清除手動高度',()=>{
 const box={x:2,y:4,w:8,h:12};
 assert.deepEqual(characterGridPatch(box,24,'resize-image',4,6,16,true),{x:2,y:4,w:12,h:null,height:null});
 assert.deepEqual(characterGridPatch(box,24,'resize-image',0,6,16,true),{x:2,y:4,w:12,h:null,height:null});
});

test('方格自由縮放僅調整高度仍回傳有效更新',()=>{
 const box={x:2,y:4,w:5,h:3};
 assert.deepEqual(characterGridPatch(box,24,'resize',0,2,13.25,true),{x:2,y:4,h:5,height:null});
 assert.equal(characterGridPatch(box,24,'resize',0,0,13.25,true),null);
});

test('固定畫布使用 36 格與 16 邏輯像素',()=>{
 assert.equal(CHARACTER_GRID_COLUMNS,36);
 assert.equal(CHARACTER_BASE_FONT_SIZE,16);
 const layout={x:4,y:2,w:16,h:10};
 for(const unit of [8,16,24]){
  const placed=placeCharacterComponents([{id:'a',span:16,height:layout.h*unit,position:layout}],CHARACTER_GRID_COLUMNS,unit);
  assert.deepEqual(placed.get('a'),layout);
 }
});

test('版面尺寸以未縮放的小數 CSS 像素量測，排除邊框與內距',()=>{
 const style={width:'575.5px',height:'47.75px',boxSizing:'border-box',paddingLeft:'3.25px',paddingRight:'3.25px',borderLeftWidth:'1px',borderRightWidth:'1px'};
 assert.deepEqual(characterLayoutSize(style,'width'),{content:567,border:575.5});
 assert.deepEqual(characterLayoutSize(style,'height'),{content:47.75,border:47.75});
 assert.deepEqual(characterLayoutSize({...style,boxSizing:'content-box'},'width'),{content:575.5,border:584});
});
test('縮放後的指標位移仍吸附至原始邏輯網格',()=>{
 for(const scale of [.5,1,1.5,2,3]){
  assert.equal(characterPointerDelta(3*15.75*scale,15.75,scale),3);
  assert.equal(characterPointerDelta(-2*15.75*scale,15.75,scale),-2);
  assert.equal(characterPointerDelta(.49*15.75*scale,15.75,scale),0);
 }
});

test('八方向縮放以相反邊或角為錨點，保持網格邊界',()=>{
 const b={x:8,y:8,w:8,h:4},p=(dir,dx,dy)=>characterGridPatch(b,36,'resize-'+dir,dx,dy,16,true);
 assert.deepEqual(p('w',-2,0),{x:6,y:8,w:10});
 assert.deepEqual(p('e',2,0),{x:8,y:8,w:10});
 assert.deepEqual(p('n',0,-2),{x:8,y:6,h:6,height:null});
 assert.deepEqual(p('s',0,2),{x:8,y:8,h:6,height:null});
 assert.deepEqual(p('nw',-4,-2),{x:4,y:6,w:12,h:6,height:null});
 assert.deepEqual(p('ne',4,-2),{x:8,y:6,w:12,h:6,height:null});
 assert.deepEqual(p('sw',-4,2),{x:4,y:8,w:12,h:6,height:null});
 assert.deepEqual(p('se',4,2),{x:8,y:8,w:12,h:6,height:null});
 assert.deepEqual(p('w',-99,0),{x:0,y:8,w:16});
 assert.deepEqual(p('n',0,-99),{x:8,y:0,h:12,height:null});
 assert.deepEqual(p('nw',99,99),{x:14,y:11,w:2,h:1,height:null});
 assert.equal(p('n',5,0),null);
});

test('fractional grid paint uses explicit coordinates through the last column and row',()=>{
 const unit=731/36, {lines,dots}=characterGridPaths(36,5,unit);
 assert.equal(lines.split('M').length-1,43);
 assert.equal(dots.split('M').length-1,222);
 assert.ok(lines.includes('M'+36*unit+' 0V'+5*unit));
 assert.ok(lines.includes('M0 '+5*unit+'H'+36*unit));
 assert.ok(dots.includes('M'+36*unit+' '+5*unit+'h0'));
});

test('群組共同移動保留相對位置、吸附邊界並拒絕碰撞',()=>{
 const placed=new Map([['a',{x:2,y:2,w:3,h:2}],['b',{x:7,y:3,w:2,h:2}],['locked',{x:12,y:2,w:3,h:4}]]);
 const moved=characterGroupMove(placed,['a','b'],36,-9,-9);
 assert.deepEqual(moved.get('a'),{x:0,y:0,w:3,h:2});assert.deepEqual(moved.get('b'),{x:5,y:1,w:2,h:2});
 assert.equal(characterGroupMove(placed,['a','b'],36,5,0),null);
 assert.equal(placed.get('a').x,2);
});
test('鎖定元件比已定位及未定位元件優先保留位置',()=>{
 const placed=placeCharacterComponents([{id:'other',span:4,height:32,position:{fixed:true,x:0,y:0}},{id:'locked',span:4,height:32,position:{locked:true,x:0,y:0}}],36,16);
 assert.deepEqual(placed.get('locked'),{x:0,y:0,w:4,h:2});assert.equal(placed.get('other').y,2);
});

test('頁面網格保留最下方兩格，不累加且不影響巢狀容器',async()=>{const {characterGridRows}=await import('./character-grid.mjs');const placed=new Map([['a',{y:3,h:5}],['b',{y:12,h:4}]]);assert.equal(characterGridRows(placed),18);assert.equal(characterGridRows(placed),18);assert.equal(characterGridRows(placed,true),16);});

 test('拖曳預覽可穿越障礙，放開時才拒絕碰撞',()=>{const p=new Map([['large',{x:0,y:0,w:12,h:6}],['obstacle',{x:0,y:8,w:12,h:6}]]);assert.equal(characterGroupMove(p,['large'],36,0,8),null);assert.equal(characterGroupMove(p,['large'],36,0,8,{preview:true}).get('large').y,8);assert.equal(characterGroupMove(p,['large'],36,0,16).get('large').y,16);});
 test('筆記不同圖層可重疊，同層仍避讓',()=>{const p=placeCharacterComponents([{id:'picture',layer:'graphic',span:12,height:16,position:{x:0,y:0}},{id:'text',layer:'text',span:12,height:16,position:{x:0,y:0}},{id:'other',layer:'text',span:12,height:16,position:{x:0,y:0}}],36,8);assert.equal(p.get('picture').y,0);assert.equal(p.get('text').y,0);assert.equal(p.get('other').y,2);const layers=new Map([['picture','graphic'],['text','text'],['other','text']]);assert.equal(characterGroupMove(p,['other'],36,0,-2,{layers}),null);assert.equal(characterGroupMove(p,['picture'],36,0,2,{layers}).get('picture').y,2);});

test('72-column note grid preserves proportional placements and supports half-cell moves',async()=>{const {NOTE_GRID_COLUMNS}=await import('./character-grid.mjs');const {upgradeNoteGrid}=await import('./note-content.mjs');assert.equal(NOTE_GRID_COLUMNS,72);const old={componentLayouts:{a:{x:3,y:4,w:15,h:8,locked:true}},pageAnnotations:{base:[{type:'line',points:[[0,2],[36,2]]}]}};const migrated=upgradeNoteGrid(old);assert.deepEqual(migrated.componentLayouts.a,{x:6,y:8,w:30,h:16,locked:true});assert.deepEqual(migrated.pageAnnotations.base[0].points,[[0,4],[72,4]]);assert.deepEqual(upgradeNoteGrid(migrated),migrated);assert.equal(old.componentLayouts.a.x,3);const placed=placeCharacterComponents([{id:'a',span:30,height:128,position:migrated.componentLayouts.a}],72,8);assert.deepEqual(placed.get('a'),{x:6,y:8,w:30,h:16});assert.equal(characterGridPatch(placed.get('a'),72,'move',1,0,8,true).x,7);});

test('note auto span rounds up and respects page bounds',async()=>{const {noteAutoSpan}=await import('./character-grid.mjs');assert.equal(noteAutoSpan(35,10,72,0),4);assert.equal(noteAutoSpan(500,10,72,65),7);});

test('note intrinsic spans reserve unbreakable formula width but remain within the page',async()=>{const {noteMeasuredSpan}=await import('./character-grid.mjs');assert.equal(noteMeasuredSpan({natural:180,minimum:90,preferred:4,unit:10,columns:72,x:3}),10);assert.equal(noteMeasuredSpan({natural:180,minimum:90,preferred:4,unit:10,columns:72,x:3,auto:true}),19);assert.equal(noteMeasuredSpan({natural:180,minimum:90,preferred:4,unit:10,columns:72,x:68}),4);});
test('formula fitting preserves a readable floor and respects neighbors',async()=>{const {noteFormulaFit,noteAvailableColumns}=await import('./character-grid.mjs');assert.equal(noteFormulaFit(100,40),.8);assert.equal(noteFormulaFit(100,110),1);assert.equal(noteAvailableColumns({x:3,y:4},[{x:18,y:4,h:3},{x:8,y:12,h:2}],72,4),15);});

test('note automatic widths fit natural text and manual widths remain unchanged',async()=>{const {noteResolvedWidth}=await import('./character-grid.mjs');assert.equal(noteResolvedWidth({natural:50,preferred:2,unit:10,columns:72,auto:true,inset:2}),6);assert.equal(noteResolvedWidth({natural:50,preferred:2,unit:10,columns:72}),2);assert.equal(noteResolvedWidth({natural:500,preferred:2,unit:10,columns:72,x:69,auto:true}),3);});

test('note free placement retains explicit overlapping coordinates and supports group moves',()=>{const p=placeCharacterComponents([{id:'a',layer:'text',span:8,height:16,position:{x:2,y:2}},{id:'b',layer:'text',span:8,height:16,position:{x:2,y:2}},{id:'c',layer:'text',span:8,height:16}],72,8,{free:true});assert.equal(p.get('a').y,2);assert.equal(p.get('b').y,2);assert.equal(characterGroupMove(p,['a'],72,1,0,{free:true}).get('a').x,3);});
test('角色畫布的初始 36 欄不是右側邊界；筆記維持原本限制',async()=>{
 const {characterGridColumns,CHARACTER_GRID_LIMIT}=await import('./character-grid.mjs');
 assert.equal(characterGridColumns([]),36);
 assert.equal(characterGridColumns([{position:{x:54,w:20}}]),76);
 const box={x:34,y:4,w:2,h:3};
 assert.equal(characterGridPatch(box,CHARACTER_GRID_LIMIT,'move',20,0,16,true).x,54);
 assert.equal(characterGridPatch(box,36,'move',20,0,16,true),null);
});

test('自動表格寬度採邏輯像素，鎖定或相容模式保留配置寬度',async()=>{
 const {characterTableSpan}=await import('./character-grid.mjs');
 assert.equal(characterTableSpan({x:0,w:12,locked:true},720,16,4096,true),12);
 assert.equal(characterTableSpan({x:0,w:12},720,16,4096,false),12);
 assert.equal(characterTableSpan({x:0,w:12},720,16,4096,true),45);
 assert.equal(characterTableSpan({x:4080,w:12},720,16,4096,true),16);
});
