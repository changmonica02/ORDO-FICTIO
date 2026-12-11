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

test('原創角色模板使用通用圖片、色票與長文元件',()=>{const data=builtInCharacterData('oc','oc','');const contents=data.sections[0].contents;assert.ok(contents.some(c=>c.type==='image'));const palette=contents.find(c=>c.title==='角色配色');assert.equal(palette.type,'palette');assert.equal(palette.keyValues.length,4);assert.ok(palette.keyValues.every(e=>data.fieldDefinitions[e.fieldId].type==='palette'));assert.ok(contents.some(c=>c.type==='rich_text'));});
