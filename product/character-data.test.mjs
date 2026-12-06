import test from "node:test";
import assert from "node:assert/strict";
import {characterDataForItem,createBlankCharacterData,withCharacterData,snapshotCharacterTemplate,instantiateCharacterTemplate,worldDataForItem,withWorldData} from "./character-data.mjs";
import {validateCharacterBlocks,evaluateCharacterFormulas,updateCharacterFieldValue} from "./character-blocks.mjs";
test("lazily adapts old character fields into the NEXUS block format",()=>{
 const old={id:"c1",kind:"character",title:"Rin",body:"Story",fields:[{id:"f1",label:"Height",value:"170"}]};
 const data=characterDataForItem(old);
 assert.equal(data.blocks_version,2);assert.equal(data.basic.name,"Rin");assert.deepEqual(data.basic.customFields,[]);assert.equal(data.fieldValues[data.sections[0].contents[0].keyValues[0].fieldId],"170");
 assert.equal(data.sections[0].contents[1].richText,"Story");assert.equal(old.character_data,undefined);
});
test("new character profiles use stable IDs and retain unknown profile fields",()=>{
 const item={id:"c2",kind:"character",title:"A"},blank=createBlankCharacterData(item);
 const extended={...blank,world_id:"world-1",tabs:[{id:"tab-1",title:"Extra",sections:[]}]};
 const saved=withCharacterData(item,extended);
 assert.equal(saved.character_data.world_id,"world-1");assert.equal(saved.character_data.tabs[0].id,"tab-1");assert.equal(item.character_data,undefined);
});
test("rejects profiles attached to non-character items",()=>{
 assert.throws(()=>characterDataForItem({id:"n1",kind:"novel"}),/不是角色卡/);
});

test('私人模板只保存結構，建立角色時重設欄位值並產生新識別',()=>{
 const source={id:'source',kind:'character',title:'Private',character_data:{
  blocks_version:1,layout:'two_column',basicBlock:{id:'basic:source',enabled:true},
  basic:{name:'私密姓名',age:'31',gender:'X',race:'精靈',avatarUrl:'https://example.test/a.png',customFields:[{id:'cf',key:'密碼提示',value:'不可保留'}]},
  sections:[{id:'block',type:'group',title:'資料',contents:[
   {id:'field-component',type:'key_value',title:'欄位',size:{span:6},keyValues:[{id:'field',key:'HP',value:'78'}]},
   {id:'formula-component',type:'formula',title:'加倍',formula:'@field * 2'},
   {id:'stats',type:'stats',title:'分數',stats:[{label:'力量',value:18,max:20}]},
   {id:'table',type:'statistics',title:'表格',statistics:[{label:'金幣',description:'攜帶金額',count:42,unitWeight:0.1,unit:'枚'}]},
   {id:'gallery',type:'gallery',title:'相冊',gallery:[],galleryAssetIds:['private-drive-file']},
  ]}],tabs:[{id:'tab',title:'補充',sections:[]}],
 }};
 const template=snapshotCharacterTemplate(characterDataForItem(source));
 assert.equal(template.isTemplate,true);
 assert.equal(template.basic.name,'');
 assert.equal(template.basic.avatarUrl,'');
 assert.equal(template.basic.customFields[0].value,'');
 assert.equal(template.fieldValues[template.sections[0].contents[0].keyValues[0].fieldId],'');
 assert.equal(template.sections[0].contents[1].formula,'@field * 2');
 assert.equal(template.sections[0].contents[2].stats[0].value,0);
 assert.deepEqual(template.sections[0].contents[3].statistics[0],{id:'table:row:0',label:'金幣',description:'攜帶金額',value:0,count:0,unitWeight:0,unit:'枚'});
 assert.deepEqual(template.sections[0].contents[4].galleryAssetIds,[]);
 const character=instantiateCharacterTemplate(template,'new-character');
 assert.equal(character.isTemplate,false);
 assert.equal(character.basicBlock.id,'basic:new-character');
 assert.notEqual(character.sections[0].id,template.sections[0].id);
 const copiedField=character.sections[0].contents[0].keyValues[0];
 const copiedFormula=character.sections[0].contents[1];
 assert.notEqual(copiedField.id,'field');
 assert.equal(copiedFormula.formula,'@'+copiedField.id+' * 2');
 const valued=updateCharacterFieldValue(character,copiedField.fieldId,'5');
 assert.equal(evaluateCharacterFormulas(valued).get(copiedFormula.id).value,10);
 assert.notEqual(character.tabs[0].id,template.tabs[0].id);
 assert.equal(character.basic.name,'');
 assert.equal(character.world_id,null);
 assert.equal(validateCharacterBlocks(character),undefined);
});

test('世界觀正文與欄位接入共用區塊編輯器並保留舊來源',()=>{
 const old={id:'world-1',kind:'world',title:'霧海群島',body:'群島分布於霧海。',fields:[{id:'f1',label:'氣候',value:'潮濕'}]};
 const data=worldDataForItem(old);
 assert.equal(data.basic.name,'霧海群島');
 assert.equal(data.fieldValues[data.sections[0].contents[0].keyValues[0].fieldId],'潮濕');
 assert.equal(data.sections[0].contents[1].richText,'群島分布於霧海。');
 const updated=withWorldData(old,data);
 assert.equal(updated.world_data.blocks_version,2);
 assert.equal(updated.character_data,undefined);
 assert.equal(old.world_data,undefined);
 assert.equal(old.body,'群島分布於霧海。');
});

test('stores the selected wardrobe folder by Drive ID without leaking it into templates',()=>{
 const source={id:'wardrobe-character',kind:'character',character_data:{
  blocks_version:1,basic:{name:'衣櫃測試',avatarAssetId:'private-avatar-file-id',customFields:[]},
  basicBlock:{id:'basic',enabled:true},sections:[],tabs:[],
  wardrobe:{selectedOutfitFolderId:'drive-folder-stable-id'},
 }};
 const data=characterDataForItem(source);
 assert.equal(data.wardrobe.selectedOutfitFolderId,'drive-folder-stable-id');
 const saved=withCharacterData(source,{...data,wardrobe:{selectedOutfitFolderId:'renamed-folder-still-same-id'}});
 assert.equal(saved.character_data.wardrobe.selectedOutfitFolderId,'renamed-folder-still-same-id');
 const template=snapshotCharacterTemplate(characterDataForItem(saved));
 assert.equal(template.basic.avatarAssetId,undefined);
 assert.equal(template.wardrobe,undefined);
 const copy=instantiateCharacterTemplate(template,'copy-character');
 assert.equal(copy.wardrobe,undefined);
});
