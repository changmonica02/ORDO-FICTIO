import test from 'node:test';
import assert from 'node:assert/strict';
import {createItem} from './model.mjs';
import {characterDataForItem,withCharacterData} from './character-data.mjs';
import {stabilizeCharacterFields,updateCharacterFieldValue,characterReferenceFields,validateCharacterBlocks} from './character-blocks.mjs';
test('note persists component-local values and isolates previously shared fields',()=>{
 const note=createItem('note');
 const data=stabilizeCharacterFields({...characterDataForItem(note),sections:[{id:'root',type:'group',contents:[{id:'a',type:'stats',stats:[{id:'score',label:'分數',value:80}]},{id:'b',type:'stats',stats:[{id:'other',fieldId:'score'}]}]}]});
 const saved=withCharacterData(note,data);
 assert.equal(saved.character_data.noteContentVersion,1);
 for(const key of ['fieldDefinitions','fieldValues','tableCollections'])assert.equal(Object.hasOwn(saved.character_data,key),false);
 const read=characterDataForItem(saved);validateCharacterBlocks(read);
 const [a,b]=read.sections[0].contents;
 const x=a.stats[0].fieldId,y=b.stats[0].fieldId;
 assert.notEqual(x,y);assert.equal(read.fieldValues[x],80);assert.equal(read.fieldValues[y],80);
 assert.equal(updateCharacterFieldValue(read,x,25).fieldValues[y],80);
 assert.deepEqual(characterReferenceFields(read),[]);
 const again=characterDataForItem(withCharacterData(note,read));assert.equal(again.fieldValues[x],80);
});
test('character retains original persistence',()=>{const item=createItem('character');assert.ok(Object.hasOwn(withCharacterData(item,characterDataForItem(item)).character_data,'fieldDefinitions'));});

test('legacy standalone formulas migrate to content preserving identity, layout and style',()=>{
 const note=createItem('note'),data=characterDataForItem(note);
 data.sections[0].contents=[{id:'math',type:'note_math',tex:'x^2',mathStyle:{color:'#123456',role:'note',bold:true},mathAlign:'right'},{id:'inline',type:'note_text',runs:[{text:'面積 \\(a^2\\)',role:'body'}]}];
 delete data.noteMathSyntaxVersion;
 data.componentLayouts={math:{x:2,y:4,w:12}};
 const read=characterDataForItem(withCharacterData(note,data));
 assert.equal(read.sections[0].contents[0].type,'note_text');
 assert.equal(read.sections[0].contents[0].runs[0].text,'$$x^2$$');
 assert.equal(read.sections[0].contents[0].runs[0].color,'#123456');
 assert.equal(read.sections[0].contents[0].textAlign,'right');
 assert.equal(read.sections[0].contents[1].runs[0].text,'面積 $$a^2$$');
 assert.equal(read.componentLayouts.math.x,2);
});
