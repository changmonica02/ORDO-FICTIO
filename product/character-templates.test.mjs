import test from 'node:test';
import assert from 'node:assert/strict';
import {builtInCharacterData,characterTemplateOptions} from './character-templates.mjs';
import {characterDataForItem} from './character-data.mjs';
import {evaluateCharacterFormulas,updateCharacterFieldValue,validateCharacterBlocks} from './character-blocks.mjs';

test('空白卡與三種系統模板建立可獨立儲存、重開的通用角色卡',()=>{
 assert.deepEqual(characterTemplateOptions.map(([id])=>id),['blank','oc','dnd5e','coc7e']);
 assert.deepEqual(characterTemplateOptions.slice(1).map(([,label])=>label),['OC角卡','D&D 5e','CoC 7e']);
 const tabCounts=[0,2,4,3];
 characterTemplateOptions.forEach(([templateId],index)=>{
  const first=builtInCharacterData(templateId,'first','第一張');
  const second=builtInCharacterData(templateId,'second','第二張');
  const card={id:'first',kind:'character',title:'第一張',character_data:JSON.parse(JSON.stringify(first))};
  const reopened=characterDataForItem(card);
  validateCharacterBlocks(reopened);
  assert.equal(reopened.basic.name,'第一張');
  assert.equal(reopened.tabs.length,tabCounts[index]);
  assert.ok(reopened.sections.every(block=>block.pageRoot));
  assert.ok(Object.keys(first.fieldDefinitions).every(id=>!Object.hasOwn(second.fieldDefinitions,id)));
 });
});

test('D&D 模板用通用逐列公式連結能力調整值及熟練加值',()=>{
 const data=builtInCharacterData('dnd5e','dnd-card','冒險者');
 const skills=data.sections.flatMap(block=>block.contents).find(component=>component.title==='技能與熟練');
 const [name,,trained,bonus]=skills.tableColumns;
 const athletics=skills.statistics.find(row=>data.fieldValues[row.cells[name.id]]==='運動');
 const strength=Object.values(data.fieldDefinitions).find(field=>field.label==='力量 STR');
 const updated=updateCharacterFieldValue(data,strength.id,16);
 assert.equal(evaluateCharacterFormulas(updated).get(athletics.cells[bonus.id]).value,3);
 const proficient=updateCharacterFieldValue(updated,athletics.cells[trained.id],true);
 assert.equal(evaluateCharacterFormulas(proficient).get(athletics.cells[bonus.id]).value,5);
 assert.ok(data.tabs.some(tab=>tab.title==='團務'));
});

test('OC 模板使用通用元件、原色、獨立文字與無鎖定初始排版',()=>{
 const data=builtInCharacterData('oc','oc','實際角色名稱');
 const contents=data.sections[0].contents;
 assert.deepEqual(contents.map(c=>c.type),['plain_text','plain_text','plain_text','image','plain_text','plain_text','key_value','key_value','tags','palette','rich_text']);
 const [title,subtitle,number,image,fig,caption,basic,appearance,reference,palette,notes]=contents;
 assert.equal(title.appearance.textColorSource,'title');assert.equal(title.appearance.textWeight,500);assert.equal(palette.appearance.paletteHeightCells,4);assert.equal(title.plainText,'未命名角色');assert.equal(data.basic.name,'實際角色名稱');
 assert.equal(subtitle.plainText,'CHARACTER PROFILE');assert.equal(number.plainText,'NO. 001');
 assert.deepEqual(image.galleryAssetIds,[]);assert.equal(fig.plainText,'FIG. 01');assert.equal(caption.plainText,'角色參考圖');
 const labels=c=>c.keyValues.map(e=>data.fieldDefinitions[e.fieldId].label);
 assert.deepEqual(labels(basic),['姓名','性別','年齡','身高','職業']);
 assert.deepEqual(labels(appearance),['髮型','髮色','虹膜','體型']);
 assert.deepEqual(labels(palette),['髮色','虹膜']);
 assert.ok(palette.keyValues.every(e=>data.fieldDefinitions[e.fieldId].type==='palette'&&data.fieldValues[e.fieldId]===''));
 assert.deepEqual(reference.tagGroups.map(e=>data.fieldDefinitions[e.fieldId].label),['形象','設計元素']);
 assert.ok(reference.tagGroups.every(e=>data.fieldValues[e.fieldId]===''));
 assert.ok([basic,appearance].every(c=>c.keyValues.every(e=>data.fieldValues[e.fieldId]==='')));
 assert.equal(data.fieldValues[notes.richTextFieldId],'尚無補充事項');
 assert.deepEqual([basic,appearance,reference,palette,notes].map(c=>c.titleNumber),['01','02','03','04','05']);
 const boxes=contents.map(c=>data.componentLayouts[c.id]);assert.ok(boxes.every(b=>!b.locked&&b.x>=0&&b.x+b.w<=36));
 for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];assert.ok(!(a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h));}
 assert.equal(data.pageAppearance.base.theme,'default');assert.equal(data.pageAppearance.base.header.left,'FICTIO / CHARACTER');assert.equal(data.pageAppearance.base.footer.right,'01 / 01');
 assert.equal(data.wardrobePage,true);assert.deepEqual(data.tabs.map(tab=>tab.title),['人物設定','繪師參考']);
 validateCharacterBlocks(data);
});

test('OC 人物設定頁使用四章節與完整性格分類，無預填角色資料',()=>{const data=builtInCharacterData('oc','oc-personality','');const page=data.tabs[0],items=page.sections[0].contents;assert.equal(items.length,31);assert.equal(data.pageAppearance[page.id].theme,'default');assert.ok(!Object.hasOwn(data.pageAppearance[page.id],'typographyScale'));const byTitle=title=>items.find(c=>c.title===title);assert.deepEqual(byTitle('心理與個性').tendency.map(row=>{const definition=data.fieldDefinitions[row.fieldId];return [definition.left,definition.right];}),[['聰明','愚笨'],['外向','內向'],['理性','感性'],['主動','被動'],['樂觀','悲觀'],['共情','冷漠'],['自信','自卑'],['坦率','含蓄'],['謹慎','衝動'],['寬容','苛刻'],['沉著','急躁'],['誠實','虛偽'],['獨立','依賴'],['謙遜','傲慢'],['健全','病態'],['正經','隨性']]);assert.equal(byTitle('價值觀').tendency.length,8);assert.equal(byTitle('情緒特徵').ratings.length,7);assert.equal(byTitle('社會與生活能力').ratings.length,7);for(const title of ['核心印象','性格構成','人格識別','內在動機','日常偏好','心理狀態備註'])assert.ok(byTitle(title));const boxes=items.map(c=>data.componentLayouts[c.id]);assert.ok(boxes.every(b=>!b.locked&&b.x>=0&&b.x+b.w<=36&&b.h>0));for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y);}for(const c of items){for(const row of c.tendency??[])assert.equal(data.fieldValues[row.fieldId],50);for(const row of [...(c.stats??[]),...(c.ratings??[])])assert.equal(data.fieldValues[row.fieldId],0);}validateCharacterBlocks(data);});
