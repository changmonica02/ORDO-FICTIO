import assert from 'node:assert/strict';
import test from 'node:test';
import {renderCharacterEditor} from './character-editor.mjs';
test('角色工作區模組可在無瀏覽器全域環境載入',()=>assert.equal(typeof renderCharacterEditor,'function'));

test('private and public read routes can render an existing component with project assets',()=>{
 const previous=globalThis.document;
 class Element {
  constructor(tag) {this.tagName=tag;this.children=[];this.dataset={};this.style={};}
  setAttribute() {}
  append(...children) {this.children.push(...children);}
  replaceChildren(...children) {this.children=children;}
 }
 globalThis.document={createElement:tag=>new Element(tag)};
 try{
  const item={id:'reader-card',kind:'character',title:'角色',assets:[{id:'image-1',name:'照片',mimeType:'image/png'}]};
  const profile={blocks_version:3,basic:{name:'角色'},basicBlock:{id:'basic',enabled:false},
   sections:[{id:'section',type:'group',title:'相片',contents:[{id:'gallery',type:'gallery',title:'相冊',galleryAssetIds:['image-1']}]}],tabs:[]};
  const calls=[];
  const view=renderCharacterEditor(item,profile,{mode:'read',onAssetPreview:(image,file)=>calls.push(file.id)});
  assert.deepEqual(calls,['image-1']);
  assert.equal(view.children.at(-1).children[0].className,'character-tabbar');
 }finally{globalThis.document=previous;}
});
