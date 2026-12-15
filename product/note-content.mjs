import {migrateNoteMathComponent} from './note-math.mjs';
import {legacyNoteTable,noteText} from './note-format.mjs';
import {stabilizeCharacterFields,validateCharacterBlocks,materializeCharacterTable} from './character-blocks.mjs';

// Persist only component-owned content. The existing renderer receives a temporary
// normalized projection; its field IDs are private to each component/entry.
export function upgradeNoteGrid(source){
 if(source.noteGridColumns===72)return source;
 const componentLayouts=Object.fromEntries(Object.entries(source.componentLayouts??{}).map(([id,position])=>[id,{...position,...Object.fromEntries(['x','y','w','h'].filter(key=>Number.isFinite(position[key])).map(key=>[key,position[key]*2]))}]));
 const pageAnnotations=Object.fromEntries(Object.entries(source.pageAnnotations??{}).map(([id,shapes])=>[id,shapes.map(shape=>({...shape,points:shape.points.map(([x,y])=>[x*2,y*2])}))]));
 return {...source,noteGridColumns:72,componentLayouts,pageAnnotations};
}
export function noteEditorData(source){
 const data=upgradeNoteGrid(structuredClone(source));
 if(data.noteContentVersion!==1)return stabilizeCharacterFields({...data,noteIndependent:true});
 const fieldDefinitions={},fieldValues={};
 const visit=component=>{
  const next=migrateNoteMathComponent({...component},data.noteMathSyntaxVersion!==1);
  const slots=next.localFields??{};delete next.localFields;
  for(const [id,slot] of Object.entries(slots)){
   fieldDefinitions[id]={...slot.definition,id,sourceComponentId:undefined,sourceEntryId:undefined};
   if(Object.hasOwn(slot,'value'))fieldValues[id]=slot.value;
  }
  if(next.contents)next.contents=next.contents.map(visit);
  return next;
 };
 const {noteContentVersion,...rest}=data;
 return stabilizeCharacterFields({...rest,noteMathSyntaxVersion:1,noteIndependent:true,fieldDefinitions,fieldValues,tableCollections:{},sections:(data.sections??[]).map(visit),tabs:(data.tabs??[]).map(tab=>({...tab,sections:(tab.sections??[]).map(visit)}))});
}
export function serializeNoteContent(source){
 const data=source.noteContentVersion===1?noteEditorData(source):stabilizeCharacterFields(upgradeNoteGrid(structuredClone(source)));
 const results=new Set();
 const visit=component=>{
  // Legacy reference tables are materialized as independent copies.
  let next=component.type==='table_view'?materializeCharacterTable(data,component):component;
  if(!next)return {...component,type:'plain_text',plainText:'原表格來源已不存在',tableId:undefined};
  next=migrateNoteMathComponent({...next},data.noteMathSyntaxVersion!==1);
  if(next.type==='statistics'){const {tableColumns,statistics,tableId,localFields,...rest}=next;return {...rest,type:'note_table',noteTable:legacyNoteTable(next,data.fieldValues)};}
  if(['plain_text','rich_text','heading'].includes(next.type)){const {plainText,richTextFieldId,richText,localFields,...rest}=next;const value=next.type==='heading'?next.title:next.type==='rich_text'?data.fieldValues[richTextFieldId]??richText??'':plainText??'';return {...rest,type:'note_text',showTitle:next.type==='rich_text'&&next.showTitle!==false,runs:noteText(value,{role:next.type==='heading'?'title':'body',bold:next.appearance?.textWeight===700,color:next.appearance?.textColor})};}
  if(next.type==='formula')return {...next,type:'plain_text',plainText:next.formula??'',formula:undefined};
  const localFields={};
  const slot=(old,entry,key)=>{
   if(!old)return old;
   const id=component.id+':local:'+entry+':'+key;
   const definition=data.fieldDefinitions?.[old];
   if(!definition)return old;
   const {sourceComponentId,sourceEntryId,orphaned,...metadata}=definition;
   const value=Object.hasOwn(data.fieldValues??{},old)?structuredClone(data.fieldValues[old]):undefined;
   localFields[id]={definition:{...metadata,id},...(value!==undefined?{value}:{})};
   return id;
  };
  for(const key of ['keyValues','stats','ratings','tendency','tagGroups','quadrants','gallery','externalLinks','music']){
   if(!Array.isArray(next[key]))continue;
   next[key]=next[key].map((entry,index)=>{
    if(typeof entry!=='object'||!entry)return entry;
    const copy={...entry};
    for(const [name,id] of Object.entries(entry))if(name==='fieldId'||name.endsWith('FieldId'))copy[name]=slot(id,key+':'+(entry.id??index),name);
    return copy;
   });
  }
  if(next.richTextFieldId)next.richTextFieldId=slot(next.richTextFieldId,'rich','richTextFieldId');
  if(next.type==='statistics'){
   if(component.type==='table_view'){
    next.tableId=component.id+':table';
    next.tableColumns=(next.tableColumns??[]).map(c=>({...c,id:component.id+':'+c.id}));
    const original=next.statistics??[];
    next.statistics=original.map(row=>({...row,id:component.id+':'+row.id,cells:Object.fromEntries(Object.entries(row.cells??{}).map(([col,id])=>[component.id+':'+col,id]))}));
   }
   const formulaColumns=new Set((next.tableColumns??[]).filter(c=>c.type==='formula').map(c=>c.id));
   next.tableColumns=(next.tableColumns??[]).map(c=>formulaColumns.has(c.id)?{...c,type:'text',formula:undefined}:c);
   next.statistics=(next.statistics??[]).map(row=>({...row,cells:Object.fromEntries(Object.entries(row.cells??{}).map(([col,id])=>{
    const newId=slot(id,'row:'+row.id,col);
    if(localFields[newId]){
     localFields[newId].definition={...localFields[newId].definition,tableId:next.tableId,rowId:row.id,columnId:col};
     if(formulaColumns.has(col))localFields[newId].definition.type='text';
    }
    return [col,newId];
   }))}));
  }
  if(next.contents)next.contents=next.contents.map(visit);
  if(Object.keys(localFields).length)next.localFields=localFields;else delete next.localFields;
  return next;
 };
 const {fieldDefinitions,fieldValues,tableCollections,noteIndependent,noteContentVersion,wardrobe,media,...rest}=data;
 return {...rest,noteContentVersion:1,noteMathSyntaxVersion:1,wardrobePage:false,sections:(data.sections??[]).map(visit),tabs:(data.tabs??[]).map(tab=>({...tab,sections:(tab.sections??[]).map(visit)}))};
}
export function independentNoteEditorData(data){
 // Normalize only at load/persistence boundary; preserve live selection IDs.
 return noteEditorData(serializeNoteContent(data));
}
