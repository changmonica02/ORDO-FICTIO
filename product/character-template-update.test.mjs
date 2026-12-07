import test from 'node:test';
import assert from 'node:assert/strict';
import {createItem} from './model.mjs';
import {normalizeCharacterBlocks} from './character-blocks.mjs';
import {instantiateBoundCharacter,updateBoundCharacter,summarizeCharacterTemplateUpdate} from './character-template-update.mjs';

const component=(id,title)=>({id,type:'key_value',title,keyValues:[{id:id+'-entry',key:title,value:''}]});
const group=(id,contents)=>({id,type:'group',title:id,contents});
const createSource=sections=>normalizeCharacterBlocks({basic:{name:''},sections,tabs:[]},'source');

test('manual update keeps character values, local component placement and removed template content',()=>{
 const old=createSource([group('first',[component('a','A'),component('b','B')]),group('second',[component('c','C')])]);
 const template={...createItem('template'),character_data:old,templateSourceSnapshot:old,
  templateSourceId:'resource',templateSourceVersionId:'v1',templateSourceVersionNumber:1};
 const character=instantiateBoundCharacter({...createItem('character'),title:'角色'},template);
 const [first,second]=character.character_data.sections;
 const [a,b]=first.contents;
 const fieldA=a.keyValues[0].fieldId,fieldB=b.keyValues[0].fieldId;
 character.character_data.fieldValues[fieldA]='使用者輸入';
 character.character_data.fieldValues[fieldB]='即將移除的資料';
 a.title='我的名稱';a.size={span:8};
 first.contents.shift();second.contents.unshift(a);
 const release={resource_id:'resource',version_id:'v2',version_number:2,payload:{character_data:
  createSource([group('first',[component('a','作者新名稱'),component('d','新欄位')]),group('second',[component('c','C')])])}};
 const updated=updateBoundCharacter(character,'resource',release);
 const summary=summarizeCharacterTemplateUpdate(character,updated);
 assert.deepEqual(summary.added,['新欄位']);
 assert.deepEqual(summary.retained,['B']);
 assert.deepEqual(summary.renamed,[]);
 assert.equal(character.templateBinding.versionId,'v1');
 const [nextFirst,nextSecond,retained]=updated.character_data.sections;
 assert.equal(nextFirst.contents[0].title,'新欄位');
 assert.equal(updated.character_data.fieldValues[nextFirst.contents[0].keyValues[0].fieldId],'');
 assert.equal(nextSecond.contents[0].id,a.id);
 assert.equal(nextSecond.contents[0].title,'我的名稱');
 assert.equal(nextSecond.contents[0].size.span,8);
 assert.equal(updated.character_data.fieldValues[fieldA],'使用者輸入');
 assert.equal(retained.title,'保留內容');
 assert.equal(retained.contents[0].id,b.id);
 assert.equal(updated.character_data.fieldValues[fieldB],'即將移除的資料');
 assert.equal(updated.character_data.basic.name,'角色');
 assert.equal(character.templateBinding.versionId,'v1');
 assert.throws(()=>updateBoundCharacter(character,'other',release),/原先綁定/);
});

test('an incompatible field keeps its original component and value in retained content',()=>{
 const old=createSource([group('first',[component('a','A')])]);
 const template={...createItem('template'),character_data:old,
  templateSourceId:'resource',templateSourceVersionId:'v1',templateSourceVersionNumber:1};
 const character=instantiateBoundCharacter(createItem('character'),template);
 const userField=character.character_data.sections[0].contents[0].keyValues[0].fieldId;
 character.character_data.fieldValues[userField]='舊資料';
 const next=structuredClone(old);
 const sourceField=next.sections[0].contents[0].keyValues[0].fieldId;
 next.fieldDefinitions[sourceField].type='number';
 const updated=updateBoundCharacter(character,'resource',{resource_id:'resource',version_id:'v2',version_number:2,payload:{character_data:next}});
 assert.equal(updated.character_data.sections.at(-1).title,'保留內容');
 assert.equal(updated.character_data.fieldDefinitions[userField].type,'text');
 assert.equal(updated.character_data.fieldValues[userField],'舊資料');
});
