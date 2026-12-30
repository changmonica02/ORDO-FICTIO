import {remapTable} from './character-table.mjs';
import {noteEditorData,serializeNoteContent,independentNoteEditorData} from './note-content.mjs';
import {isCardWork} from './model.mjs';
import {snapshotPageAppearance} from './character-appearance.mjs';
import {normalizeCharacterBlocks,validateCharacterBlocks,remapCharacterFormula} from "./character-blocks.mjs";

import {normalizeCharacterPages} from "./character-pages.mjs";

export function createBlankCharacterData(item){
 const id=item?.id??crypto.randomUUID();
 return {blocks_version:3,pagesVersion:1,basePageTitle:"未命名頁面",wardrobePage:true,basicFieldsConsolidated:true,basic:{name:String(item?.title??"")},basicBlock:{id:`basic:${id}`,enabled:false},sections:[{id:`page-root:${id}`,type:"group",title:"",showTitle:false,pageRoot:true,contents:[]}],tabs:[],componentLayouts:{},fieldDefinitions:{},fieldValues:{},tableCollections:{}};
}

function profilePayload(item, key) {
 let payload=item[key];
 while (payload?.kind===item.kind && Array.isArray(payload.fields) && payload[key] && typeof payload[key]==='object') {
  payload=payload[key];
 }
 return payload;
}

/** Read structured character data or initialize the current blank page model. */
export function characterDataForItem(item){
 if(!item||!isCardWork(item.kind)&&item.kind!=="template")throw new TypeError("此作品不是角色卡或角色模板");
 if(item.kind==='note'){
  const source=item.character_data?profilePayload(item,"character_data"):createBlankCharacterData(item);
  return independentNoteEditorData(source);
 }
 if(item.character_data){
  const blocks=normalizeCharacterBlocks(profilePayload(item,"character_data"),item.id);
   const data=item.templateCategory==="world"?blocks:normalizeCharacterPages(blocks,item.id);
  validateCharacterBlocks(data);
   return data;
 }
 return createBlankCharacterData(item);
}
export function withCharacterData(item,data){
 if(!isCardWork(item?.kind)&&item?.kind!=="template")throw new TypeError("此作品不能儲存角色卡資料");
 validateCharacterBlocks(data);
 return {...item,character_data:item.kind==='note'?serializeNoteContent(data):structuredClone(data)};
}

export function snapshotCharacterTemplate(source,{defaultFields}={}){
 const normalized=normalizeCharacterBlocks(source,source.id??"template");
 const structure=section=>{
  const next={id:section.id,type:section.type,title:section.title};
  if(section.subtitle!==undefined)next.subtitle=section.subtitle;
  if(section.titleNumber!==undefined)next.titleNumber=section.titleNumber;
  if(section.imageCaption!==undefined)next.imageCaption=section.imageCaption;
  if(section.type==='plain_text')next.plainText=section.plainText??'';
  if(section.size)next.size=structuredClone(section.size);
  if(section.type==='character_table'){next.grid=structuredClone(section.grid);for(const cell of next.grid.cells.flat())if(cell.type==='image'||cell.editable!==false&&cell.type!=='formula'&&!normalized.isTemplate&&!defaultFields?.includes(cell.id))cell.value=cell.type==='checkbox'?false:'';}
  if(section.tableAppearance)next.tableAppearance=structuredClone(section.tableAppearance);
  if(section.type==="stats"&&section.numericPresentation)next.numericPresentation=section.numericPresentation;
  if(section.appearance)next.appearance=structuredClone(section.appearance);
  if(section.type==='key_value'&&section.alignmentGroups)next.alignmentGroups=structuredClone(section.alignmentGroups);
  for(const key of ['layoutMode','columnCount','gap','showTitle','imageFit','imageAspectRatio','pageRoot'])
   if(Object.hasOwn(section,key))next[key]=section[key];
  if(section.tableId)next.tableId=section.tableId;
  if(section.type==="table_view"){
   next.collectionPresentation=section.collectionPresentation;
   next.collectionFilter=section.collectionFilter;
  }
  if(section.contents)next.contents=section.contents.map(structure);
  if(section.statisticHeaders)next.statisticHeaders={...section.statisticHeaders};
   if(section.keyValues)next.keyValues=section.keyValues.map(item=>({id:item.id,fieldId:item.fieldId??item.id,...(item.span?{span:item.span}:{}),...(typeof item.fullRow==='boolean'?{fullRow:item.fullRow}:{}),...(item.alignmentGroupId?{alignmentGroupId:item.alignmentGroupId}:{})}));
  if(section.type==='formula')next.formula=section.formula??'0';
  if(section.tagGroups)next.tagGroups=section.tagGroups.map(entry=>({id:entry.id,fieldId:entry.fieldId}));
  if(section.richTextFieldId)next.richTextFieldId=section.richTextFieldId;
  if(section.stats)next.stats=section.stats.map(item=>({id:item.id,fieldId:item.fieldId??item.id}));
  if(section.ratings)next.ratings=section.ratings.map(item=>({id:item.id,fieldId:item.fieldId??item.id}));
  if(section.tendency)next.tendency=section.tendency.map(item=>({id:item.id,fieldId:item.fieldId??item.id}));
  if(section.tableColumns)next.tableColumns=section.tableColumns.map(column=>({...column}));
  if(section.statistics)next.statistics=section.statistics.map(item=>structuredClone(item));
  if(section.gallery)next.gallery=section.gallery.map(item=>({...item}));
  if(section.galleryAttachmentIds)next.galleryAttachmentIds=[];
  if(section.galleryAssetIds)next.galleryAssetIds=[];
  if(section.externalLinks)next.externalLinks=section.externalLinks.map(item=>({...item}));
  if(section.music)next.music=section.music.map(({mediaSource,url,urlFieldId,...item})=>item);
  if(section.musicAppearance)next.musicAppearance=structuredClone(section.musicAppearance);
  return next;
 };
 const definitions=structuredClone(normalized.fieldDefinitions??{});
 const selected=new Set(defaultFields??(normalized.isTemplate?Object.keys(definitions):[]));
 const fieldValues=Object.fromEntries(Object.entries(definitions).map(([id,definition])=>[
  id,selected.has(id)&&!definition.orphaned&&definition.type!=="image"&&definition.type!=="formula"
   ? (normalized.fieldValues?.[id]??"") : "",
 ]));
 const pages=Object.fromEntries(["pagesVersion","basePageTitle","basePageHidden","basePageDeleted","wardrobePage","pageOrder"]
  .filter(key=>Object.hasOwn(normalized,key)).map(key=>[key,structuredClone(normalized[key])]));
  return {...pages,pageAppearance:snapshotPageAppearance(normalized),isTemplate:true,basicFieldsConsolidated:normalized.basicFieldsConsolidated,tableCollections:structuredClone(normalized.tableCollections??{}),componentLayouts:structuredClone(normalized.componentLayouts??{}),blocks_version:normalized.blocks_version,fieldDefinitions:definitions,fieldValues,basicBlock:normalized.basicBlock?{...normalized.basicBlock,...(normalized.basePageHidden?{enabled:false}:{})}:undefined,
  layout:normalized.layout??'single',basic:{name:'',age:'',gender:'',race:'',avatarUrl:'',customFields:(normalized.basic?.customFields??[]).map(item=>({id:item.id,key:item.key,value:''}))},
  sections:normalized.basePageHidden||normalized.basePageDeleted?[]:(normalized.sections??[]).map(structure),tabs:normalized.tabs?.filter(tab=>!normalized.hiddenPageIds?.includes(tab.id)).map(tab=>({id:tab.id,title:tab.title,...(tab.mediaCategory?{mediaCategory:tab.mediaCategory}:{}),sections:(tab.sections??[]).map(structure)}))??[]};
}
export function instantiateCharacterTemplate(source,itemId,idMap=new Map()){
 const clean=snapshotCharacterTemplate(source);
 const newId=id=>{if(!id)return crypto.randomUUID();if(idMap.has(id))return idMap.get(id);const next=crypto.randomUUID();idMap.set(id,next);return next};
 for(const id of Object.keys(clean.fieldDefinitions??{}))newId(id);
 const instantiate=section=>{
  const next={...section,id:newId(section.id)};
  if(section.type==='character_table'){for(const entry of [...section.grid.rows,...section.grid.columns,...section.grid.cells.flat()])newId(entry.id);}
  if(section.tableId)next.tableId=newId(section.tableId);
  if(section.tableColumns)next.tableColumns=section.tableColumns.map(column=>({...column,id:newId(column.id)}));
  for(const key of ["tagGroups","keyValues","stats"])if(Array.isArray(section[key]))next[key]=section[key].map(entry=>({...entry,id:newId(entry.id),fieldId:newId(entry.fieldId)}));
  for(const key of ["ratings","tendency"])if(Array.isArray(section[key]))next[key]=section[key].map(entry=>({...entry,id:newId(entry.id),fieldId:newId(entry.fieldId)}));
  for(const key of ["gallery","externalLinks","music"])if(Array.isArray(section[key]))next[key]=section[key].map(entry=>({...entry,id:newId(entry.id),...(entry.labelFieldId?{labelFieldId:newId(entry.labelFieldId)}:{}),...(entry.urlFieldId?{urlFieldId:newId(entry.urlFieldId)}:{})}));
  if(section.richTextFieldId)next.richTextFieldId=newId(section.richTextFieldId);
  if(section.statistics)next.statistics=section.statistics.map(row=>({...row,id:newId(row.id),
   cells:Object.fromEntries(Object.entries(row.cells??{}).map(([columnId,fieldId])=>[newId(columnId),newId(fieldId)])),
   ...(row.cellAppearance?{cellAppearance:Object.fromEntries(Object.entries(row.cellAppearance)
    .map(([column,appearance])=>[newId(column),appearance]))}:{})}));
  if(section.contents)next.contents=section.contents.map(instantiate);
  return next;
 };
 const sections=clean.sections.map(instantiate);
 const tabs=clean.tabs.map(tab=>({...tab,id:newId(tab.id),sections:tab.sections.map(instantiate)}));
 const remap=section=>{
  const remapFormula=source=>remapCharacterFormula(source,idMap);
  if(section.type==='character_table')section.grid=remapTable(section.grid,idMap);
  if(section.type==="formula"&&typeof section.formula==="string")section.formula=remapFormula(section.formula);
  for(const column of section.tableColumns??[])if(typeof column.formula==="string")column.formula=remapFormula(column.formula);
  for(const child of section.contents??[])remap(child);
 };
 const collections=Object.entries(clean.tableCollections).map(([tableId,collection])=>
  instantiate({...collection,id:tableId,tableId}));
 for(const block of sections)remap(block);
 for(const tab of tabs)for(const block of tab.sections)remap(block);
 const tableCollections=Object.fromEntries(collections.map(target=>{
  remap(target);
  return [target.tableId,{title:target.title,tableColumns:target.tableColumns,statistics:target.statistics}];
 }));
 const fieldDefinitions=Object.fromEntries(Object.entries(clean.fieldDefinitions??{}).map(([id,definition])=>{const nextId=newId(id);return[nextId,{...definition,id:nextId,sourceComponentId:undefined,sourceEntryId:undefined,...(definition.tableId?{tableId:newId(definition.tableId)}:{}),...(definition.rowId?{rowId:newId(definition.rowId)}:{}),...(definition.columnId?{columnId:newId(definition.columnId)}:{})}]}));
 const fieldValues=Object.fromEntries(Object.entries(clean.fieldValues).map(([id,value])=>[newId(id),value]));
 return {...clean,pageAppearance:Object.fromEntries(Object.entries(clean.pageAppearance??{}).flatMap(([id,value])=>id==='base'?[[id,value]]:idMap.has(id)?[[idMap.get(id),value]]:[])),...(clean.pageOrder?{pageOrder:clean.pageOrder.flatMap(id=>id==="base"||id==="wardrobe"?[id]:idMap.has(id)?[idMap.get(id)]:[])}:{}),tableCollections,componentLayouts:Object.fromEntries(Object.entries(clean.componentLayouts).filter(([id])=>idMap.has(id)).map(([id,value])=>[idMap.get(id),value])),isTemplate:false,templateSourceId:source.templateSourceId,world_id:null,fieldDefinitions,fieldValues,
  basic:{...clean.basic,name:"",customFields:(clean.basic.customFields??[]).map(field=>({...field,id:newId(field.id)}))},
  basicBlock:clean.basicBlock?{...clean.basicBlock,id:"basic:"+itemId}:undefined,sections,tabs};
}
/** World documents share the NEXUS page/block engine but keep a distinct FICTIO field. */
export function worldDataForItem(item){
 if(!item||item.kind!=="world")throw new TypeError("此作品不是世界觀");
 if(item.world_data){
  const data=normalizeCharacterBlocks(profilePayload(item,"world_data"),item.id);
  validateCharacterBlocks(data);
  return data;
 }
 const fields=Array.isArray(item.fields)?item.fields:[];
 const entries=fields.map((field,index)=>({id:String(field.id||'legacy-world-field:'+item.id+':'+index),type:'key_value',
  title:field.label||'自訂欄位',keyValues:[{key:field.label||'自訂欄位',value:String(field.value??'')}]}));
 if(item.body)entries.push({id:'legacy-world-body:'+item.id,type:'rich_text',title:'世界觀正文',richText:String(item.body)});
 const sections=entries.length?[{id:'legacy-world-block:'+item.id,type:'group',title:'世界觀內容',contents:entries}]:[];
 const data=normalizeCharacterBlocks({basic:{name:String(item.title??''),customFields:[]},sections,tabs:[]},item.id);
 validateCharacterBlocks(data);
 return data;
}
export function withWorldData(item,data){
 if(item?.kind!=="world")throw new TypeError("此作品不是世界觀");
 validateCharacterBlocks(data);
 return {...item,world_data:structuredClone(data)};
}


/** Rewrite only the structured Drive references when creating an independent work. */
export function remapWorkAssets(item,{files,outfits}){
 const copy={...item,assets:item.assets.flatMap(file=>files.has(file.id)?[files.get(file.id)]:[])};
 if(isCardWork(item.kind)&&Object.hasOwn(item,'coverAssetId'))copy.coverAssetId=files.get(item.coverAssetId)?.id??null;
 if(item.kind==='novel'&&item.novel_settings?.coverAssetId)
  copy.novel_settings={...item.novel_settings,coverAssetId:files.get(item.novel_settings.coverAssetId)?.id??null};
 const key=item.kind==='world'?'world_data':isCardWork(item.kind)?'character_data':null;
 if(!key||!item[key])return copy;
 const data=key==='world_data'?worldDataForItem(item):characterDataForItem(item);
 const remap=block=>({...block,
  ...(block.contents?{contents:block.contents.map(remap)}:{}),
  ...(block.type==='character_table'?{grid:{...block.grid,cells:block.grid.cells.map(row=>row.map(cell=>cell.type==='image'?{...cell,value:files.get(cell.value)?.id??''}:cell))}}:{}),
  ...(block.galleryAssetIds?{galleryAssetIds:block.galleryAssetIds.flatMap(id=>files.has(id)?[files.get(id).id]:[])}:{}),
 });
 copy[key]={...data,basic:{...data.basic,...(data.basic.avatarAssetId?{avatarAssetId:files.get(data.basic.avatarAssetId)?.id??null}:{})},
  sections:data.sections.map(remap),tabs:(data.tabs??[]).map(tab=>({...tab,sections:tab.sections.map(remap)}))};
 if(data.media){
  copy[key].media=Object.fromEntries(['illustrations','misc'].map(category=>[
   category,(data.media[category]??[]).flatMap(id=>files.has(id)?[files.get(id).id]:[]),
  ]));
 }
 if(data.sideAppearance)copy[key].sideAppearance={fit:data.sideAppearance.fit==='contain'?'contain':'cover',leftAssetId:files.get(data.sideAppearance.leftAssetId)?.id??null,rightAssetId:files.get(data.sideAppearance.rightAssetId)?.id??null};
 if(data.pageAppearance)copy[key].pageAppearance=Object.fromEntries(Object.entries(data.pageAppearance).map(([id,value])=>[id,{...value,side:{...value.side,leftAssetId:files.get(value.side?.leftAssetId)?.id??null,rightAssetId:files.get(value.side?.rightAssetId)?.id??null}}]));
 copy[key].fieldValues={...data.fieldValues};
 for(const [id,definition] of Object.entries(data.fieldDefinitions??{})){
  if(definition.type==='image')copy[key].fieldValues[id]=files.get(data.fieldValues[id])?.id??'';
 }
 if(data.wardrobe){
  copy[key].wardrobe={...data.wardrobe,
   selectedOutfitId:data.wardrobe.selectedOutfitId??null,
   outfits:(data.wardrobe.outfits??[]).map(outfit=>({...outfit,
    assetIds:(outfit.assetIds??[]).flatMap(id=>files.has(id)?[files.get(id).id]:[]),
    coverAssetId:outfit.coverAssetId&&files.has(outfit.coverAssetId)?files.get(outfit.coverAssetId).id:null,
   }))};
 }
 if(item.kind==='note')copy[key]=serializeNoteContent(copy[key]);
 return copy;
}
