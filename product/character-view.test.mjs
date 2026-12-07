import assert from 'node:assert/strict';
import test from 'node:test';
import {renderCharacterComponent} from './character-view.mjs';

test('角色卡表格在日常編輯模式直接修改儲存格，公式欄維持唯讀',()=>{
 const previous=globalThis.document;
 class Element{
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.style={setProperty(){}};this.classList={add(){}};}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children;}
  setAttribute(){}
 }
 globalThis.document={createElement:tag=>new Element(tag)};
 try{
  const changes=[];
  const component=renderCharacterComponent({type:'statistics',tableColumns:[
   {id:'name',label:'名稱',type:'text'},
   {id:'count',label:'數量',type:'number'},
   {id:'formula',label:'結果',type:'formula'},
  ],statistics:[{id:'row',cells:{name:'name-value',count:'count-value',formula:'formula-value'}}]},
   new Map([['formula-value',{value:6}]]),{
    fieldDefinitions:{},fieldValues:{'name-value':'舊名','count-value':3},
    editable:true,onFieldChange:(id,value)=>changes.push([id,value]),
   });
  const table=component.children[0],row=table.children[1];
  const name=row.children[0].children[0],count=row.children[1].children[0],formula=row.children[2].children[0];
  assert.equal(name.tagName,'INPUT');
  assert.equal(name.value,'舊名');
  name.value='新名';name.onchange();
  assert.equal(count.type,'number');
  count.value='4';count.onchange();
  assert.equal(formula.tagName,'OUTPUT');
  assert.deepEqual(changes,[['name-value','新名'],['count-value','4']]);
 }finally{globalThis.document=previous;}
});
