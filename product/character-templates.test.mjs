import test from 'node:test';
import assert from 'node:assert/strict';
import {builtInCharacterData,characterTemplateOptions} from './character-templates.mjs';
import {characterDataForItem} from './character-data.mjs';
import {evaluateCharacterFormulas,updateCharacterFieldValue,validateCharacterBlocks} from './character-blocks.mjs';

test('空白卡與三種系統模板建立可獨立儲存、重開的通用角色卡',()=>{
 assert.deepEqual(characterTemplateOptions.map(([id])=>id),['blank','oc','dnd5e','coc7e']);
 assert.deepEqual(characterTemplateOptions.slice(1).map(([,label])=>label),['OC角卡','D&D 5e','CoC 7e']);
 const tabCounts=[0,2,4,3];
 characterTemplateOptions.forEach(([templateId],index)=>{
  const first=builtInCharacterData(templateId,'first','第一張');
  const second=builtInCharacterData(templateId,'second','第二張');
  const card={id:'first',kind:'character',title:'第一張',character_data:JSON.parse(JSON.stringify(first))};
  const reopened=characterDataForItem(card);
  validateCharacterBlocks(reopened);
  assert.equal(reopened.basic.name,'第一張');
  assert.equal(reopened.tabs.length,tabCounts[index]);
  assert.ok(reopened.sections.every(block=>block.pageRoot));
  assert.ok(Object.keys(first.fieldDefinitions).every(id=>!Object.hasOwn(second.fieldDefinitions,id)));
 });
});

test('D&D 模板用通用逐列公式連結能力調整值及熟練加值',()=>{
 const data=builtInCharacterData('dnd5e','dnd-card','冒險者');
 const skills=data.sections.flatMap(block=>block.contents).find(component=>component.title==='技能與熟練');
 const [name,,trained,bonus]=skills.tableColumns;
 const athletics=skills.statistics.find(row=>data.fieldValues[row.cells[name.id]]==='運動');
 const strength=Object.values(data.fieldDefinitions).find(field=>field.label==='力量 STR');
 const updated=updateCharacterFieldValue(data,strength.id,16);
 assert.equal(evaluateCharacterFormulas(updated).get(athletics.cells[bonus.id]).value,3);
 const proficient=updateCharacterFieldValue(updated,athletics.cells[trained.id],true);
 assert.equal(evaluateCharacterFormulas(proficient).get(athletics.cells[bonus.id]).value,5);
 assert.ok(data.tabs.some(tab=>tab.title==='團務'));
});

test('OC 模板依照參考版面配置五個元件並保留空白資料',()=>{
 const data=builtInCharacterData('oc','oc','');
 const contents=data.sections[0].contents;
 assert.deepEqual(contents.map(c=>[c.type,c.title]),[['image',''],['key_value','基本資料'],['key_value','外貌'],['rich_text','角色參考'],['palette','配色參考']]);
 const labels=c=>c.keyValues.map(e=>data.fieldDefinitions[e.fieldId].label);
 assert.deepEqual(labels(contents[1]),['姓名','性別','年齡','身高','職業']);
 assert.deepEqual(labels(contents[2]),['髮型','髮色','虹膜','體型']);
 assert.deepEqual(labels(contents[4]),['髮色','虹膜']);
 assert.ok(contents[4].keyValues.every(e=>data.fieldDefinitions[e.fieldId].type==='palette'));
 assert.deepEqual(contents.map(c=>data.componentLayouts[c.id]),[{x:3,y:2,w:12,h:15},{x:17,y:2,w:16,h:7},{x:17,y:10,w:16,h:7},{x:1,y:18,w:18,h:7},{x:20,y:18,w:14,h:7}]);
 assert.ok(contents.slice(1,3).every(c=>c.keyValues.every(e=>data.fieldValues[e.fieldId]==='')));
 assert.equal(data.fieldValues[contents[3].richTextFieldId],'');
 assert.equal(data.wardrobePage,true);
 assert.deepEqual(data.tabs.map(tab=>tab.title),['人物設定','繪師參考']);
 validateCharacterBlocks(data);
});
