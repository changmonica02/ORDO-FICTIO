import test from 'node:test';
import assert from 'node:assert/strict';
import {builtInCharacterData,characterTemplateOptions} from './character-templates.mjs';
import {characterDataForItem} from './character-data.mjs';
import {validateCharacterBlocks} from './character-blocks.mjs';

test('NEXUS 五種內建模板建立可獨立儲存、重開的通用角色卡',()=>{
 assert.deepEqual(characterTemplateOptions.map(([id])=>id),['blank','fantasy','modern','dnd5e','coc7e']);
 const tabCounts=[0,0,0,3,2];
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
