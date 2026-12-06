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
