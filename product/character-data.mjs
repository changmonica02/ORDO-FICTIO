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
 const data=normalizeCharacterBlocks({basic:{name:String(item.title??""),customFields:fields.map((field,index)=>({id:String(field.id||`legacy-custom:${item.id}:${index}`),key:String(field.label??""),value:String(field.value??"")}))},
  sections,tabs:[],legacyCharacterSnapshot:legacy},item.id);
 validateCharacterBlocks(data);
 return data;
}
export function withCharacterData(item,data){
 if(item?.kind!=="character"&&item?.kind!=="template")throw new TypeError("此作品不能儲存角色卡資料");
 validateCharacterBlocks(data);
 return {...item,character_data:structuredClone(data)};
}
