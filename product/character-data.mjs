import {normalizeCharacterBlocks,validateCharacterBlocks} from "./character-blocks.mjs";

export function createBlankCharacterData(item){
 const id=item?.id??crypto.randomUUID();
 return {blocks_version:1,layout:"single",basic:{name:String(item?.title??""),customFields:[]},
  basicBlock:{id:`basic:${id}`,enabled:true},sections:[],tabs:[]};
}

/** Read the NEXUS block format, converting legacy FICTIO fields without mutating the source. */
export function characterDataForItem(item){
 if(!item||item.kind!=="character"&&item.kind!=="template")throw new TypeError("此作品不是角色卡或角色模板");
 if(item.character_data){
  const data=normalizeCharacterBlocks(item.character_data,item.id);
  validateCharacterBlocks(data);
  return data;
 }
 const fields=Array.isArray(item.fields)?item.fields:[];
 const entries=fields.map((field,index)=>({id:String(field.id||`legacy-field:${item.id}:${index}`),type:"key_value",
  title:field.label||"自訂欄位",keyValues:[{key:field.label||"自訂欄位",value:String(field.value??"")}]}));
 if(item.body)entries.push({id:`legacy-body:${item.id}`,type:"rich_text",title:"正文",richText:String(item.body)});
 const sections=entries.length?[{id:`legacy-block:${item.id}`,type:"group",title:"角色資料",contents:entries}]:[];
 const legacy={title:item.title,body:item.body,fields:structuredClone(fields)};
 const data=normalizeCharacterBlocks({basic:{name:String(item.title??""),customFields:[]},
  sections,tabs:[],legacyCharacterSnapshot:legacy},item.id);
 validateCharacterBlocks(data);
 return data;
}
export function withCharacterData(item,data){
 if(item?.kind!=="character"&&item?.kind!=="template")throw new TypeError("此作品不能儲存角色卡資料");
 validateCharacterBlocks(data);
 return {...item,character_data:structuredClone(data)};
}

export function snapshotCharacterTemplate(source){
 const structure=section=>{
  const next={id:section.id,type:section.type,title:section.title};
  if(section.size)next.size=structuredClone(section.size);
  if(section.contents)next.contents=section.contents.map(structure);
  if(section.statisticHeaders)next.statisticHeaders={...section.statisticHeaders};
  if(section.keyValues)next.keyValues=section.keyValues.map(item=>({key:item.key,value:''}));
  if(section.richText!==undefined)next.richText='';
  if(section.tags)next.tags=[];
  if(section.stats)next.stats=section.stats.map(item=>({label:item.label,value:0,max:item.max}));
  if(section.ratings)next.ratings=section.ratings.map(item=>({label:item.label,value:0}));
  if(section.relations)next.relations=[];
  if(section.palette)next.palette=section.palette.map(item=>({label:item.label,color:''}));
  if(section.tendency)next.tendency=section.tendency.map(item=>({left:item.left,right:item.right,value:0}));
  if(section.statistics)next.statistics=section.statistics.map(item=>({label:item.label,description:item.description,count:0,unitWeight:0,unit:item.unit??''}));
  if(section.gallery)next.gallery=[];
  if(section.galleryAttachmentIds)next.galleryAttachmentIds=[];
  for(const key of ['externalLinks','music'])if(section[key])next[key]=section[key].map(item=>({label:item.label,url:''}));
  return next;
 };
 return {isTemplate:true,blocks_version:source.blocks_version,basicBlock:source.basicBlock?{...source.basicBlock}:undefined,
  layout:source.layout??'single',basic:{name:'',age:'',gender:'',race:'',avatarUrl:'',customFields:(source.basic?.customFields??[]).map(item=>({id:item.id,key:item.key,value:''}))},
  sections:(source.sections??[]).map(structure),tabs:source.tabs?.map(tab=>({id:tab.id,title:tab.title,sections:(tab.sections??[]).map(structure)}))??[]};
}
export function instantiateCharacterTemplate(source,itemId){
 const clean=snapshotCharacterTemplate(source);
 const instantiate=section=>({...section,id:crypto.randomUUID(),contents:section.contents?.map(instantiate)});
 return {...clean,isTemplate:false,templateSourceId:source.templateSourceId,world_id:null,basic:{...clean.basic,name:''},
  basicBlock:clean.basicBlock?{...clean.basicBlock,id:'basic:'+itemId}:undefined,
  sections:clean.sections.map(instantiate),
  tabs:clean.tabs.map(tab=>({...tab,id:crypto.randomUUID(),sections:tab.sections.map(instantiate)}))};
}
