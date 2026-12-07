import test from "node:test";
import assert from "node:assert/strict";
import {safeCharacterLink,renderCharacterComponent} from "./character-view.mjs";
globalThis.location={href:"https://fictio.example/"};
test("character links allow only web protocols",()=>{
 assert.equal(safeCharacterLink("https://example.com/a"),"https://example.com/a");
 assert.equal(safeCharacterLink("javascript:alert(1)"),null);
 assert.equal(safeCharacterLink("data:text/html,unsafe"),null);
 assert.equal(safeCharacterLink("not a url"),null);
});


test('renders gallery image IDs through the project asset preview adapter',()=>{
 const previous=globalThis.document;
 class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.style={setProperty(){}};this.dataset={};}
  append(...children){this.children.push(...children);}
 }
 globalThis.document={createElement:tag=>new Element(tag)};
 try{
  const assets=[{id:'drive-image-1',name:'立繪.webp',mimeType:'image/webp'}],loaded=[];
  const root=renderCharacterComponent({id:'gallery-1',type:'gallery',title:'相冊',galleryAssetIds:['drive-image-1']},new Map(),{
   assets,onAssetPreview:(image,file)=>{loaded.push(file.id);image.src='preview:'+file.id;}
  });
  const gallery=root.children.find(child=>child.className==='gallery');
  const figure=gallery.children[0],image=figure.children[0];
  assert.deepEqual(loaded,['drive-image-1']);
  assert.equal(image.src,'preview:drive-image-1');
  assert.equal(figure.children[1].textContent,'立繪.webp');
 }finally{
  globalThis.document=previous;
 }
});

test('renders radar components as a plotted polygon with readable values',()=>{
 const previous=globalThis.document;
 class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.style={setProperty(){}};this.dataset={};this.attributes={};this.classList={add:value=>{this.className=value}};}
  append(...children){this.children.push(...children);}
  setAttribute(name,value){this.attributes[name]=String(value);}
 }
 globalThis.document={createElement:tag=>new Element(tag),createElementNS:(_namespace,tag)=>new Element(tag)};
 try{
  const root=renderCharacterComponent({id:'radar-1',type:'radar',title:'能力',stats:[{label:'力量',value:8,max:10},{label:'敏捷',value:4,max:10},{label:'智力',value:10,max:10}]});
  const chart=root.children.find(item=>item.tagName==='svg'),polygon=chart.children.find(item=>item.tagName==='polygon');
  assert.equal(chart.attributes.role,'img');
  assert.equal(polygon.attributes.points.split(' ').length,3);
  assert.match(root.children.at(-1).children[0].textContent,/力量: 8 \/ 10/);
 }finally{globalThis.document=previous;}
});

test('renders separated character field definitions and values by stable field ID',()=>{
 const previous=globalThis.document;
 class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.style={setProperty(){}};this.dataset={};}
  append(...children){this.children.push(...children);}
 }
 globalThis.document={createElement:tag=>new Element(tag)};
 try{
  const root=renderCharacterComponent({id:'fields',type:'key_value',keyValues:[{id:'hp',fieldId:'hp'}]},new Map(),{
   fieldDefinitions:{hp:{id:'hp',label:'生命',type:'text'}},fieldValues:{hp:'72'}
  });
  assert.equal(root.children[0].children[0].textContent,'生命');
  assert.equal(root.children[0].children[1].textContent,'72');
 }finally{globalThis.document=previous;}
});


test('以分離欄位資料繪製統計、雷達及數值型別內容',()=>{
 const previous=globalThis.document;
 class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.style={setProperty(){}};this.dataset={};this.attributes={};this.classList={add:value=>{this.className=value}};}
  append(...children){this.children.push(...children);}
  setAttribute(name,value){this.attributes[name]=String(value);}
 }
 globalThis.document={createElement:tag=>new Element(tag),createElementNS:(_namespace,tag)=>new Element(tag)};
 try{
  const table=renderCharacterComponent({id:'table',type:'statistics',tableColumns:[{id:'item',label:'項目',type:'text'},{id:'value',label:'數量',type:'number',unit:'枚'}],statistics:[{id:'r1',cells:{item:'item-r1',value:'value-r1'}},{id:'r2',cells:{item:'item-r2',value:'value-r2'}}]},new Map(),{
   fieldDefinitions:{'item-r1':{id:'item-r1',label:'項目',type:'text'},'value-r1':{id:'value-r1',label:'數量',type:'number'},'item-r2':{id:'item-r2',label:'項目',type:'text'},'value-r2':{id:'value-r2',label:'數量',type:'number'}},
   fieldValues:{'item-r1':'藥水','value-r1':2,'item-r2':'藥草','value-r2':3}
  });
  const renderedTable=table.children.find(child=>child.tagName==='table');
  assert.equal(renderedTable.children[1].children[1].textContent,'2 枚');
  assert.equal(renderedTable.children.at(-1).children[1].textContent,'5 枚');
 }finally{globalThis.document=previous;}
});

test('image components support contained and cropped aspect-ratio previews',()=>{
 const previous=globalThis.document;
 class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.style={setProperty(){}};this.dataset={};}
  append(...children){this.children.push(...children);}
 }
 globalThis.document={createElement:tag=>new Element(tag)};
 try{
  const root=renderCharacterComponent({id:'image-1',type:'image',title:'立繪',imageFit:'cover',imageAspectRatio:'4 / 5',galleryAssetIds:['drive-image-1']},new Map(),{
   assets:[{id:'drive-image-1',name:'角色.png',mimeType:'image/png'}],
   onAssetPreview:image=>{image.src='blob:preview';}
  });
  const image=root.children.find(child=>child.className==='gallery').children[0].children[0];
  assert.equal(image.style.objectFit,'cover');
  assert.equal(image.style.aspectRatio,'4 / 5');
 }finally{globalThis.document=previous;}
});
