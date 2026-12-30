import test from "node:test";import assert from "node:assert/strict";import {CHARACTER_COMPONENT_TYPES,characterBlocks,moveCharacterComponent,newCharacterComponent,normalizeCharacterBlocks,reorderCharacterBlock,validateCharacterBlocks,stabilizeCharacterFields,updateCharacterFieldDefinition,updateCharacterFieldValue} from "./character-blocks.mjs";
test("moves components and reorders blocks without mutating source",()=>{const data={blocks_version:1,basic:{name:""},basicBlock:{id:"basic",enabled:true},sections:[{id:"a",type:"group",title:"A",contents:[{id:"x",type:"rich_text",richText:"keep"}]},{id:"b",type:"group",title:"B",contents:[]}]},moved=moveCharacterComponent(data,"x","b");assert.equal(characterBlocks(moved)[1].contents[0].id,"x");assert.equal(characterBlocks(data)[0].contents[0].id,"x");assert.deepEqual(reorderCharacterBlock(moved,"b","a").sections.map(x=>x.id),["b","a"])});
test("creates supported defaults and rejects invalid sizes",()=>{assert.equal(newCharacterComponent("gallery","g").galleryAssetIds.length,0);assert.throws(()=>newCharacterComponent("unknown","x"),/未知/);const invalid={blocks_version:1,basic:{name:"x"},basicBlock:{id:"basic",enabled:true},sections:[{id:"a",type:"group",contents:[{id:"x",type:"rich_text",size:{span:13}}]}]};assert.throws(()=>validateCharacterBlocks(invalid),/尺寸/)});

test("拒絕建立三個退役元件",()=>{for(const type of ['statistics','table_view','formula'])assert.throws(()=>newCharacterComponent(type),/未知/);assert.equal(newCharacterComponent("character_table").grid.cells.length,2);});
test("creates a world map block with independent view settings and a shared project reference",()=>{
 const map=newCharacterComponent("map","world-map");
 assert.equal(map.mapId,null);assert.equal(map.size.span,12);assert.equal(map.mapView.detailsExpanded,false);
 const data=normalizeCharacterBlocks({blocks_version:1,basic:{name:""},basicBlock:{id:"basic",enabled:true},sections:[{id:"maps",type:"group",contents:[map]}]},"world");
 assert.equal(data.sections[0].contents[0].mapId,null);assert.equal(validateCharacterBlocks(data),undefined);
});

test('相冊元件以角色素材 ID 建立穩定引用欄位',()=>{
 const gallery=newCharacterComponent('gallery','gallery-test');
 assert.deepEqual(gallery.galleryAssetIds,[]);
 assert.equal(Object.hasOwn(gallery,'galleryAttachmentIds'),false);
});

test("多欄位定義與值分離，統一表格使用獨立識別",()=>{
 const table=newCharacterComponent('character_table','table');const source={sections:[{id:"block",type:"group",contents:[{id:"fields",type:"key_value",keyValues:[{id:"hp",key:"生命",value:"75"}]},table]}]};
 const data=stabilizeCharacterFields(source);assert.equal(data.fieldValues.hp,"75");const changed=updateCharacterFieldValue(updateCharacterFieldDefinition(data,"hp",{label:"體力"}),"hp","90");assert.equal(changed.fieldDefinitions.hp.label,"體力");assert.equal(changed.fieldValues.hp,90);validateCharacterBlocks(data);assert.notEqual(table.grid.cells[0][0].id,"hp");
 const invalid=structuredClone(data);invalid.sections[0].contents[1].grid.cells[0][1].id=table.grid.cells[0][0].id;assert.throws(()=>validateCharacterBlocks(invalid),/儲存格/);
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
