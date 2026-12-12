import test from "node:test";
import assert from "node:assert/strict";
import {characterDataForItem,createBlankCharacterData,withCharacterData,snapshotCharacterTemplate,instantiateCharacterTemplate,worldDataForItem,withWorldData} from "./character-data.mjs";
import {validateCharacterBlocks,evaluateCharacterFormulas,updateCharacterFieldValue} from "./character-blocks.mjs";
test("角色卡缺少新版資料時直接建立空白頁，不再轉換已淘汰的作品欄位",()=>{
 const item={id:"c1",kind:"character",title:"Rin",body:"Story",fields:[{id:"f1",label:"Height",value:"170"}]};
 const data=characterDataForItem(item);
 assert.deepEqual(data,createBlankCharacterData(item));
 assert.equal(data.basePageTitle,"未命名頁面");assert.equal(data.wardrobePage,true);
 assert.deepEqual(data.sections,[{id:"page-root:c1",type:"group",title:"",showTitle:false,pageRoot:true,contents:[]}]);
 assert.deepEqual(data.fieldValues,{});assert.deepEqual(data.fieldDefinitions,{});
 assert.equal(item.character_data,undefined);
});
test("new character profiles use stable IDs and retain unknown profile fields",()=>{
 const item={id:"c2",kind:"character",title:"A"},blank=createBlankCharacterData(item);
 const extended={...blank,world_id:"world-1",tabs:[{id:"tab-1",title:"Extra",sections:[]}]};
 const saved=withCharacterData(item,extended);
 assert.equal(saved.character_data.world_id,"world-1");assert.equal(saved.character_data.tabs[0].id,"tab-1");assert.equal(item.character_data,undefined);
});
test("rejects profiles attached to non-character items",()=>{
 assert.throws(()=>characterDataForItem({id:"n1",kind:"novel"}),/不是角色卡/);
});

test('私人模板只保存結構，建立角色時重設欄位值並產生新識別',()=>{
 const source={id:'source',kind:'character',title:'Private',character_data:{
  blocks_version:1,layout:'two_column',basicBlock:{id:'basic:source',enabled:true},
  basic:{name:'私密姓名',age:'31',gender:'X',race:'精靈',avatarUrl:'https://example.test/a.png',customFields:[{id:'cf',key:'密碼提示',value:'不可保留'}]},
  sections:[{id:'block',type:'group',title:'資料',contents:[
   {id:'field-component',type:'key_value',title:'欄位',size:{span:6},keyValues:[{id:'field',key:'HP',value:'78'}]},
   {id:'formula-component',type:'formula',title:'加倍',formula:'@field * 2'},
   {id:'stats',type:'stats',title:'分數',stats:[{label:'力量',value:18,max:20}]},
   {id:'table',type:'statistics',title:'表格',statistics:[{label:'金幣',description:'攜帶金額',count:42,unitWeight:0.1,unit:'枚'}]},
   {id:'gallery',type:'gallery',title:'相冊',gallery:[],galleryAssetIds:['private-drive-file']},
  ]}],tabs:[{id:'tab',title:'補充',sections:[]}],
 }};
 const template=snapshotCharacterTemplate(characterDataForItem(source));
 assert.equal(template.isTemplate,true);
 assert.equal(template.basic.name,'');
 assert.equal(template.basic.avatarUrl,'');
 assert.equal(template.basic.customFields[0].value,'');
 assert.equal(template.fieldValues[template.sections[0].contents[0].keyValues[0].fieldId],'');
 assert.equal(template.sections[0].contents[1].formula,'@field * 2');
 assert.equal(template.fieldValues[template.sections[0].contents[2].stats[0].fieldId],'');
 assert.equal(template.sections[0].contents[3].tableColumns.length,4);
 const sourceRow=template.sections[0].contents[3].statistics[0];
 assert.equal(Object.keys(sourceRow.cells).length,4);
 for(const fieldId of Object.values(sourceRow.cells))assert.equal(template.fieldValues[fieldId],'');
 assert.deepEqual(template.sections[0].contents[4].galleryAssetIds,[]);
 const character=instantiateCharacterTemplate(template,'new-character');
 assert.equal(character.isTemplate,false);
 assert.equal(character.basicBlock.id,'basic:new-character');
 assert.notEqual(character.sections[0].id,template.sections[0].id);
 const copiedField=character.sections[0].contents[0].keyValues[0];
 const copiedFormula=character.sections[0].contents[1];
 assert.notEqual(copiedField.id,'field');
 assert.equal(copiedFormula.formula,'@{'+copiedField.fieldId+'} * 2');
 const valued=updateCharacterFieldValue(character,copiedField.fieldId,'5');
 assert.match(evaluateCharacterFormulas(valued).get(copiedFormula.id).error,/找不到欄位識別碼/);
 assert.notEqual(character.tabs[0].id,template.tabs[0].id);
 assert.equal(character.basic.name,'');
 assert.equal(character.world_id,null);
 assert.equal(validateCharacterBlocks(character),undefined);
});

test('世界觀正文與欄位接入共用區塊編輯器並保留舊來源',()=>{
 const old={id:'world-1',kind:'world',title:'霧海群島',body:'群島分布於霧海。',fields:[{id:'f1',label:'氣候',value:'潮濕'}]};
 const data=worldDataForItem(old);
 assert.equal(data.basic.name,'霧海群島');
 assert.equal(data.fieldValues[data.sections[0].contents[0].keyValues[0].fieldId],'潮濕');
 assert.equal(data.fieldValues[data.sections[0].contents[1].richTextFieldId],'群島分布於霧海。');
 const updated=withWorldData(old,data);
 assert.equal(updated.world_data.blocks_version,3);
 assert.equal(updated.character_data,undefined);
 assert.equal(old.world_data,undefined);
 assert.equal(old.body,'群島分布於霧海。');
});

test('stores the selected wardrobe folder by Drive ID without leaking it into templates',()=>{
 const source={id:'wardrobe-character',kind:'character',character_data:{
  blocks_version:1,basic:{name:'衣櫃測試',avatarAssetId:'private-avatar-file-id',customFields:[]},
  basicBlock:{id:'basic',enabled:true},sections:[],tabs:[],
  wardrobe:{selectedOutfitFolderId:'drive-folder-stable-id'},
 }};
 const data=characterDataForItem(source);
 assert.equal(data.wardrobe.selectedOutfitFolderId,'drive-folder-stable-id');
 const saved=withCharacterData(source,{...data,wardrobe:{selectedOutfitFolderId:'renamed-folder-still-same-id'}});
 assert.equal(saved.character_data.wardrobe.selectedOutfitFolderId,'renamed-folder-still-same-id');
 const template=snapshotCharacterTemplate(characterDataForItem(saved));
 assert.equal(template.basic.avatarAssetId,undefined);
 assert.equal(template.wardrobe,undefined);
 const copy=instantiateCharacterTemplate(template,'copy-character');
 assert.equal(copy.wardrobe,undefined);
});


test('範本會重建表格、欄列、欄位 ID 並將公式重新接回空值',()=>{
 const data={blocks_version:3,basic:{name:""},basicBlock:{id:"basic",enabled:true},
  fieldDefinitions:{hp:{id:"hp",label:"生命",type:"number",max:100},cell:{id:"cell",label:"值",type:"number",tableId:"table-id",rowId:"row-id",columnId:"column-id"}},
  fieldValues:{hp:80,cell:12},sections:[{id:"block",type:"group",contents:[
   {id:"stats",type:"stats",stats:[{id:"stat-entry",fieldId:"hp"}]},
   {id:"table-component",type:"statistics",tableId:"table-id",tableColumns:[{id:"column-id",label:"數值",type:"number"}],statistics:[{id:"row-id",cells:{"column-id":"cell"}}]},
   {id:"formula",type:"formula",formula:"@{hp} + @{cell}"},
  ]}],tabs:[]};
 const template=snapshotCharacterTemplate(data),copy=instantiateCharacterTemplate(template,"copy");
 const stats=copy.sections[0].contents[0].stats[0],table=copy.sections[0].contents[1],row=table.statistics[0];
 assert.notEqual(stats.fieldId,"hp");
 assert.notEqual(table.tableId,"table-id");
 assert.notEqual(table.tableColumns[0].id,"column-id");
 assert.notEqual(row.id,"row-id");
 assert.equal(copy.sections[0].contents[2].formula,"@{"+stats.fieldId+"} + @{"+row.cells[table.tableColumns[0].id]+"}");
 assert.equal(copy.fieldValues[stats.fieldId],"");
 assert.equal(copy.fieldValues[row.cells[table.tableColumns[0].id]],"");
 assert.equal(validateCharacterBlocks(copy),undefined);
});

test('所有具值角色元件以欄位參照保存，範本不攜帶私人值',()=>{
 const source={blocks_version:1,basic:{name:'A'},sections:[{id:'all',type:'group',contents:[
  {id:'text',type:'rich_text',richText:'長文'},
  {id:'rating',type:'rating',ratings:[{label:'魅力',value:4}]},
  {id:'tendency',type:'tendency',tendency:[{left:'冷靜',right:'熱情',value:65}]},
  {id:'palette',type:'palette',keyValues:[{id:'hair-color',key:'髮色',value:''}]},
  {id:'gallery',type:'gallery',gallery:[{label:'參考',url:'https://example.test/image.png'}],galleryAssetIds:['private-file']},
  {id:'links',type:'links',externalLinks:[{label:'首頁',url:'https://example.test'}]},
  {id:'music',type:'music',music:[{label:'主題曲',url:'https://example.test/music',mediaSource:{fileId:'song',rootFolderId:'root',driveId:'drive',name:'song.mp4',mimeType:'video/mp4'}}]},
 ]}]};
 const data=characterDataForItem({id:'all-types',kind:'character',title:'A',character_data:source});
 const components=data.sections[0].contents;
 assert.equal(data.blocks_version,3);
 assert.equal(components[0].richText,undefined);
 assert.equal(data.fieldValues[components[0].richTextFieldId],'長文');
 assert.equal(data.fieldValues[components[1].ratings[0].fieldId],4);
 assert.equal(data.fieldValues[components[2].tendency[0].fieldId],65);
 const paletteId=components[3].keyValues[0].fieldId;
 data.fieldDefinitions[paletteId].type='palette';
 data.fieldValues[paletteId]={mode:'gradient',count:3,colors:['#123456','#abcdef','#fedcba']};
 assert.equal(data.fieldValues[paletteId].colors[0],'#123456');
 assert.equal(data.fieldValues[components[4].gallery[0].urlFieldId],'https://example.test/image.png');
 assert.equal(data.fieldValues[components[5].externalLinks[0].labelFieldId],'首頁');
 assert.equal(data.fieldValues[components[6].music[0].labelFieldId],'主題曲');
 assert.equal(components[6].music[0].urlFieldId,undefined);
 assert.equal(components[6].music[0].mediaSource.fileId,'song');
 assert.equal(validateCharacterBlocks(data),undefined);
 const template=snapshotCharacterTemplate(data);
 assert.equal(template.sections[0].contents[6].music[0].mediaSource,undefined);
 assert(Object.values(template.fieldValues).every(value=>value===''));
 for(const component of template.sections[0].contents)if(component.galleryAssetIds)assert.deepEqual(component.galleryAssetIds,[]);
 const copy=instantiateCharacterTemplate(template,'copy-all');
 assert.equal(validateCharacterBlocks(copy),undefined);
 assert.equal(copy.fieldValues[copy.sections[0].contents[0].richTextFieldId],'');
});

test('讀取過往重複包裝的角色卡與世界觀，下一次寫入使用單層資料',()=>{
 for(const [kind,key,read,write] of [
  ['character','character_data',characterDataForItem,withCharacterData],
  ['world','world_data',worldDataForItem,withWorldData],
 ]){
  const item={id:kind,kind,title:'作品',fields:[]};
  const original=write(item,{...createBlankCharacterData(item),basic:{name:'保留名稱'}});
  const nested=structuredClone({...item,[key]:{...item,id:'duplicate-source',[key]:original}});
  const data=read(nested);
  assert.equal(data.basic.name,'保留名稱');
  assert.equal(write(nested,data)[key][key],undefined);
  assert.ok(nested[key][key][key]);
 }
});

test('作品副本共用同一批圖片集引用並保留邏輯套裝',async()=>{
 const {remapWorkAssets}=await import('./character-data.mjs');
 const item={id:'old',kind:'character',title:'角色',assets:[{id:'image-a',assetId:'stable-a'}],character_data:{
  ...createBlankCharacterData({id:'old',title:'角色'}),
  basic:{name:'角色',avatarAssetId:'image-a'},
  wardrobe:{selectedOutfitId:'outfit-a',outfits:[{id:'outfit-a',name:'日常服',assetIds:['image-a'],coverAssetId:'image-a',notes:''}]},
  sections:[{id:'section',type:'group',contents:[{id:'gallery',type:'gallery',galleryAssetIds:['image-a']}]}],
 }};
 const files=new Map([['image-a',{id:'image-a',assetId:'stable-a'}]]);
 const copy=remapWorkAssets(item,{files,outfits:new Map()});
 assert.equal(copy.assets[0].assetId,'stable-a');
 assert.equal(copy.character_data.basic.avatarAssetId,'image-a');
 assert.deepEqual(copy.character_data.sections[0].contents[0].galleryAssetIds,['image-a']);
 assert.equal(copy.character_data.wardrobe.selectedOutfitId,'outfit-a');
 assert.deepEqual(copy.character_data.wardrobe.outfits[0].assetIds,['image-a']);
 assert.equal(item.character_data.basic.avatarAssetId,'image-a');
});

test('模板只保留明確勾選的內容，並重新連結巢狀元件與集合公式',async()=>{
 const {stabilizeCharacterFields,evaluateCharacterFormulas,duplicateCharacterComponent}=await import('./character-blocks.mjs');
 const source=stabilizeCharacterFields({blocks_version:3,basic:{name:'私人姓名'},sections:[
  {id:'block',type:'group',contents:[{id:'container',type:'columns',title:'技能',contents:[
   {id:'table',type:'statistics',tableId:'skills',tableColumns:[{id:'score',label:'技能值',type:'number'}],
    statistics:[{id:'skill-row',score:80}]},
   {id:'sum',type:'formula',formula:'SUM(${skills|score})'},
   {id:'private-image',type:'image',galleryAssetIds:['private-file']},
  ]}]},
 ]});
 const container=source.sections[0].contents[0];
 const cell=container.contents[0].statistics[0].cells.score;
 const snapshot=snapshotCharacterTemplate(source,{defaultFields:[cell]});
 const card=instantiateCharacterTemplate(snapshot,'another');
 const [table,formula,image]=card.sections[0].contents[0].contents;
 assert.notEqual(table.tableId,'skills');
 assert.equal(card.fieldValues[table.statistics[0].cells[table.tableColumns[0].id]],80);
 assert.equal(evaluateCharacterFormulas(card).get(formula.id).value,80);
 assert.deepEqual(image.galleryAssetIds,[]);
 assert.equal(card.basic.name,'');
 assert.deepEqual(Object.values(instantiateCharacterTemplate(snapshotCharacterTemplate(source),"blank").fieldValues),[""]);
 const {duplicate,data}=duplicateCharacterComponent(source,container);
 assert.notEqual(duplicate.contents[0].tableId,'skills');
 data.sections[0].contents.push(duplicate);
 assert.equal(evaluateCharacterFormulas(data).get(duplicate.contents[1].id).value,80);
});

test('角色卡頁面可隱藏，重新顯示時保留素材引用及套裝',async()=>{
 const {characterPages,removeCharacterPage}=await import('./character-pages.mjs');
 const {builtInCharacterData}=await import('./character-templates.mjs');
 const {publicSnapshot}=await import('../api/public-character-card.js');
 const blank=builtInCharacterData('blank','sample','角色');
 assert.deepEqual(characterPages(blank).map(({title})=>title),['未命名頁面','衣櫃']);
 const raw={id:'sample-card',kind:'character',title:'範例',body:'',fields:[],
  assets:[{id:'illustration-file',fileId:'drive-illustration-file'}],
  character_data:{blocks_version:3,pagesVersion:1,basePageTitle:'基本資料',wardrobePage:true,basic:{name:'範例'},sections:[],tabs:[{id:'illustration',title:'插圖',sections:[{id:'illustration-group',type:'group',contents:[{id:'illustration-gallery',type:'gallery',galleryAssetIds:['illustration-file'],gallery:[]}]}]}],
   wardrobe:{selectedOutfitFolderId:'outfit'}}};
 const original=characterDataForItem(raw);
 const illustration=characterPages(original).find(page=>page.title==='插圖');
 assert.equal(illustration.sections[0].contents[0].type,'gallery');
 let hidden=removeCharacterPage(original,illustration.id);
 hidden=removeCharacterPage(hidden,'wardrobe');
 const saved=withCharacterData(raw,hidden);
 assert.deepEqual(saved.assets,raw.assets);
 assert.deepEqual(hidden.wardrobe,raw.character_data.wardrobe);
 assert.deepEqual(hidden.tabs,original.tabs);
 assert.deepEqual(characterPages(characterDataForItem(saved)).map(page=>page.id),['base']);
 assert.deepEqual(publicSnapshot(saved).assets,[]);
 assert.deepEqual(publicSnapshot(saved).character_data.tabs,[]);
 const visible={...hidden,hiddenPageIds:[],wardrobePage:true};
 assert.deepEqual(characterPages(visible).map(page=>page.id),['base',illustration.id,'wardrobe']);
 assert.deepEqual(publicSnapshot(withCharacterData(saved,visible)).assets.map(file=>file.id),['illustration-file']);
});

test('私人模板與公開快照保留容器排列、固定畫面位置及單圖顯示設定',()=>{
 const picture={id:'picture',type:'image',title:'頭像',imageFit:'cover',imageAspectRatio:'4 / 5',galleryAssetIds:['private-image']};
 const container={id:'container',type:'columns',title:'人物資料',layoutMode:'grid',columnCount:3,gap:8,showTitle:false,contents:[picture]};
 const source={blocks_version:3,sections:[{id:'block',type:'group',title:'資料',contents:[container]}],
  componentLayouts:{container:{x:2,y:4,w:8,fixed:true,h:15}}};
 const snapshot=snapshotCharacterTemplate(source);
 const saved=snapshot.sections[0].contents[0];
 assert.equal(saved.columnCount,3);
 assert.equal(saved.showTitle,false);
 assert.equal(saved.contents[0].imageAspectRatio,'4 / 5');
 assert.deepEqual(saved.contents[0].galleryAssetIds,[]);
 const copy=instantiateCharacterTemplate(snapshot,'target');
 const located=copy.sections[0].contents[0];
 assert.equal(located.gap,8);
 assert.equal(located.contents[0].imageFit,'cover');
 assert.deepEqual(copy.componentLayouts[located.id],source.componentLayouts.container);
});

test('alignment layout survives normalization and template snapshot/instantiation',()=>{
 const source={blocks_version:3,basic:{name:'角色'},basicBlock:{id:'basic',enabled:false},sections:[{id:'group',type:'group',contents:[{id:'fields',type:'key_value',keyValues:[{id:'a',key:'身高',value:'170',alignmentGroupId:'default'},{id:'b',key:'辨識特徵',value:'',alignmentGroupId:'extra',span:2}],alignmentGroups:[{id:'default',width:2},{id:'extra',width:4}],appearance:{underline:true,divider:true,vertical:true}}]}],tabs:[]};
 const snapshot=snapshotCharacterTemplate(source);
 const field=snapshot.sections[0].contents[0];
 assert.deepEqual(field.alignmentGroups,source.sections[0].contents[0].alignmentGroups);
 assert.equal(field.keyValues[1].alignmentGroupId,'extra');
 assert.equal(field.appearance.vertical,true);
 assert.equal(field.appearance.divider,true);
});

test('排版文字與副標題保留在模板結構，舊資料維持原外觀',()=>{
 const blank=createBlankCharacterData({id:'layout',kind:'character',title:'角色'});
 blank.sections[0].contents=[
  {id:'text-layout',type:'plain_text',title:'',showTitle:false,plainText:'FICTIO / CHARACTER\nDESIGN SHEET',appearance:{textSize:150,textWeight:500,textSpacing:12,textAlign:'right',textVerticalAlign:'center',textColor:'#123456'}},
  {id:'heading-layout',type:'heading',title:'基本資料',subtitle:'PROFILE',appearance:{titleAlign:'right',subtitlePosition:'bottom'}},
  {id:'fields-layout',type:'key_value',title:'資料',keyValues:[],appearance:{fieldDensity:'spacious'}},
  {id:'legacy',type:'heading',title:'舊標題'},
 ];
 validateCharacterBlocks(blank);
 const snapshot=snapshotCharacterTemplate(blank),copy=instantiateCharacterTemplate(snapshot,'copy');
 for(const profile of [snapshot,copy]){
  const [text,heading,fields,legacy]=profile.sections[0].contents;
  assert.equal(text.plainText,blank.sections[0].contents[0].plainText);assert.equal(text.appearance.textSize,150);
  assert.equal(heading.subtitle,'PROFILE');assert.equal(heading.appearance.subtitlePosition,'bottom');
  assert.equal(fields.appearance.fieldDensity,'spacious');assert.equal(legacy.subtitle,undefined);
 }
 const invalid=structuredClone(blank);invalid.sections[0].contents[2].appearance.fieldDensity='invalid';
 assert.throws(()=>validateCharacterBlocks(invalid),/外觀設定不合法/);
});

test('分頁外觀獨立且模板保留配色及裝飾、不帶入圖片引用',()=>{const source=createBlankCharacterData({id:'page-style',kind:'character'});source.tabs=[{id:'other',title:'其他',sections:[]}];source.sideAppearance={leftAssetId:'legacy'};source.pageAppearance={base:{theme:'minimal',header:{enabled:true,left:'FICTIO'}},other:{theme:'art',side:{leftAssetId:'other-image'}}};const snap=snapshotCharacterTemplate(source);assert.equal(snap.pageAppearance.base.theme,'minimal');assert.equal(snap.pageAppearance.other.theme,'art');assert.equal(snap.pageAppearance.base.header.left,'FICTIO');assert.equal(snap.pageAppearance.other.side.leftAssetId,null);const copy=instantiateCharacterTemplate(snap,'copy');assert.equal(copy.pageAppearance[copy.tabs[0].id].theme,'art');});

test('標籤分類使用獨立欄位並在模板重新配置識別',()=>{const source=createBlankCharacterData({id:'tags',kind:'character'});source.sections[0].contents=[{id:'tag-component',type:'tags',title:'角色參考',tagGroups:[{id:'category',label:'形象',value:'和煦\n神性'}]}];const snap=snapshotCharacterTemplate(source,{defaultFields:['category']});const entry=snap.sections[0].contents[0].tagGroups[0];assert.equal(snap.fieldDefinitions[entry.fieldId].label,'形象');assert.equal(snap.fieldValues[entry.fieldId],'和煦\n神性');const copy=instantiateCharacterTemplate(snap,'new');const next=copy.sections[0].contents[0].tagGroups[0];assert.notEqual(next.fieldId,entry.fieldId);assert.equal(copy.fieldValues[next.fieldId],'和煦\n神性');validateCharacterBlocks(copy);});

test('分頁自訂五項配色可保留在模板且不修改元件',()=>{const source=createBlankCharacterData({id:'colors',kind:'character'});source.pageAppearance={base:{theme:'archive',colors:{title:'#123456',line:'#abcdef'}}};const snap=snapshotCharacterTemplate(source);assert.equal(snap.pageAppearance.base.theme,'custom');assert.equal(snap.pageAppearance.base.lastPreset,'archive');assert.deepEqual(snap.pageAppearance.base.customColors,{background:'#e9e8df',title:'#123456',text:'#677b70',line:'#abcdef',accent:'#527d69'});assert.deepEqual(instantiateCharacterTemplate(snap,'copy').pageAppearance.base.customColors,snap.pageAppearance.base.customColors);});

test('固定主題與自訂配色獨立保存且可反覆切換',async()=>{const {pageAppearance,updatePageAppearance,activePageThemeColors,pageThemeColors}=await import('./character-appearance.mjs');let data={};assert.deepEqual(pageAppearance(data,'base').customColors,pageThemeColors('default'));data=updatePageAppearance(data,'base',{theme:'art',lastPreset:'art'});assert.deepEqual(pageAppearance(data,'base').customColors,pageThemeColors('default'));const custom={...pageThemeColors('default'),title:'#123456'};data=updatePageAppearance(data,'base',{customColors:custom});assert.deepEqual(activePageThemeColors(pageAppearance(data,'base')),pageThemeColors('art'));data=updatePageAppearance(data,'base',{theme:'custom'});assert.deepEqual(activePageThemeColors(pageAppearance(data,'base')),custom);data=updatePageAppearance(data,'base',{theme:'minimal',lastPreset:'minimal'});assert.deepEqual(pageAppearance(data,'base').customColors,custom);assert.deepEqual(activePageThemeColors(pageAppearance(data,'base')),pageThemeColors('minimal'));assert.deepEqual(pageAppearance(data,'other').customColors,pageThemeColors('default'));});


test('創作內容不出現在新資料引用清單且複製時不共用欄位',async()=>{const {characterReferenceFields,duplicateCharacterComponent}=await import('./character-blocks.mjs');const content={id:'content',type:'key_value',keyValues:[{id:'text-entry',fieldId:'text-field'}]},rating={id:'rating',type:'rating',ratings:[{id:'rating-entry',fieldId:'score'}]};const data={sections:[{id:'group',type:'group',contents:[content,rating]}],fieldDefinitions:{'text-field':{id:'text-field',type:'number',label:'文字欄位'},score:{id:'score',type:'number',label:'評分'}},fieldValues:{'text-field':3,score:4}};assert.deepEqual(characterReferenceFields(data).map(def=>def.id),['score']);const copy=duplicateCharacterComponent(data,content,{shareValues:true});const id=copy.duplicate.keyValues[0].fieldId;assert.notEqual(id,'text-field');assert.equal(copy.data.fieldValues[id],3);assert.equal(duplicateCharacterComponent(data,rating,{shareValues:true}).duplicate.ratings[0].fieldId,'score');});

test('元件底色跟隨分頁主題，自訂背景以明度自動產生底色',async()=>{
 const {pageComponentBackground,pageAppearance,updatePageAppearance,pageThemeColors}=await import('./character-appearance.mjs');
 let data={};
 const expected={default:'#fffdf8',minimal:'#faf6ef',archive:'#f2f3eb',art:'#30303b'};
 for(const [theme,color] of Object.entries(expected)){
  data=updatePageAppearance(data,'base',{theme});
  assert.equal(pageComponentBackground(pageAppearance(data,'base')),color);
 }
 for(const [background,color] of [['#ffffff','#f5f5f5'],['#000000','#0f0f0f'],['#808080','#b9b9b9']]){
  data=updatePageAppearance(data,'base',{theme:'custom',customColors:{...pageThemeColors('default'),background}});
  assert.equal(pageComponentBackground(pageAppearance(data,'base')),color);
 }
 assert.equal(pageComponentBackground(pageAppearance(data,'other')),'#fffdf8');
});
