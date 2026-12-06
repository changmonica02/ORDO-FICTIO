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
