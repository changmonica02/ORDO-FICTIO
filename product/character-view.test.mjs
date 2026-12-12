import assert from 'node:assert/strict';
import test from 'node:test';
import {renderCharacterComponent,characterAlignmentDragWidth} from './character-view.mjs';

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

test('雷達圖固定五層且不額外顯示分數清單，四維圖正確顯示負座標',()=>{const previous=globalThis.document;class Element{constructor(tag){this.tagName=tag;this.children=[];this.attrs={};this.dataset={};this.style={};this.classList={add(){}};}append(...children){this.children.push(...children);}setAttribute(k,v){this.attrs[k]=String(v);}}globalThis.document={createElement:tag=>new Element(tag),createElementNS:(_,tag)=>new Element(tag)};try{const radar=renderCharacterComponent({type:'radar',appearance:{radarShape:'polygon'},stats:[{id:'a',label:'A',value:5,max:100},{id:'b',label:'B',value:2.5},{id:'c',label:'C',value:0}]});const svg=radar.children.find(x=>x.tagName==='svg');assert.equal(svg.children.filter(x=>x.attrs.class==='radar-grid').length,5);assert.ok(svg.children.filter(x=>x.attrs.class==='radar-grid').every(x=>x.tagName==='polygon'));assert.equal(radar.children.some(x=>x.tagName==='ul'),false);const q=renderCharacterComponent({type:'quadrant',quadrants:[{id:'q',xFieldId:'x',yFieldId:'y',left:'左',right:'右',top:'上',bottom:'下'}]},new Map(),{fieldValues:{x:-50,y:50}});const point=q.children[0].children.find(x=>x.attrs.class==='quadrant-point');assert.equal(Number(point.attrs.cx),105);assert.equal(Number(point.attrs.cy),105);}finally{globalThis.document=previous;}});


test('色票依每列占格比例延展，不補空白欄',()=>{
 const previous=globalThis.document;
 class Element{constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.style={setProperty(){}};this.classList={add(){}};}append(...items){this.children.push(...items);}replaceChildren(...items){this.children=items;}setAttribute(){}}
 globalThis.document={createElement:tag=>new Element(tag)};
 try{for(const [spans,expected] of [[[1],['minmax(0,1fr)']],[[1,1],['minmax(0,1fr) minmax(0,1fr)']],[[2,1,2],['minmax(0,2fr) minmax(0,1fr)','minmax(0,2fr)']]]){
 const keyValues=spans.map((span,i)=>({id:'s'+i,fieldId:'s'+i,span,fullRow:false}));
 const fieldDefinitions=Object.fromEntries(keyValues.map(({id})=>[id,{id,type:'palette',label:id}]));
 const view=renderCharacterComponent({type:'palette',columnCount:4,keyValues},new Map(),{fieldDefinitions});
 const grid=view.children.find(x=>x.tagName==='dl');assert.deepEqual(grid.children.map(x=>x.style.gridTemplateColumns),expected);
 }}finally{globalThis.document=previous;}
});


test('音樂三種外觀共用曲目資料，音訊未接入時不提供假播放',()=>{
 const previous=globalThis.document;
 class Element{constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attrs={};this.style={};this.classList={add(){}};}append(...items){this.children.push(...items);}replaceChildren(...items){this.children=items;}setAttribute(k,value){this.attrs[k]=String(value);}removeAttribute(k){delete this.attrs[k];}}
 globalThis.document={createElement:tag=>new Element(tag)};
 const find=(el,fn)=>fn(el)?el:el.children.map(x=>find(x,fn)).find(Boolean);
 try{for(const style of ['vinyl','album','compact']){
 const view=renderCharacterComponent({type:'music',musicAppearance:{style},music:[{id:'one',labelFieldId:'label',urlFieldId:'url',artist:'演出者'}]},new Map(),{fieldValues:{label:'主題曲',url:'https://example.org/music'},icon:(element,key)=>{const svg=new Element('svg');svg.dataset.featureIcon=key;element.append(svg);}});
 const player=find(view,x=>x.className==='character-music-player');assert.equal(player.dataset.style,style);assert.equal(find(player,x=>x.className==='character-music-name').textContent,'主題曲');assert.equal(find(player,x=>x.attrs['aria-label']==='播放（尚未啟用）').disabled,true);assert.equal(find(player,x=>x.className==='character-music-link').href,'https://example.org/music');assert.equal(find(player,x=>x.className==='character-music-progress').disabled,true);
 assert.equal(find(player,x=>x.attrs['aria-label']==='播放（尚未啟用）').children[0].dataset.featureIcon,'musicPlay');
 assert.equal(find(player,x=>x.className==='character-music-placeholder').children[0].dataset.featureIcon,style==='vinyl'?'musicDisc':'score');
 const main=find(player,x=>x.className==='character-music-main');
 assert.deepEqual(main.children.map(x=>x.className),['character-music-cover','character-music-body','character-music-timeline']);
 assert.deepEqual(find(main,x=>x.className==='character-music-body').children.map(x=>x.className),['character-music-info','character-music-transport']);
 assert.equal(find(main,x=>x.className==='character-music-info').children[1].textContent,'演出者');
 const hidden=renderCharacterComponent({type:'music',musicAppearance:{style,showCover:false,showProgress:false,showPlaylist:false},music:[]});
 assert.equal(find(hidden,x=>x.className==='character-music-main').dataset.cover,'false');
 assert.equal(find(hidden,x=>x.className==='character-music-timeline').hidden,true);
 assert.equal(find(hidden,x=>x.className==='character-music-playlist').hidden,true);
 }}finally{globalThis.document=previous;}
});

test('偏向以獨立指示線顯示，編輯才提供可調整範圍',()=>{
 const previous=globalThis.document;
 class Element{constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attrs={};this.style={};this.classList={add(){}};}append(...items){this.children.push(...items);}setAttribute(k,v){this.attrs[k]=String(v);}}
 globalThis.document={createElement:tag=>new Element(tag)};
 const find=(el,fn)=>fn(el)?el:el.children.map(x=>find(x,fn)).find(Boolean);
 try{const section={type:'tendency',tendency:[{id:'t',left:'左',right:'右',value:21}]};const changes=[];
 const read=renderCharacterComponent(section);assert.equal(find(read,x=>x.tagName==='progress'),undefined);assert.equal(find(read,x=>x.className==='character-tendency-indicator').style.left,'21%');assert.equal(find(read,x=>x.tagName==='input'),undefined);
 const edit=renderCharacterComponent(section,new Map(),{editable:true,onFieldChange:(id,value)=>changes.push([id,value])});const input=find(edit,x=>x.className==='character-tendency-input');input.value='85';input.oninput();assert.equal(find(edit,x=>x.className==='character-tendency-indicator').style.left,'85%');assert.deepEqual(changes,[]);input.onchange();assert.deepEqual(changes,[['t',85]]);
 }finally{globalThis.document=previous;}
});

test('四維圖以中央對稱分格，雷達圖不因標籤長度改變半徑',()=>{const previous=globalThis.document;class Element{constructor(tag){this.tagName=tag;this.children=[];this.attrs={};this.dataset={};this.style={};this.classList={add(){}};}append(...children){this.children.push(...children);}setAttribute(k,v){this.attrs[k]=String(v);}}globalThis.document={createElement:tag=>new Element(tag),createElementNS:(_,tag)=>new Element(tag)};try{const q=renderCharacterComponent({type:'quadrant',quadrants:[{id:'q',xFieldId:'x',yFieldId:'y',left:'左',right:'右',top:'上',bottom:'下'}]});const paths=q.children[0].children.filter(x=>x.attrs.class==='quadrant-grid');assert.equal(paths.length,9);assert.deepEqual(paths.map(x=>Number(x.attrs.d.match(/^M([\d.]+)/)[1])),[50,77.5,105,132.5,160,187.5,215,242.5,270]);const chart=label=>renderCharacterComponent({type:'radar',stats:[{id:'a',label:'上',value:5},{id:'b',label,value:3},{id:'c',label:'左',value:2}]}).children.find(x=>x.tagName==='svg');const short=chart('右'),long=chart('很長的雷達圖維度名稱測試');assert.deepEqual(short.children.filter(x=>x.attrs.class==='radar-grid').map(x=>x.attrs),long.children.filter(x=>x.attrs.class==='radar-grid').map(x=>x.attrs));assert.ok(long.children.filter(x=>x.attrs.class==='radar-label').some(x=>x.children.filter(c=>c.tagName==='tspan').length>1));assert.ok(long.children.filter(x=>x.attrs.class==='radar-label').every(x=>!x.attrs.textLength));}finally{globalThis.document=previous;}});

test('偏向每排格數獨立於數值及欄位選取，舊資料維持單欄',()=>{
 const previous=globalThis.document;
 class Element{constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.style={};this.classList={add(){}};}append(...children){this.children.push(...children);}setAttribute(){}}
 globalThis.document={createElement:tag=>new Element(tag)};
 try{const section={type:'tendency',tendency:[{id:'a',left:'左',right:'右',value:25},{id:'b',left:'上',right:'下',value:75}]};
 for(const count of [undefined,1,2]){const grid=renderCharacterComponent({...section,columnCount:count}).children[0];assert.equal(grid.dataset.columns,String(count??1));assert.equal(grid.children.length,2);assert.equal(grid.children[0].children[1].children[1].style.left,'25%');assert.equal(grid.children[1].children[1].children[1].style.left,'75%');assert.equal(grid.children[0].children[1].children[0].style.width,'25%');assert.equal(grid.children[1].children[1].children[0].style.left,'50%');}}
 finally{globalThis.document=previous;}
});

test('雷達圖依標籤範圍裁減水平及垂直留白，半徑不變',()=>{const previous=globalThis.document;class Element{constructor(tag){this.tagName=tag;this.children=[];this.attrs={};this.dataset={};this.style={};this.classList={add(){}};}append(...children){this.children.push(...children);}setAttribute(k,v){this.attrs[k]=String(v);}}globalThis.document={createElement:tag=>new Element(tag),createElementNS:(_,tag)=>new Element(tag)};try{const chart=label=>renderCharacterComponent({type:'radar',stats:['酸',label,'苦','辣','鹹','鮮'].map((label,i)=>({id:String(i),label,value:3}))}).children.find(x=>x.tagName==='svg');const short=chart('甜'),long=chart('甜味程度');const bounds=svg=>svg.attrs.viewBox.split(' ').map(Number);assert.ok(bounds(short)[2]<360);assert.ok(bounds(short)[3]<360);assert.ok(bounds(long)[2]>bounds(short)[2]);assert.deepEqual(short.children.filter(x=>x.attrs.class==='radar-grid').map(x=>x.attrs),long.children.filter(x=>x.attrs.class==='radar-grid').map(x=>x.attrs));}finally{globalThis.document=previous;}});

test('排版文字及副標題在唯讀畫面使用純文字，排列密度僅影響多欄位',()=>{
 const previous=globalThis.document;
 class Element{constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.style={};this.classList={add(){}};}append(...children){this.children.push(...children);}setAttribute(){}}
 globalThis.document={createElement:tag=>new Element(tag)};
 try{
  const text=renderCharacterComponent({type:'plain_text',plainText:'<b>FICTIO</b>\nCHARACTER',appearance:{textSize:150,textAlign:'right',textVerticalAlign:'bottom'}});
  const body=text.children[0],value=body.children[0];assert.equal(body.dataset.verticalAlign,'bottom');assert.equal(value.tagName,'div');assert.equal(value.textContent,'<b>FICTIO</b>\nCHARACTER');assert.equal(value.style.fontSize,'150%');
  for(const position of ['left','right','bottom']){
   const view=renderCharacterComponent({type:'heading',title:'基本資料',subtitle:'PROFILE',appearance:{subtitlePosition:position,titleAlign:'right'}});
   assert.equal(view.children[0].dataset.subtitlePosition,position);assert.equal(view.children[0].children[1].textContent,'PROFILE');
  }
  const old=renderCharacterComponent({type:'heading',title:'舊標題'});assert.equal(old.children[0].textContent,'舊標題');
  const fields=renderCharacterComponent({type:'key_value',keyValues:[],appearance:{fieldDensity:'spacious'}});assert.equal(fields.dataset.fieldDensity,'spacious');
  assert.equal(renderCharacterComponent({type:'key_value',keyValues:[]}).dataset.fieldDensity,'standard');
  assert.equal(renderCharacterComponent({type:'palette',keyValues:[]}).dataset.fieldDensity,undefined);
 }finally{globalThis.document=previous;}
});

test('標籤元件依分類呈現獨立標籤並保留文字',()=>{const previous=globalThis.document;class Element{constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.style={};this.classList={add(){}};}append(...items){this.children.push(...items);}setAttribute(){}}globalThis.document={createElement:tag=>new Element(tag)};try{const view=renderCharacterComponent({type:'tags',tagGroups:[{id:'a',fieldId:'a'}]},new Map(),{fieldDefinitions:{a:{label:'形象'}},fieldValues:{a:'和煦\n神性'}});const group=view.children[0].children[0];assert.equal(group.children[0].textContent,'形象');assert.deepEqual(group.children[1].children.map(x=>x.textContent),['和煦','神性']);}finally{globalThis.document=previous;}});

test('標籤分類名稱可選取後直接編輯，Enter 儲存、Escape 取消',()=>{const previous=globalThis.document;class Element{constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.style={};this.isConnected=true;this.classList={add(){}};}append(...items){for(const item of items){item.parent=this;this.children.push(item);}}setAttribute(){}replaceWith(next){const i=this.parent.children.indexOf(this);this.parent.children[i]=next;next.parent=this.parent;}focus(){}select(){}}globalThis.document={createElement:tag=>new Element(tag)};try{const changes=[],selected=[];const make=selectedFieldId=>renderCharacterComponent({type:'tags',tagGroups:[{id:'a',fieldId:'a'}]},new Map(),{fieldDefinitions:{a:{label:'形象'}},fieldValues:{a:'和煦'},selectedFieldId,onFieldSelect:id=>selected.push(id),onFieldRename:(id,label)=>changes.push([id,label])}).children[0].children[0];const event={stopPropagation(){},preventDefault(){}};make(undefined).children[0].onclick(event);assert.deepEqual(selected,['a']);const group=make('a');group.children[0].onclick(event);assert.equal(group.children[0].tagName,'input');group.children[0].value='設計元素';group.children[0].onkeydown({...event,key:'Enter'});assert.deepEqual(changes,[['a','設計元素']]);group.children[0].onclick(event);group.children[0].value='取消';group.children[0].onkeydown({...event,key:'Escape'});assert.equal(changes.length,1);}finally{globalThis.document=previous;}});

test('標籤空白位置只在編輯模式顯示',async()=>{const {characterTagValue}=await import('./character-blocks.mjs');const previous=globalThis.document;class Element{constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.style={};this.classList={add(){}};}append(...items){this.children.push(...items);}setAttribute(){}}globalThis.document={createElement:tag=>new Element(tag)};try{const section={type:'tags',tagGroups:[{id:'a',fieldId:'a'}]},options={fieldValues:{a:characterTagValue(['','和煦',''])}};const chips=opts=>renderCharacterComponent(section,new Map(),opts).children[0].children[0].children[1].children;assert.deepEqual(chips(options).map(x=>x.textContent),['和煦']);assert.deepEqual(chips({...options,editable:true,onFieldChange(){}}).map(x=>x.textContent),['未命名標籤','和煦','未命名標籤']);}finally{globalThis.document=previous;}});

test('標題編號、分隔線及圖片說明為獨立屬性',()=>{const previous=globalThis.document;class Element{constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.style={};this.classList={add(){}};}append(...items){this.children.push(...items);}setAttribute(){}}globalThis.document={createElement:tag=>new Element(tag)};try{const view=renderCharacterComponent({type:'image',title:'參考',titleNumber:'01',subtitle:'FIG',imageCaption:'圖片說明',appearance:{titleLine:true,subtitleSize:80,subtitleSpacing:12}});assert.equal(view.children[0].dataset.titleLine,'true');assert.equal(view.children[0].children[0].textContent,'01');assert.equal(view.children[0].children.at(-1).style.fontSize,'80%');assert.equal(view.children.at(-1).textContent,'圖片說明');}finally{globalThis.document=previous;}});

test('元件副標題預設為網格的55%，保留自訂比例',()=>{const previous=globalThis.document;class Element{constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.style={};this.classList={add(){}};}append(...items){this.children.push(...items);}setAttribute(){}}globalThis.document={createElement:tag=>new Element(tag)};try{const view=renderCharacterComponent({type:'heading',title:'基本資料',subtitle:'PROFILE'});assert.equal(view.children[0].children.at(-1).style.fontSize,'55%');}finally{globalThis.document=previous;}});

test('評分雙欄逐列排列，最後單數欄位維持半寬',()=>{
 const previous=globalThis.document;
 class Element{constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.style={setProperty(){}};this.classList={add(){}};}append(...children){this.children.push(...children);}setAttribute(){}}
 globalThis.document={createElement:tag=>new Element(tag)};
 try{const ratings=[{id:'a',label:'甲',value:1},{id:'b',label:'乙',value:2},{id:'c',label:'丙',value:3}];
 const single=renderCharacterComponent({type:'rating',ratings});const double=renderCharacterComponent({type:'rating',ratings,columnCount:2});
 const list=element=>element.children.find(x=>x.className==='character-field-grid');
 assert.equal(list(single).dataset.columns,'1');assert.equal(list(single).children.length,3);
 assert.equal(list(double).dataset.columns,'2');assert.deepEqual(list(double).children.map(x=>x.children.length),[2,1]);
 }finally{globalThis.document=previous;}
});

test('對齊組拖曳使用未縮放的欄位單位',()=>{
 assert.equal(characterAlignmentDragWidth(2,16,16,1),3);
 assert.equal(characterAlignmentDragWidth(2,8,16,.5),3);
 assert.equal(characterAlignmentDragWidth(2,32,16,2),3);
 assert.equal(characterAlignmentDragWidth(2,-100,16,1),1);
});

test('評分首次選取、再次點圓點修改，數字可輸入零，檢視唯讀',()=>{
 const previous=globalThis.document;
 class Element{constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.style={setProperty(){}};this.classList={add(){}};}append(...items){for(const item of items){item.parent=this;this.children.push(item);}}setAttribute(){}replaceWith(next){const i=this.parent.children.indexOf(this);this.parent.children[i]=next;next.parent=this.parent;}focus(){}select(){}}
 globalThis.document={createElement:tag=>new Element(tag)};
 try{
  const changes=[],selections=[],section={type:'rating',columnCount:2,ratings:[{id:'a',label:'甲',value:2},{id:'b',label:'乙',value:1}]};
  const make=(editable,selectedFieldId,onFieldSelect)=>renderCharacterComponent(section,new Map(),{editable,selectedFieldId,onFieldSelect,onFieldChange:(id,value)=>changes.push([id,value])}).children[0].children[0];
  const cell=(row,i)=>row.children[i].children[0].children[1];
  const event={stopPropagation(){},preventDefault(){}};
  const first=cell(make(true,undefined,id=>selections.push(id)),0).children[0];
  first.onclick({...event,target:first.children[3]});assert.deepEqual(selections,['a']);assert.deepEqual(changes,[]);
  const row=make(true,'a',id=>selections.push(id)),a=cell(row,0),score=a.children[0];
  score.onclick({...event,target:score.children[3]});assert.deepEqual(changes,[['a',4]]);assert.equal(score.children[5].textContent,'4/5');
  score.onclick({...event,target:score.children[5]});const input=a.children[0];assert.equal(input.type,'number');input.value='0';input.onkeydown({...event,key:'Enter'});assert.deepEqual(changes.at(-1),['a',0]);
  score.onclick({...event,target:score.children[5]});a.children[0].value='5';a.children[0].onkeydown({...event,key:'Escape'});assert.equal(changes.length,2);
  const b=cell(row,1).children[0];b.onclick({...event,target:b.children[4]});assert.equal(selections.at(-1),'b');assert.equal(changes.length,2);
  const read=cell(make(false,undefined,undefined),0).children[0];assert.equal(read.tagName,'SPAN');assert.equal(read.onclick,undefined);
 }finally{globalThis.document=previous;}
});


test('標題元件及一般元件標題共用三種文字設定，字級及主題色獨立',()=>{
 const previous=globalThis.document;class Element{constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.style={};this.classList={add(){}};}append(...items){this.children.push(...items);}setAttribute(){}}
 globalThis.document={createElement:tag=>new Element(tag)};
 try{const appearance={titleFontRole:'main',titleColorRole:'title',subtitleFontRole:'support',subtitleColorRole:'text',prefixFontRole:'body',prefixColorRole:'accent'};
 for(const type of ['heading','image']){const heading=renderCharacterComponent({type,title:'白夕',titleNumber:'CH.01',subtitle:'PROFILE',appearance}).children[0];const [prefix,main,subtitle]=heading.children;assert.equal(prefix.textContent,'CH.01');assert.equal(main.textContent,'白夕');assert.equal(subtitle.textContent,'PROFILE');assert.match(prefix.style.fontSize,/character-font-body/);assert.match(main.style.fontSize,/character-font-main/);assert.match(subtitle.style.fontSize,/character-font-support/);assert.match(prefix.style.color,/page-accent/);assert.match(main.style.color,/page-title/);assert.match(subtitle.style.color,/page-text/);}
 const heading=renderCharacterComponent({type:'heading',title:'大標題'}).children[0];assert.match(heading.style.fontSize,/character-font-main/);
 }finally{globalThis.document=previous;}
});

 test('多欄位個別對齊套用於欄位而非整個元件',()=>{const previous=globalThis.document;class Element{constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.style={setProperty(){}};this.classList={add(){}};}append(...items){this.children.push(...items);}setAttribute(){}}globalThis.document={createElement:tag=>new Element(tag)};try{const section={type:'key_value',columnCount:2,appearance:{fieldArrangement:'left',fieldArrangementMode:'custom'},keyValues:[{id:'a',key:'甲',fieldArrangement:'vertical'},{id:'b',key:'乙',fieldArrangement:'spread'}]};const pairs=mode=>renderCharacterComponent({...section,appearance:{...section.appearance,fieldArrangementMode:mode}}).children[0].children[0].children.map(x=>x.dataset.fieldArrangement);assert.deepEqual(pairs('custom'),['vertical','spread']);assert.deepEqual(pairs('uniform'),['left','left']);}finally{globalThis.document=previous;}});
