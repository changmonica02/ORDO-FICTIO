import assert from 'node:assert/strict';
import test from 'node:test';
import {renderCharacterEditor,characterKeyboardOpen,characterDefaultZoom} from './character-editor.mjs';
test('角色工作區模組可在無瀏覽器全域環境載入',()=>assert.equal(typeof renderCharacterEditor,'function'));

test('private and public read routes can render an existing component with project assets',()=>{
 const previous=globalThis.document;
 class Element {
  constructor(tag) {this.tagName=tag;this.children=[];this.dataset={};this.style={setProperty(){}};}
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

test('平板與手機鍵盤遮住分頁欄，收合後恢復；硬體鍵盤與縮放不誤觸',()=>{
 assert.equal(characterKeyboardOpen({baseline:1024,height:700,typing:true}),true);
 assert.equal(characterKeyboardOpen({baseline:1024,height:800,typing:false,wasOpen:true}),true);
 assert.equal(characterKeyboardOpen({baseline:1024,height:1010,typing:false,wasOpen:true}),false);
 assert.equal(characterKeyboardOpen({baseline:1024,height:1024,typing:true}),false);
 assert.equal(characterKeyboardOpen({baseline:1024,height:600,typing:true,scale:1.5}),false);
 assert.equal(characterKeyboardOpen({baseline:800,height:490,typing:true}),true);
});

test('電腦畫布預設及重設比例為50%，觸控裝置維持100%',()=>{assert.equal(characterDefaultZoom(true),.5);assert.equal(characterDefaultZoom(false),1);});
