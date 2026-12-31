import {createTable} from './character-table.mjs';
// Ported from NEXUS src/lib/characterTemplates.ts at 5982df3. IDs use the existing Web Crypto generator.
import {normalizeCharacterBlocks,validateCharacterBlocks} from './character-blocks.mjs';
export function createBlankTemplate() {
  return { templateId: "blank", basic: { name: "" }, sections: [], tabs: [] };
}

const section = (type, title, data = {}) => ({ id: `sec_${crypto.randomUUID()}`, type, title, ...data });
const fields = (title, labels, columnCount=2) => section("key_value", title, { columnCount, appearance:{border:true,showBackground:false,underline:false,divider:false,vertical:false},keyValues: labels.map((key) => ({ key, value: "",span:1 })) });
const group = (title, contents) => section("group", title, { contents });
const prose = (title) => section("rich_text", title, { richText: "" });
const gridTable=(title,headers,rows,types=[])=>{
 const grid=createTable(Math.max(2,rows.length+1),headers.length);
 grid.compact=true;grid.sizeMode='auto';grid.fitWidth=false;
 grid.rows.forEach(r=>r.height=28);
 grid.columns.forEach((c,i)=>{const type=types[i];c.width=Math.max(type==='checkbox'?44:type==='long_text'?300:type==='number'?76:type==='option'?96:i===0?145:120,String(headers[i]).length*14+16);c.defaults={type:type??'text',editable:true,style:{fontSize:13,wrap:type==='long_text'}};});
 const put=(r,c,value,type=types[c]??'text',editable=true)=>Object.assign(grid.cells[r][c],{type,value,editable});
 headers.forEach((v,c)=>{put(0,c,v,'text',false);grid.cells[0][c].style={bold:true,background:'#29466f',color:'#ffffff',align:'center',fontSize:13,wrap:false}});
 rows.forEach((row,r)=>row.forEach((v,c)=>{put(r+1,c,v,types[c],c!==0||types[0]==='text');grid.cells[r+1][c].style={background:r%2?'#e6e8eb':'#ffffff',color:'#172338',wrap:types[c]==='long_text',align:types[c]==='number'||types[c]==='checkbox'?'center':'left',fontSize:13};}));
 return section('character_table',title,{grid});
};
const formula=(c,source)=>Object.assign(c,{type:'formula',value:'',editable:false,formula:source,style:{...c.style,background:'#dce8c5',color:'#172338',bold:true}});
const ref=c=>'@{'+c.id+'}';
const inventory=()=>{const t=gridTable('攜帶物品',['物品','介紹','數量','單位','重量','總重'],Array.from({length:16},()=>['','',0,'',0,0]),['text','long_text','number','text','number','number']);for(const row of t.grid.cells.slice(1))formula(row[5],ref(row[2])+'*'+ref(row[4]));return t;};
const summary=(title,entries)=>{const t=gridTable(title,['項目','數值'],entries.map(([label])=>[label,0]),['text','number']);entries.forEach(([,source],i)=>{t.grid.cells[i+1][0].editable=false;formula(t.grid.cells[i+1][1],source);});return t;};
const projection=(title,source,filters=[],sorts=[])=>section('character_table',title,{grid:{...createTable(),sourceId:source.id,headerRows:1,filters,sorts}});
const editableGrid=(title,headers,types,count=8)=>gridTable(title,headers,Array.from({length:count},()=>types.map(t=>t==='checkbox'?false:t==='number'?0:'')),types);

const weaponTable=()=>gridTable('武器表',['武器','攻擊加值','傷害骰','傷害類型','射程與備註'],Array.from({length:4},()=>['',0,'','','']),['text','number','dice','text','long_text']);
const skillTable=labels=>{
 const table=gridTable('技能（一般／困難／極難）',['技能','一般','困難','極難','成長'],labels.map(label=>[label,0,0,0,false]),['text','number','number','number','checkbox']);
 for(const row of table.grid.cells.slice(1)){row[0].editable=false;formula(row[2],'INT('+ref(row[1])+'/2)');formula(row[3],'INT('+ref(row[1])+'/5)');}
 return table;
};
const portrait=()=>section("image","",{gallery:[],galleryAssetIds:[],appearance:{border:false,showBackground:false}});
const page=(title,contents)=>({id:crypto.randomUUID(),title,sections:[group("",contents)]});
// OC layout follows the reference sheet on the 36-column logical grid.
const OC_BASE_LAYOUT=[
 {x:0,y:0,w:36,h:3}, // independent display title
 {x:0,y:3,w:24,h:1},
 {x:26,y:3,w:10,h:1},
 {x:0,y:5,w:15,h:19},
 {x:0,y:24,w:6,h:1},
 {x:7,y:24,w:8,h:1},
 {x:16,y:5,w:20,h:8},
 {x:16,y:14,w:20,h:7},
 {x:0,y:26,w:19,h:9},
 {x:20,y:26,w:16,h:9},
 {x:0,y:36,w:36,h:6},
];
export function createOriginalCharacterTemplate(){
 const plain=(plainText,textSize,textAlign='left',textWeight=400,textSpacing=0,textColorSource='text')=>section('plain_text','',{showTitle:false,plainText,appearance:{border:false,padding:false,showBackground:false,textSize,textAlign,textWeight,textSpacing,textColorSource}});
 const largeTitle=title=>section('heading',title,{showTitle:true,appearance:{border:false,padding:false,showBackground:false,titleFontRole:'main',titleColorRole:'title',titleWeight:500}});
 const decorate=(component,titleNumber,subtitle,extra={})=>({...component,titleNumber,subtitle,showTitle:true,appearance:{...component.appearance,border:false,padding:false,showBackground:false,titleLine:true,subtitlePosition:'right',subtitleSize:55,subtitleSpacing:10,...extra}});
 const image=portrait();image.showTitle=false;image.appearance={...image.appearance,border:true,padding:false};
 const basic=decorate(fields("基本資料",["姓名","性別","年齡","身高","職業"],2),"01","PROFILE",{underline:true,fieldArrangement:'left'});
 const appearance=decorate(fields("外貌特徵",["髮型","髮色","虹膜","體型"],2),"02","APPEARANCE",{underline:true,fieldArrangement:'left'});
 const reference=decorate(section('tags','角色參考',{tagGroups:['形象','設計元素'].map(label=>({id:crypto.randomUUID(),label,value:''}))}),"03","CONCEPT",{tagStyle:'outline',tagBackground:true});
 const palette=decorate(section("palette","配色參考",{columnCount:2,keyValues:["髮色","虹膜"].map(key=>({id:crypto.randomUUID(),key,value:"",span:1}))}),"04","PALETTE",{paletteLabel:'bottom',paletteCodes:false,paletteHeightCells:4});
 const panel=(component,n,sub,extra={})=>decorate(component,n,sub,{border:true,padding:true,showBackground:true,...extra});
 const tendency=(title,n,sub,labels,columnCount)=>panel(section('tendency',title,{columnCount,tendency:labels.map(([left,right])=>({left,right,value:50}))}),n,sub);
 const radar=(title,n,labels,chartCaption)=>panel(section('radar',title,{stats:labels.map(label=>({label,value:0,max:5}))}),n,'',{chartCaption,radarShape:'polygon'});
 const tags=(title,n,sub,labels)=>panel(section('tags',title,{tagGroups:labels.map(label=>({id:crypto.randomUUID(),label,value:''}))}),n,sub,{tagStyle:'filled',tagBackground:true,tagLayout:'inline'});
 const rating=(title,n,sub,labels,columnCount=1)=>panel(section('rating',title,{columnCount,ratings:labels.map(label=>({label,value:0}))}),n,sub);
 const vertical=(title,n,sub,labels,columnCount=1)=>panel(fields(title,labels,columnCount),n,sub,{fieldWrap:true,underline:true,fieldArrangement:'vertical'});
 const chapter=(roman,english,zh)=>[plain(roman+' / '+english,65/0.75,'left',500,10,'title'),plain(zh,65/0.75,'right',500),section('divider','',{showTitle:false,appearance:{border:false,padding:false,showBackground:false}})];
 const personality=page('人物設定',[
 largeTitle('性格與行為檔案'),plain('人格特質、內在信念、日常習慣與行為表現',65/0.75),plain('02',200/0.75,'right',500,0,'title'),
 ...chapter('I','CHARACTER IDENTITY','人格摘要'),
 panel(prose('核心印象'),'','CHARACTER ESSENCE'),
 panel(section('key_value','人格識別',{columnCount:2,alignmentGroups:[{id:'default',width:5},{id:'identity-right',width:7}],keyValues:["MBTI","依附類型","道德陣營","心理防衛機制","九型人格","人格原型","五大人格","愛之語"].map((key,index)=>({key,value:'',span:1,alignmentGroupId:index%2===0?'default':'identity-right'}))}),'02','IDENTITY',{fieldArrangement:'spread',underline:true}),
 ...chapter('II','PSYCHOLOGY & VALUES','心理與價值'),
 tendency('性格特質','03','PERSONALITY TRAITS',[["理性","感性"],["外向","內向"],["樂觀","悲觀"],["主動","被動"],["自信","自卑"],["共情","冷漠"],["謹慎","衝動"],["直率","含蓄"],["浪漫","務實"],["寬容","苛刻"],["健全","病態"],["誠實","虛偽"],["服從","自主"],["謙遜","傲慢"],["執著","灑脫"],["正經","隨性"],["信任","猜疑"],["強勢","順從"],["大膽","膽怯"],["親近","疏離"],["好奇","淡然"],["競爭","合作"],["利己","利他"],["獨立","依賴"],["沉著","急躁"],["低調","張揚"]],2),
 rating('情緒特徵','06','EMOTIONAL PROFILE',["情緒感知","情緒敏感","情緒表達","情緒控制","情緒恢復","情緒掩飾","壓力承受","孤獨耐受","環境適應","自我認知","安全感受","自我接納","依附需求"]),
 tendency('價值觀','05','VALUES',[["自由","秩序"],["個人","集體"],["原則","效益"],["傳統","創新"],["仁慈","公正"],["理想","現實"],["平等","階序"],["求穩","冒險"],["功勞","需求"],["尊嚴","生存"],["長遠","當下"],["過程","結果"],["動機","行為"],["宿命","自決"],["情義","法理"],["真相","和諧"],["名譽","實利"],["正義","和平"],["義務","意願"],["生命","信念"]],2),
 vertical('內在動機','04','MOTIVATION',["核心信念","最大渴望","內心恐懼","道德底線","內在矛盾","情感寄託","理想自我","心理防線"],2),

 ...chapter('III','DAILY HABITS','日常習慣'),
 tendency('生活習慣','07','',[["奢侈","節儉"],["規律","紊亂"],["早睡","晚睡"],["早起","晚起"],["整齊","雜亂"],["乾淨","骯髒"],["囤積","極簡"],["隱私","開放"],["規劃","隨興"],["宅居","外出"],["勤勞","懶散"],["守時","遲到"],["素樸","華麗"],["節制","放縱"],["喜靜","喜鬧"],["固定","嘗新"]],2),
 ...chapter('IV','BEHAVIOURAL RECORD','行為紀錄'),
 panel({...fields('行為觀察',["初次見面","熟悉之後","壓力反應","獨處狀態","群體相處","衝突反應","面對失敗","面對成功","表達好感","表達厭惡","面對危險","面對誘惑","受到傷害","安慰他人"],2),alignmentGroups:[{id:'default',width:5}]},'09','BEHAVIOUR',{fieldWrap:true,underline:true,fieldArrangement:'left'}),
 panel(prose('心理狀態備註'),'10',''),
 tags('日常偏好','08','',["興趣","喜好","厭惡","口頭禪","小動作","怪癖","收藏"])
 ]);
 const capabilities=page('能力與素質',[
 largeTitle('能力與素質檔案'),plain('身體條件、認知素質、專業技能與生活資源',65/0.75),plain('03',200/0.75,'right',500,0,'title'),
 ...chapter('I','PHYSICAL & SENSORY','身體與感官'),
 radar('身體素質','01',["力量","爆發","耐力","速度","敏捷","柔韌","平衡","協調","反應","恢復"],'身體能力分布'),
 radar('感官能力','02',["視覺","聽覺","嗅覺","味覺","觸覺","直覺"],'感官能力分布'),
 tendency('體質特徵','03','',[["強健","虛弱"],["淺眠","深眠"],["耐寒","畏寒"],["易醒","難醒"],["耐熱","畏熱"],["耐痛","畏痛"],["耐累","易倦"],["易胖","難胖"],["耐曬","畏曬"],["少病","易病"]],2),
 ...chapter('II','COGNITIVE & SOCIAL','認知與人際'),
 radar('認知能力','04',["記憶","理解","推理","觀察","專注","創造","學習","判斷","空間","策略","計算"],'認知能力分布'),
 radar('人際能力','05',["表達","傾聽","同理","察言觀色","識人","說服","談判","協調","交際","領導","偽裝","合作","組織"],'人際能力分布'),
 radar('藝術能力','06',["聲樂","器樂","作曲","繪畫","文學","舞蹈","表演","設計","工藝","鑑賞","攝影"],'藝術能力分布'),
 radar('生存能力','07',["野營","急救","辨向","覓食","修繕","防衛","避險","追蹤","隱匿"],'生存能力分布'),
 radar('味覺偏好','10',["酸","甜","苦","辣","鹹","鮮","澀","麻"],'各種味道的接受程度'),
 radar('飲食耐受','11',["食量","酒量","耐燙","耐辣","耐酸","耐苦","耐甜","耐鹹"],'飲食相關體質與耐受程度'),
 rating('生活能力','08','',["家務能力","廚藝能力","照顧他人","理財能力","時間管理","資源管理","隨機應變","資訊蒐集","自律能力","執行能力","事務處理","教學能力","工具運用","駕駛能力"],2),
 rating('個人資源','12','',["經濟實力","社會地位","人脈資源","社會聲望","權力程度","運氣機運","家世背景","行動自由"])
 ]);
 // Number titled panels in their visual reading order, independently on each OC page.
 for(const tab of [personality,capabilities]){
  let number=0;
  for(const component of tab.sections[0].contents){
   if(component.showTitle&&component.title&&Object.hasOwn(component,'titleNumber'))component.titleNumber=String(++number).padStart(2,'0');
  }
 }
 const notes=decorate({...prose("可自由發揮事項"),richText:"尚無補充事項"},"05","NOTES");
 return {templateId:"oc",basic:{name:""},wardrobePage:true,
 pageAppearance:{[capabilities.id]:{theme:'default',lastPreset:'default',header:{enabled:true,line:false,left:'FICTIO / CHARACTER ARCHIVE',right:'ATTRIBUTES & CAPABILITIES'},footer:{enabled:true,line:true,left:'FICTIO · CHARACTER DESIGN SYSTEM',right:'03 / 能力與素質'}},[personality.id]:{theme:'default',lastPreset:'default',header:{enabled:true,line:false,left:'FICTIO / CHARACTER ARCHIVE',right:'PERSONALITY PROFILE'},footer:{enabled:true,line:true,left:'FICTIO · CHARACTER DESIGN SYSTEM',right:'02 / 性格與行為'}},base:{theme:'default',lastPreset:'default',header:{enabled:true,line:true,left:'FICTIO / CHARACTER',center:'',right:'DESIGN SHEET'},footer:{enabled:true,line:true,left:'FICTIO — CHARACTER DESIGN',center:'',right:'01 / 01'}}},
 sections:[group("",[largeTitle('未命名角色'),plain('CHARACTER PROFILE',65/0.75,'left',500,20),plain('NO. 001',55/0.75,'right'),image,plain('FIG. 01',55/0.75),plain('角色參考圖',55/0.75,'right'),basic,appearance,reference,palette,notes])],
 tabs:[personality,capabilities,page("繪師參考",[section("gallery","參考圖片",{gallery:[],galleryAssetIds:[]}),prose("固定特徵"),prose("服裝與配件"),prose("可自由發揮事項")])]};
}

// Field references: official D&D 5e character sheet and Chaosium's 7e sheets.
// All calculations use the shared table and formula editor.
export function createDnd5eTemplate() {
  const abilities=[["力量","STR"],["敏捷","DEX"],["體質","CON"],["智力","INT"],["感知","WIS"],["魅力","CHA"]];
  const score=gridTable('六項能力',['能力','數值','調整值'],abilities.map(([name,abbr])=>[name+' '+abbr,10,0]),['text','number','number']);
  for(const row of score.grid.cells.slice(1)){row[0].editable=false;formula(row[2],'INT(('+ref(row[1])+'-10)/2)');}
  const classes=gridTable('職業與等級',['職業','等級','生命骰','生命值'],[['',1,'',0],...Array.from({length:4},()=>['',0,'',0])],['text','number','dice','number']);
  const training=gridTable('熟練加值',['等級','熟練加值'],[[1,0]],['number','number']);formula(training.grid.cells[1][0],'SUM('+ref(classes.grid.cells[1][1])+':'+ref(classes.grid.cells.at(-1)[1])+')');formula(training.grid.cells[1][1],'2+INT(('+ref(training.grid.cells[1][0])+'-1)/4)');
  const skills=[["特技","DEX"],["馴養動物","WIS"],["奧秘","INT"],["運動","STR"],["欺瞞","CHA"],["歷史","INT"],["洞悉","WIS"],["威嚇","CHA"],["調查","INT"],["醫藥","WIS"],["自然","INT"],["察覺","WIS"],["表演","CHA"],["說服","CHA"],["宗教","INT"],["巧手","DEX"],["隱匿","DEX"],["求生","WIS"]];
  const buildSkills=(title,rows)=>{
    const t=gridTable(title,['項目','能力','熟練','專精','加值'],rows.map(([name,abbr])=>[name,abbr,false,false,0]),['text','option','checkbox','checkbox','number']);
    for(const row of t.grid.cells.slice(1)){row[0].editable=false;row[1].choices=abilities.map(a=>a[1]);const modifier=abilities.reduceRight((fallback,a,i)=>'IF('+ref(row[1])+'="'+a[1]+'",'+ref(score.grid.cells[i+1][2])+','+fallback+')','0');formula(row[4],modifier+'+IF('+ref(row[3])+',2,IF('+ref(row[2])+',1,0))*'+ref(training.grid.cells[1][1]));}
    return t;
  };
  const spells=editableGrid('所有法術（來源資料）',['已準備','法術名稱','環級','學派','施法時間','射程','效果','持續時間','專注','儀式','聲音','姿勢','材料','花費材料'],['checkbox','text','number','option','text','text','long_text','text','checkbox','checkbox','checkbox','checkbox','checkbox','text'],100);
  for(const [i,row] of spells.grid.cells.slice(1).entries()){row[2].value=Math.floor(i/10);row[2].editable=true;row[3].choices=['防護','咒法','預言','惑控','塑能','幻術','死靈','變化'];}
  spells.grid.columns[3].defaults.choices=['防護','咒法','預言','惑控','塑能','幻術','死靈','變化'];
  const levels=Array.from({length:10},(_,i)=>i===0?'戲法':i+'環');
  const spellView=(level,preparedOnly=false)=>{const t=projection(levels[level]+(preparedOnly?' · 已準備':''),spells,[{columnId:spells.grid.columns[2].id,operator:'=',value:level},...(preparedOnly?[{columnId:spells.grid.columns[0].id,operator:'=',value:true}]:[])]);
   t.grid.visibleColumnIds=spells.grid.columns.filter((_,i)=>i!==2).map(c=>c.id);t.grid.compact=true;return t;};

  const health=gridTable('生命值',['上限','目前','暫時'],[[0,0,0]],['number','number','number']);
  const equipment=inventory(),pack=inventory(),spare=inventory();equipment.title='穿戴與物品';pack.title='背包';spare.title='備用物品';const currency=gridTable('貨幣',['銅幣','銀幣','琥珀金幣','金幣','白金幣','總額（金）'],[[0,0,0,0,0,0]],Array(6).fill('number'));
  const coin=currency.grid.cells[1];formula(coin[5],ref(coin[0])+'/100+'+ref(coin[1])+'/10+'+ref(coin[2])+'/2+'+ref(coin[3])+'+'+ref(coin[4])+'*10');
  const weight=summary('負重',[['上限',ref(score.grid.cells[1][1])+'*15'],['裝備總重',[equipment,pack,spare].map(t=>'SUM('+ref(t.grid.cells[1][5])+':'+ref(t.grid.cells.at(-1)[5])+')').join('+')]]);
  const casting=gridTable('施法資料',['施法能力','法術豁免 DC','法術攻擊加值'],[['CHA',0,0]],['option','number','number']);casting.grid.cells[1][0].choices=abilities.map(a=>a[1]);
  const mod=abilities.reduceRight((fallback,a,i)=>'IF('+ref(casting.grid.cells[1][0])+'="'+a[1]+'",'+ref(score.grid.cells[i+1][2])+','+fallback+')','0');
  formula(casting.grid.cells[1][1],'8+'+mod+'+'+ref(training.grid.cells[1][1]));formula(casting.grid.cells[1][2],mod+'+'+ref(training.grid.cells[1][1]));
  const slots=gridTable('每日法術位',['環級','總數','已用','剩餘'],Array.from({length:9},(_,i)=>[i+1,0,0,0]),Array(4).fill('number'));for(const row of slots.grid.cells.slice(1)){row[0].editable=false;formula(row[3],'MAX(0,'+ref(row[1])+'-'+ref(row[2])+')');}
  const armor=gridTable('護甲與盾牌',['裝備','基礎 AC','敏捷上限','啟用'],[['護甲',10,99,true],['盾牌',2,0,false]],['text','number','number','checkbox']);
  const death=gridTable('死亡豁免',['成功 1','成功 2','成功 3','失敗 1','失敗 2','失敗 3'],[[false,false,false,false,false,false]],Array(6).fill('checkbox'));
  const combat=summary('戰鬥數值',[['護甲等級 AC','IF('+ref(armor.grid.cells[1][3])+','+ref(armor.grid.cells[1][1])+'+MIN('+ref(score.grid.cells[2][2])+','+ref(armor.grid.cells[1][2])+'),10+'+ref(score.grid.cells[2][2])+')+IF('+ref(armor.grid.cells[2][3])+','+ref(armor.grid.cells[2][1])+',0)'],['先攻',ref(score.grid.cells[2][2])],['熟練加值',ref(training.grid.cells[1][1])],['法術豁免 DC',ref(casting.grid.cells[1][1])],['法術攻擊',ref(casting.grid.cells[1][2])]]);
  const compact=summary('角色簡卡',[['等級',ref(training.grid.cells[1][0])],['目前生命',ref(health.grid.cells[1][1])],['生命上限',ref(health.grid.cells[1][0])],['熟練',ref(training.grid.cells[1][1])],['先攻',ref(score.grid.cells[2][2])],['負重',ref(weight.grid.cells[2][1])]]);
  return {
    templateId: "dnd5e", basePageTitle:"角色卡", basic: { name: "" },
    sections: [
      group("", [fields("冒險者", ["姓名","種族", "背景", "陣營", "經驗值", "玩家姓名","靈感","信仰","年齡","體型","身高","體重"],4),portrait()]),
      group("", [
        score,classes,training,
        health,combat,weight,
        armor,death,fields("移動與資源", ["速度","游泳","飛行","攀爬","生命骰","職業資源"],2),
        buildSkills("豁免",abilities),
        buildSkills("技能與熟練",skills),
        weaponTable(), prose("特殊攻擊"), prose("特殊防禦"),prose("特性與專長"),prose("語言與熟練"),prose("筆記"),
      ]),
    ],
    tabs: [
      page('裝備與物品',[equipment,pack,currency,spare,projection('裝備負重',weight),editableGrid('魔法物品',['魔法物品','備註','稀有度','同調','數量','重量'],['text','long_text','text','checkbox','number','number'],12),prose('個性、理念、羈絆與缺點'),prose('背景故事'),prose('語言與工具熟練')]),
      page('法術表',[projection('施法資訊',casting),projection('剩餘法術位',slots),...levels.map((_,i)=>spellView(i,true))]),
      page('法術書',[casting,slots,...levels.map((_,i)=>spellView(i)),spells]),
      page('坐騎',[fields('坐騎資料',['名稱','種類','速度','護甲等級','生命值']),editableGrid('坐騎物品',['物品','數量','重量','備註'],['text','number','number','text'])]),
      page('團務紀錄卡',[fields('冒險小隊',['隊名','成員','主持人']),editableGrid('冒險紀錄',['日期','任務','地點','紀錄'],['text','text','text','long_text']),prose('人物關係與線索')]),
      page('角色簡卡',[compact,projection('能力調整值',score),projection('目前法術',spells,[{columnId:spells.grid.columns[0].id,operator:'=',value:true}])]),
    ],
  };
}

export function createCoc7eTemplate() {
  const abilities=gridTable('八項能力',['能力','一般','困難','極難'],["力量 STR","體質 CON","體型 SIZ","敏捷 DEX","外貌 APP","智力 INT","意志 POW","教育 EDU"].map(label=>[label,0,0,0]),['text','number','number','number']);
  for(const row of abilities.grid.cells.slice(1)){row[0].editable=false;formula(row[2],'INT('+ref(row[1])+'/2)');formula(row[3],'INT('+ref(row[1])+'/5)');}
  const status=gridTable('狀態',['項目','目前','上限'],[['生命值 HP',0,0],['魔法值 MP',0,0],['理智 SAN',0,99],['幸運',0,99]],['text','number','number']);
  formula(status.grid.cells[1][2],'INT(('+ref(abilities.grid.cells[2][1])+'+'+ref(abilities.grid.cells[3][1])+')/10)');
  formula(status.grid.cells[2][2],'INT('+ref(abilities.grid.cells[7][1])+'/5)');
  const combat=editableGrid('戰鬥武器',['武器','技能 %','困難','極難','傷害','射程','攻擊次數','彈藥','故障值'],['text','number','number','number','dice','text','number','number','number'],6);
  for(const row of combat.grid.cells.slice(1)){formula(row[2],'INT('+ref(row[1])+'/2)');formula(row[3],'INT('+ref(row[1])+'/5)');}
  const gear=inventory(),short=summary('調查員簡卡',[['目前 HP',ref(status.grid.cells[1][1])],['HP 上限',ref(status.grid.cells[1][2])],['MP 上限',ref(status.grid.cells[2][2])],['目前 SAN',ref(status.grid.cells[3][1])],['幸運',ref(status.grid.cells[4][1])]]);
  return {
    templateId: "coc7e", basePageTitle:"調查員", basic: { name: "" },
    sections: [
      group("", [fields("調查員資料", ["姓名","年齡","性別","職業", "玩家姓名", "時代", "居住地", "出生地"],4),portrait()]),
      group("能力與狀態", [
        abilities,status,
        gridTable('其他狀態',['移動率 MOV','傷害加值','體格','重傷','瀕死','暫時瘋狂','不定性瘋狂'],[[8,'0',0,false,false,false,false]],['number','text','number','checkbox','checkbox','checkbox','checkbox']),
        skillTable(["會計","人類學","估價","考古學","藝術與工藝","魅惑","攀爬","信用評級","克蘇魯神話","喬裝","閃避","汽車駕駛","電氣維修","話術","鬥毆","手槍","步槍／霰彈槍","急救","歷史","威嚇","跳躍","母語","外語","法律","圖書館使用","聆聽","鎖匠","機械維修","醫學","博物學","導航","神秘學","操作重型機械","說服","駕駛","心理學","精神分析","騎乘","科學","妙手","偵查","潛行","游泳","投擲","追蹤","生存"]),
        prose("專業技能與語言"),
      ]),
      
    ],
    tabs:[
      page('人物背景',[prose('個人描述'),prose('思想與信念'),prose('重要之人'),prose('意義非凡之地'),prose('珍視之物'),prose('特質'),prose('傷疤、恐懼與躁狂')]),
      page('戰鬥與狀態',[projection('生命與理智',status),combat,editableGrid('傷勢與瘋狂',['狀態','程度','備註'],['text','text','long_text'])]),
      page('物品與資產',[gear,fields('資產',['現金','消費水平','資產']),prose('裝備與重要文件')]),
      page('調查紀錄',[editableGrid('案件線索',['日期','地點','線索','已確認'],['text','text','long_text','checkbox']),prose('線索與推論'),prose('接觸的神話存在'),prose('典籍與法術')]),
      page('調查員簡卡',[short,projection('八項能力',abilities)]),
    ],
  };
}


const DND_PAGE_LAYOUTS={
 '角色卡':[['冒險者','@portrait'],['六項能力','職業與等級','熟練加值','移動與資源'],['豁免','生命值','戰鬥數值','負重'],['技能與熟練','護甲與盾牌','死亡豁免'],['武器表','筆記'],['特殊攻擊','特殊防禦'],['特性與專長','語言與熟練']],
 '裝備與物品':[['穿戴與物品','背包','貨幣'],['備用物品','魔法物品','裝備負重'],['個性、理念、羈絆與缺點','背景故事'],['語言與工具熟練']],
 '法術表':[['施法資訊','剩餘法術位'],...Array.from({length:10},(_,i)=>[i===0?'戲法 · 已準備':i+'環 · 已準備'])],
 '法術書':[['施法資料','每日法術位'],...Array.from({length:10},(_,i)=>[i===0?'戲法':i+'環']),['所有法術（來源資料）']],
 '坐騎':[['坐騎資料','坐騎物品']],
 '團務紀錄卡':[['冒險小隊'],['冒險紀錄','人物關係與線索']],
 '角色簡卡':[['角色簡卡','能力調整值'],['目前法術']],
};
const COC_PAGE_LAYOUTS={
 '調查員':[['調查員資料','@portrait'],['八項能力','狀態'],['其他狀態'],['技能（一般／困難／極難）','專業技能與語言']],
 '人物背景':[['個人描述','思想與信念'],['重要之人','意義非凡之地'],['珍視之物','特質'],['傷疤、恐懼與躁狂']],
 '戰鬥與狀態':[['生命與理智','傷勢與瘋狂'],['戰鬥武器']],
 '物品與資產':[['攜帶物品','資產'],['裝備與重要文件']],
 '調查紀錄':[['案件線索'],['線索與推論','接觸的神話存在','典籍與法術']],
 '調查員簡卡':[['調查員簡卡','八項能力']],
};
function trpgLayout(contents,allComponents,templateId,pageTitle){
 const bands=(templateId==='dnd5e'?DND_PAGE_LAYOUTS:COC_PAGE_LAYOUTS)[pageTitle]??[];
 const remaining=new Set(contents),layouts={};let y=0;
 const size=c=>{
  if(c.type==='character_table'){
   const g=c.grid,source=g.sourceId?allComponents.find(t=>t.id===g.sourceId)?.grid:g;
   const cols=source.columns.filter(col=>!g.visibleColumnIds||g.visibleColumnIds.includes(col.id));
   const width=cols.reduce((n,col)=>n+(g.columnWidths?.[col.id]??col.width),0);
   // Dynamic views reserve room for their source subset; blank views can grow as data is entered.
   const rows=g.sourceId&&g.filters?.length?Math.min(source.rows.length,11):source.rows.length;
   // Templates reserve the same width used by the renderer. The large editable
   // source uses a bounded scroll window; reference tables keep independent width.
   const largeSource=!g.sourceId&&source.rows.length>60;
   c.grid.sizeMode=largeSource?'fixed':'fit';c.grid.fitWidth=!largeSource;c.appearance={...c.appearance,padding:false};
   const h=Math.ceil(source.rows.slice(0,largeSource?24:rows).reduce((n,r)=>n+r.height,0)/16)+5;
   return {w:Math.min(88,Math.ceil((width+8)/16)),h,...(largeSource?{fixedHeight:h}:{})};
  }
  if(c.type==='image')return {w:14,h:18,fixedHeight:18};
  if(c.type==='key_value')return {w:c.title==='冒險者'||c.title==='調查員資料'?48:24,h:Math.max(8,Math.ceil((c.keyValues?.length??1)/(c.columnCount??2))*3+4)};
  return {w:24,h:10};
 };
 for(const band of [...bands,...contents.map(c=>[c.type==='image'?'@portrait':c.title])]){
  let x=0,height=0;
  for(const key of band){const c=[...remaining].find(c=>key==='@portrait'?c.type==='image':c.title===key);if(!c)continue;remaining.delete(c);
   const {w,h,fixedHeight}=size(c);layouts[c.id]={x,y,w,h:fixedHeight??null};x+=w+2;height=Math.max(height,h);
  }
  if(height)y+=height+2;
 }
 return layouts;
}

const templates = [
  ['blank','空白角色卡',createBlankTemplate],
  ['oc','OC角卡',createOriginalCharacterTemplate],
  ['dnd5e','D&D 5e',createDnd5eTemplate],
  ['coc7e','CoC 7e',createCoc7eTemplate],
];
export const characterTemplateOptions = templates.map(([id,label])=>[id,label]);
export function builtInCharacterData(templateId,itemId,name) {
  const definition=templates.find(([id])=>id===templateId);
  if(!definition)throw new Error('未知的角色卡模板');
  const original=definition[2]();
  original.basic.name=name;
  const data=normalizeCharacterBlocks({
    ...original,blocks_version:3,pagesVersion:1,basicFieldsConsolidated:true,
    basePageTitle:original.basePageTitle??(templateId==='blank'?'未命名頁面':'基本資料'),
    wardrobePage:true,
    basicBlock:{id:'basic:'+itemId,enabled:false},
    sections:original.sections,
  },itemId);
  // Templates use the ordinary page-root and grid; no privileged rendering.
  data.componentLayouts={};
  const allComponents=[...data.sections,...(data.tabs??[]).flatMap(page=>page.sections)].flatMap(block=>block.contents??[]);
  for(const page of [{sections:data.sections},...(data.tabs??[])]){
    const contents=page.sections.flatMap(block=>block.contents??[]);
    const root={id:crypto.randomUUID(),type:'group',title:'',showTitle:false,pageRoot:true,contents};
    if(page.id)page.sections=[root];else data.sections=[root];
    let x=0,y=0,rowHeight=0;
    for(const component of contents){
      const w=component.type==='gallery'?36:component.type==='image'?12:component.type==='key_value'&&component.keyValues?.length>=8?24:18;
      const h=component.type==='image'?15:component.type==='key_value'?Math.max(4,Math.ceil((component.keyValues?.length??1)/(component.columnCount??2))*2+3):8;
      if(x+w>36){x=0;y+=rowHeight;rowHeight=0;}
      data.componentLayouts[component.id]={x,y,w,h:component.type==='image'?15:null};
      if(templateId==='oc'&&!page.id){const layout=OC_BASE_LAYOUT[contents.indexOf(component)];if(layout)data.componentLayouts[component.id]={...layout};}
      if(templateId==='oc'&&page.id){
        const presets={"人物設定":[[0,0,30,3],[0,3,36,1],[31,0,5,3],[0,5,25,1],[26,5,10,1],[0,6,36,1],[0,8,13,11],[14,8,22,11],[0,20,25,1],[26,20,10,1],[0,21,36,1],[0,23,21,23],[21,23,15,23],[0,47,21,19],[21,47,15,19],[0,67,25,1],[26,67,10,1],[0,68,36,1],[0,70,36,16],[0,87,25,1],[26,87,10,1],[0,88,36,1],[0,90,24,23],[25,90,11,23],[0,114,36,18]],"能力與素質":[[0,0,30,3],[0,3,36,1],[31,0,5,3],[0,5,25,1],[26,5,10,1],[0,6,36,1],[0,8,10,12],[10,8,10,12],[20,8,16,12],[0,21,25,1],[26,21,10,1],[0,22,36,1],[0,24,11,13],[12,24,11,13],[24,24,11,13],[0,38,11,13],[12,38,11,13],[24,38,11,13],[0,53,23,15],[24,53,12,15]]};
        const preset=presets[page.title]?.[contents.indexOf(component)];
        if(preset){const [x,y,w,h]=preset;data.componentLayouts[component.id]={x,y,w,h};}
      }
      x+=w;rowHeight=Math.max(rowHeight,h);
      delete component.size;
      if(component.type==='palette'){
        for(const entry of component.keyValues){
          data.fieldDefinitions[entry.fieldId].type='palette';
          data.fieldValues[entry.fieldId]=templateId==='oc'&&!page.id?'':{mode:'solid',count:2,colors:['#808080','#ffffff','#000000']};
        }
      }
      if(component.type==='key_value'&&component.title!=='角色配色')component.columnCount??=2;
    }
    if(['dnd5e','coc7e'].includes(templateId))Object.assign(data.componentLayouts,trpgLayout(contents,allComponents,templateId,page.title??data.basePageTitle));
  }
  validateCharacterBlocks(data);
  return data;
}
