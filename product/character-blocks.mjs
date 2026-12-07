export const CHARACTER_COMPONENT_TYPES=Object.freeze([{type:"key_value",label:"欄位"},{type:"rich_text",label:"長文"},{type:"tags",label:"標籤"},{type:"stats",label:"分數"},{type:"rating",label:"評分"},{type:"tendency",label:"偏向"},{type:"statistics",label:"自訂表格"},{type:"table_view",label:"表格資料引用"},{type:"relations",label:"關係"},{type:"radar",label:"雷達圖"},{type:"palette",label:"色票"},{type:"gallery",label:"相冊"},{type:"links",label:"連結"},{type:"music",label:"音樂"},{type:"heading",label:"標題"},{type:"divider",label:"分隔線"},{type:"map",label:"地圖"},{type:"formula",label:"公式"}]);
const TYPES=new Set(CHARACTER_COMPONENT_TYPES.map(x=>x.type));
export function normalizeCharacterBlocks(source,documentId){
 const data=structuredClone(source);if(data.blocks_version>=2)return stabilizeCharacterFields(data);const seen=new Set();
 const identity=(value,path)=>{let id=value||`legacy:${documentId}:${path}`;if(seen.has(id))id=`legacy:${documentId}:${path}:${id}`;while(seen.has(id))id+=":duplicate";seen.add(id);return id;};
 const groups=(sections,path)=>{const result=[];sections.forEach((section,index)=>{const key=`${path}:${index}`,id=identity(section.id,key),node={...section,id,...(id!==section.id?{legacy_id:section.id}:{})};
  if(node.type==="group"){const ordinary=[],nested=[];(node.contents??[]).forEach((child,i)=>{if(child.type==="group")nested.push(child);else{const childId=identity(child.id,`${key}:child:${i}`);ordinary.push({...child,id:childId,...(childId!==child.id?{legacy_id:child.id}:{})})}});
   result.push({...node,contents:ordinary},...groups(nested,`${key}:nested`));
  }else result.push({id:identity(`block:${id}`,key+":block"),type:"group",title:node.title||"內容",contents:[node]});});return result;};
 const sections=groups(data.sections??[],"base"),legacyFields=[["別名",data.basic?.alias],["角色",data.basic?.role],["所屬",data.basic?.affiliation],["名言",data.basic?.quote],...(data.basic?.customFields??[]).map(f=>[f.key,f.value])].filter(([,value])=>!!value);
 if(legacyFields.length)sections.push({id:identity(`legacy-basic:${documentId}`,"legacy-basic"),type:"group",title:"原基本資料",contents:[{id:identity(`legacy-basic-content:${documentId}`,"legacy-basic-content"),type:"key_value",title:"保留的基本資料",keyValues:legacyFields.map(([key,value])=>({key:key??"",value:value??""}))}]});
 return stabilizeCharacterFields({...data,blocks_version:1,basic:data.basic??{name:""},basicBlock:{id:identity(data.basicBlock?.id??`basic:${documentId}`,"basic"),enabled:data.basicBlock?.enabled??true},sections,tabs:data.tabs?.map((tab,i)=>({...tab,id:identity(tab.id,`tab:${i}:id`),sections:groups(tab.sections,`tab:${i}`)})),legacyCharacterSnapshot:structuredClone(source)});
}
export function characterBlocks(data,tabId="base"){return tabId==="base"?data.sections:(data.tabs?.find(t=>t.id===tabId)?.sections??[])}
export function replaceCharacterBlocks(data,blocks,tabId="base"){return tabId==="base"?{...data,sections:blocks}:{...data,tabs:data.tabs?.map(t=>t.id===tabId?{...t,sections:blocks}:t)}}
export function moveCharacterComponent(data,id,targetBlock,beforeId,tabId="base"){if(id===beforeId)return data;const blocks=characterBlocks(data,tabId),component=blocks.flatMap(b=>b.contents??[]).find(c=>c.id===id);if(!component||!blocks.some(b=>b.id===targetBlock))throw Error("找不到組件或目標區塊；原資料已保留。");const next=blocks.map(b=>({...b,contents:(b.contents??[]).filter(c=>c.id!==id)})),target=next.find(b=>b.id===targetBlock),index=beforeId?target.contents.findIndex(c=>c.id===beforeId):-1;target.contents.splice(index<0?target.contents.length:index,0,component);return replaceCharacterBlocks(data,next,tabId)}
export function reorderCharacterBlock(data,id,beforeId,tabId="base"){if(id===beforeId)return data;const blocks=characterBlocks(data,tabId),block=blocks.find(b=>b.id===id);if(!block)throw Error("找不到區塊");const rest=blocks.filter(b=>b.id!==id),index=beforeId?rest.findIndex(b=>b.id===beforeId):-1;rest.splice(index<0?rest.length:index,0,block);return replaceCharacterBlocks(data,rest,tabId)}
export function updateCharacterComponent(data,id,value,tabId="base"){if(id!==value.id)throw Error("組件 ID 不可改變");return replaceCharacterBlocks(data,characterBlocks(data,tabId).map(b=>({...b,contents:b.contents?.map(c=>c.id===id?value:c)})),tabId)}
export function newCharacterComponent(type,id=crypto.randomUUID()){if(!TYPES.has(type))throw Error("未知的組件類型");const value={id,type,title:CHARACTER_COMPONENT_TYPES.find(x=>x.type===type)?.label??"組件",size:{span:4}};
 if(type==="key_value")value.keyValues=[{id:crypto.randomUUID(),key:"欄位",value:""}];if(type==="rich_text")value.richText="";if(type==="tags")value.tags=[];
 if(type==="stats"||type==="radar")value.stats=type==="radar"?[{id:crypto.randomUUID(),label:"維度一",value:0,max:5},{id:crypto.randomUUID(),label:"維度二",value:0,max:5},{id:crypto.randomUUID(),label:"維度三",value:0,max:5}]:[{id:crypto.randomUUID(),label:"分數",value:0,max:100}];
 if(type==="rating")value.ratings=[{label:"評分",value:0}];if(type==="tendency")value.tendency=[{left:"左",right:"右",value:50}];
 if(type==="statistics"){value.tableId=crypto.randomUUID();value.tableColumns=[{id:crypto.randomUUID(),label:"項目",type:"text"},{id:crypto.randomUUID(),label:"介紹",type:"long_text"},{id:crypto.randomUUID(),label:"數值",type:"number"}];value.statistics=[];}if(type==="formula")value.formula="0";if(type==="relations")value.relations=[];if(type==="palette")value.palette=[];if(type==="gallery"){value.gallery=[];value.galleryAssetIds=[]}if(type==="links")value.externalLinks=[];if(type==="music")value.music=[];if(type==="map"){value.mapId=null;value.mapView={display:"terrain",style:"natural",overlays:{},detailsExpanded:false};value.size={span:12};}return value;
}
export const CHARACTER_TABLE_TYPES=Object.freeze([
 ["text","短文字"],["long_text","長文字"],["number","數值"],["formula","公式"],
 ["checkbox","核取方塊"],["color","色票"],["image","圖片"],["dice","骰子表達式"],["option","選項"],
]);
const TABLE_TYPES=new Set(CHARACTER_TABLE_TYPES.map(([type])=>type));
const FIELD_TYPES=new Set([...TABLE_TYPES,"date"]);
export function stabilizeCharacterFields(data){
 const fieldDefinitions={...(data.fieldDefinitions??{})},fieldValues={...(data.fieldValues??{})};
 if(data.blocks_version===2){for(const [id,definition] of Object.entries(fieldDefinitions)){const value=fieldValues[id];if(definition.type==="text"&&value!==""&&value!==null&&value!==undefined&&Number.isFinite(Number(value)))fieldDefinitions[id]={...definition,type:"number"};}}
 const define=(id,label,type,value,extra={})=>{
  const fieldId=String(id||crypto.randomUUID());
  const current=fieldDefinitions[fieldId]??{};
  fieldDefinitions[fieldId]={...current,...extra,id:fieldId,label:String(current.label??label??"欄位"),type:FIELD_TYPES.has(current.type)?current.type:type};
  if(!Object.hasOwn(fieldValues,fieldId)&&value!==undefined)fieldValues[fieldId]=value;
  return fieldId;
 };
 const stabilizeComponent=component=>{
  const next={...component};
  if(Array.isArray(next.keyValues))next.keyValues=next.keyValues.map((entry,index)=>{
   const id=String(entry.id||component.id+":field:"+index),raw=entry.fieldId?fieldValues[entry.fieldId]:entry.value,type=entry.fieldId?(fieldDefinitions[entry.fieldId]?.type??(raw!==""&&raw!==null&&raw!==undefined&&Number.isFinite(Number(raw))?"number":"text")):(raw!==""&&raw!==null&&raw!==undefined&&Number.isFinite(Number(raw))?"number":"text"),fieldId=define(entry.fieldId||id,entry.key,type,entry.fieldId?undefined:entry.value);
   return {id,fieldId};
  });
  if(Array.isArray(next.stats))next.stats=next.stats.map((entry,index)=>{
   const id=String(entry.id||component.id+":stat:"+index),current=fieldDefinitions[entry.fieldId||id]??{},fieldId=define(entry.fieldId||id,entry.label,"number",entry.fieldId?undefined:(entry.value===""?"":Number(entry.value??0)),{max:current.max??(Number(entry.max)>0?Number(entry.max):100),unit:current.unit??entry.unit??""});
   return {id,fieldId};
  });
  if(next.richText!==undefined||next.richTextFieldId){
   const fieldId=define(next.richTextFieldId||component.id+":rich-text",component.title||"長文","long_text",next.richTextFieldId?undefined:next.richText??"");
   next.richTextFieldId=fieldId;delete next.richText;
  }
  if(Array.isArray(next.tags))next.tags=next.tags.map((entry,index)=>{
   const legacy=typeof entry==="string"?{value:entry}:entry,id=String(legacy.id||component.id+":tag:"+index);
   const fieldId=define(legacy.fieldId||id,"標籤","text",legacy.fieldId?undefined:legacy.value??"");
   return {id,fieldId};
  });
  if(Array.isArray(next.ratings))next.ratings=next.ratings.map((entry,index)=>{
   const id=String(entry.id||component.id+":rating:"+index),fieldId=define(entry.fieldId||id,entry.label,"number",entry.fieldId?undefined:Number(entry.value??0),{max:5});
   return {id,fieldId};
  });
  if(Array.isArray(next.tendency))next.tendency=next.tendency.map((entry,index)=>{
   const id=String(entry.id||component.id+":tendency:"+index),current=fieldDefinitions[entry.fieldId||id]??{},fieldId=define(entry.fieldId||id,(current.left??entry.left??"左")+"／"+(current.right??entry.right??"右"),"number",entry.fieldId?undefined:Number(entry.value??50),{left:current.left??entry.left??"左",right:current.right??entry.right??"右",max:100});
   return {id,fieldId};
  });
  if(Array.isArray(next.relations))next.relations=next.relations.map((entry,index)=>{
   const id=String(entry.id||component.id+":relation:"+index);
   const targetNameFieldId=define(entry.targetNameFieldId||id+":target","對象","text",entry.targetNameFieldId?undefined:entry.targetName??"");
   const relationTypeFieldId=define(entry.relationTypeFieldId||id+":type","關係","text",entry.relationTypeFieldId?undefined:entry.relationType??"");
   const descriptionFieldId=define(entry.descriptionFieldId||id+":description","描述","long_text",entry.descriptionFieldId?undefined:entry.description??"");
   return {id,targetNameFieldId,relationTypeFieldId,descriptionFieldId};
  });
  if(Array.isArray(next.palette))next.palette=next.palette.map((entry,index)=>{
   const id=String(entry.id||component.id+":color:"+index),fieldId=define(entry.fieldId||id,entry.label,"text",entry.fieldId?undefined:entry.color??"");
   return {id,fieldId};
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
     return {id,cells};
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
 return normalized;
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
   for(const component of block.contents??[]){check(component.id,"元件");
    if(component.size){const {span,height}=component.size;if(!Number.isInteger(span)||span<4||span>12||(height!==undefined&&(!Number.isFinite(height)||height<120||height>1600)))throw Error("組件尺寸不合法");}
   }
  }
 }
 for(const devices of Object.values(data.componentLayouts??{})){
  for(const [device,position] of Object.entries(devices??{})){
   const columns={desktop:12,tablet:6,phone:4}[device];
   if(typeof columns!=="number"||!position||!Number.isInteger(position.x)||position.x<0||
      !Number.isInteger(position.y)||position.y<0||position.y>4096||!Number.isInteger(position.w)||position.w<1||
      position.x+position.w>columns||(position.height!=null&&(!Number.isInteger(position.height)||position.height<80||position.height>1600)))
    throw Error("元件網格位置不合法");
  }
 }
 if(data.basicBlock?.enabled&&typeof data.basic?.name!=="string")throw Error("名字格式不合法");
 if(data.blocks_version!==3)return;
 for(const [id,definition] of Object.entries(data.fieldDefinitions??{})){
  if(id!==definition.id)throw Error("欄位定義 ID 不一致；未儲存。");
  if(!FIELD_TYPES.has(definition.type))throw Error("欄位資料類型不合法");
  if(definition.type==="number"&&definition.max!==undefined&&(!Number.isFinite(definition.max)||definition.max<=0))throw Error("數值上限不合法");
  const value=data.fieldValues?.[id];if(definition.type==="number"&&value!==undefined&&value!==""&&(!Number.isFinite(Number(value))))throw Error("數值欄位只接受有效數值。");
 }
 for(const id of Object.keys(data.fieldValues??{}))if(!data.fieldDefinitions?.[id])throw Error("存在沒有定義的欄位值；未儲存。");
 for(const component of componentsIn(data)){
  const requireField=(fieldId,type)=>{
   const definition=data.fieldDefinitions?.[fieldId];if(!definition)throw Error("元件引用不存在的欄位；未儲存。");
   if(type&&definition.type!==type)throw Error("欄位類型與元件不一致；未儲存。");
  };
  for(const entry of [...(component.keyValues??[]),...(component.stats??[])]){check(entry.id,"元件資料");requireField(entry.fieldId,component.type==="key_value"?undefined:"number");}
  for(const entry of [...(component.tags??[]),...(component.ratings??[]),...(component.tendency??[]),...(component.palette??[])]){check(entry.id,"元件資料");requireField(entry.fieldId,component.tags? "text":component.palette?"text": "number");}
  for(const entry of [...(component.gallery??[]),...(component.externalLinks??[]),...(component.music??[])]){check(entry.id,"元件資料");requireField(entry.labelFieldId,"text");requireField(entry.urlFieldId,"text");}
  for(const entry of component.relations??[]){check(entry.id,"元件資料");requireField(entry.targetNameFieldId,"text");requireField(entry.relationTypeFieldId,"text");requireField(entry.descriptionFieldId,"long_text");}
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
 const refers=formula=>typeof formula==="string"&&[...formula.matchAll(/@\{([^{}]+)\}|@([A-Za-z0-9_:-]+)/g)]
  .some(([,braced,bare])=>(braced??bare)===id);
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

export function characterFieldDefinition(data,id){return data.fieldDefinitions?.[id]??null}
export function characterFieldValue(data,id){return Object.hasOwn(data.fieldValues??{},id)?data.fieldValues[id]:undefined}
export function updateCharacterFieldValue(data,id,value){
 const definition=characterFieldDefinition(data,id);if(!definition)throw Error("找不到欄位定義；原資料已保留。");
 if(definition.type==="number"&&value!==""&&(!Number.isFinite(Number(value))))throw Error("數值欄位只接受有效數值。");
 const normalized=definition.type==="number"&&value!==""?Number(value):value;
 return {...data,fieldValues:{...(data.fieldValues??{}),[id]:normalized}};
}
export function updateCharacterFieldDefinition(data,id,patch){
 const current=characterFieldDefinition(data,id);if(!current)throw Error("找不到欄位定義；原資料已保留。");
 const next={...current,...patch,id};if(!FIELD_TYPES.has(next.type))throw Error("欄位資料類型不合法");
 if(next.type==="number"&&next.max!==undefined&&(!Number.isFinite(Number(next.max))||Number(next.max)<=0))throw Error("數值上限不合法");
 return {...data,fieldDefinitions:{...(data.fieldDefinitions??{}),[id]:next}};
}
export function duplicateCharacterComponent(data, component, {shareValues=false}={}){
 const duplicate=structuredClone(component);
 const id=()=>crypto.randomUUID();
 const ids=new Map(), definitions={}, values={};
 const copyId=key=>{
  if(!ids.has(key))ids.set(key,id());
  return ids.get(key);
 };
 duplicate.id=copyId(component.id);
 const fieldId=source=>{
  if(shareValues||!data.fieldDefinitions?.[source])return source;
  const next=copyId(source);
  const definition=data.fieldDefinitions[source];
  definitions[next]={...definition,id:next,...Object.fromEntries(
   ["tableId","rowId","columnId"].filter(key=>definition[key]).map(key=>[key,copyId(definition[key])]))};
  if(Object.hasOwn(data.fieldValues??{},source))values[next]=structuredClone(data.fieldValues[source]);
  return next;
 };
 for(const key of ["keyValues","stats","tags","ratings","tendency","palette","relations","gallery","externalLinks","music"]){
  if(!duplicate[key])continue;
  duplicate[key]=duplicate[key].map(entry=>({...entry,id:copyId(entry.id),...Object.fromEntries(
   Object.entries(entry).filter(([name])=>name==="fieldId"||name.endsWith("FieldId")).map(([name,value])=>[name,fieldId(value)]))}));
 }
 if(duplicate.richTextFieldId)duplicate.richTextFieldId=fieldId(duplicate.richTextFieldId);
 if(duplicate.type==="statistics"){
  duplicate.tableId=copyId(component.tableId);
  duplicate.tableColumns=duplicate.tableColumns.map(column=>({...column,id:copyId(column.id)}));
  duplicate.statistics=duplicate.statistics.map(row=>({id:copyId(row.id),cells:Object.fromEntries(
   Object.entries(row.cells??{}).map(([column,field])=>[copyId(column),fieldId(field)]))}));
  for(const column of duplicate.tableColumns){
   if(column.formula)column.formula=column.formula.replace(/@\{([^{}]+)\}/g,(match,source)=>ids.has(source)?"@{"+ids.get(source)+"}":match);
  }
 }
 return {duplicate,data:{...data,fieldDefinitions:{...data.fieldDefinitions,...definitions},fieldValues:{...data.fieldValues,...values}}};
}
function tokenizeFormula(source){
 if(source.length>4096)throw Error("公式過於複雜");
 const tokens=[];let offset=0;
 while(offset<source.length){
  const rest=source.slice(offset);if(/^\s+/.test(rest)){offset+=rest.match(/^\s+/)[0].length;continue;}
  const number=rest.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i);
  if(number){tokens.push({type:"number",value:Number(number[0])});offset+=number[0].length;continue;}
  const ref=rest.match(/^@\{([^{}]+)\}/);
  if(ref){tokens.push({type:"reference",value:ref[1]});offset+=ref[0].length;continue;}
  const legacy=rest.match(/^@([A-Za-z0-9_:-]+)/);
  if(legacy){tokens.push({type:"reference",value:legacy[1]});offset+=legacy[0].length;continue;}
  const fn=rest.match(/^(SUM|MIN|MAX|AVG|FLOOR)\b/i);
  if(fn){tokens.push({type:"function",value:fn[1].toUpperCase()});offset+=fn[0].length;continue;}
  const char=rest[0];if("+-*/(),".includes(char)){tokens.push({type:char});if(tokens.length>512)throw Error("公式過於複雜");offset++;continue;}
  throw Error("公式含有不支援的字元");
 }
 return tokens;
}
function evaluateFormulaExpression(source,resolve){
 const tokens=tokenizeFormula(source);let cursor=0;
 const primary=()=>{
  const token=tokens[cursor++];
  if(!token)throw Error("公式不完整");
  if(token.type==="number")return token.value;
  if(token.type==="reference")return resolve(token.value);
  if(token.type==="+"||token.type==="-"){const value=primary();return token.type==="-"?-value:value;}
  if(token.type==="("){const value=expression();if(tokens[cursor++]?.type!==")")throw Error("公式括號不完整");return value;}
  if(token.type==="function"){
   if(tokens[cursor++]?.type!=="(")throw Error("函式後必須使用括號");
   const values=[expression()];while(tokens[cursor]?.type===","){cursor++;values.push(expression());}
   if(tokens[cursor++]?.type!==")")throw Error("函式括號不完整");
   if(!values.length)throw Error("函式至少需要一個數值參數");
   if(token.value==="FLOOR"){if(values.length!==1)throw Error("FLOOR 只接受一個參數");return Math.floor(values[0]);}
   if(token.value==="SUM")return values.reduce((sum,value)=>sum+value,0);
   if(token.value==="MIN")return Math.min(...values);
   if(token.value==="MAX")return Math.max(...values);
   return values.reduce((sum,value)=>sum+value,0)/values.length;
  }
  throw Error("公式語法不正確");
 };
 const term=()=>{let value=primary();while(tokens[cursor]?.type==="*"||tokens[cursor]?.type==="/"){const op=tokens[cursor++].type,right=primary();if(op==="/"&&right===0)throw Error("公式不可除以 0");value=op==="*"?value*right:value/right;}return value;};
 const expression=()=>{let value=term();while(tokens[cursor]?.type==="+"||tokens[cursor]?.type==="-"){const op=tokens[cursor++].type,right=term();value=op==="+"?value+right:value-right;}return value;};
 const value=expression();if(cursor!==tokens.length||!Number.isFinite(value))throw Error("公式結果不是有效數值");return value;
}
export function evaluateCharacterFormulas(data){
 const fields=new Map(),formulas=new Map();
 for(const [id,value] of Object.entries(data.fieldValues??{})){
  const definition=data.fieldDefinitions?.[id];if(definition?.type!=="number"||definition.orphaned||value===""||value===null||value===undefined)continue;
  const numeric=Number(value);if(Number.isFinite(numeric))fields.set(id,numeric);
 }
 for(const component of componentsIn(data)){
  if(component.type==="formula")formulas.set(component.id,{source:String(component.formula??"")});
  const table=materializeCharacterTable(data,component);
  if(table?.type==="statistics")for(const row of table.statistics??[]){
   for(const column of table.tableColumns??[]){
    const field=row.cells?.[column.id];
    if(column.type==="formula"&&field&&!data.fieldDefinitions?.[field]?.orphaned)
     formulas.set(field,{source:String(column.formula??""),row:row.cells});
   }
  }
 }
 const results=new Map();
 const resolve=(id,stack)=>{
  if(stack.has(id))throw Error("偵測到公式循環引用");
  if(formulas.has(id)){
   if(stack.size>128)throw Error("公式引用層級過深");
   const formula=formulas.get(id),next=new Set(stack);next.add(id);
   return evaluateFormulaExpression(formula.source,ref=>resolve(formula.row?.[ref]??ref,next));
  }
  if(!fields.has(id))throw Error("找不到欄位識別碼，或欄位已移除、不是數值或沒有值："+id);
  return fields.get(id);
 };
 for(const id of formulas.keys())try{results.set(id,{value:resolve(id,new Set())});}catch(error){results.set(id,{error:error.message});}
 return results;
}
