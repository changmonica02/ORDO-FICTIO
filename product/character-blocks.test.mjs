import test from "node:test";import assert from "node:assert/strict";import {characterBlocks,moveCharacterComponent,newCharacterComponent,normalizeCharacterBlocks,reorderCharacterBlock,validateCharacterBlocks,evaluateCharacterFormulas,stabilizeCharacterFields,updateCharacterFieldDefinition,updateCharacterFieldValue} from "./character-blocks.mjs";
test("normalizes legacy fields lazily and deterministically",()=>{const source={basic:{name:"A",alias:"別名"},sections:[{id:"old",type:"group",title:"人物",contents:[{id:"x",type:"key_value",title:"基本",keyValues:[]}]}]},a=normalizeCharacterBlocks(source,"p1"),b=normalizeCharacterBlocks(source,"p1");assert.deepEqual(a,b);assert.equal(a.legacyCharacterSnapshot.basic.alias,"別名");assert.equal(a.sections[0].contents[0].id,"x");assert.equal(a.sections[1].title,"原基本資料");assert.equal(source.sections[0].contents[0].id,"x");validateCharacterBlocks(a)});
test("moves components and reorders blocks without mutating source",()=>{const data={blocks_version:1,basic:{name:""},basicBlock:{id:"basic",enabled:true},sections:[{id:"a",type:"group",title:"A",contents:[{id:"x",type:"rich_text",richText:"keep"}]},{id:"b",type:"group",title:"B",contents:[]}]},moved=moveCharacterComponent(data,"x","b");assert.equal(characterBlocks(moved)[1].contents[0].id,"x");assert.equal(characterBlocks(data)[0].contents[0].id,"x");assert.deepEqual(reorderCharacterBlock(moved,"b","a").sections.map(x=>x.id),["b","a"])});
test("creates supported defaults and rejects invalid sizes",()=>{assert.equal(newCharacterComponent("gallery","g").galleryAssetIds.length,0);assert.throws(()=>newCharacterComponent("unknown","x"),/未知/);const invalid={blocks_version:1,basic:{name:"x"},basicBlock:{id:"basic",enabled:true},sections:[{id:"a",type:"group",contents:[{id:"x",type:"rich_text",size:{span:13}}]}]};assert.throws(()=>validateCharacterBlocks(invalid),/尺寸/)});

test("uses stable field IDs for formulas and detects invalid or cyclic references",()=>{
 const data=stabilizeCharacterFields({blocks_version:1,basic:{name:""},basicBlock:{id:"basic",enabled:true},
  sections:[{id:"values",type:"group",title:"數值",contents:[
   {id:"fields",type:"key_value",title:"欄位",keyValues:[{id:"hp",key:"生命",value:"80"}]},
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

test("separates key-value field definitions from character values and preserves stable formula references",()=>{
 const source={blocks_version:1,basic:{name:""},sections:[{id:"block",type:"group",contents:[{id:"fields",type:"key_value",keyValues:[{id:"hp",key:"生命",value:"75"}]},{id:"formula",type:"formula",formula:"@hp / 3"}]}]};
 const data=stabilizeCharacterFields(source);
 assert.deepEqual(data.sections[0].contents[0].keyValues,[{id:"hp",fieldId:"hp"}]);
 assert.deepEqual(data.fieldDefinitions.hp,{id:"hp",label:"生命",type:"text"});
 assert.equal(data.fieldValues.hp,"75");
 assert.equal(evaluateCharacterFormulas(data).get("formula").value,25);
 const renamed=updateCharacterFieldDefinition(data,"hp",{label:"體力"});
 const changed=updateCharacterFieldValue(renamed,"hp","90");
 assert.equal(changed.fieldDefinitions.hp.label,"體力");
 assert.equal(changed.fieldValues.hp,"90");
 assert.equal(evaluateCharacterFormulas(changed).get("formula").value,30);
 assert.deepEqual(data.sections[0].contents[0].keyValues,[{id:"hp",fieldId:"hp"}]);
});
