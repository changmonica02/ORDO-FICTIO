import test from 'node:test';
import assert from 'node:assert/strict';
import {createBlankCharacterData,characterDataForItem,snapshotCharacterTemplate,instantiateCharacterTemplate} from './character-data.mjs';
import {newCharacterComponent,stabilizeCharacterFields,validateCharacterBlocks,updateCharacterFieldValue,duplicateCharacterComponent,evaluateCharacterFormulas,resizeCharacterFieldColumns,characterFieldRows} from './character-blocks.mjs';

test('空白卡保留空頁，多欄位的值與排列可跨序列化還原且不提供公式引用',()=>{
 const item={id:'card',kind:'character',title:'角色'};
 const empty=characterDataForItem({...item,character_data:createBlankCharacterData(item)});
 assert.equal(empty.sections.length,1);
 assert.equal(empty.sections[0].pageRoot,true);
 assert.equal(empty.sections[0].showTitle,false);
 assert.deepEqual(empty.sections[0].contents,[]);
 assert.equal(empty.basePageTitle,'未命名頁面');
 assert.equal(empty.wardrobePage,true);
 const group=newCharacterComponent('key_value','profile');
 group.columnCount=4;
 const name=group.keyValues[0];
 name.span=2;
 const number={id:'age',key:'年齡',value:25,span:1};
 group.keyValues.push(number);
 const formula={id:'double-age',type:'formula',title:'兩倍年齡',formula:'@{age} * 2'};
 const data=stabilizeCharacterFields({...empty,sections:[{...empty.sections[0],contents:[group,formula]}]});
 validateCharacterBlocks(data);
 assert.match(evaluateCharacterFormulas(data).get('double-age').error,/找不到欄位識別碼/);
 const restored=characterDataForItem({...item,character_data:JSON.parse(JSON.stringify(data))});
 const fields=restored.sections[0].contents[0];
 assert.equal(fields.columnCount,4);
 assert.deepEqual(fields.keyValues.map(value=>value.span),[2,1]);
 assert.equal(restored.fieldValues.age,25);
 const changed=updateCharacterFieldValue(restored,'age',31);
 assert.match(evaluateCharacterFormulas(changed).get('double-age').error,/找不到欄位識別碼/);
 const {duplicate,data:copied}=duplicateCharacterComponent(restored,fields);
 assert.equal(duplicate.columnCount,4);
 assert.equal(duplicate.keyValues[0].span,2);
 assert.notEqual(duplicate.keyValues[1].fieldId,'age');
 assert.equal(copied.fieldValues[duplicate.keyValues[1].fieldId],25);
 const template=snapshotCharacterTemplate(restored);
 const instance=instantiateCharacterTemplate(template,'next-card');
 assert.equal(instance.sections[0].contents[0].columnCount,4);
 assert.equal(instance.sections[0].contents[0].keyValues[0].span,2);
 const resized=resizeCharacterFieldColumns({...fields,keyValues:[{...fields.keyValues[0],span:4},fields.keyValues[1]]},1);
 const stable=stabilizeCharacterFields({...restored,sections:[{...restored.sections[0],contents:[resized,formula]}]});
 const roundtrip=instantiateCharacterTemplate(snapshotCharacterTemplate(stable),'full-row-card');
 assert.deepEqual(roundtrip.sections[0].contents[0].keyValues.map(x=>x.fullRow),[true,false]);
});



test('多欄位數目及跨欄值限定為一至四欄',()=>{
 const component=newCharacterComponent('key_value','profile'),base=createBlankCharacterData({id:'x'});
 const wrap=value=>stabilizeCharacterFields({...base,sections:[{id:'root',type:'group',contents:[value]}]});
 assert.doesNotThrow(()=>validateCharacterBlocks(wrap(component)));
 assert.throws(()=>validateCharacterBlocks(wrap({...component,columnCount:5})),/欄數不合法/);
 const invalid=wrap(component);
 invalid.sections[0].contents[0].keyValues[0].span=5;
 assert.throws(()=>validateCharacterBlocks(invalid),/跨欄寬度不合法/);
});

test('格數縮減、擴張、整排與依序比例換排',()=>{
 const c={columnCount:4,keyValues:[1,2,1,1,2,1,4,1,1,1,1].map((span,id)=>({id,span}))};
 const rows=x=>characterFieldRows(x).map(row=>row.map(({span})=>span));
 assert.deepEqual(rows({...c,keyValues:[1,2,3].map((span,id)=>({id,span}))}),[[1,2],[3]]);
 assert.deepEqual(rows(c),[[1,2,1],[1,2,1],[4],[1,1,1,1]]);
 const three=resizeCharacterFieldColumns(c,3),two=resizeCharacterFieldColumns(three,2);
 assert.deepEqual(rows(three),[[1,1,1],[1,1,1],[3],[1,1,1],[1]]);
 assert.deepEqual(two,resizeCharacterFieldColumns(c,2));
 assert.deepEqual(rows(two),[[1,1],[1,1],[1,1],[2],[1,1],[1,1]]);
 assert.deepEqual(rows(resizeCharacterFieldColumns(resizeCharacterFieldColumns(two,1),4)),[[1,1,1,1],[1,1],[4],[1,1,1,1]]);
 assert.deepEqual(two.keyValues.map(x=>x.id),c.keyValues.map(x=>x.id));
});

test('色票單色分層漸層及三色保留',async()=>{
 const {normalizePaletteValue,paletteBackground,updateCharacterFieldValue}=await import('./character-blocks.mjs');
 const value={mode:'layer',count:3,colors:['#112233','#445566','#778899']};
 assert.match(paletteBackground(value),/135deg/);assert.match(paletteBackground(value),/#445566/);
 assert.equal(paletteBackground({...value,mode:'solid'}),'#112233');
 assert.deepEqual(normalizePaletteValue({...value,mode:'gradient'}).colors,value.colors);
 assert.throws(()=>normalizePaletteValue({...value,count:4}));
 assert.throws(()=>normalizePaletteValue({...value,colors:['red','#445566','#778899']}));
 const data={fieldDefinitions:{a:{id:'a',type:'palette'}},fieldValues:{a:''}};
 assert.deepEqual(updateCharacterFieldValue(data,'a',value).fieldValues.a,value);
});

test('評分支援一欄及雙欄且切換不改動資料引用',()=>{
 const component={type:'rating',ratings:[{id:'a',fieldId:'a'},{id:'b',fieldId:'b'},{id:'c',fieldId:'c'}]};
 const double=resizeCharacterFieldColumns(component,2);
 assert.equal(double.columnCount,2);assert.deepEqual(double.ratings,component.ratings);assert.ok(!Object.hasOwn(double,'keyValues'));
 const single=resizeCharacterFieldColumns(double,1);assert.equal(single.columnCount,1);assert.deepEqual(single.ratings,component.ratings);
 assert.throws(()=>resizeCharacterFieldColumns(component,3));
});
