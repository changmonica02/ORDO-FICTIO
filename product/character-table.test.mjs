import test from 'node:test';
import assert from 'node:assert/strict';
import {createTable,bindTableFormula,evaluateTables,changeTableSize,mergeTableCells,selectedCells,validateTable,tablesIn} from './character-table.mjs';
import {builtInCharacterData} from './character-templates.mjs';
import {snapshotCharacterTemplate,instantiateCharacterTemplate} from './character-data.mjs';
import {duplicateCharacterComponent} from './character-blocks.mjs';
const make=()=>{const a={id:'table-a',title:'能力',type:'character_table',grid:createTable(4,4)},b={id:'table-b',title:'技能',type:'character_table',grid:createTable(2,2)},data={sections:[{id:'root',type:'group',contents:[a]}],tabs:[{id:'tab',title:'戰鬥',sections:[{id:'root-b',type:'group',contents:[b]}]}]};return {a,b,data}};
const set=(t,r,c,value)=>Object.assign(t.grid.cells[r][c],{type:typeof value==='number'?'number':typeof value==='boolean'?'checkbox':'text',value});
const formula=(data,t,r,c,source)=>{const cell=t.grid.cells[r][c];Object.assign(cell,{type:'formula',formula:bindTableFormula(source,t,data)});return cell.id};
test('個別儲存格、範圍、跨頁穩定參照與結構變更',async()=>{const {a,b,data}=make();set(a,0,0,13);set(a,1,0,5);const result=formula(data,b,0,0,"=SUM('基本資料/能力'!A1:'基本資料/能力'!A2)");assert.equal((await evaluateTables(data)).get(result).value,18);a.grid=changeTableSize(a.grid,'row',1,0);assert.equal((await evaluateTables(data)).get(result).value,18);a.grid=changeTableSize(a.grid,'row',-1,1);assert.match((await evaluateTables(data)).get(result).error,/#REF/);});
test('算術優先序、百分比、邏輯、條件、查找、錯誤與循環',async()=>{const {a,data}=make();set(a,0,0,16);set(a,1,0,5);set(a,2,0,2);set(a,0,1,'魔法');set(a,1,1,'武器');set(a,2,1,'魔法');const cases=[['=INT((A1-10)/2)',3],['=2^(3^2)',512],['=50%*A1',8],['=SUMIF(B1:B3,"魔法",A1:A3)',18],['=COUNTIF(A1:A3,">4")',2],['=XLOOKUP("武器",B1:B3,A1:A3)',5],['=IF(FALSE,1/0,7)',7],['=IFERROR(1/0,9)',9],['=ROUND(-1.25,1)',-1.3]];for(const [s,v] of cases){const id=formula(data,a,3,3,s);assert.deepEqual((await evaluateTables(data)).get(id).value,v,s)}const id=formula(data,a,3,3,'=D4+1');assert.match((await evaluateTables(data)).get(id).error,/#(?:CYCLE|CIRC|REF)/);});
test('合併保留原始值、結構驗證、複製 ID 與參照獨立',async()=>{const {a,data}=make();set(a,0,0,8);const result=formula(data,a,2,2,'=A1*2');const ids=selectedCells(a.grid,a.grid.cells[0][0].id,a.grid.cells[1][1].id).map(c=>c.id);a.grid=mergeTableCells(a.grid,ids);validateTable(a.grid);const {duplicate}=duplicateCharacterComponent(data,a);assert.notEqual(duplicate.grid.cells[0][0].id,a.grid.cells[0][0].id);const copyData={sections:[{contents:[duplicate]}]};assert.equal((await evaluateTables(copyData)).get(duplicate.grid.cells[2][2].id).value,16);assert.equal((await evaluateTables(data)).get(result).value,16)});
test('範本使用統一表格；預設資料不外洩；複製後跨頁參照有效',async()=>{for(const name of ['dnd5e','coc7e']){const data=builtInCharacterData(name,'id','角色');const all=tablesIn(data);assert.ok(all.length>=3);assert.ok([...(await evaluateTables(data)).values()].every(v=>!v.error));const snap=snapshotCharacterTemplate({...data,isTemplate:true});const copy=instantiateCharacterTemplate(snap,'copy');assert.ok(tablesIn(copy).length===all.length);assert.ok([...(await evaluateTables(copy)).values()].every(v=>!v.error));const target=all[0].grid.cells.flat().find(c=>c.editable!==false&&c.type==='number');target.value=987;const cleared=tablesIn(snapshotCharacterTemplate(data))[0].grid.cells.flat().find(c=>c.id===target.id);assert.equal(cleared.value,'');}});

test('陣列垂直展開、阻擋覆寫與依賴重算',async()=>{const {a,data}=make();set(a,0,0,4);set(a,1,0,2);set(a,2,0,4);const anchor=formula(data,a,0,2,'=UNIQUE(A1:A3)'),dependent=formula(data,a,0,3,'=C2*3');let out=await evaluateTables(data);assert.equal(out.get(anchor).value,4);assert.equal(out.get(a.grid.cells[1][2].id).value,2);assert.equal(out.get(dependent).value,6);set(a,1,2,'不可覆寫');out=await evaluateTables(data);assert.match(out.get(anchor).error,/#SPILL/);assert.equal(a.grid.cells[1][2].value,'不可覆寫')});

test('二維展開與跨表絕對及混合參照、動態投影',async()=>{
 const {a,b,data}=make();set(a,0,0,4);set(a,1,0,2);set(a,0,1,8);set(a,1,1,1);
 const anchor=formula(data,a,0,2,'=TRANSPOSE(A1:B2)');
 const dependent=formula(data,b,0,0,"='基本資料/能力'!$D$2");
 const out=await evaluateTables(data);assert.deepEqual(out.get(anchor).array,[[4,2],[8,1]]);assert.equal(out.get(dependent).value,1);
 const {tableProjection}=await import('./character-table-projection.mjs');const view={id:'view',grid:{...createTable(),sourceId:a.id,headerRows:0,filters:[{columnId:a.grid.columns[0].id,operator:'>',value:1}],sorts:[{columnId:a.grid.columns[0].id,direction:'asc'}]}};
 assert.equal(tableProjection(view,data,out).grid.cells[0][0].value,2);
});

test('計算快取通知每個訂閱者，版面不觸發重算，來源數值變更才重算',async()=>{
 const {a,data}=make();set(a,0,0,4);const id=formula(data,a,0,1,'=A1*2');
 const {tableResults,tableCalculationKey}=await import('./character-table.mjs');
 let resolveFirst,resolveSecond;const first=new Promise(r=>resolveFirst=r),second=new Promise(r=>resolveSecond=r);
 const pending=tableResults(data,resolveFirst);assert.equal(pending.state,'pending');assert.equal(tableResults(data,resolveSecond),pending);
 assert.equal((await first).get(id).value,8);assert.equal(await second,pending);assert.equal(pending.state,'ready');
 const layout=structuredClone(data);layout.sections[0].contents[0].grid.columns[0].width=200;
 assert.equal(tableCalculationKey(layout),tableCalculationKey(data));assert.equal(tableResults(layout),pending);
 const changed=structuredClone(data);changed.sections[0].contents[0].grid.cells[0][0].value=5;
 const done=await new Promise(r=>tableResults(changed,r));assert.equal(done.get(id).value,10);
});
test('引用的欄順序、欄寬、樣式、唯讀設定獨立且保留來源識別',async()=>{
 const {a,data}=make();const [x,y]=a.grid.columns;set(a,0,0,3);set(a,0,1,4);
 const view={id:'projection',grid:{...createTable(),sourceId:a.id,headerRows:0,visibleColumnIds:[x.id,y.id],columnOrder:[y.id,x.id],columnWidths:{[y.id]:80},styleOverrides:{[y.id]:{background:'#abcdef'}},editable:false}};
 const {tableProjection}=await import('./character-table-projection.mjs');const grid=tableProjection(view,data).grid;
 assert.deepEqual(grid.columns.map(c=>c.id),[y.id,x.id]);assert.equal(grid.columns[0].width,80);
 assert.equal(grid.cells[0][0].id,a.grid.cells[0][1].id);assert.equal(grid.cells[0][0].style.background,'#abcdef');assert.equal(grid.cells[0][0].editable,false);assert.equal(a.grid.cells[0][1].editable,true);
 const {remapTable}=await import('./character-table.mjs');assert.deepEqual(remapTable(view.grid,new Map([[y.id,'new-y']])).columnOrder,['new-y',x.id]);
});

test('長駐工作簿允許數值變更、清空、公式替換而不保留舊結果',async()=>{
 const {a,data}=make();set(a,0,0,4);const id=formula(data,a,0,1,'=A1*2');
 assert.equal((await evaluateTables(data)).get(id).value,8);
 set(a,0,0,7);assert.equal((await evaluateTables(data)).get(id).value,14);
 a.grid.cells[0][0].value='';assert.equal((await evaluateTables(data)).get(id).value,0);
 formula(data,a,0,1,'=10+2');assert.equal((await evaluateTables(data)).get(id).value,12);
});
