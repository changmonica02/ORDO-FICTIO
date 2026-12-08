import assert from 'node:assert/strict';
import test from 'node:test';
import {renderCharacterComponent} from './character-view.mjs';

test('角色卡表格在日常編輯模式直接修改儲存格，公式欄維持唯讀',()=>{
 const previous=globalThis.document;
 class Element{
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.style={setProperty(){}};this.classList={add(){}};}
  append(...children){for(const child of children){child.parent=this;this.children.push(child);}}
  get childNodes(){return [];}
  replaceWith(value){const index=this.parent.children.indexOf(this);this.parent.children[index]=value;value.parent=this.parent;}
  focus(){}
  replaceChildren(...children){this.children=children;}
  setAttribute(){}
 }
 globalThis.document={createElement:tag=>new Element(tag)};
 try{
  const changes=[];
  const component=renderCharacterComponent({type:'statistics',tableColumns:[
   {id:'name',label:'名稱',type:'text'},
   {id:'count',label:'數量',type:'number'},
   {id:'image',label:'圖片',type:'image'},
   {id:'formula',label:'結果',type:'formula'},
  ],statistics:[{id:'row',cells:{name:'name-value',count:'count-value',image:'image-value',formula:'formula-value'}}]},
   new Map([['formula-value',{value:6}]]),{
    fieldDefinitions:{},fieldValues:{'name-value':'舊名','count-value':3,'image-value':'image-1'},
    assets:[{id:'image-1',name:'測試圖',mimeType:'image/png'}],
    editable:true,onFieldChange:(id,value)=>changes.push([id,value]),
   });
  const table=component.children[0],row=table.children[1];
  const activate=(cell,index=0)=>{
   const trigger=cell.children[index];
   assert.equal(trigger.tagName,'BUTTON');
   trigger.onclick();
   return cell.children[index];
  };
  const name=activate(row.children[0]),count=activate(row.children[1]),imageSelect=activate(row.children[2],1),formula=row.children[3].children[0];
  assert.equal(name.tagName,'INPUT');
  assert.equal(name.value,'舊名');
  name.value='新名';name.onblur();
  assert.equal(count.type,'number');
  assert.equal(count.step,'any');
  assert.equal(table.children.at(-1).children[1].dataset.tableTotalFields,'["count-value"]');
  count.value='4';count.onblur();
  assert.equal(imageSelect.tagName,'SELECT');
  assert.equal(imageSelect.value,'image-1');
  assert.equal(imageSelect.children[1].value,'image-1');
  assert.equal(formula.tagName,'OUTPUT');
  assert.deepEqual(changes,[['name-value','新名'],['count-value','4']]);
  for(const collectionPresentation of ['list','cards']){
   const view=renderCharacterComponent({type:'statistics',collectionPresentation,
    tableColumns:[{id:'checked',label:'已完成',type:'checkbox'}],
    statistics:[{id:'row',cells:{checked:'check-value'}}]},new Map(),{
    fieldValues:{'check-value':true},editable:true,onFieldChange:(id,value)=>changes.push([id,value]),
   });
   const checkbox=activate(view.children[0].children[0].children[0].children[1]);
   assert.equal(checkbox.checked,true);
   checkbox.checked=false;
   checkbox.onblur();
   assert.deepEqual(changes.at(-1),['check-value',false]);
  }
 }finally{globalThis.document=previous;}
});
