import assert from 'node:assert/strict';
import test from 'node:test';
import {renderCharacterEditor,characterKeyboardOpen,characterDefaultZoom,characterReadZoom,characterCanvasMetrics,characterReadPanTarget,characterShortcut,copyCharacterSelection,pasteCharacterSelection} from './character-editor.mjs';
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
test('電腦檢視沿用編輯當下倍率，初次開啟為50%，觸控維持符合寬度',()=>{
 assert.equal(characterReadZoom(true),.5);
 for(const zoom of [.5,.72,1,1.5,3])assert.equal(characterReadZoom(true,zoom),zoom);
 assert.equal(characterReadZoom(false,.72),1);
});

test('角色畫布快捷鍵保留文字輸入，支援 Windows 與 Mac',()=>{
 const selected={hasSelection:true,hasClipboard:true};
 for(const [key,mod,shift,expected] of [['c','ctrlKey',false,'copy'],['v','metaKey',false,'paste'],['x','ctrlKey',false,'cut'],['d','metaKey',false,'duplicate'],['z','ctrlKey',false,'undo'],['z','metaKey',true,'redo'],['y','ctrlKey',false,'redo']]){
  assert.equal(characterShortcut({key,[mod]:true,shiftKey:shift},selected),expected);
 }
 assert.equal(characterShortcut({key:'Delete'},selected),'delete');
 assert.equal(characterShortcut({key:'Delete',target:{closest:()=>true}},selected),null);
 assert.equal(characterShortcut({key:'c',ctrlKey:true},{...selected,hasTextSelection:true}),null);
 assert.equal(characterShortcut({key:'v',ctrlKey:true},{}),null);
 assert.equal(characterShortcut({key:'Delete',isComposing:true},selected),null);
});
test('跨頁貼上保留複製當下數值、建立新識別碼與獨立版面',()=>{
 const first={id:'first',type:'rating',ratings:[{id:'r',fieldId:'r'}],columnCount:2};
 const data={sections:[{id:'base',type:'group',pageRoot:true,contents:[first]}],tabs:[{id:'other',sections:[{id:'dest',type:'group',pageRoot:true,contents:[]}]}],fieldDefinitions:{r:{id:'r',type:'number',label:'評分',max:5}},fieldValues:{r:3}};
 const clip=copyCharacterSelection(data,[first],{first:{x:2,y:4,w:12,h:6,locked:true}});
 const changed={...data,fieldValues:{r:5}};
 const result=pasteCharacterSelection(changed,clip,'other','dest',{occupied:[{x:0,y:0,w:36,h:8}]});
 const duplicate=result.data.tabs[0].sections[0].contents[0];
 assert.notEqual(duplicate.id,first.id);assert.notEqual(duplicate.ratings[0].fieldId,'r');
 assert.equal(result.data.fieldValues.r,5);assert.equal(result.data.fieldValues[duplicate.ratings[0].fieldId],3);
 assert.deepEqual(result.data.componentLayouts[duplicate.id],{x:2,y:9,w:12,h:6,locked:false,fixed:false});
 assert.equal(duplicate.columnCount,2);
});

test('畫布實際捲動範圍遵守縮放尺寸，邊界留白不隨縮放增大',()=>{
 assert.deepEqual(characterCanvasMetrics(1000,1800,.5),{width:500,height:900,margin:25});
 assert.deepEqual(characterCanvasMetrics(1000,1800,2),{width:2000,height:3600,margin:25});
 assert.equal(characterReadPanTarget({closest:()=>null}),true);
 assert.equal(characterReadPanTarget({closest:()=>({})}),false);
});
