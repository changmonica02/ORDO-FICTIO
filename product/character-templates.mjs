// Ported from NEXUS src/lib/characterTemplates.ts at 5982df3. IDs use the existing Web Crypto generator.
import {normalizeCharacterBlocks,validateCharacterBlocks} from './character-blocks.mjs';
export function createBlankTemplate() {
  return { templateId: "blank", basic: { name: "" }, sections: [], tabs: [] };
}

const section = (type, title, data = {}) => ({ id: `sec_${crypto.randomUUID()}`, type, title, ...data });
const fields = (title, labels, columnCount=2) => section("key_value", title, { columnCount, appearance:{border:true,showBackground:false,underline:false,divider:false,vertical:false},keyValues: labels.map((key) => ({ key, value: "",span:1 })) });
const group = (title, contents) => section("group", title, { contents });
const prose = (title) => section("rich_text", title, { richText: "" });
const inventory = () => section("statistics", "攜帶物品", { statisticHeaders: { label: "物品", description: "介紹", value: "數量", unit: "單位" }, statistics: [] });

const columnsFor=(definitions)=>definitions.map(([label,type])=>({id:crypto.randomUUID(),label,type}));
const table=(title,tableColumns,statistics=[])=>section("statistics",title,{tableColumns,statistics});
const weaponTable=()=>table("武器表",columnsFor([
  ["武器","text"],["攻擊加值","number"],["傷害骰","dice"],["傷害類型","text"],["射程與備註","text"],
]));
const skillTable=labels=>{
  const columns=columnsFor([["技能","text"],["一般","number"],["困難","formula"],["極難","formula"]]);
  columns[2].formula="FLOOR(@{"+columns[1].id+"}/2)";
  columns[3].formula="FLOOR(@{"+columns[1].id+"}/5)";
  return table("技能（一般／困難／極難）",columns,labels.map(label=>({id:crypto.randomUUID(),[columns[0].id]:label,[columns[1].id]:0})));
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
 {x:0,y:36,w:36,h:3},
];
export function createOriginalCharacterTemplate(){
 const plain=(plainText,textSize,textAlign='left',textWeight=400,textSpacing=0,textColorSource='text')=>section('plain_text','',{showTitle:false,plainText,appearance:{border:false,padding:false,showBackground:false,textSize,textAlign,textWeight,textSpacing,textColorSource}});
 const decorate=(component,titleNumber,subtitle,extra={})=>({...component,titleNumber,subtitle,showTitle:true,appearance:{...component.appearance,border:false,padding:false,showBackground:false,titleLine:true,subtitlePosition:'right',subtitleSize:55,subtitleSpacing:10,...extra}});
 const image=portrait();image.showTitle=false;image.appearance={...image.appearance,border:true,padding:false};
 const basic=decorate(fields("基本資料",["姓名","性別","年齡","身高","職業"],2),"01","PROFILE",{underline:true,fieldArrangement:'spread'});
 const appearance=decorate(fields("外貌特徵",["髮型","髮色","虹膜","體型"],2),"02","APPEARANCE",{underline:true,fieldArrangement:'spread'});
 const reference=decorate(section('tags','角色參考',{tagGroups:['形象','設計元素'].map(label=>({id:crypto.randomUUID(),label,value:''}))}),"03","CONCEPT",{tagStyle:'outline',tagBackground:true});
 const palette=decorate(section("palette","配色參考",{columnCount:2,keyValues:["髮色","虹膜"].map(key=>({id:crypto.randomUUID(),key,value:"",span:1}))}),"04","PALETTE",{paletteLabel:'bottom',paletteCodes:true,paletteHeightCells:4});
 const panel=(component,n,sub,extra={})=>decorate(component,n,sub,{border:true,padding:true,showBackground:true,...extra});
 const tendency=(title,n,sub,labels,columnCount)=>panel(section('tendency',title,{columnCount,tendency:labels.map(([left,right])=>({left,right,value:50}))}),n,sub);
 const radar=(title,n,labels,chartCaption)=>panel(section('radar',title,{stats:labels.map(label=>({label,value:0,max:5}))}),n,'',{chartCaption,radarShape:'polygon'});
 const personality=page('人物設定',[
 plain('性格與行為檔案',200/0.75,'left',500,0,'title'),plain('個性傾向、生活習慣、感官偏好與人際互動',65/0.75),plain('02',200/0.75,'right',500,0,'title'),
 tendency('心理與個性','01','PERSONALITY',[['聰明','愚笨'],['共情','冷血'],['正經','放蕩'],['樂觀','悲觀'],['自信','自卑'],['寬容','狹隘'],['理性','感性'],['坦率','隱晦'],['堅強','軟弱'],['誠實','虛偽'],['穩定','易怒'],['謙遜','傲慢'],['健康','病態']],2),
 tendency('生活習慣與身體','02','LIFESTYLE',[['規律','異常'],['健康','虛弱'],['早睡','晚睡'],['早起','晚起'],['整潔','雜亂'],['奢侈','節儉']],1),
 radar('飲食能力','03',['食量','酒量','嗅覺','貓舌','味覺','廚藝'],'飲食與感官能力分布'),
 radar('味覺偏好','04',['酸','甜','苦','辣','鹹','鮮'],'各種味道的接受程度'),
 panel(section('rating','社會能力',{ratings:['經濟情況','交際能力','察言觀色','隨機應變','獨立生存','照顧他人','運氣機運'].map(label=>({label,value:0}))}),'05','SOCIAL SKILLS'),
 panel(fields('行為觀察',['初次見面','熟悉之後','壓力反應'],1),'06','BEHAVIOURAL NOTES',{fieldWrap:true,underline:true}),
 panel(section('tags','喜好與厭惡',{tagGroups:['喜好','厭惡'].map(label=>({id:crypto.randomUUID(),label,value:''}))}),'07','PREFERENCES',{tagStyle:'filled',tagBackground:true,tagLayout:'inline'})
 ]);
 const notes=decorate({...prose("可自由發揮事項"),richText:"尚無補充事項"},"05","NOTES");
 return {templateId:"oc",basic:{name:""},wardrobePage:true,
 pageAppearance:{[personality.id]:{theme:'default',lastPreset:'default',typographyScale:80,header:{enabled:true,line:false,left:'FICTIO / CHARACTER ARCHIVE',right:'PERSONALITY PROFILE'},footer:{enabled:true,line:true,left:'FICTIO · CHARACTER DESIGN SYSTEM',right:'02 / 性格與行為'}},base:{theme:'default',lastPreset:'default',header:{enabled:true,line:true,left:'FICTIO / CHARACTER',center:'',right:'DESIGN SHEET'},footer:{enabled:true,line:true,left:'FICTIO — CHARACTER DESIGN',center:'',right:'01 / 01'}}},
 sections:[group("",[plain('未命名角色',200/0.75,'left',500,0,'title'),plain('CHARACTER PROFILE',65/0.75,'left',500,20),plain('NO. 001',55/0.75,'right'),image,plain('FIG. 01',55/0.75),plain('角色參考圖',55/0.75,'right'),basic,appearance,reference,palette,notes])],
 tabs:[personality,page("繪師參考",[section("gallery","參考圖片",{gallery:[],galleryAssetIds:[]}),prose("固定特徵"),prose("服裝與配件"),prose("可自由發揮事項")])]};
}

// Field references: official D&D 5e character sheet and Chaosium's 7e sheets.
// All calculations use the shared table and formula editor.
export function createDnd5eTemplate() {
  const abilities = [
    ["力量","STR"],["敏捷","DEX"],["體質","CON"],["智力","INT"],["感知","WIS"],["魅力","CHA"],
  ].map(([name,abbr])=>({name,abbr,id:crypto.randomUUID(),modifier:crypto.randomUUID()}));
  const score=section("stats","六項能力",{numericPresentation:"compound",
    stats:abilities.map(({name,abbr,id})=>({id,label:name+" "+abbr,value:10,max:30}))});
  const modifiers=abilities.map(({name,id,modifier})=>({
    id:modifier,type:"formula",title:name+"調整值",formula:"FLOOR((@{"+id+"} - 10) / 2)",
  }));
  const proficiency=crypto.randomUUID();
  const training=section("stats","熟練加值",{numericPresentation:"number",
    stats:[{id:proficiency,label:"熟練加值",value:2,max:12}]});
  const skills=[
    ["特技","DEX"],["馴養動物","WIS"],["奧秘","INT"],["運動","STR"],["欺瞞","CHA"],["歷史","INT"],
    ["洞悉","WIS"],["威嚇","CHA"],["調查","INT"],["醫藥","WIS"],["自然","INT"],["察覺","WIS"],
    ["表演","CHA"],["說服","CHA"],["宗教","INT"],["巧手","DEX"],["隱匿","DEX"],["求生","WIS"],
  ];
  const buildSkills=(title,rows)=>{
    const columns=columnsFor([["項目","text"],["能力","option"],["熟練","checkbox"],["加值","formula"]]);
    const [name,ability,trained,bonus]=columns;
    ability.choices=abilities.map(entry=>entry.abbr);
    trained.defaultValue=false;
    const modifier=abilities.reduceRight((fallback,entry)=>
      'IF(@{'+ability.id+'} = "'+entry.abbr+'", @{'+entry.modifier+'}, '+fallback+')','0');
    bonus.formula=modifier+' + IF(@{'+trained.id+'}, @{'+proficiency+'}, 0)';
    return table(title,columns,rows.map(([label,abbr])=>({
      id:crypto.randomUUID(),[name.id]:label,[ability.id]:abbr,[trained.id]:false,
    })));
  };
  const spells=table("法術表",columnsFor([
    ["法術","text"],["環級","number"],["已準備","checkbox"],["施法時間","text"],["射程","text"],["備註","long_text"],
  ]));
  return {
    templateId: "dnd5e", basic: { name: "" },
    sections: [
      group("", [portrait(),fields("冒險者", ["姓名","職業與等級", "種族", "背景", "陣營", "經驗值", "玩家姓名","靈感"],2)]),
      group("", [
        score,training,...modifiers,
        section("stats","生命值",{numericPresentation:"compound",stats:[
          {label:"生命值上限",value:0,max:999},{label:"目前生命值",value:0,max:999},{label:"暫時生命值",value:0,max:999},
        ]}),
        fields("戰鬥狀態", ["護甲等級 AC", "先攻", "速度", "生命骰", "死亡豁免成功", "死亡豁免失敗"]),
        buildSkills("豁免",abilities.map(({name,abbr})=>[name,abbr])),
        buildSkills("技能與熟練",skills),
        weaponTable(), prose("攻擊與武器"), prose("特性與專長"),
      ]),
    ],
    tabs: [
      { id: `tab_${crypto.randomUUID()}`, title: "人物背景", sections: [group("人物背景", [prose("個性特質"), prose("理念"), prose("牽絆"), prose("缺點"), prose("角色經歷")])] },
      { id: `tab_${crypto.randomUUID()}`, title: "法術", sections: [group("施法", [fields("施法資料", ["施法職業", "施法能力", "法術豁免 DC", "法術攻擊加值"]), fields("法術位（總數／已用）", ["1環", "2環", "3環", "4環", "5環", "6環", "7環", "8環", "9環"]), prose("戲法"), spells])] },
      { id: `tab_${crypto.randomUUID()}`, title: "裝備", sections: [group("物資", [inventory(), fields("貨幣", ["銅幣", "銀幣", "琥珀金幣", "金幣", "白金幣"]), prose("語言與工具熟練")])] },
      { id: `tab_${crypto.randomUUID()}`, title: "團務", sections: [group("團務", [
        fields("冒險小隊",["隊名","成員","主持人"]),prose("任務與行程"),prose("會議與冒險紀錄"),
      ])] },
    ],
  };
}

export function createCoc7eTemplate() {
  return {
    templateId: "coc7e", basic: { name: "" },
    sections: [
      group("", [portrait(),fields("調查員資料", ["姓名","年齡","性別","職業", "玩家姓名", "時代", "居住地", "出生地"],2)]),
      group("能力與狀態", [
        section("stats", "八項能力", { stats: ["力量 STR", "體質 CON", "體型 SIZ", "敏捷 DEX", "外貌 APP", "智力 INT", "意志 POW", "教育 EDU"].map((label) => ({ label, value: 0, max: 100 })) }),
        fields("狀態", ["生命值 HP", "魔法值 MP", "理智 SAN", "幸運", "移動率 MOV", "傷害加值", "體格", "重傷／瀕死", "暫時／不定性瘋狂"]),
        skillTable(["會計","人類學","估價","考古學","藝術與工藝","魅惑","攀爬","信用評級","克蘇魯神話","喬裝","閃避","汽車駕駛","電氣維修","話術","鬥毆","手槍","步槍／霰彈槍","急救","歷史","威嚇","跳躍","母語","外語","法律","圖書館使用","聆聽","鎖匠","機械維修","醫學","博物學","導航","神秘學","操作重型機械","說服","駕駛","心理學","精神分析","騎乘","科學","妙手","偵查","潛行","游泳","投擲","追蹤","生存"]),
        prose("專業技能與語言"), prose("戰鬥技能與武器"),
      ]),
      
    ],
    tabs: [
      page("人物背景",[prose("個人描述"),prose("思想與信念"),prose("重要之人"),prose("意義非凡之地"),prose("珍視之物"),prose("特質"),prose("傷疤、恐懼與躁狂")]),
      { id: `tab_${crypto.randomUUID()}`, title: "物品與資產", sections: [group("物資", [inventory(), fields("資產", ["現金", "消費水平", "資產"]), prose("裝備與重要文件")])] },
      { id: `tab_${crypto.randomUUID()}`, title: "調查紀錄", sections: [group("案件", [prose("線索與推論"), prose("接觸的神話存在"), prose("典籍與法術")])] },
    ],
  };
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
    basePageTitle:templateId==='blank'?'未命名頁面':'基本資料',
    wardrobePage:true,
    basicBlock:{id:'basic:'+itemId,enabled:false},
    sections:original.sections,
  },itemId);
  // Templates use the ordinary page-root and grid; no privileged rendering.
  data.componentLayouts={};
  for(const page of [{sections:data.sections},...(data.tabs??[])]){
    const contents=page.sections.flatMap(block=>block.contents??[]);
    const root={id:crypto.randomUUID(),type:'group',title:'',showTitle:false,pageRoot:true,contents};
    if(page.id)page.sections=[root];else data.sections=[root];
    let x=0,y=0,rowHeight=0;
    for(const component of contents){
      const wide=component.type==='statistics'||component.type==='gallery';
      const span=wide?12:component.type==='image'?4:component.type==='formula'?4:component.type==='key_value'&&component.keyValues?.length>=8?8:6;
      const w=span*3;
      const h=component.type==='image'?15:component.type==='key_value'?Math.max(4,Math.ceil((component.keyValues?.length??1)/(component.columnCount??2))*2+3):component.type==='statistics'?Math.max(8,(component.statistics?.length??0)*2+4):8;
      if(x+w>36){x=0;y+=rowHeight;rowHeight=0;}
      data.componentLayouts[component.id]={x,y,w,h:component.type==='image'?15:null};
      if(templateId==='oc'&&!page.id){const layout=OC_BASE_LAYOUT[contents.indexOf(component)];if(layout)data.componentLayouts[component.id]={...layout};}
      if(templateId==='oc'&&page.id&&page.title==='人物設定'){const layout=[{x:0,y:0,w:30,h:2},{x:0,y:2,w:36,h:1},{x:31,y:0,w:5,h:2},{x:0,y:4,w:20,h:11},{x:21,y:4,w:15,h:11},{x:0,y:16,w:9,h:10},{x:10,y:16,w:10,h:10},{x:21,y:16,w:15,h:10},{x:0,y:27,w:20,h:6},{x:21,y:27,w:15,h:6}][contents.indexOf(component)];if(layout)data.componentLayouts[component.id]={...layout};}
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
  }
  validateCharacterBlocks(data);
  return data;
}
