import {createTable,validateTable,evaluateTables,remapTable} from './character-table.mjs';
import {defaultGraph,defaultGeometry} from './note-diagrams.mjs';
import {createNoteTable,validateNoteTable} from './note-format.mjs';
import {normalizeMusicSource} from './media-playback.mjs';
export const CHARACTER_COMPONENT_TYPES=Object.freeze([{type:'note_graph',label:'函數圖形'},{type:'note_geometry',label:'幾何繪圖'},{type:'note_text',label:'內容'},{type:'note_table',label:'表格'},{type:'note_math',label:'數學公式'},{type:"key_value",label:"多欄位"},{type:"palette",label:"色票"},{type:"rich_text",label:"長文"},{type:"tags",label:"標籤"},{type:"stats",label:"分數"},{type:"rating",label:"評分"},{type:"tendency",label:"偏向"},{type:"quadrant",label:"四維圖"},{type:"character_table",label:"表格"},{type:"radar",label:"雷達圖"},{type:"group",label:"分組容器"},{type:"columns",label:"多欄容器"},{type:"image",label:"單張圖片"},{type:"gallery",label:"相冊"},{type:"links",label:"連結"},{type:"music",label:"音樂"},{type:"heading",label:"標題"},{type:"plain_text",label:"文字"},{type:"divider",label:"分隔線"},{type:"map",label:"地圖"}]);
const TYPES=new Set([...CHARACTER_COMPONENT_TYPES.map(x=>x.type),"statistics","table_view","formula"]);
// Current constructors supply group sections and stable component IDs; no historical migration.
export function normalizeCharacterBlocks(source){
 return stabilizeCharacterFields(structuredClone(source));
}
export function characterBlocks(data,tabId="base"){return tabId==="base"?data.sections:(data.tabs?.find(t=>t.id===tabId)?.sections??[])}
export function replaceCharacterBlocks(data,blocks,tabId="base"){return tabId==="base"?{...data,sections:blocks}:{...data,tabs:data.tabs?.map(t=>t.id===tabId?{...t,sections:blocks}:t)}}
export function moveCharacterComponent(data,id,targetBlock,beforeId,tabId="base"){
 if(id===beforeId)return data;
 const blocks=structuredClone(characterBlocks(data,tabId));
 const find=(nodes,key,parent=null)=>{
  for(const value of nodes??[]){
   if(value.id===key)return {value,parent};
   const nested=find(value.contents,key,value);
   if(nested)return nested;
  }
  return null;
 };
 const source=find(blocks,id),destination=find(blocks,targetBlock);
 if(!source||!destination||!Array.isArray(destination.value.contents))
  throw Error("找不到組件或目標容器；原資料已保留。");
 const contains=(value,key)=>value.id===key||(value.contents??[]).some(child=>contains(child,key));
 if(contains(source.value,targetBlock))return data;
 const sourceList=source.parent?.contents??blocks;
 const sourceIndex=sourceList.findIndex(value=>value.id===id);
 sourceList.splice(sourceIndex,1);
 const target=destination.value.contents;
 const index=beforeId?target.findIndex(value=>value.id===beforeId):-1;
 target.splice(index<0?target.length:index,0,source.value);
 return replaceCharacterBlocks(data,blocks,tabId);
}
export function reorderCharacterBlock(data,id,beforeId,tabId="base"){if(id===beforeId)return data;const blocks=characterBlocks(data,tabId),block=blocks.find(b=>b.id===id);if(!block)throw Error("找不到區塊");const rest=blocks.filter(b=>b.id!==id),index=beforeId?rest.findIndex(b=>b.id===beforeId):-1;rest.splice(index<0?rest.length:index,0,block);return replaceCharacterBlocks(data,rest,tabId)}
export function characterHierarchy(blocks){
 return (blocks??[]).flatMap(component=>[component,...characterHierarchy(component.contents)]);
}
export function updateCharacterNode(data,id,transform,tabId="base"){
 const update=nodes=>nodes.flatMap(node=>{
  if(node.id===id){const next=transform(node);return Array.isArray(next)?next:next?[next]:[];}
  return [node.contents?{...node,contents:update(node.contents)}:node];
 });
 return replaceCharacterBlocks(data,update(characterBlocks(data,tabId)),tabId);
}
export function updateCharacterComponent(data,id,value,tabId="base"){
 if(id!==value.id)throw Error("組件 ID 不可改變");
 return updateCharacterNode(data,id,()=>value,tabId);
}
export function newCharacterComponent(type,id=crypto.randomUUID()){if(!TYPES.has(type))throw Error("未知的組件類型");const value={id,type,title:"",showTitle:true,appearance:{border:true,padding:true},size:{span:4}};
 if(type==='character_table'){value.grid=createTable();value.size.span=12;}
 if(type==='note_graph'){value.graph=defaultGraph();value.showTitle=false;}
 if(type==='note_geometry'){value.geometry=defaultGeometry();value.showTitle=false;}
 if(type==='note_text'){value.runs=[{text:'',role:'body',bold:false,color:''}];value.showTitle=false;}
 if(type==='note_math'){value.tex='x^2';value.mathAlign='center';value.showTitle=false;}
 if(type==='note_table'){value.noteTable=createNoteTable();value.showTitle=false;value.size.span=12;}
 if(type==="tags"){value.title="標籤";value.tagGroups=[{id:crypto.randomUUID(),label:"新分類",value:"新標籤"}];}
 if(type==="heading"){value.title="新標題";value.appearance={...value.appearance,showBackground:false,titleFontRole:"main"};}
 if(type==="plain_text"){value.plainText="";value.showTitle=false;value.appearance={border:false,padding:false,showBackground:false};}
 if(type==="group"||type==="columns"){value.contents=[];value.size={span:12};}
  if(type==="palette"){value.title="配色參考";value.columnCount=4;value.keyValues=[{id:crypto.randomUUID(),key:"新色票",value:"",span:1}];}if(type==="key_value"){value.columnCount=2;value.appearance={...value.appearance,showBackground:false,background:"#fffdf8",underline:false,divider:false,vertical:false};value.alignmentGroups=[{id:"default",width:2}];value.keyValues=[{id:crypto.randomUUID(),key:"新欄位",value:"",span:1}];}if(type==="rich_text")value.richText="";
 if(type==="stats"||type==="radar")value.stats=type==="radar"?[{id:crypto.randomUUID(),label:"維度一",value:0,max:5},{id:crypto.randomUUID(),label:"維度二",value:0,max:5},{id:crypto.randomUUID(),label:"維度三",value:0,max:5}]:[{id:crypto.randomUUID(),label:"分數",value:0,max:100}];
 if(type==="quadrant"){value.title="四維圖";value.quadrants=[{id:crypto.randomUUID(),left:"左",right:"右",top:"上",bottom:"下",x:0,y:0}];}if(type==="rating"){value.columnCount=1;value.ratings=[{label:"評分",value:0}];}if(type==="tendency")value.tendency=[{left:"左",right:"右",value:50}];
 if(type==="statistics"){value.tableId=crypto.randomUUID();value.tableColumns=[{id:crypto.randomUUID(),label:"項目",type:"text"},{id:crypto.randomUUID(),label:"介紹",type:"long_text"},{id:crypto.randomUUID(),label:"數值",type:"number"}];value.statistics=[];}if(type==="formula")value.formula="0";if(type==="image"||type==="gallery"){value.gallery=[];value.galleryAssetIds=[]}if(type==="links")value.externalLinks=[];if(type==="music"){value.music=[];value.musicAppearance={style:"album",showCover:true,rotate:true,showProgress:true,showPlaylist:true,loop:false,shuffle:false,volume:70};}if(type==="map"){value.mapId=null;value.mapView={display:"terrain",style:"natural",overlays:{},detailsExpanded:false};value.size={span:12};}return value;
}
export const CHARACTER_TABLE_TYPES=Object.freeze([
 ["text","短文字"],["long_text","長文字"],["number","數值"],["formula","公式"],
 ["checkbox","核取方塊"],["color","色票"],["image","圖片"],["dice","骰子表達式"],["option","選項"],
]);
const TABLE_TYPES=new Set(CHARACTER_TABLE_TYPES.map(([type])=>type));
const FIELD_TYPES=new Set([...TABLE_TYPES,"date","palette"]);

// Alignment IDs are local to a component, not shared field-data IDs.
export const DEFAULT_CHARACTER_ALIGNMENT_WIDTH=2;
export function characterAlignmentWidth(value){
 return typeof value==='number'&&Number.isFinite(value)?Math.round(Math.max(1,Math.min(24,value))*4)/4:DEFAULT_CHARACTER_ALIGNMENT_WIDTH;
}
export function characterAlignmentGroups(component){
 const groups=[{id:'default',width:DEFAULT_CHARACTER_ALIGNMENT_WIDTH}];
 for(const group of Array.isArray(component.alignmentGroups)?component.alignmentGroups:[]){
  if(!group||typeof group.id!=='string'||!group.id||group.id.length>100)continue;
  if(group.id==='default'){groups[0].width=characterAlignmentWidth(group.width);continue;}
  if(!groups.some(item=>item.id===group.id))groups.push({id:group.id,width:characterAlignmentWidth(group.width)});
 }
 return groups;
}
export function characterFieldLines(appearance={}){
 return {underline:appearance.underline===true,divider:appearance.divider===true,vertical:appearance.vertical===true};
}
const FIELD_ARRANGEMENTS=['left','spread','vertical'];
export function characterFieldArrangement(component,entry){
 const base=FIELD_ARRANGEMENTS.includes(component.appearance?.fieldArrangement)?component.appearance.fieldArrangement:'left';
 return component.appearance?.fieldArrangementMode==='custom'&&FIELD_ARRANGEMENTS.includes(entry?.fieldArrangement)?entry.fieldArrangement:base;
}
export function characterFieldArrangementChange(component,action){
 if(component.type!=='key_value')return component;
 const appearance=component.appearance??{},entries=component.keyValues??[],mode=appearance.fieldArrangementMode==='custom'?'custom':'uniform',base=characterFieldArrangement({...component,appearance:{...appearance,fieldArrangementMode:'uniform'}});
 if(action.type==='mode'&&['uniform','custom'].includes(action.mode)){
  if(action.mode===mode)return component;
  const keyValues=action.mode==='custom'?entries.map(entry=>({...entry,fieldArrangement:FIELD_ARRANGEMENTS.includes(entry.fieldArrangement)?entry.fieldArrangement:base})):entries;
  return {...component,appearance:{...appearance,fieldArrangementMode:action.mode},keyValues};
 }
 if(action.type==='uniform'&&FIELD_ARRANGEMENTS.includes(action.value)&&mode==='uniform')return {...component,appearance:{...appearance,fieldArrangement:action.value}};
 if(action.type==='field'&&FIELD_ARRANGEMENTS.includes(action.value)&&entries.some(entry=>entry.id===action.entryId)){
  const entry=entries.find(item=>item.id===action.entryId);
  if(characterFieldArrangement(component,entry)===action.value)return component;
  return {...component,appearance:{...appearance,fieldArrangementMode:'custom'},keyValues:entries.map(item=>({...item,fieldArrangement:item.id===action.entryId?action.value:mode==='uniform'?base:characterFieldArrangement(component,item)}))};
 }
 return component;
}
export function characterAlignmentChange(component,action){
 const groups=characterAlignmentGroups(component),entries=component.keyValues??[];
 const entry=entries.find(item=>item.id===action.entryId);
 const groupId=action.groupId??entry?.alignmentGroupId??'default';
 if(!groups.some(group=>group.id===groupId))return component;
 if(action.type==='width'||action.type==='reset')return {...component,alignmentGroups:groups.map(group=>group.id===groupId?{...group,width:action.type==='reset'?DEFAULT_CHARACTER_ALIGNMENT_WIDTH:characterAlignmentWidth(action.width)}:group)};
 if(action.type==='add'&&entry){
  const id=action.id??crypto.randomUUID();
  if(groups.some(group=>group.id===id))return component;
  return {...component,alignmentGroups:[...groups,{id,width:groups.find(group=>group.id===groupId).width}],keyValues:entries.map(item=>item.id===entry.id?{...item,alignmentGroupId:id}:item)};
 }
 if(action.type==='assign'&&entry)return {...component,alignmentGroups:groups,keyValues:entries.map(item=>item.id===entry.id?{...item,alignmentGroupId:groupId}:item)};
 if(action.type==='delete'&&groupId!=='default')return {...component,alignmentGroups:groups.filter(group=>group.id!==groupId),keyValues:entries.map(item=>item.alignmentGroupId===groupId?{...item,alignmentGroupId:'default'}:item)};
 return component;
}

export function stabilizeCharacterFields(data){
 const fieldDefinitions={...(data.fieldDefinitions??{})},fieldValues={...(data.fieldValues??{})};
 const define=(id,label,type,value,extra={})=>{
  const fieldId=String(id||crypto.randomUUID());
  const current=fieldDefinitions[fieldId]??{};
  fieldDefinitions[fieldId]={...current,...extra,id:fieldId,label:String(current.label??label??"欄位"),type:FIELD_TYPES.has(current.type)?current.type:type};
  if(!Object.hasOwn(fieldValues,fieldId)&&value!==undefined)fieldValues[fieldId]=value;
  return fieldId;
 };
 const stabilizeComponent=component=>{
  const next={...component};
  if(['key_value','palette'].includes(component.type)){
   next.alignmentGroups=characterAlignmentGroups(component);
   next.appearance={...next.appearance,...characterFieldLines(component.appearance)};
  }
  if(next.type==="tags")next.tagGroups=(next.tagGroups??[]).map((entry,index)=>{const id=String(entry.id||component.id+":tags:"+index),fieldId=define(entry.fieldId||id,entry.label??"分類","long_text",entry.fieldId?undefined:String(entry.value??""));return {id,fieldId};});
  if(Array.isArray(next.keyValues))next.keyValues=next.keyValues.map((entry,index)=>{
   const id=String(entry.id||component.id+":field:"+index),raw=entry.fieldId?fieldValues[entry.fieldId]:entry.value,type=component.type==="palette"?"palette":entry.fieldId?(fieldDefinitions[entry.fieldId]?.type??(raw!==""&&raw!==null&&raw!==undefined&&Number.isFinite(Number(raw))?"number":"text")):(raw!==""&&raw!==null&&raw!==undefined&&Number.isFinite(Number(raw))?"number":"text"),fieldId=define(entry.fieldId||id,entry.key,type,entry.fieldId?undefined:entry.value);
    return {id,fieldId,...(["key_value","palette"].includes(component.type)&&entry.span!==undefined?{span:Math.max(1,Math.min(component.type==="palette"?12:4,Number(entry.span)||1))}:{}) ,...(["key_value","palette"].includes(component.type)&&typeof entry.fullRow==="boolean"?{fullRow:entry.fullRow}:{}) ,...(["key_value","palette"].includes(component.type)?{alignmentGroupId:next.alignmentGroups.some(group=>group.id===entry.alignmentGroupId)?entry.alignmentGroupId:"default"}:{}) ,...(component.type==="key_value"&&FIELD_ARRANGEMENTS.includes(entry.fieldArrangement)?{fieldArrangement:entry.fieldArrangement}:{})};
  });
  if(Array.isArray(next.stats))next.stats=next.stats.map((entry,index)=>{
   const id=String(entry.id||component.id+":stat:"+index),current=fieldDefinitions[entry.fieldId||id]??{},fieldId=define(entry.fieldId||id,entry.label,"number",entry.fieldId?undefined:(entry.value===""?"":Number(entry.value??0)),{max:current.max??(Number(entry.max)>0?Number(entry.max):100),unit:current.unit??entry.unit??""});
   return {id,fieldId};
  });
  if(next.richText!==undefined||next.richTextFieldId){
   const fieldId=define(next.richTextFieldId||component.id+":rich-text",component.title||"長文","long_text",next.richTextFieldId?undefined:next.richText??"");
   next.richTextFieldId=fieldId;delete next.richText;
  }
  if(Array.isArray(next.ratings))next.ratings=next.ratings.map((entry,index)=>{
   const id=String(entry.id||component.id+":rating:"+index),fieldId=define(entry.fieldId||id,entry.label,"number",entry.fieldId?undefined:Number(entry.value??0),{max:5});
   return {id,fieldId};
  });
  if(Array.isArray(next.tendency))next.tendency=next.tendency.map((entry,index)=>{
   const id=String(entry.id||component.id+":tendency:"+index),current=fieldDefinitions[entry.fieldId||id]??{},fieldId=define(entry.fieldId||id,(current.left??entry.left??"左")+"／"+(current.right??entry.right??"右"),"number",entry.fieldId?undefined:Number(entry.value??50),{left:current.left??entry.left??"左",right:current.right??entry.right??"右",max:100});
   return {id,fieldId};
  });
  if(Array.isArray(next.quadrants))next.quadrants=next.quadrants.map((entry,index)=>{
   const id=String(entry.id||component.id+":quadrant:"+index);
   const xFieldId=define(entry.xFieldId||id+":x","X 軸","number",entry.xFieldId?undefined:Number(entry.x??0));
   const yFieldId=define(entry.yFieldId||id+":y","Y 軸","number",entry.yFieldId?undefined:Number(entry.y??0));
   return {id,xFieldId,yFieldId,left:entry.left??"左",right:entry.right??"右",top:entry.top??"上",bottom:entry.bottom??"下"};
  });
  if(Array.isArray(next.gallery))next.gallery=next.gallery.map((entry,index)=>{
   const legacy=typeof entry==="string"?{label:entry,url:""}:entry,id=String(legacy.id||component.id+":gallery-link:"+index);
   const labelFieldId=define(legacy.labelFieldId||id+":label","圖片名稱","text",legacy.labelFieldId?undefined:legacy.label??"");
   const urlFieldId=define(legacy.urlFieldId||id+":url","圖片網址","text",legacy.urlFieldId?undefined:legacy.url??"");
   return {id,labelFieldId,urlFieldId};
  });
  for(const key of ["externalLinks","music"])if(Array.isArray(next[key])){
   next[key]=next[key].map((entry,index)=>{
    const id=String(entry.id||component.id+":"+key+":"+index);
    const labelFieldId=define(entry.labelFieldId||id+":label","名稱","text",entry.labelFieldId?undefined:entry.label??"");
    if(key==="music")return {id,labelFieldId,...{artist:String(entry.artist??""),coverAssetId:entry.coverAssetId??null,...(normalizeMusicSource(entry.mediaSource)?{mediaSource:normalizeMusicSource(entry.mediaSource)}:{})}};
    const urlFieldId=define(entry.urlFieldId||id+":url","網址","text",entry.urlFieldId?undefined:entry.url??"");
    return {id,labelFieldId,urlFieldId};
   });
  }
  if(component.type==="statistics"){
   if(!Array.isArray(next.tableColumns)){
    const oldRows=Array.isArray(next.statistics)?next.statistics:[];
    const unitKinds=[...new Set(oldRows.map(row=>String(row.unit??"").trim()).filter(Boolean))];
    const columns=[
     {id:component.id+":column:item",label:next.statisticHeaders?.label??"項目",type:"text"},
     {id:component.id+":column:description",label:next.statisticHeaders?.description??"介紹",type:"long_text"},
     {id:component.id+":column:value",label:next.statisticHeaders?.value??"數值",type:"number",...(unitKinds.length===1?{unit:unitKinds[0]}:{})},
    ];
    if(unitKinds.length>1)columns.push({id:component.id+":column:unit",label:"單位",type:"text"});
    if(oldRows.some(row=>Object.hasOwn(row,"unitWeight")))columns.push({id:component.id+":column:unit-weight",label:"單位重量",type:"number"});
    next.tableId=next.tableId||component.id+":table";
    next.tableColumns=columns;
    next.statistics=oldRows.map((entry,index)=>{
     const rowId=String(entry.id||component.id+":row:"+index),cells={};
     const numberValue=entry.value!==undefined?entry.value:entry.count;
     cells[columns[0].id]=define(component.id+":"+rowId+":item",columns[0].label,"text",entry.label??"",{tableId:next.tableId,rowId,columnId:columns[0].id});
     cells[columns[1].id]=define(component.id+":"+rowId+":description",columns[1].label,"long_text",entry.description??"",{tableId:next.tableId,rowId,columnId:columns[1].id});
     cells[columns[2].id]=define(component.id+":"+rowId+":value",columns[2].label,"number",numberValue===""?"":Number(numberValue??0),{tableId:next.tableId,rowId,columnId:columns[2].id,unit:entry.unit??""});
     for(const column of columns.slice(3)){
      const isUnit=column.id.endsWith(":unit"),value=isUnit?(entry.unit??""):(entry.unitWeight===""?"":Number(entry.unitWeight??0));
      cells[column.id]=define(component.id+":"+rowId+":"+column.id.split(":").at(-1),column.label,column.type,value,{tableId:next.tableId,rowId,columnId:column.id});
     }
     return {id:rowId,cells};
    });
   }else{
    next.tableId=String(next.tableId||component.id+":table");
    next.tableColumns=next.tableColumns.map((column,index)=>({...column,id:String(column.id||component.id+":column:"+index),type:TABLE_TYPES.has(column.type)?column.type:"text"}));
    next.statistics=(next.statistics??[]).map((row,index)=>{
     const id=String(row.id||component.id+":row:"+index),cells={};
     for(const column of next.tableColumns){
      const existing=row.cells?.[column.id];
      const fieldId=define(existing||component.id+":"+id+":"+column.id,column.label,column.type,existing?undefined:(row[column.id]??""),{tableId:next.tableId,rowId:id,columnId:column.id,...(column.type==="number"?{unit:column.unit??fieldDefinitions[existing]?.unit??""}:{})});
      cells[column.id]=fieldId;
     }
     return {id,cells,...(row.appearance?{appearance:row.appearance}:{}),
      ...(row.cellAppearance?{cellAppearance:Object.fromEntries(Object.entries(row.cellAppearance)
       .filter(([columnId])=>Object.hasOwn(cells,columnId)))}:{})};
    });
   }
   delete next.statisticHeaders;
  }
  if(component.contents)next.contents=component.contents.map(stabilizeComponent);
  return next;
 };
 const stabilize=blocks=>(blocks??[]).map(block=>({...block,contents:(block.contents??[]).map(stabilizeComponent)}));
 const sections=stabilize(data.sections),tabs=data.tabs?.map(tab=>({...tab,sections:stabilize(tab.sections)}))??[];
 const tableCollections={...data.tableCollections};
 const normalized={...data,blocks_version:3,fieldDefinitions,fieldValues,sections,tabs,tableCollections};
 for(const component of componentsIn(normalized))if(component.type==="statistics"){
  tableCollections[component.tableId]={tableColumns:component.tableColumns,statistics:component.statistics,title:component.title};
 }
 return assignCharacterFieldSources(normalized);
}

// Field ownership is independent from the order in which pages are displayed.
export function characterFieldUsages(data){
 const result=[];
 const visit=(blocks,pageId,pageTitle)=>{for(const component of characterHierarchy(blocks)){
  const add=(id,entryId)=>{if(id)result.push({id,entryId,componentId:component.id,pageId,pageTitle,title:component.title||'未命名元件'});};
  for(const key of ['keyValues','stats','ratings','tendency','tagGroups','quadrants','gallery','externalLinks','music'])
   for(const entry of component[key]??[])for(const [name,id] of Object.entries(entry))if(name==='fieldId'||name.endsWith('FieldId'))add(id,entry.id);
  if(component.richTextFieldId)add(component.richTextFieldId,component.id+':rich-text');
  if(component.type==='statistics')for(const row of component.statistics??[])for(const [column,id] of Object.entries(row.cells??{}))add(id,row.id+':'+column);
 }};
 visit(data.sections,'base',data.basePageTitle??'基本頁');
 for(const tab of data.tabs??[])visit(tab.sections,tab.id,tab.title);
 return result;
}
export function assignCharacterFieldSources(data){
 const byId=new Map();
 for(const use of characterFieldUsages(data)){if(!byId.has(use.id))byId.set(use.id,[]);byId.get(use.id).push(use);}
 for(const [id,uses] of byId){
  const definition=data.fieldDefinitions[id];if(!definition||definition.orphaned||definition.sourceComponentId)continue;
  const source=uses.find(use=>use.entryId===id)||uses.find(use=>id.startsWith(use.componentId+':'))||uses[0];
  data.fieldDefinitions[id]={...definition,sourceComponentId:source.componentId,sourceEntryId:source.entryId};
 }
 return data;
}
export function planCharacterDeletion(before,after){
 const prior=assignCharacterFieldSources({...before,fieldDefinitions:{...before.fieldDefinitions}});
 const nextUses=characterFieldUsages(after),oldUses=characterFieldUsages(prior);
 const nodes=data=>[...(data.sections??[]),...(data.tabs??[]).flatMap(t=>t.sections??[])].flatMap(root=>characterHierarchy([root]));
 const oldNodes=nodes(prior),newNodes=nodes(after),newIds=new Set(newNodes.map(c=>c.id));
 const oldTables=new Map(oldNodes.filter(c=>c.type==='statistics').map(c=>[c.tableId,c]));
 const newTables=new Map(newNodes.filter(c=>c.type==='statistics').map(c=>[c.tableId,c]));
 const removedTables=[...oldTables.keys()].filter(id=>!newTables.has(id));
 const missingColumns=[];
 for(const [id,table] of oldTables)if(newTables.has(id))for(const col of table.tableColumns??[])if(!newTables.get(id).tableColumns?.some(c=>c.id===col.id))missingColumns.push([id,col.id]);
 const removed=[];
 for(const [id,def] of Object.entries(prior.fieldDefinitions??{})){
  if(def.orphaned||!def.sourceComponentId)continue;
  const owns=u=>u.id===id&&u.componentId===def.sourceComponentId&&(!def.sourceEntryId||u.entryId===def.sourceEntryId);
  if(oldUses.some(owns)&&!nextUses.some(owns))removed.push(id);
 }
 const lost=new Set([...removed,...removedTables]);
 const formulaRefs=source=>typeof source==='string'?[...source.matchAll(/@\{([^{}]+)\}|@([A-Za-z0-9_:-]+)|\$\{([^{}|]+)\|([^{}|]+)\}/g)].map(([,a,b,t,c])=>t?[t,c]:[a??b]):[];
 const affected=new Map();
 const add=(id,c)=>{if(!affected.has(id))affected.set(id,new Set());affected.get(id).add(c);};
 for(const use of nextUses)if(lost.has(use.id))add(use.id,use.componentId);
 let changed=true;
 while(changed){changed=false;for(const c of newNodes){
  if(c.type==='table_view'&&removedTables.includes(c.tableId))add(c.tableId,c.id);
  for(const [tableId,columnId] of missingColumns)if(c.type==='table_view'&&c.tableId===tableId)add(columnId,c.id);
  for(const formula of [c.formula,...(c.tableColumns??[]).map(col=>col.formula)]){
   for(const refs of formulaRefs(formula)){
    const hit=refs.filter(id=>lost.has(id));
    if(refs.length===2&&missingColumns.some(([t,col])=>t===refs[0]&&col===refs[1]))hit.push(refs[1]);
    for(const id of hit){add(id,c.id);if(c.type==='formula'&&!lost.has(c.id)){lost.add(c.id);changed=true;}}
   }
  }
 }}
 const locations=new Map();
 for(const [pageId,title,blocks] of [['base',after.basePageTitle??'基本頁',after.sections],...(after.tabs??[]).map(t=>[t.id,t.title,t.sections])])for(const c of characterHierarchy(blocks))locations.set(c.id,title+' › '+(c.title||'未命名元件'));
 const impacts=[...affected].map(([id,ids])=>({id,label:prior.fieldDefinitions?.[id]?.label??oldTables.get(id)?.title??oldNodes.find(c=>c.id===id)?.title??[...oldTables.values()].flatMap(t=>t.tableColumns??[]).find(c=>c.id===id)?.label??'資料欄位',locations:[...ids].map(cid=>locations.get(cid)??cid)}));
 const fieldDefinitions={...after.fieldDefinitions},fieldValues={...after.fieldValues},tableCollections={...after.tableCollections},componentLayouts={...after.componentLayouts};
 for(const id of removed){
  if(affected.has(id)){fieldDefinitions[id]={...prior.fieldDefinitions[id],orphaned:true};delete fieldValues[id];}
  else{delete fieldDefinitions[id];delete fieldValues[id];}
 }
 // Removing a reference must not archive its still-existing owner.
 for(const [id,def] of Object.entries(prior.fieldDefinitions??{}))if(!def.orphaned&&!removed.includes(id)&&fieldDefinitions[id]?.orphaned&&nextUses.some(u=>u.id===id&&u.componentId===def.sourceComponentId))fieldDefinitions[id]={...fieldDefinitions[id],orphaned:false};
 for(const id of removedTables)delete tableCollections[id];
 for(const c of oldNodes)if(!newIds.has(c.id))delete componentLayouts[c.id];
 return {impacts,data:{...after,fieldDefinitions,fieldValues,tableCollections,componentLayouts}};
}

function componentsIn(data){
 const result=[];
 const visit=blocks=>{for(const block of blocks??[])for(const component of block.contents??[]){result.push(component);if(component.contents)visit([{contents:component.contents}]);}};
 visit(data.sections);for(const tab of data.tabs??[])visit(tab.sections);return result;
}
export function materializeCharacterTable(data, component){
 if(component.type!=="table_view")return component;
 const collection=data.tableCollections?.[component.tableId];
 if(!collection)return null;
 const keyword=String(component.collectionFilter??"").trim().toLocaleLowerCase();
 const rows=collection.statistics??[];
 const statistics=keyword?rows.filter(row=>Object.values(row.cells??{}).some(id=>
  String(data.fieldValues?.[id]??"").toLocaleLowerCase().includes(keyword))):rows;
 return {...component,...collection,statistics,title:component.title,type:"statistics"};
}
export function validateCharacterBlocks(data){
 const ids=new Set();
 const check=(id,label="區塊或組件")=>{if(!id||ids.has(id))throw Error(label+" ID 重複／缺漏；未儲存。");ids.add(id);};
 if(data.basicBlock)check(data.basicBlock.id);
 for(const tab of data.tabs??[])check(tab.id,"分頁");
 for(const groupList of [data.sections,...(data.tabs??[]).map(tab=>tab.sections)]){
  for(const block of groupList??[]){check(block.id,"區塊");if(block.type!=="group")throw Error("無效區塊");
   for(const component of characterHierarchy(block.contents)){check(component.id,"元件");
    if(component.type==="character_table")validateTable(component.grid);
    if(component.subtitle!==undefined&&typeof component.subtitle!=="string")throw Error("副標題格式不合法");
    const appearance=component.appearance??{};
    for(const [key,min,max] of [["titleSpacing",0,20],["subtitleSize",50,150],["subtitleSpacing",0,30],["paletteHeight",24,160],["paletteHeightCells",1,12]])if(appearance[key]!==undefined&&(!Number.isFinite(appearance[key])||appearance[key]<min||appearance[key]>max))throw Error("元件外觀設定不合法");
    for(const key of ["showTitleNumber","showSubtitle","titleLine","tagBackground","paletteCodes","fieldWrap","fieldBelowTitle"])if(appearance[key]!==undefined&&typeof appearance[key]!=="boolean")throw Error("元件外觀設定不合法");
    for(const key of ["titleNumber","imageCaption"])if(component[key]!==undefined&&typeof component[key]!=="string")throw Error("元件文字設定不合法");
    for(const [key,choices] of [["titleFontRole",["main","heading","body","support","note"]],["subtitleFontRole",["main","heading","body","support","note"]],["prefixFontRole",["main","heading","body","support","note"]],["titleColorRole",["background","title","text","line","accent"]],["subtitleColorRole",["background","title","text","line","accent"]],["prefixColorRole",["background","title","text","line","accent"]],["titleWeight",[400,500,700]],["titleAlign",["left","center","right"]],["subtitlePosition",["left","right","bottom"]],["fieldDensity",["compact","standard","spacious"]],["fieldArrangement",["left","spread","vertical"]],["fieldArrangementMode",["uniform","custom"]],["paletteLabel",["top","bottom","none"]],["textAlign",["left","center","right"]],["textVerticalAlign",["top","center","bottom"]],["textWeight",[400,500,700]],["textColorSource",["title","text","custom"]],["tagLayout",["stack","inline"]]])if(appearance[key]!==undefined&&!choices.includes(appearance[key]))throw Error("元件外觀設定不合法");
    if(component.type==="note_table")validateNoteTable(component.noteTable);
    if(component.type==="plain_text"){
     if(typeof component.plainText!=="string")throw Error("文字元件內容不合法");
     for(const [key,min,max] of [["textSize",50,300],["textSpacing",0,20]])if(appearance[key]!==undefined&&(!Number.isFinite(appearance[key])||appearance[key]<min||appearance[key]>max))throw Error("文字樣式不合法");
     if(appearance.textColor!==undefined&&appearance.textColor!==""&&!/^#[0-9a-f]{6}$/i.test(appearance.textColor))throw Error("文字顏色不合法");
    }
    if(component.size){const {span,height}=component.size;if(!Number.isInteger(span)||span<4||span>12||(height!==undefined&&(!Number.isFinite(height)||height<120||height>1600)))throw Error("組件尺寸不合法");}
     if(["tendency","rating"].includes(component.type)&&component.columnCount!==undefined&&![1,2].includes(component.columnCount))throw Error("每排格數不合法");
     if(["key_value","palette"].includes(component.type)){
      if(component.columnCount!==undefined&&(!Number.isInteger(component.columnCount)||component.columnCount<1||component.columnCount>(component.type==="palette"?12:4)))throw Error("欄位排列欄數不合法");
      for(const entry of component.keyValues??[])if(entry.fieldArrangement!==undefined&&!FIELD_ARRANGEMENTS.includes(entry.fieldArrangement))throw Error("欄位對齊設定不合法");
      for(const entry of component.keyValues??[])if(entry.span!==undefined&&(!Number.isInteger(entry.span)||entry.span<1||entry.span>(component.type==="palette"?12:4)))throw Error("欄位跨欄寬度不合法");
     }
   }
  }
 }
 for(const position of Object.values(data.componentLayouts??{})){
   const columns=data.noteGridColumns===72?72:36;
   if(position?.locked!==undefined&&typeof position.locked!=='boolean')throw Error('元件位置鎖定格式不合法');
   if(typeof columns!=="number"||!position||!Number.isInteger(position.x)||position.x<0||
      !Number.isInteger(position.y)||position.y<0||position.y>4096||!Number.isInteger(position.w)||position.w<1||
      position.x+position.w>columns||(position.h!=null&&(!Number.isInteger(position.h)||position.h<1||position.h>4096))||(position.height!=null&&(!Number.isInteger(position.height)||position.height<80||position.height>1600)))
    throw Error("元件網格位置不合法");
 }
 if(data.basicBlock?.enabled&&typeof data.basic?.name!=="string")throw Error("名字格式不合法");
 if(data.blocks_version!==3)return;
 for(const [id,definition] of Object.entries(data.fieldDefinitions??{})){
  if(id!==definition.id)throw Error("欄位定義 ID 不一致；未儲存。");
  if(!FIELD_TYPES.has(definition.type))throw Error("欄位資料類型不合法");
  if(definition.type==="number"&&definition.max!==undefined&&(!Number.isFinite(definition.max)||definition.max<=0))throw Error("數值上限不合法");
  const value=data.fieldValues?.[id];if(definition.type==="palette")normalizePaletteValue(value);if(definition.type==="number"&&value!==undefined&&value!==""&&(!Number.isFinite(Number(value))))throw Error("數值欄位只接受有效數值。");
 }
 for(const id of Object.keys(data.fieldValues??{}))if(!data.fieldDefinitions?.[id])throw Error("存在沒有定義的欄位值；未儲存。");
 const fieldOwners=new Map();
 for(const component of componentsIn(data)){
  const requireField=(fieldId,type)=>{
   const owner=fieldOwners.get(fieldId),shared=characterSupportsReferences(component.type);if(owner&&(!owner.shared||!shared))throw Error('創作內容欄位不得共用或引用；未儲存。');fieldOwners.set(fieldId,{shared});
   const definition=data.fieldDefinitions?.[fieldId];if(!definition)throw Error("元件引用不存在的欄位；未儲存。");
   if(type&&definition.type!==type)throw Error("欄位類型與元件不一致；未儲存。");
  };
  for(const entry of [...(component.keyValues??[]),...(component.stats??[])]){check(entry.id,"元件資料");requireField(entry.fieldId,["key_value","palette"].includes(component.type)?undefined:"number");}
  for(const entry of [...(component.ratings??[]),...(component.tendency??[])]){check(entry.id,"元件資料");requireField(entry.fieldId,"number");}
  for(const entry of [...(component.gallery??[]),...(component.externalLinks??[])]){check(entry.id,"元件資料");requireField(entry.labelFieldId,"text");requireField(entry.urlFieldId,"text");}
  for(const entry of component.music??[]){check(entry.id,"元件資料");requireField(entry.labelFieldId,"text");}
  for(const entry of component.quadrants??[]){check(entry.id,"元件資料");requireField(entry.xFieldId,"number");requireField(entry.yFieldId,"number");}
  for(const entry of component.tagGroups??[]){check(entry.id,"標籤分類");requireField(entry.fieldId,"long_text");}
  if(component.richTextFieldId)requireField(component.richTextFieldId,"long_text");
  if(component.type==="statistics"){
   check(component.tableId,"表格");
   const columns=new Set();
   for(const column of component.tableColumns??[]){check(column.id,"表格欄");columns.add(column.id);if(!TABLE_TYPES.has(column.type))throw Error("表格欄位類型不合法");}
   for(const row of component.statistics??[]){check(row.id,"表格列");for(const [columnId,fieldId] of Object.entries(row.cells??{})){if(!columns.has(columnId))throw Error("儲存格引用不存在的欄；未儲存。");const column=component.tableColumns.find(item=>item.id===columnId);requireField(fieldId,column.type);}}
  }
 }
}
export function characterFieldDependents(data,id,owningComponent){
 const matches=new Set();
 const refers=formula=>typeof formula==="string"&&[...formula.matchAll(/@\{([^{}]+)\}|@([A-Za-z0-9_:-]+)|\$\{([^{}|]+)\|([^{}|]+)\}/g)]
  .some(([,braced,bare,table,column])=>[braced,bare,table,column].includes(id));
 const referenced=(value,key="")=>{
  if(value===id&&(key==="fieldId"||key.endsWith("FieldId")))return true;
  if(!value||typeof value!=="object")return false;
  return Object.entries(value).some(([name,entry])=>name!=="contents"&&
   (name==="cells"?Object.values(entry??{}).includes(id):referenced(entry,name)));
 };
 for(const component of componentsIn(data)){
  if((component.id!==owningComponent&&referenced(component))||refers(component.formula)||component.tableColumns?.some(column=>refers(column.formula)))
   matches.add(component.title||"未命名元件");
 }
 return [...matches];
}

// Only calculation-oriented components expose their fields for new references.
export const characterSupportsReferences=type=>['stats','rating','radar','statistics','table_view','formula'].includes(type);
export function characterReferenceFields(data){
 if(data.noteIndependent)return [];
 const ids=new Set();
 for(const page of [data.sections,...(data.tabs??[]).map(tab=>tab.sections)]){
  for(const component of characterHierarchy(page)){
   if(!characterSupportsReferences(component.type))continue;
   for(const key of ['stats','ratings'])for(const entry of component[key]??[])if(entry.fieldId)ids.add(entry.fieldId);
   if(component.type==='statistics')for(const row of component.statistics??[])for(const id of Object.values(row.cells??{}))ids.add(id);
  }
 }
 for(const table of Object.values(data.tableCollections??{}))for(const row of table.statistics??[])for(const id of Object.values(row.cells??{}))ids.add(id);
 return Object.values(data.fieldDefinitions??{}).filter(def=>ids.has(def.id)&&!def.orphaned);
}
export function characterFieldDefinition(data,id){return data.fieldDefinitions?.[id]??null}
export function characterFieldValue(data,id){return Object.hasOwn(data.fieldValues??{},id)?data.fieldValues[id]:undefined}
export function updateCharacterFieldValue(data,id,value){
 const definition=characterFieldDefinition(data,id);if(definition?.orphaned)return data;if(!definition)throw Error("找不到欄位定義；原資料已保留。");
 if(definition.type==="number"&&value!==""&&(!Number.isFinite(Number(value))))throw Error("數值欄位只接受有效數值。");
 const normalized=definition.type==="palette"?normalizePaletteValue(value):definition.type==="number"&&value!==""?Number(value):value;
 return {...data,fieldValues:{...(data.fieldValues??{}),[id]:normalized}};
}
export function updateCharacterFieldDefinition(data,id,patch){
 const current=characterFieldDefinition(data,id);if(!current)throw Error("找不到欄位定義；原資料已保留。");
 const next={...current,...patch,id};if(!FIELD_TYPES.has(next.type))throw Error("欄位資料類型不合法");
 if(next.type==="number"&&next.max!==undefined&&(!Number.isFinite(Number(next.max))||Number(next.max)<=0))throw Error("數值上限不合法");
 return {...data,fieldDefinitions:{...(data.fieldDefinitions??{}),[id]:next}};
}
export function duplicateCharacterComponent(data, component, {shareValues=false}={}){
 const id=()=>crypto.randomUUID();
 const ids=new Map(), definitions={}, values={};
 const copyId=key=>{
  if(!ids.has(key))ids.set(key,id());
  return ids.get(key);
 };
 const fieldId=(source,allowShare=true)=>{
  if((shareValues&&allowShare&&!data.fieldDefinitions?.[source]?.tableId)||!data.fieldDefinitions?.[source])return source;
  const next=copyId(source);
  const definition=data.fieldDefinitions[source];
  definitions[next]={...definition,id:next,sourceComponentId:undefined,sourceEntryId:undefined,...Object.fromEntries(
   ["tableId","rowId","columnId"].filter(key=>definition[key]).map(key=>[key,copyId(definition[key])]))};
  if(Object.hasOwn(data.fieldValues??{},source))values[next]=structuredClone(data.fieldValues[source]);
  return next;
 };
 const duplicate=copyNode(structuredClone(component));
 function copyNode(source){
  const node={...source,id:copyId(source.id)};
  for(const [key,value] of Object.entries(node)){
   if(key==="contents")node.contents=source.contents.map(copyNode);
   else if(key==="grid"&&source.type==="character_table"){for(const item of [...value.rows,...value.columns,...value.cells.flat()])copyId(item.id);}
   else if(key==="richTextFieldId")node[key]=fieldId(value,false);
   else if(key==="tableId"&&source.type==="statistics")node.tableId=copyId(value);
   else if(key==="tableColumns")node[key]=value.map(column=>({...column,id:copyId(column.id)}));
   else if(key==="statistics")node[key]=value.map(row=>({...row,id:copyId(row.id),
    cells:Object.fromEntries(Object.entries(row.cells).map(([column,id])=>[copyId(column),fieldId(id)])),
    ...(row.cellAppearance?{cellAppearance:Object.fromEntries(Object.entries(row.cellAppearance)
     .map(([column,appearance])=>[copyId(column),appearance]))}:{})}));
   else if(["tagGroups","keyValues","stats","ratings","tendency","quadrants","gallery","externalLinks","music"].includes(key)){
    node[key]=value.map(entry=>({...entry,id:copyId(entry.id),...Object.fromEntries(
     Object.entries(entry).filter(([name])=>name==="fieldId"||name.endsWith("FieldId")).map(([name,id])=>[name,fieldId(id,characterSupportsReferences(source.type))]))}));
   }
  }
  return node;
 }
 for(const node of characterHierarchy([duplicate])){
  if(node.type==="character_table")node.grid=remapTable(node.grid,ids);
  if(node.formula)node.formula=remapCharacterFormula(node.formula,ids);
  if(node.type==="table_view"&&ids.has(node.tableId))node.tableId=ids.get(node.tableId);
  for(const column of node.tableColumns??[])if(column.formula)column.formula=remapCharacterFormula(column.formula,ids);
 }
 return {duplicate,data:{...data,fieldDefinitions:{...data.fieldDefinitions,...definitions},fieldValues:{...data.fieldValues,...values}}};
}
export const CHARACTER_FORMULA_FUNCTIONS = Object.freeze([
 "SUM","MIN","MAX","AVG","FLOOR","ROUND","CEIL","ABS","IF","AND","OR","NOT","COUNT","SUMIF","COUNTIF",
]);

export function remapCharacterFormula(source, ids) {
 return source.replace(/@\{([^{}]+)\}|@([A-Za-z0-9_:-]+)|\$\{([^{}|]+)\|([^{}|]+)\}/g,
  (match, braced, bare, table, column) => table
   ? "${"+(ids.get(table)??table)+"|"+(ids.get(column)??column)+"}"
   : "@{"+(ids.get(braced??bare)??braced??bare)+"}");
}

function parseFormula(source) {
 if(source.length>4096)throw Error("公式過於複雜");
 const tokens=[];
 const pattern=/\s+|\$\{([^{}|]+)\|([^{}|]+)\}|@\{([^{}]+)\}|@([A-Za-z0-9_:-]+)|(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|"(?:[^"\\\u0000-\u001f]|\\["\\])*"|[A-Za-z]+|!=|>=|<=|[=><+*/(),-]/giy;
 while(pattern.lastIndex<source.length){
  const token=pattern.exec(source);
  if(!token)throw Error("公式含有不支援的字元");
  if(!token[0].trim())continue;
  tokens.push(token);
  if(tokens.length>512)throw Error("公式過於複雜");
 }
 let cursor=0;
 const take=()=>tokens[cursor++]?.[0];
 const peek=()=>tokens[cursor]?.[0];
 const precedence={"=":1,"!=":1,"<":1,">":1,"<=":1,">=":1,"+":2,"-":2,"*":3,"/":3};
 const primary=()=>{
  const token=tokens[cursor];
  const value=take();
  if(!value)throw Error("公式不完整");
  if(token[1])return {type:"column",table:token[1],column:token[2]};
  if(token[3]||token[4])return {type:"field",id:token[3]??token[4]};
  if(/^[\d.]/.test(value))return {type:"value",value:finite(Number(value))};
  if(value.startsWith('"'))return {type:"value",value:JSON.parse(value)};
  if(value.toUpperCase()==="TRUE"||value.toUpperCase()==="FALSE")return {type:"value",value:value.toUpperCase()==="TRUE"};
  if(value==="+"||value==="-")return {type:"unary",op:value,operand:primary()};
  if(value==="("){
   const inner=expression();
   if(take()!==")")throw Error("公式括號不完整");
   return inner;
  }
  const name=value.toUpperCase();
  if(!CHARACTER_FORMULA_FUNCTIONS.includes(name)||take()!=="(")throw Error("公式語法不正確");
  const args=[expression()];
  while(peek()===","){take();args.push(expression());}
  if(take()!==")")throw Error("函式括號不完整");
  return {type:"function",name,args};
 };
 const expression=(min=1)=>{
  let left=primary();
  while((precedence[peek()]??0)>=min){
   const op=take();
   left={type:"binary",op,left,right:expression(precedence[op]+1)};
  }
  return left;
 };
 const tree=expression();
 if(cursor!==tokens.length)throw Error("公式語法不正確");
 return tree;
}

function finite(value) {
 if(!Number.isFinite(value))throw Error("公式需要有效數值");
 return value;
}
function boolean(value) {
 if(typeof value!=="boolean")throw Error("公式需要布林值");
 return value;
}
function compare(op,left,right) {
 if(typeof left!==typeof right||!["number","string","boolean"].includes(typeof left))throw Error("比較必須使用相同資料型別");
 switch(op){
  case "=": return left===right;
  case "!=": return left!==right;
  case ">": return left>right;
  case ">=": return left>=right;
  case "<": return left<right;
  case "<=": return left<=right;
  default: throw Error("不支援此比較運算");
 }
}
function runFormula(node, resolve, columnValues) {
 const run=child=>runFormula(child,resolve,columnValues);
 const sum=values=>values.reduce((total,value)=>finite(total+finite(value)),0);
 switch(node.type){
  case "value": return node.value;
  case "field": return resolve(node.id);
  case "column": throw Error("集合欄位只能用在集合函式中");
  case "unary": return finite(run(node.operand))*(node.op==="-"?-1:1);
  case "binary":{
   const left=run(node.left),right=run(node.right);
   if(!"+-*/".includes(node.op))return compare(node.op,left,right);
   finite(left);finite(right);
   if(node.op==="+" )return finite(left+right);
   if(node.op==="-" )return finite(left-right);
   if(node.op==="*" )return finite(left*right);
   if(right===0)throw Error("公式不可除以 0");
   return finite(left/right);
  }
 }
 const {name,args}=node;
 const arity=(min,max=min)=>{if(args.length<min||args.length>max)throw Error(name+" 的參數數量不正確");};
 const values=arg=>arg.type==="column"?columnValues(arg).map(entry=>entry.read()):[run(arg)];
 if(name==="IF"){arity(3);return run(boolean(run(args[0]))?args[1]:args[2]);}
 if(name==="AND")return args.every(arg=>boolean(run(arg)));
 if(name==="OR")return args.some(arg=>boolean(run(arg)));
 if(name==="NOT"){arity(1);return !boolean(run(args[0]));}
 if(name==="SUMIF"||name==="COUNTIF"){
  arity(name==="SUMIF"?4:3);
  const [condition,op,target,total]=args;
  if(condition.type!=="column"||(total&&(total.type!=="column"||total.table!==condition.table)))
   throw Error(name+" 必須引用同一集合的欄位");
  const operator=run(op),expected=run(target);
  const rows=columnValues(condition);
  const amounts=total?columnValues(total):null;
  const selected=rows.flatMap((row,index)=>compare(operator,row.read(),expected)?[amounts?amounts[index].read():1]:[]);
  return sum(selected);
 }
 if(name==="COUNT"){
  return args.reduce((count,arg)=>count+values(arg).length,0);
 }
 if(["SUM","AVG","MIN","MAX"].includes(name)){
  const entries=args.flatMap(values).map(finite);
  if(name==="SUM")return sum(entries);
  if(!entries.length)throw Error("集合沒有可計算的資料列");
  if(name==="AVG")return finite(sum(entries)/entries.length);
  const pick=name==="MIN"?Math.min:Math.max;
  return entries.reduce((current,value)=>pick(current,value));
 }
 arity(1,name==="ROUND"?2:1);
 const number=finite(run(args[0]));
 if(name==="FLOOR")return Math.floor(number);
 if(name==="CEIL")return Math.ceil(number);
 if(name==="ABS")return Math.abs(number);
 const digits=args.length===2?finite(run(args[1])):0;
 if(!Number.isInteger(digits)||digits<0||digits>15)throw Error("ROUND 的小數位數須為 0 到 15 的整數");
 return finite(Number(number.toFixed(digits)));
}

export function evaluateCharacterFormulas(data){
 const fields=new Map(),formulas=new Map(),tables=new Map(Object.entries(data.tableCollections??{}));
 const allowed=new Set(characterReferenceFields(data).map(definition=>definition.id));
 for(const [id,value] of Object.entries(data.fieldValues??{})){
  const definition=data.fieldDefinitions?.[id];
  if(!allowed.has(id)||definition?.orphaned||value===""||value===null||value===undefined)continue;
  if(definition?.type==="number"&&Number.isFinite(Number(value)))fields.set(id,Number(value));
  if(definition?.type==="checkbox"&&typeof value==="boolean")fields.set(id,value);
  if(definition?.type==="option"&&typeof value==="string")fields.set(id,value);
 }
 for(const component of componentsIn(data)){
  if(component.type==="formula")formulas.set(component.id,{source:String(component.formula??"")});
  if(component.type==="statistics")tables.set(component.tableId,component);
 }
 for(const table of tables.values())for(const row of table.statistics??[]){
  for(const column of table.tableColumns??[]){
   const field=row.cells?.[column.id];
   if(column.type==="formula"&&field&&!data.fieldDefinitions?.[field]?.orphaned)
    formulas.set(field,{source:String(column.formula??""),row:row.cells});
  }
 }
 const results=new Map(),parsed=new Map();
 const resolve=(id,stack)=>{
  if(stack.has(id))throw Error("偵測到公式循環引用");
  if(fields.has(id))return fields.get(id);
  if(!formulas.has(id))throw Error("找不到欄位識別碼，或欄位已移除、不是數值、選項或布林值，或沒有值："+id);
  if(results.has(id)){
   const result=results.get(id);
   if(result.error)throw Error(result.error);
   return result.value;
  }
  if(stack.size>=128)throw Error("公式引用層級過深");
  const formula=formulas.get(id),next=new Set(stack).add(id);
  if(!parsed.has(formula.source))parsed.set(formula.source,parseFormula(formula.source));
  const value=runFormula(parsed.get(formula.source),ref=>resolve(formula.row?.[ref]??ref,next),({table,column})=>{
   const collection=tables.get(table);
   if(!collection?.tableColumns?.some(entry=>entry.id===column))throw Error("找不到集合欄位，可能已移除");
   return (collection.statistics??[]).map(row=>({read:()=>resolve(row.cells?.[column],next)}));
  });
  results.set(id,{value});
  return value;
 };
 for(const id of formulas.keys())try{resolve(id,new Set());}catch(error){results.set(id,{error:error.message});}
 for(const [id,value] of evaluateTables(data))results.set(id,value);
 return results;
}

export function characterFieldIsFull(entry,columns){return entry.fullRow??(columns>1&&entry.span===columns);}
export function resizeCharacterFieldColumns(component,columns){
 if(["tendency","rating"].includes(component.type)){
  if(![1,2].includes(columns))throw Error("每排格數不合法");
  return columns===(component.columnCount??1)?component:{...component,columnCount:columns};
 }
 const old=component.columnCount??2;if(columns===old)return component;
 return {...component,columnCount:columns,keyValues:(component.keyValues??[]).map(entry=>{const fullRow=component.type==="palette"?false:characterFieldIsFull(entry,old);return {...entry,fullRow,span:component.type==="palette"?Math.min(columns,entry.span??1):fullRow?columns:columns<old?1:Math.min(columns,entry.span??1)};})};
}
export function characterFieldRows(component){
 const columns=Math.max(1,Math.min(component.type==="palette"?12:4,component.columnCount??2));const rows=[];let row=[],used=0;
 for(const entry of component.keyValues??[]){const span=characterFieldIsFull(entry,columns)?columns:Math.max(1,Math.min(columns,entry.span??1));if(used+span>columns){rows.push(row);row=[];used=0;}row.push({entry,span});used+=span;if(used===columns){rows.push(row);row=[];used=0;}}
 if(row.length)rows.push(row);return rows;
}

export function normalizePaletteValue(value){
 if(value===""||value==null)return {mode:"solid",count:2,colors:["#808080","#ffffff","#000000"]};
 if(!value||!["solid","layer","gradient"].includes(value.mode)||![2,3].includes(value.count)||!Array.isArray(value.colors)||value.colors.length!==3||value.colors.some(c=>typeof c!=="string"||!/^#[0-9a-f]{6}$/i.test(c)))throw Error("色票資料不合法");
 return {mode:value.mode,count:value.count,colors:value.colors.map(c=>c.toLowerCase())};
}
export function paletteBackground(value){
 const {mode,count,colors}=normalizePaletteValue(value);
 if(mode==="solid")return colors[0];
 const active=colors.slice(0,count);
 if(mode==="gradient")return "linear-gradient(135deg, "+active.join(", ")+")";
 return "linear-gradient(135deg, "+active.map((color,i)=>color+" "+(100*i/count)+"% "+(100*(i+1)/count)+"%").join(", ")+")";
}

// An empty slot is distinct from an empty category; retain it across saves and edits.
const EMPTY_TAG_SLOT="\u200b";
export function characterTagValues(value){
 return String(value??"").split(/\r?\n/).map(item=>item.trim()).filter(Boolean).map(item=>item===EMPTY_TAG_SLOT?"":item);
}
export function characterTagValue(values){
 return values.map(item=>String(item??"").replace(/\u200b/g,"").replace(/\r?\n/g," ").trim()||EMPTY_TAG_SLOT).join("\n");
}
