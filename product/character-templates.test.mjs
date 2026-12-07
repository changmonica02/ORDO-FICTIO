import test from 'node:test';
import assert from 'node:assert/strict';
import {builtInCharacterData,characterTemplateOptions} from './character-templates.mjs';
import {characterDataForItem} from './character-data.mjs';
import {evaluateCharacterFormulas,updateCharacterFieldValue,validateCharacterBlocks} from './character-blocks.mjs';

test('NEXUS 五種內建模板建立可獨立儲存、重開的通用角色卡',()=>{
 assert.deepEqual(characterTemplateOptions.map(([id])=>id),['blank','fantasy','modern','dnd5e','coc7e']);
 const tabCounts=[0,0,0,4,2];
 characterTemplateOptions.forEach(([templateId],index)=>{
  const first=builtInCharacterData(templateId,'first','第一張');
  const second=builtInCharacterData(templateId,'second','第二張');
  const card={id:'first',kind:'character',title:'第一張',character_data:JSON.parse(JSON.stringify(first))};
  const reopened=characterDataForItem(card);
  validateCharacterBlocks(reopened);
  assert.equal(reopened.basic.name,'第一張');
  assert.equal(reopened.tabs.length,tabCounts[index]);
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
