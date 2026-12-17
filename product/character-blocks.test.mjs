import test from "node:test";import assert from "node:assert/strict";import {CHARACTER_COMPONENT_TYPES,characterBlocks,moveCharacterComponent,newCharacterComponent,normalizeCharacterBlocks,reorderCharacterBlock,validateCharacterBlocks,evaluateCharacterFormulas,stabilizeCharacterFields,updateCharacterFieldDefinition,updateCharacterFieldValue} from "./character-blocks.mjs";
test("moves components and reorders blocks without mutating source",()=>{const data={blocks_version:1,basic:{name:""},basicBlock:{id:"basic",enabled:true},sections:[{id:"a",type:"group",title:"A",contents:[{id:"x",type:"rich_text",richText:"keep"}]},{id:"b",type:"group",title:"B",contents:[]}]},moved=moveCharacterComponent(data,"x","b");assert.equal(characterBlocks(moved)[1].contents[0].id,"x");assert.equal(characterBlocks(data)[0].contents[0].id,"x");assert.deepEqual(reorderCharacterBlock(moved,"b","a").sections.map(x=>x.id),["b","a"])});
test("creates supported defaults and rejects invalid sizes",()=>{assert.equal(newCharacterComponent("gallery","g").galleryAssetIds.length,0);assert.throws(()=>newCharacterComponent("unknown","x"),/未知/);const invalid={blocks_version:1,basic:{name:"x"},basicBlock:{id:"basic",enabled:true},sections:[{id:"a",type:"group",contents:[{id:"x",type:"rich_text",size:{span:13}}]}]};assert.throws(()=>validateCharacterBlocks(invalid),/尺寸/)});

test("uses stable field IDs for formulas and detects invalid or cyclic references",()=>{
 const data=stabilizeCharacterFields({blocks_version:1,basic:{name:""},basicBlock:{id:"basic",enabled:true},
  sections:[{id:"values",type:"group",title:"數值",contents:[
   {id:"fields",type:"stats",title:"欄位",stats:[{id:"hp",label:"生命",value:80}]},
   {id:"half",type:"formula",title:"一半",formula:"@hp / 2"},
   {id:"total",type:"formula",title:"合計",formula:"@half + 3"},
   {id:"cycle-a",type:"formula",title:"循環 A",formula:"@cycle-b"},
   {id:"cycle-b",type:"formula",title:"循環 B",formula:"@cycle-a"},
   {id:"invalid",type:"formula",title:"錯誤",formula:"@missing / 0"},
  ]}]});
 const values=evaluateCharacterFormulas(data);
 assert.equal(values.get("half").value,40);
 assert.equal(values.get("total").value,43);
 assert.match(values.get("cycle-a").error,/循環引用/);
 assert.match(values.get("invalid").error,/找不到欄位識別碼/);
 const legacy=normalizeCharacterBlocks({blocks_version:1,basic:{name:""},sections:[{id:"block",type:"group",contents:[{id:"field-comp",type:"key_value",keyValues:[{key:"MP",value:"2"}]}]}]},"legacy");
 assert.equal(legacy.sections[0].contents[0].keyValues[0].id,"field-comp:field:0");
});
test("creates a world map block with independent view settings and a shared project reference",()=>{
 const map=newCharacterComponent("map","world-map");
 assert.equal(map.mapId,null);assert.equal(map.size.span,12);assert.equal(map.mapView.detailsExpanded,false);
 const data=normalizeCharacterBlocks({blocks_version:1,basic:{name:""},basicBlock:{id:"basic",enabled:true},sections:[{id:"maps",type:"group",contents:[map]}]},"world");
 assert.equal(data.sections[0].contents[0].mapId,null);assert.equal(validateCharacterBlocks(data),undefined);
});

test("creates a formula component with an editable expression",()=>{
 const formula=newCharacterComponent("formula","f");
 assert.equal(formula.formula,"0");
});


test('相冊元件以角色素材 ID 建立穩定引用欄位',()=>{
 const gallery=newCharacterComponent('gallery','gallery-test');
 assert.deepEqual(gallery.galleryAssetIds,[]);
 assert.equal(Object.hasOwn(gallery,'galleryAttachmentIds'),false);
});

test("separates key-value definitions and values without exposing them to formulas",()=>{
 const source={blocks_version:1,basic:{name:""},sections:[{id:"block",type:"group",contents:[{id:"fields",type:"key_value",keyValues:[{id:"hp",key:"生命",value:"75"}]},{id:"formula",type:"formula",formula:"@hp / 3"}]}]};
 const data=stabilizeCharacterFields(source);
 assert.deepEqual(data.sections[0].contents[0].keyValues,[{id:"hp",fieldId:"hp",alignmentGroupId:"default"}]);
 assert.deepEqual(data.fieldDefinitions.hp,{id:"hp",label:"生命",type:"number",sourceComponentId:"fields",sourceEntryId:"hp"});
 assert.equal(data.fieldValues.hp,"75");
 assert.match(evaluateCharacterFormulas(data).get("formula").error,/找不到欄位識別碼/);
 const renamed=updateCharacterFieldDefinition(data,"hp",{label:"體力"});
 const changed=updateCharacterFieldValue(renamed,"hp","90");
 assert.equal(changed.fieldDefinitions.hp.label,"體力");
 assert.equal(changed.fieldValues.hp,90);
 assert.match(evaluateCharacterFormulas(changed).get("formula").error,/找不到欄位識別碼/);
 assert.deepEqual(data.sections[0].contents[0].keyValues,[{id:"hp",fieldId:"hp",alignmentGroupId:"default"}]);
});


test("公式只允許數值欄位、明確函式白名單與穩定 ID 參照",()=>{
 const data=stabilizeCharacterFields({blocks_version:1,basic:{name:""},sections:[{id:"b",type:"group",contents:[
  {id:"a",type:"stats",stats:[{id:"field-a",label:"A",value:8}]},
  {id:"b-field",type:"stats",stats:[{id:"field-b",label:"B",value:4}]},
  {id:"avg",type:"formula",formula:"AVG(@{field-a}, @{field-b} * 2)"},
  {id:"sum",type:"formula",formula:"SUM(@{field-a}, @{field-b}, 3)"},
  {id:"divzero",type:"formula",formula:"1 / 0"},
  {id:"unsafe",type:"formula",formula:"globalThis.alert(1)"},
 ]}]});
 const result=evaluateCharacterFormulas(data);
 assert.equal(result.get("avg").value,8);
 assert.equal(result.get("sum").value,15);
 assert.match(result.get("divzero").error,/除以 0/);
 assert.match(result.get("unsafe").error,/不支援/);
 const textOnly=stabilizeCharacterFields({blocks_version:3,basic:{name:""},sections:[{id:"b",type:"group",contents:[
  {id:"field",type:"key_value",keyValues:[{id:"text-field",fieldId:"text-field"}]},
  {id:"formula",type:"formula",formula:"@{text-field} + 1"},
 ]}],fieldDefinitions:{"text-field":{id:"text-field",label:"文字",type:"text"}},fieldValues:{"text-field":"8"}});
 assert.match(evaluateCharacterFormulas(textOnly).get("formula").error,/不是數值/);
});

test("角色值與自訂表格儲存格都使用穩定欄位並驗證列欄 ID",()=>{
 const source={blocks_version:3,basic:{name:""},fieldDefinitions:{},fieldValues:{},sections:[{id:"b",type:"group",contents:[
  {id:"stats",type:"radar",stats:[{id:"str",label:"力量",value:8,max:10}]},
  {id:"table",type:"statistics",statistics:[{id:"r1",label:"金幣",description:"錢包",count:12,unit:"枚"}]},
 ]}]};
 const data=normalizeCharacterBlocks(source,"char");
 const radar=data.sections[0].contents[0],table=data.sections[0].contents[1];
 assert.equal(data.blocks_version,3);
 assert.deepEqual(radar.stats[0],{id:"str",fieldId:"str"});
 assert.equal(data.fieldDefinitions.str.type,"number");
 const row=table.statistics[0],valueColumn=table.tableColumns.find(column=>column.type==="number");
 const valueId=row.cells[valueColumn.id];
 assert.equal(data.fieldValues[valueId],12);
 assert.equal(data.fieldDefinitions[valueId].tableId,table.tableId);
 assert.equal(valueColumn.unit,"枚");
 assert.equal(validateCharacterBlocks(data),undefined);
 const invalid=structuredClone(data);invalid.sections[0].contents[1].statistics[0].cells[valueColumn.id]="missing";
 assert.throws(()=>validateCharacterBlocks(invalid),/引用不存在/);
});

test('逐列公式解析至同列欄位且可跨元件引用結果', async () => {
 const {evaluateCharacterFormulas,stabilizeCharacterFields}=await import('./character-blocks.mjs');
 const table={id:'table-component',type:'statistics',tableId:'table',
  tableColumns:[{id:'skill',type:'number',label:'技能'},{id:'hard',type:'formula',label:'困難',formula:'FLOOR(@{skill}/2)'}],
  statistics:[{id:'row-a',skill:63,cells:{}},{id:'row-b',skill:25,cells:{}}]};
 const data=stabilizeCharacterFields({sections:[{id:'group',type:'group',contents:[table,{id:'total',type:'formula',formula:'@{table-component:row-a:hard}+@{table-component:row-b:hard}'}]}]});
 const results=evaluateCharacterFormulas(data);
 assert.equal(results.get('table-component:row-a:hard').value,31);
 assert.equal(results.get('table-component:row-b:hard').value,12);
 assert.equal(results.get('total').value,43);
 data.sections[0].contents[0].tableColumns[1].formula='@{hard}';
 assert.match(evaluateCharacterFormulas(data).get('total').error,/循環/);
});

test('跨分頁表格引用保留原資料，移除原顯示元件後仍可求值', async () => {
 const {stabilizeCharacterFields,materializeCharacterTable,evaluateCharacterFormulas,duplicateCharacterComponent,validateCharacterBlocks}=await import('./character-blocks.mjs');
 const table={id:'source',type:'statistics',tableId:'dataset',title:'技能',
  tableColumns:[{id:'score',label:'分數',type:'number'},{id:'half',label:'一半',type:'formula',formula:'@{score}/2'}],
  statistics:[{id:'row',score:20}]};
 const alias={id:'alias',type:'table_view',tableId:'dataset'};
 const card=stabilizeCharacterFields({sections:[{id:'group',type:'group',contents:[table]}],
  tabs:[{id:'tab',sections:[{id:'group-2',type:'group',contents:[alias]}]}]});
 const tableView=materializeCharacterTable(card,alias);
 const formulaId=tableView.statistics[0].cells.half;
 assert.equal(evaluateCharacterFormulas(card).get(formulaId).value,10);
 const remaining=stabilizeCharacterFields({...card,sections:[]});
 assert.equal(evaluateCharacterFormulas(remaining).get(formulaId).value,10);
 const {data,duplicate}=duplicateCharacterComponent(card,card.sections[0].contents[0]);
 const duplicated=stabilizeCharacterFields({...data,tabs:[],sections:[{id:'group',type:'group',contents:[duplicate]}]});
 validateCharacterBlocks(duplicated);
 assert.notEqual(duplicate.tableId,table.tableId);
 assert.ok([...evaluateCharacterFormulas(duplicated).values()].some(value=>value.value===10));
});

test('條件與集合公式使用型別、同列欄及穩定集合參照',()=>{
 const collection={id:'table-component',type:'statistics',tableId:'skills',tableColumns:[
  {id:'trained',label:'熟練',type:'checkbox'},{id:'score',label:'數值',type:'number'},
  {id:'half',label:'困難',type:'formula',formula:'FLOOR(@{score} / 2)'},
 ],statistics:[
  {id:'first',trained:true,score:71},{id:'second',trained:false,score:14},
 ]};
 const formula=(id,formula)=>({id,type:'formula',formula});
 const data=stabilizeCharacterFields({blocks_version:3,basic:{name:''},sections:[{id:'block',type:'group',contents:[
  collection,formula('total','SUMIF(${skills|trained}, "=", TRUE, ${skills|half})'),
  formula('count','COUNTIF(${skills|score}, ">=", 14)'),
  formula('guard','IF(AND(1 < 2, NOT(FALSE)), ROUND(1 / 3, 2), 1 / 0)'),
  formula('bad','SUMIF(${skills|trained}, "=", 1, ${skills|half})'),
 ]}]});
 const results=evaluateCharacterFormulas(data);
 assert.equal(results.get('total').value,35);
 assert.equal(results.get('count').value,2);
 assert.equal(results.get('guard').value,0.33);
 assert.match(results.get('bad').error,/相同資料型別/);
 data.sections[0].contents[0].statistics.pop();
 assert.equal(evaluateCharacterFormulas(data).get('count').value,1);
});

import {characterAlignmentGroups,characterAlignmentChange,characterFieldLines} from './character-blocks.mjs';
test('alignment groups share local widths and recover without losing references',()=>{
 let component={type:'key_value',keyValues:[{id:'a',span:1},{id:'b',span:3}]};
 component=characterAlignmentChange(component,{type:'width',groupId:'default',width:4});
 component=characterAlignmentChange(component,{type:'add',entryId:'b',id:'extra'});
 assert.deepEqual(characterAlignmentGroups(component),[{id:'default',width:4},{id:'extra',width:4}]);
 component=characterAlignmentChange(component,{type:'width',groupId:'extra',width:5});
 assert.equal(component.alignmentGroups[0].width,4);
 component=characterAlignmentChange(component,{type:'reset',entryId:'b'});
 assert.equal(component.alignmentGroups[1].width,2);
 component=characterAlignmentChange(component,{type:'delete',groupId:'extra'});
 assert.equal(component.keyValues[1].alignmentGroupId,'default');
 assert.equal(component.keyValues[1].span,3);
 assert.equal(characterAlignmentChange(component,{type:'delete',groupId:'default'}),component);
});
test('分線設定獨立且預設關閉',()=>{assert.deepEqual(characterFieldLines({underline:true,divider:false,vertical:true}),{underline:true,divider:false,vertical:true});});

test('四維圖的雙軸數值可穩定儲存，獨立複製保留數值',async()=>{const {duplicateCharacterComponent}=await import('./character-blocks.mjs');const data=stabilizeCharacterFields({blocks_version:3,basic:{name:'測試'},sections:[{id:'group',type:'group',contents:[newCharacterComponent('quadrant','q')]}]});const q=data.sections[0].contents[0],entry=q.quadrants[0];validateCharacterBlocks(data);const next=updateCharacterFieldValue(updateCharacterFieldValue(data,entry.xFieldId,-60),entry.yFieldId,80);const {duplicate,data:copied}=duplicateCharacterComponent(next,q);assert.notEqual(duplicate.quadrants[0].xFieldId,entry.xFieldId);assert.equal(copied.fieldValues[duplicate.quadrants[0].xFieldId],-60);assert.equal(copied.fieldValues[duplicate.quadrants[0].yFieldId],80);assert.deepEqual(stabilizeCharacterFields(next).sections,next.sections);});
test('獨立色票元件支援十二欄並保留原始色票欄位',async()=>{const {resizeCharacterFieldColumns,characterFieldRows}=await import('./character-blocks.mjs');const p=newCharacterComponent('palette','palette');assert.equal(p.columnCount,4);const wider=resizeCharacterFieldColumns(p,12);assert.equal(wider.columnCount,12);assert.equal(characterFieldRows(wider)[0][0].span,1);});


test("rejects retired relationship component creation",()=>{
 assert.throws(()=>newCharacterComponent("relations","new"),/未知/);
 assert.equal(newCharacterComponent("tags","new").type,"tags");
});


test('音樂曲目只引用素材集影音並保留演出者、封面及播放器設定',async()=>{
 const {duplicateCharacterComponent}=await import('./character-blocks.mjs');
 const music={...newCharacterComponent('music','music'),music:[{id:'song',label:'主題曲',url:'https://example.org/song',mediaSource:{fileId:'media',rootFolderId:'root',driveId:'drive',name:'song.mp4',mimeType:'video/mp4'},artist:'演出者',coverAssetId:'cover'}],musicAppearance:{style:'vinyl',rotate:true,volume:30}};
 const data=stabilizeCharacterFields({blocks_version:3,sections:[{id:'g',type:'group',contents:[music]}]});
 const component=data.sections[0].contents[0],track=component.music[0];assert.equal(data.fieldValues[track.labelFieldId],'主題曲');assert.equal(track.urlFieldId,undefined);assert.equal(track.url,undefined);assert.equal(data.fieldDefinitions['song:url'],undefined);assert.equal(track.mediaSource.fileId,'media');assert.equal(track.artist,'演出者');assert.equal(track.coverAssetId,'cover');assert.equal(component.musicAppearance.style,'vinyl');validateCharacterBlocks(data);assert.deepEqual(stabilizeCharacterFields(data),data);
 const {duplicate,data:copy}=duplicateCharacterComponent(data,component);assert.equal(duplicate.music[0].coverAssetId,'cover');assert.equal(duplicate.music[0].mediaSource.fileId,'media');assert.equal(copy.fieldValues[duplicate.music[0].labelFieldId],'主題曲');assert.notEqual(duplicate.music[0].labelFieldId,track.labelFieldId);
});

test("newly created components enable title, border and inner padding except free layout text",()=>{
 for(const {type} of CHARACTER_COMPONENT_TYPES){
  const component=newCharacterComponent(type);
  const framed=type!=="plain_text";
  assert.equal(component.showTitle,framed&&!type.startsWith("note_"),type);
  assert.equal(component.appearance.border,framed,type);
  assert.equal(component.appearance.padding,framed,type);
  if(!framed)assert.equal(component.plainText,"");
  assert.notEqual(component.appearance.showBackground,true,type);
 }
});

test('標籤空白位置與空分類可區分，保留多個未命名標籤及既有文字',async()=>{const {characterTagValue,characterTagValues}=await import('./character-blocks.mjs');assert.deepEqual(characterTagValues(''),[]);for(const values of [[''],['','',''],['和煦','','神性','']])assert.deepEqual(characterTagValues(characterTagValue(values)),values);assert.deepEqual(characterTagValues('和煦\n神性'),['和煦','神性']);});

import {characterFieldArrangement,characterFieldArrangementChange} from './character-blocks.mjs';
test('欄位對齊統一與自訂可往返，統一時直接調整個別欄位建立新配置',()=>{
 let component={type:'key_value',appearance:{fieldArrangement:'left'},keyValues:[{id:'a'},{id:'b'},{id:'c'}]};
 const change=action=>component=characterFieldArrangementChange(component,action),values=()=>component.keyValues.map(e=>characterFieldArrangement(component,e));
 change({type:'field',entryId:'a',value:'spread'});assert.equal(component.appearance.fieldArrangementMode,'custom');assert.deepEqual(values(),['spread','left','left']);
 change({type:'mode',mode:'uniform'});assert.deepEqual(values(),['left','left','left']);
 change({type:'uniform',value:'vertical'});assert.deepEqual(values(),['vertical','vertical','vertical']);
 change({type:'mode',mode:'custom'});assert.deepEqual(values(),['spread','left','left']);
 change({type:'field',entryId:'b',value:'vertical'});assert.deepEqual(values(),['spread','vertical','left']);
 change({type:'mode',mode:'uniform'});change({type:'field',entryId:'c',value:'left'});assert.deepEqual(values(),['vertical','vertical','left']);
 component={...component,keyValues:[component.keyValues[2],component.keyValues[0],component.keyValues[1]]};assert.deepEqual(values(),['left','vertical','vertical']);
 change({type:'mode',mode:'uniform'});change({type:'mode',mode:'custom'});assert.deepEqual(values(),['left','vertical','vertical']);
});
