import {evaluateTables} from './character-table.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {builtInCharacterData,characterTemplateOptions} from './character-templates.mjs';
import {characterDataForItem} from './character-data.mjs';
import {updateCharacterFieldValue,validateCharacterBlocks} from './character-blocks.mjs';

test('空白卡與三種系統模板建立可獨立儲存、重開的通用角色卡',()=>{
 assert.deepEqual(characterTemplateOptions.map(([id])=>id),['blank','oc','dnd5e','coc7e']);
 assert.deepEqual(characterTemplateOptions.slice(1).map(([,label])=>label),['OC角卡','D&D 5e','CoC 7e']);
 const tabCounts=[0,3,6,5];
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

test('D&D 模板用通用逐列公式連結能力調整值及熟練加值',async()=>{
 const data=builtInCharacterData('dnd5e','dnd-card','冒險者');
 const skills=data.sections.flatMap(block=>block.contents).find(component=>component.title==='技能與熟練');
 const athletics=skills.grid.cells.find(row=>row[0].value==='運動');
 const strength=data.sections.flatMap(block=>block.contents).find(component=>component.title==='六項能力').grid.cells[1][1];
 strength.value=16;
 assert.equal((await evaluateTables(data)).get(athletics[4].id).value,3);
 athletics[2].value=true;
 assert.equal((await evaluateTables(data)).get(athletics[4].id).value,5);
 assert.ok(data.tabs.some(tab=>tab.title==='團務紀錄卡'));
});

test('OC 模板使用通用元件、原色、獨立文字與無鎖定初始排版',()=>{
 const data=builtInCharacterData('oc','oc','實際角色名稱');
 const contents=data.sections[0].contents;
 assert.deepEqual(contents.map(c=>c.type),['heading','plain_text','plain_text','image','plain_text','plain_text','key_value','key_value','tags','palette','rich_text']);
 const [title,subtitle,number,image,fig,caption,basic,appearance,reference,palette,notes]=contents;
 assert.equal(title.appearance.titleColorRole,'title');assert.equal(title.appearance.titleWeight,500);assert.equal(title.appearance.titleFontRole,'main');assert.equal(palette.appearance.paletteHeightCells,4);assert.equal(title.title,'未命名角色');assert.equal(data.basic.name,'實際角色名稱');
 assert.equal(subtitle.plainText,'CHARACTER PROFILE');assert.equal(number.plainText,'NO. 001');
 assert.deepEqual(image.galleryAssetIds,[]);assert.equal(fig.plainText,'FIG. 01');assert.equal(caption.plainText,'角色參考圖');
 const labels=c=>c.keyValues.map(e=>data.fieldDefinitions[e.fieldId].label);
 assert.equal(basic.appearance.fieldArrangement,'left');
 assert.equal(appearance.appearance.fieldArrangement,'left');
 assert.equal(palette.appearance.paletteCodes,false);
 assert.deepEqual(labels(basic),['姓名','性別','年齡','身高','職業']);
 assert.deepEqual(labels(appearance),['髮型','髮色','虹膜','體型']);
 assert.deepEqual(labels(palette),['髮色','虹膜']);
 assert.ok(palette.keyValues.every(e=>data.fieldDefinitions[e.fieldId].type==='palette'&&data.fieldValues[e.fieldId]===''));
 assert.deepEqual(reference.tagGroups.map(e=>data.fieldDefinitions[e.fieldId].label),['形象','設計元素']);
 assert.ok(reference.tagGroups.every(e=>data.fieldValues[e.fieldId]===''));
 assert.ok([basic,appearance].every(c=>c.keyValues.every(e=>data.fieldValues[e.fieldId]==='')));
 assert.equal(data.fieldValues[notes.richTextFieldId],'尚無補充事項');
 assert.deepEqual(data.componentLayouts[notes.id],{x:0,y:36,w:36,h:6});
 assert.deepEqual([basic,appearance,reference,palette,notes].map(c=>c.titleNumber),['01','02','03','04','05']);
 const boxes=contents.map(c=>data.componentLayouts[c.id]);assert.ok(boxes.every(b=>!b.locked&&b.x>=0&&b.x+b.w<=36));
 for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];assert.ok(!(a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h));}
 assert.equal(data.pageAppearance.base.theme,'default');assert.equal(data.pageAppearance.base.header.left,'FICTIO / CHARACTER');assert.equal(data.pageAppearance.base.footer.right,'01 / 01');
 assert.equal(data.wardrobePage,true);assert.deepEqual(data.tabs.map(tab=>tab.title),['人物設定','能力與素質','繪師參考']);
 validateCharacterBlocks(data);
});

test('OC 雙頁模板保留原屬性、拆分能力並使用可變軸數',()=>{
 const data=builtInCharacterData('oc','oc-personality','');
 const [personality,capabilities]=data.tabs;
 const items=page=>page.sections[0].contents;
 const byTitle=(page,title)=>items(page).find(c=>c.title===title);
 const labels=(component,key)=>component[key].map(row=>data.fieldDefinitions[row.fieldId].label);
 const tendencies=component=>component.tendency.map(row=>{const d=data.fieldDefinitions[row.fieldId];return [d.left,d.right];});
 const personalityTraits=byTitle(personality,'性格特質');
 assert.equal(personalityTraits.columnCount,2);
 assert.equal(personalityTraits.tendency.length,26);
 assert.deepEqual(tendencies(personalityTraits).filter((_,i)=>i%2===0),[["理性","感性"],["樂觀","悲觀"],["自信","自卑"],["謹慎","衝動"],["浪漫","務實"],["健全","病態"],["服從","自主"],["執著","灑脫"],["信任","猜疑"],["大膽","膽怯"],["好奇","淡然"],["利己","利他"],["沉著","急躁"]]);
 assert.deepEqual(tendencies(personalityTraits).filter((_,i)=>i%2===1),[["外向","內向"],["主動","被動"],["共情","冷漠"],["直率","含蓄"],["寬容","苛刻"],["誠實","虛偽"],["謙遜","傲慢"],["正經","隨性"],["強勢","順從"],["親近","疏離"],["競爭","合作"],["獨立","依賴"],["低調","張揚"]]);
 assert.ok(!byTitle(personality,'內在性格')&&!byTitle(personality,'外在性格'));
 assert.deepEqual(tendencies(byTitle(personality,'價值觀')),[["自由","秩序"],["個人","集體"],["原則","效益"],["傳統","創新"],["仁慈","公正"],["理想","現實"],["平等","階序"],["求穩","冒險"],["功勞","需求"],["尊嚴","生存"],["長遠","當下"],["過程","結果"],["動機","行為"],["宿命","自決"],["情義","法理"],["真相","和諧"],["名譽","實利"],["正義","和平"],["義務","意願"],["生命","信念"]]);
 assert.equal(byTitle(personality,'情緒特徵').ratings.length,13);
 assert.equal(byTitle(personality,'生活習慣').tendency.length,16);
 assert.ok(!byTitle(personality,'社會與生活能力'));
 for(const title of ['核心印象','人格識別','內在動機','日常偏好','心理狀態備註','行為觀察'])assert.ok(byTitle(personality,title));
 for(const [title,count] of [['身體素質',10],['感官能力',6],['認知能力',11],['人際能力',13],['藝術能力',11],['生存能力',9],['味覺偏好',8],['飲食耐受',8]])assert.equal(byTitle(capabilities,title).stats.length,count);
 assert.deepEqual(labels(byTitle(capabilities,'感官能力'),'stats'),["視覺","聽覺","嗅覺","味覺","觸覺","直覺"]);
 assert.deepEqual(labels(byTitle(capabilities,'認知能力'),'stats'),["記憶","理解","推理","觀察","專注","創造","學習","判斷","空間","策略","計算"]);
 assert.ok(labels(byTitle(capabilities,'飲食耐受'),'stats').includes('耐燙'));
 assert.deepEqual(labels(byTitle(capabilities,'個人資源'),'ratings'),["經濟實力","社會地位","人脈資源","社會聲望","權力程度","運氣機運","家世背景","行動自由"]);
 const identity=byTitle(personality,'人格識別');
 assert.equal(identity.columnCount,2);
 assert.deepEqual(labels(identity,'keyValues'),["MBTI","依附類型","道德陣營","心理防衛機制","九型人格","人格原型","五大人格","愛之語"]);
 assert.deepEqual(labels(identity,'keyValues').filter((_,i)=>i%2===0),['MBTI','道德陣營','九型人格','五大人格']);
 assert.deepEqual(labels(identity,'keyValues').filter((_,i)=>i%2===1),['依附類型','心理防衛機制','人格原型','愛之語']);
 assert.ok(identity.keyValues.every(entry=>data.fieldValues[entry.fieldId]===''));
 assert.equal(identity.alignmentGroups.find(group=>group.id==='default').width,5);
 assert.equal(identity.alignmentGroups.find(group=>group.id==='identity-right').width,7);
 assert.ok(identity.keyValues.every((entry,i)=>entry.alignmentGroupId===(i%2===0?'default':'identity-right')));
 assert.ok(labels(byTitle(capabilities,'人際能力'),'stats').includes('察言觀色'));
 assert.ok(labels(byTitle(capabilities,'生活能力'),'ratings').includes('廚藝能力'));
 for(const page of [personality,capabilities]){
  assert.equal(data.pageAppearance[page.id].theme,'default');
  const boxes=items(page).map(c=>data.componentLayouts[c.id]);
  assert.ok(boxes.every(b=>!b.locked&&b.x>=0&&b.x+b.w<=36&&b.h>0));
  for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){const a=boxes[i],b=boxes[j];assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y);}
  for(const c of items(page)){for(const row of c.tendency??[])assert.equal(data.fieldValues[row.fieldId],50);for(const row of [...(c.stats??[]),...(c.ratings??[])])assert.equal(data.fieldValues[row.fieldId],0);}
 }
 validateCharacterBlocks(data);
});

test('OC 雙頁採參考圖緊湊網格與雙欄生活能力配置',()=>{
 const data=builtInCharacterData('oc','layout','');
 const [p,c]=data.tabs;
 const get=(page,title)=>page.sections[0].contents.find(x=>x.title===title);
 const rect=(page,title)=>data.componentLayouts[get(page,title).id];
 for(const title of ['身體素質','感官能力','體質特徵'])assert.equal(rect(c,title).y,8);
 for(const title of ['認知能力','人際能力','藝術能力'])assert.equal(rect(c,title).y,24);
 for(const title of ['生存能力','味覺偏好','飲食耐受'])assert.equal(rect(c,title).y,38);
 assert.equal(get(c,'生活能力').columnCount,2);
 assert.equal(rect(c,'生活能力').w,23);
 assert.equal(rect(c,'生活能力').y,rect(c,'個人資源').y);
 assert.equal(rect(c,'生活能力').h,15);
 assert.equal(rect(c,'個人資源').h,rect(c,'生活能力').h);
 assert.equal(get(c,'體質特徵').columnCount,2);
 assert.equal(get(p,'內在動機').columnCount,2);
 assert.equal(get(p,'行為觀察').columnCount,2);
 assert.equal(rect(p,'價值觀').y,rect(p,'內在動機').y);
 assert.equal(rect(p,'性格特質').y,rect(p,'情緒特徵').y);
 assert.deepEqual(rect(p,'核心印象'),{x:0,y:8,w:13,h:11});
 assert.deepEqual(rect(p,'人格識別'),{x:14,y:8,w:22,h:11});
 assert.ok(rect(p,'日常偏好').y>rect(p,'行為觀察').y);
 assert.equal(rect(p,'性格特質').x,rect(p,'價值觀').x);
 assert.equal(rect(p,'性格特質').w,rect(p,'價值觀').w);
 for(const [page,expected] of [[p,['核心印象','人格識別','性格特質','情緒特徵','價值觀','內在動機','生活習慣','行為觀察','心理狀態備註','日常偏好']],[c,['身體素質','感官能力','體質特徵','認知能力','人際能力','藝術能力','生存能力','味覺偏好','飲食耐受','生活能力','個人資源']]]){
  const headings=page.sections[0].contents.filter(x=>x.type==='heading');assert.equal(headings.length,1);assert.equal(headings[0].appearance.titleFontRole,'main');assert.equal(headings[0].titleNumber,undefined);
  const panels=page.sections[0].contents.filter(x=>x.showTitle&&x.title&&x.type!=='heading');
  assert.deepEqual(panels.map(x=>x.title),expected);
  assert.deepEqual(panels.map(x=>x.titleNumber),expected.map((_,i)=>String(i+1).padStart(2,'0')));
 }
});

test('TRPG 模板使用非全寬混合配置、分環引用與獨立來源',()=>{
 for(const name of ['dnd5e','coc7e']){
  const data=builtInCharacterData(name,'layout','');const pages=[{sections:data.sections},...data.tabs];
  for(const page of pages){const contents=page.sections.flatMap(b=>b.contents);assert.ok(contents.every(c=>{const p=data.componentLayouts[c.id];return p.x>=0&&p.x+p.w<=4096&&p.w>0;}));}
  const main=data.sections.flatMap(b=>b.contents).filter(c=>c.type==='character_table');
  assert.ok(main.filter(c=>data.componentLayouts[c.id].w<36).length>=3);
  if(name==='dnd5e'){const book=data.tabs.find(p=>p.title==='法術書').sections[0].contents;assert.equal(book.filter(c=>c.grid?.sourceId).length,10);const source=book.find(c=>c.title==='所有法術（來源資料）');assert.equal(source.grid.cells[11][2].value,1);assert.equal(source.grid.cells.length,101);}
 }
});

test('TRPG 各頁使用實際欄寬排版而非強制 36 欄，保留 OC 排版',()=>{
 for(const [system,count] of [['dnd5e',7],['coc7e',6]]){
  const data=builtInCharacterData(system,'wide','角色');
  assert.equal(data.tabs.length+1,count);
  assert.ok(Object.values(data.componentLayouts).some(b=>b.x+b.w>36));
  for(const page of [{sections:data.sections},...data.tabs])for(const c of page.sections.flatMap(b=>b.contents??[]))if(c.type==='character_table'){
   const large=!c.grid.sourceId&&c.grid.rows.length>60;
   assert.equal(c.grid.sizeMode,large?'fixed':'fit');assert.equal(c.grid.fitWidth,!large);
   assert.ok(data.componentLayouts[c.id].w<=88);
   if(large)assert.ok(data.componentLayouts[c.id].h>0&&data.componentLayouts[c.id].h*16<c.grid.rows.reduce((n,row)=>n+row.height,0));
  }
  validateCharacterBlocks(data);
 }
});
