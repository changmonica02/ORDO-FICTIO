import {unifiedTableInspector} from './character-table-view.mjs';
import {selectedCells,tablesIn} from './character-table.mjs';
import {noteColorControl,lastNoteColor} from './note-colors.mjs';
import {NOTE_TOOL_GROUPS,noteToolLayer,isRetiredNoteComponent} from './note-tools.mjs';
import {renderNoteDiagram,mountNoteAnnotations} from './note-diagram-editor.mjs';
import {renderNoteComponent} from './note-editor.mjs';
import {isCardWork,kinds} from './model.mjs';
import {characterTagValues,characterTagValue,characterReferenceFields,characterSupportsReferences} from './character-blocks.mjs';
import {PAGE_THEMES,pageThemeColors,activePageThemeColors,pageComponentBackground,pageAppearance,updatePageAppearance} from './character-appearance.mjs';
import {imageDiagnostic as diag,imageDiagnosticError as diagError} from './image-diagnostics.mjs';
import {characterPages,removeCharacterPage,deleteCharacterPage,createCharacterMediaPage,characterMediaCategories} from "./character-pages.mjs";
import {
  CHARACTER_COMPONENT_TYPES, CHARACTER_TABLE_TYPES, CHARACTER_FORMULA_FUNCTIONS, duplicateCharacterComponent, materializeCharacterTable, characterBlocks, replaceCharacterBlocks,
  moveCharacterComponent, reorderCharacterBlock, updateCharacterComponent, updateCharacterNode, characterHierarchy,
  newCharacterComponent, evaluateCharacterFormulas, stabilizeCharacterFields, planCharacterDeletion,
  updateCharacterFieldValue, updateCharacterFieldDefinition, validateCharacterBlocks, characterFieldDependents, resizeCharacterFieldColumns, normalizePaletteValue, paletteBackground, characterAlignmentGroups, characterAlignmentChange, characterFieldArrangement, characterFieldArrangementChange, characterFieldLines,
} from './character-blocks.mjs';
import {NOTE_GRID_COLUMNS,noteComponentLayer,sameGridLayer,mountCharacterGrid,characterGridDrag,fitCharacterImageBox,readCharacterGridStyle,writeCharacterGridStyle} from './character-grid.mjs';
import {createActionMenu,closeActionMenu,bindActionMenu} from './action-menu.mjs';
import {dialogHeader,searchField,segmentedControl,showInterfaceDialog,choiceContent} from './interface.mjs';
import {renderCharacterComponent,fitCharacterInlineInput} from './character-view.mjs';

const node=(tag,text,props={})=>{const value=document.createElement(tag);if(text!=null)value.textContent=text;Object.assign(value,props);return value};
const selectedTabs=new Map();

// Only handle canvas commands; editable text and native browser shortcuts remain intact.
export function characterShortcut(event,{hasSelection=false,hasClipboard=false,hasTextSelection=false}={}){
 if(event.defaultPrevented||event.isComposing||event.altKey||event.target?.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"]),dialog,[role="dialog"]')||hasTextSelection)return null;
 const mod=event.ctrlKey||event.metaKey,key=String(event.key??'').toLowerCase();
 if(!mod&&!event.shiftKey&&key==='delete'&&hasSelection)return 'delete';
 if(!mod)return null;
 if(key==='z')return event.shiftKey?'redo':'undo';
 if(key==='y'&&!event.shiftKey)return 'redo';
 if(event.shiftKey)return null;
 if(key==='c'&&hasSelection)return 'copy';
 if(key==='x'&&hasSelection)return 'cut';
 if(key==='v'&&hasClipboard)return 'paste';
 if(key==='d'&&hasSelection)return 'duplicate';
 return null;
}
export function copyCharacterSelection(data,components,positions={}){
 return structuredClone({components,positions,fieldDefinitions:data.fieldDefinitions??{},fieldValues:data.fieldValues??{}});
}
export function pasteCharacterSelection(data,clipboard,tab,parentId,{columns=36,occupied=[]}={}){
 if(!clipboard?.components?.length)return {data,ids:[]};
 const group={id:crypto.randomUUID(),type:'group',contents:clipboard.components};
 // Duplicate the complete selection in one pass, preserving references between copied components.
 const snapshot={...data,fieldDefinitions:{...data.fieldDefinitions,...clipboard.fieldDefinitions},fieldValues:{...data.fieldValues,...clipboard.fieldValues}};
 const {duplicate,data:copy}=duplicateCharacterComponent(snapshot,group);
 const definitions={...data.fieldDefinitions},values={...data.fieldValues};
 for(const [id,definition] of Object.entries(copy.fieldDefinitions??{}))if(!Object.hasOwn(snapshot.fieldDefinitions,id))definitions[id]=definition;
 for(const [id,value] of Object.entries(copy.fieldValues??{}))if(!Object.hasOwn(snapshot.fieldValues,id))values[id]=value;
 const layouts={...data.componentLayouts};
 const sourceNodes=characterHierarchy(clipboard.components),newNodes=characterHierarchy(duplicate.contents);
 const rootIds=new Set(clipboard.components.map(component=>component.id));
 const rects=clipboard.components.map(component=>clipboard.positions[component.id]??{x:0,y:0,w:12,h:4});
 const minY=Math.min(...rects.map(rect=>rect.y??0));
 const top=Math.max(0,...occupied.map(rect=>rect.y+rect.h))+Number(occupied.length>0);
 sourceNodes.forEach((source,index)=>{
  const dest=newNodes[index],rect=clipboard.positions[source.id];
  if(rootIds.has(source.id)){
   const box=rect??{x:0,y:0,w:12,h:4};
   const w=Math.max(1,Math.min(columns,box.w??12));
   layouts[dest.id]={x:Math.max(0,Math.min(columns-w,box.x??0)),y:top+Math.max(0,(box.y??0)-minY),w,h:box.h??4,locked:false,fixed:false};
  }else if(rect)layouts[dest.id]={...rect,locked:false,fixed:false};
 });
 const next=updateCharacterNode({...data,fieldDefinitions:definitions,fieldValues:values,componentLayouts:layouts},parentId,parent=>({...parent,contents:[...(parent.contents??[]),...duplicate.contents]}),tab);
 return {data:next,ids:duplicate.contents.map(component=>component.id)};
}
export function characterCanvasMetrics(width,height,zoom){
 return {width:width*zoom,height:height*zoom,margin:width*.025};
}
export function characterReadPanTarget(target){
 return !target?.closest?.('button,a,input,textarea,select,summary,[contenteditable],[role="button"],[role="link"],[role="slider"],audio,video,.work-actions-menu');
}
export function characterDefaultZoom(desktop){return desktop?.5:1;}
export function characterReadZoom(desktop,editingZoom=characterDefaultZoom(desktop)){return desktop?editingZoom:1;}
// The visual viewport also shrinks on tablets whose layout is too wide for the mobile sheet.
export function characterKeyboardOpen({baseline,height,typing,wasOpen=false,scale=1}){
 if(Math.abs(scale-1)>.02)return wasOpen;
 return (typing||wasOpen)&&baseline-height>(wasOpen?60:120);
}
const field=(label,value,onChange,{tag='input',type='text',min,max,disabled=false,fieldId,choices=[]}={})=>{
  const wrap=node('label',null,{className:'character-editor-field'+(type==='checkbox'?'':' character-outlined-field interface-outlined-field')});
  const input=node(tag,null,tag==='input'?{type,disabled}:{disabled});
  if(tag==='select'){
    input.append(node('option','請選擇',{value:''}));
    for(const choice of choices)input.append(node('option',choice,{value:choice}));
  }
  if(type==='checkbox')input.checked=value===true;
  else input.value=value??'';
  if(fieldId)input.dataset.fieldId=fieldId;
  if(min!==undefined)input.min=min;
  if(max!==undefined)input.max=max;
  input.oninput=()=>onChange(type==='checkbox'?input.checked:
    ['number','range'].includes(type)?(input.value===''?'':Number(input.value)):input.value);
  wrap.append(node('span',label,{className:'character-editor-field-legend'+(type==='checkbox'?'':' interface-field-legend')}),input);
  return wrap;
};
const button=(label,onClick)=>{const value=node('button',label,{type:'button'});value.onclick=onClick;return value};
function noteLineWidthControl(onChange,{label='線寬',min=.01,max}={}){
 const field=node('div',null,{className:'note-line-width',role:'group',ariaLabel:label});
 const input=node('input',null,{type:'number',min,step:'any',inputMode:'decimal',ariaLabel:label});
 if(max!=null)input.max=max;
 let saved='';
 const submitted=()=>{
  const value=input.valueAsNumber;
  return Number.isFinite(value)?value:(saved===''?NaN:Number(saved));
 };
 const target=direction=>{
  const value=submitted();
  return direction>0?Math.floor(value)+1:Math.ceil(value)-1;
 };
 const inRange=value=>value>=min&&(max==null||value<=max);
 const apply=value=>{
  input.value=saved;
  if(Number.isFinite(value))onChange(Math.max(min,Math.min(max??Infinity,value)));
  syncButtons();
 };
 const adjust=direction=>{
  const next=target(direction);
  if(inRange(next))apply(next);
 };
 const stepButton=(text,label,direction)=>{
  const control=button(text,()=>adjust(direction));
  control.setAttribute('aria-label',label);
  control.title=label;
  control.onpointerdown=event=>event.preventDefault();
  return control;
 };
 const decrease=stepButton('−','減少'+label,-1);
 const increase=stepButton('＋','增加'+label,1);
 const syncButtons=()=>{
  decrease.disabled=!inRange(target(-1));
  increase.disabled=!inRange(target(1));
 };
 input.oninput=syncButtons;
 input.onchange=()=>apply(input.valueAsNumber);
 input.onkeydown=event=>{
  if(event.key==='Enter'){input.blur();return;}
  if(event.key==='ArrowUp'||event.key==='ArrowDown'){
   event.preventDefault();
   adjust(event.key==='ArrowUp'?1:-1);
  }
 };
 field.append(node('span','線寬',{className:'note-line-width-label'}),decrease,input,increase);
 return {field,update:value=>{
  const number=Number(value);
  const next=Number.isFinite(number)?String(Number(number.toFixed(3))):'';
  if(next!==saved)input.value=next;
  saved=next;
  syncButtons();
 }};
}

const group=(...children)=>{const value=node('div',null,{className:'character-editor-row'});value.append(...children);return value};
const typeIcons={note_graph:'radarChart',note_geometry:'draw',note_text:'text',note_table:'overview',note_math:'counter',
  key_value:'text',rich_text:'longText',tags:'tag',character_table:'overview',statistics:'overview',
  table_view:'list',formula:'counter',stats:'number',rating:'favorite',tendency:'horizontalMove',quadrant:'move',
  radar:'radarChart',palette:'draw',image:'image',gallery:'gallery',links:'link',music:'score',
  heading:'document',plain_text:'text',divider:'divider',group:'folder',columns:'columns',
  text:'text',long_text:'longText',number:'number',checkbox:'checkbox',date:'calendar',color:'draw',option:'list',
};
const menuIcons=[
  [/上移/,'up'],[/下移/,'down'],[/新增/,'add'],[/複製/,'copy'],[/移動/,'move'],
  [/刪除|移除/,'delete'],[/屬性|設定/,'settings'],
];
const dragNewType='application/x-fictio-new-component';
const fieldKinds=[['text','短文字'],['number','數值'],['checkbox','核取方塊'],
  ['date','日期'],['option','選項']];
const componentGroups=[
  ['資料與文字','Aa',['key_value','rich_text','tags','character_table'],[
    '在同一元件編排姓名、年齡等欄位','人物簡介或背景故事','依分類排列角色關鍵字','自由儲存格、公式與跨頁資料引用']],
  ['數值與樣式','∑',['stats','rating','tendency','quadrant','radar','palette'],[
    '顯示能力值或進度','記錄評價等級','呈現兩種特質的傾向','雙軸四象限座標圖','比較多項能力','整理角色配色']],
  ['圖片與連結','▧',['image','gallery','links','music'],[
    '放置立繪或參考圖','集中呈現多張圖片','附上外部參考','角色音樂與播放器']],
  ['版面','▤',['heading','plain_text','divider','group','columns'],[
    '為內容加入標題','自由排列單行或多行文字','在內容間劃出界線','將相關內容放在一起','以多欄排列內容']],
];
const clone=value=>structuredClone(value);
const tabSections=(data,tab)=>characterBlocks(data,tab);
const withBlocks=(data,blocks,tab)=>replaceCharacterBlocks(data,blocks,tab);
const isContainer=component=>['group','columns'].includes(component.type);
const childrenFor=(data,tab)=>characterHierarchy(tabSections(data,tab));
const appendTo=(data,tab,target,component)=>updateCharacterNode(data,target,
  current=>({...current,contents:[...current.contents,component]}),tab);

function touchReorder(handle,move,setDragging=()=>{}){
  let timer=null,ready=false,pointerId=null;
  handle.style.touchAction='none';
  handle.onpointerdown=event=>{
    if(event.pointerType==='mouse'||!event.isPrimary)return;
    pointerId=event.pointerId;ready=false;
    handle.setPointerCapture?.(pointerId);
    timer=setTimeout(()=>{ready=true;handle.classList.add('touch-dragging');setDragging(true);},300);
  };
  handle.onpointerup=event=>{
    if(event.pointerId!==pointerId)return;
    clearTimeout(timer);
    if(ready)move(event.clientX,event.clientY);
    if(ready)setDragging(false);
    handle.classList.remove('touch-dragging');ready=false;pointerId=null;
  };
  const cancel=()=>{
    clearTimeout(timer);
    if(ready)setDragging(false);
    handle.classList.remove('touch-dragging');ready=false;pointerId=null;
  };
  handle.onpointercancel=cancel;
  handle.onlostpointercapture=cancel;
}
function markDropTarget(target,event){
  const rect=target.getBoundingClientRect();
  target.dataset.dropPosition=event.clientY>rect.top+rect.height/2?'after':'before';
}
function clearDropTarget(target){delete target.dataset.dropPosition;}
function updateAt(data,tab,componentId,change){
  const component=childrenFor(data,tab).find(value=>value.id===componentId);
  if(!component)return data;
  return updateCharacterComponent(data,componentId,change(clone(component)),tab);
}
// Apply only the form's changes to the latest working component. Other inputs
// can have staged changes since this copy of the form was rendered.
function mergeFormChanges(base,next,current){
  if(Object.is(base,next))return current;
  if(Array.isArray(base)&&Array.isArray(next)&&Array.isArray(current)&&base.length===next.length)
    return next.map((value,i)=>mergeFormChanges(base[i],value,current[i]));
  if(base&&next&&current&&[base,next,current].every(value=>typeof value==='object'&&!Array.isArray(value))){
    const merged={...current};
    for(const key of Object.keys(base))if(!Object.hasOwn(next,key))delete merged[key];
    for(const key of Object.keys(next))merged[key]=mergeFormChanges(base[key],next[key],current[key]);
    return merged;
  }
  return next;
}
function formulaEditor(label,value,change,data,columns=[]){
  const expression=field(label,value,change,{tag:'textarea'});
  const input=expression.querySelector('textarea');
  const insert=node('select',null,{ariaLabel:'插入公式函式或欄位'});
  insert.append(node('option','選擇函式或欄位',{value:''}));
  const options=(label,entries)=>{
    if(!entries.length)return;
    const group=node('optgroup',null,{label});
    for(const [name,text] of entries)group.append(node('option',name,{value:text}));
    insert.append(group);
  };
  options('函式',CHARACTER_FORMULA_FUNCTIONS.map(name=>[name,name+'()']));
  options('同列欄位',columns.map(column=>[column.label,'@{'+column.id+'}']));
  const results=[];
  const collect=blocks=>{
    for(const block of blocks??[])for(const component of block.contents??[]){
      if(component.type==='formula')results.push([component.title,'@{'+component.id+'}']);
      collect(component.contents?[component]:[]);
    }
  };
  collect(data.sections);
  for(const tab of data.tabs??[])collect(tab.sections);
  options('公式結果',results);
  options('資料欄位',characterReferenceFields(data)
    .filter(definition=>!definition.orphaned&&['number','checkbox','option','formula'].includes(definition.type))
    .map(definition=>[definition.label,'@{'+definition.id+'}']));
  for(const [id,table] of Object.entries(data.tableCollections??{})){
    const fields=table.tableColumns.filter(column=>['number','checkbox','option','formula'].includes(column.type));
    options(table.title||'集合',fields.map(column=>[column.label,'${'+id+'|'+column.id+'}']));
  }
  return group(expression,insert,button('插入公式內容',()=>{
    const text=insert.value;
    if(!text)return;
    if(input.value==='0')input.value='';
    input.setRangeText(text,input.selectionStart,input.selectionEnd,'end');
    if(text.endsWith('()'))input.selectionStart=input.selectionEnd=input.selectionEnd-1;
    change(input.value);
    input.focus();
  }));
}
function itemForm(section,mode,onChange,data,assets=[],fieldActions={}){
  const host=node('div',null,{className:'character-edit-fields'});
  const structural=mode==='layout';
  const updateList=(key,index,patch)=>{
    const list=clone(section[key]??[]);
    list[index]=typeof patch==='function'?patch(list[index]):{...list[index],...patch};
    onChange({...section,[key]:list});
  };
  const add=(key,value)=>onChange({...section,[key]:[...(section[key]??[]),value]});
  const addField=(key,label,type,value='',extra={})=>{const id=crypto.randomUUID();fieldActions.onCreateField?.(id,label,type,value,extra);add(key,{id,fieldId:id});};
  const archiveField=fieldId=>fieldActions.onArchiveFields?.([fieldId]);
  const confirmReferences=ids=>{
    const dependencies=[...new Set(ids.flatMap(id=>characterFieldDependents(data,id,section.id)))];
    return true;
  };
  const binding=(id,type,change)=>{
    const select=node('select',null,{ariaLabel:'連結既有欄位'});
    select.append(node('option','連結既有欄位',{value:''}));
    for(const definition of characterReferenceFields(data)){
      if(definition.id===id||definition.orphaned||(type&&definition.type!==type))continue;
      select.append(node('option',definition.label,{value:definition.id}));
    }
    select.onchange=()=>{if(select.value)change(select.value);};
    return select;
  };
  const remove=(key,index)=>onChange({...section,[key]:section[key].filter((_,i)=>i!==index)});
  const row=(children,removeAction)=>{const wrap=node('div',null,{className:'character-editor-row'});wrap.append(...children);if(structural)wrap.append(button('移除',removeAction));host.append(wrap)};
  switch(section.type){
    case 'formula':{
      if(structural)host.append(formulaEditor('公式',section.formula??'',formula=>onChange({...section,formula}),data),
        node('p','SUMIF 使用條件欄、比較符號、目標值及加總欄。COUNTIF 使用前三項。比較符號請加上雙引號。'));
      break;
    }
    case 'palette':
    case 'key_value':
      (section.keyValues??[]).forEach((entry,i)=>{
        const id=entry.fieldId??entry.id,definition=data.fieldDefinitions?.[id]??{label:entry.key??'欄位',type:'text'};
        const typeSelect=node('select',null,{ariaLabel:'欄位資料類型'});
        for(const [value,label] of [
          ...CHARACTER_TABLE_TYPES.filter(([type])=>['text','long_text','number','checkbox','color','option'].includes(type)),
          ['date','日期'],
        ])typeSelect.append(node('option',label,{value}));
        typeSelect.value=definition.type??'text';
        typeSelect.onchange=()=>fieldActions.onDefinitionChange?.(id,{type:typeSelect.value});
        const type=definition.type;
        const valueField=field(definition.label,Object.hasOwn(data.fieldValues??{},id)?data.fieldValues[id]:entry.value,
          value=>fieldActions.onValueChange?.(id,value),{
          tag:type==='long_text'?'textarea':type==='option'?'select':'input',
          type:['number','checkbox','color','date'].includes(type)?type:'text',choices:definition.choices,
          disabled:structural,fieldId:id
        });
        if(!structural){row([valueField]);return;}
        row([
           field('欄位名稱',definition.label,label=>fieldActions.onDefinitionChange?.(id,{label})),
           typeSelect,
          ...(type==='option'?[field('選項（以頓號分隔）',(definition.choices??[]).join('、'),text=>
             fieldActions.onDefinitionChange?.(id,{choices:text.split('、').map(choice=>choice.trim()).filter(Boolean)}))]:[]),
        ],()=>remove('keyValues',i));
      });
      if(structural)host.append(button('新增欄位',()=>addField('keyValues','新欄位','text','')));
      break;
    case 'tags':{
      for(const entry of section.tagGroups??[]){const id=entry.fieldId;
        host.append(field('分類名稱',data.fieldDefinitions?.[id]?.label??'',label=>fieldActions.onDefinitionChange?.(id,{label})),field('標籤（每行一項）',data.fieldValues?.[id]??'',value=>fieldActions.onValueChange?.(id,value),{tag:'textarea',fieldId:id}));
      }break;
    }
    case 'plain_text':{
      host.append(field('文字內容',section.plainText??'',plainText=>onChange({...section,plainText}),{tag:'textarea'}));
      break;
    }
    case 'rich_text':{
      const id=section.richTextFieldId;
      const change=value=>id?fieldActions.onValueChange?.(id,value):onChange({...section,richText:value});
      const editor=field('文字內容',id?data.fieldValues?.[id]??'':section.richText??'',change,{tag:'textarea',disabled:structural,fieldId:id});
      host.append(editor);
      
      break;
    }
    case 'stats':case 'radar':
      if(structural&&section.type==='stats'){
        const style=node('select',null,{ariaLabel:'數值顯示'});
        for(const [value,label] of [['progress','進度條'],['number','數值'],['slider','滑桿'],['counter','計數器'],['uses','使用次數'],['ring','環形數值'],['compound','複合數值']])
          style.append(node('option',label,{value}));
        style.value=section.numericPresentation??'progress';
        style.onchange=()=>onChange({...section,numericPresentation:style.value});
        host.append(style);
      }
      (section.stats??[]).forEach((stat,i)=>{
        const id=stat.fieldId??stat.id,definition=data.fieldDefinitions?.[id]??{label:stat.label??'項目',max:stat.max??100};
        row([
          field('項目',definition.label,v=>fieldActions.onDefinitionChange?.(id,{label:v}),{disabled:!structural}),
          ...(structural&&!data.noteIndependent?[node('code',id??'未設定識別碼'),binding(id,'number',fieldId=>updateList('stats',i,{fieldId}))]:[]),
          field(definition.label,Object.hasOwn(data.fieldValues??{},id)?data.fieldValues[id]:stat.value,
            value=>fieldActions.onValueChange?.(id,value),{
              type:section.numericPresentation==='slider'&&!structural?'range':'number',
              min:0,max:definition.max??100,disabled:structural,fieldId:id
            }),
          ...(!structural&&['counter','uses'].includes(section.numericPresentation)?[-1,1].map(delta=>button(
            delta<0?'−':'＋',()=>{
              const control=host.querySelector('[data-field-id="'+CSS.escape(id)+'"]');
              const value=Number(control?.value??stat.value??0);
              fieldActions.onValueChange?.(id,Math.max(0,Math.min(definition.max??100,value+delta)));
            })):[]),
          field('上限',definition.max??100,v=>fieldActions.onDefinitionChange?.(id,{max:Number(v)}),{type:'number',min:1,disabled:!structural})
        ],()=>remove('stats',i));
      });
      if(structural)host.append(button('新增分數',()=>addField('stats','新項目','number',0,{max:100,unit:''})));
      break;
    case 'rating':
      (section.ratings??[]).forEach((entry,i)=>{
        const id=entry.fieldId??entry.id,definition=data.fieldDefinitions?.[id]??{label:entry.label??'評分'};
        row([
          field('項目',definition.label,value=>fieldActions.onDefinitionChange?.(id,{label:value}),{disabled:!structural}),
          field('評分（0–5）',data.fieldValues?.[id]??entry.value??0,value=>fieldActions.onValueChange?.(id,Math.max(0,Math.min(5,Number(value)||0))),{type:'number',min:0,max:5,disabled:structural})
        ],()=>{archiveField(id);remove('ratings',i)});
      });
      if(structural)host.append(button('新增評分',()=>addField('ratings','新評分','number',0,{max:5})));
      break;
    case 'tendency':
      (section.tendency??[]).forEach((entry,i)=>{
        const id=entry.fieldId??entry.id,definition=data.fieldDefinitions?.[id]??{left:entry.left,right:entry.right};
        row([
          field('左側',definition.left??'左',value=>fieldActions.onDefinitionChange?.(id,{left:value}),{disabled:!structural}),
          field('偏向（0–100）',data.fieldValues?.[id]??entry.value??50,value=>fieldActions.onValueChange?.(id,Math.max(0,Math.min(100,Number(value)||0))),{type:'number',min:0,max:100,disabled:structural}),
          field('右側',definition.right??'右',value=>fieldActions.onDefinitionChange?.(id,{right:value}),{disabled:!structural})
        ],()=>{archiveField(id);remove('tendency',i)});
      });
      if(structural)host.append(button('新增偏向',()=>addField('tendency','左／右偏向','number',50,{left:'左',right:'右',max:100})));
      break;
    case 'table_view':{
      const table=materializeCharacterTable(data,section);
      if(structural){
        const source=node('select',null,{ariaLabel:'來源資料表格'});
        source.append(node('option','選取來源表格',{value:''}));
        for(const [id,collection] of Object.entries(data.tableCollections??{}))source.append(node('option',collection.title||'自訂表格',{value:id}));
        source.value=section.tableId??'';
        source.onchange=()=>onChange({...section,tableId:source.value||null});
        const presentation=node('select',null,{ariaLabel:'集合呈現方式'});
        for(const [value,label] of [['table','表格'],['list','清單'],['cards','卡片']])presentation.append(node('option',label,{value}));
        presentation.value=section.collectionPresentation??'table';
        presentation.onchange=()=>onChange({...section,collectionPresentation:presentation.value});
        host.append(source,presentation,field('篩選包含文字',section.collectionFilter??'',value=>onChange({...section,collectionFilter:value.slice(0,200)})));
      }else if(table){
        for(const row of table.statistics??[]){
          const editable=table.tableColumns.filter(column=>column.editable!==false&&['text','long_text','number','dice'].includes(column.type));
          host.append(group(...editable.map(column=>{
            const id=row.cells?.[column.id];
            return field(column.label,data.fieldValues?.[id],value=>fieldActions.onValueChange?.(id,value),
              {type:column.type==='number'?'number':'text',tag:column.type==='long_text'?'textarea':'input',fieldId:id});
          })));
        }
      }
      break;
    }
    case 'statistics':{
      const columns=section.tableColumns??[],rows=section.statistics??[],tableFormulas=evaluateCharacterFormulas(data);
      const tableRowView=children=>{const wrap=node('div',null,{className:'character-editor-row'});wrap.append(...children);host.append(wrap);};
      if(structural){
        host.append(node('h4','表格欄位'));
        columns.forEach((column,index)=>{
          const typeSelect=node('select',null,{ariaLabel:'表格欄位類型'});
          for(const [value,label] of CHARACTER_TABLE_TYPES.filter(([type])=>!data.noteIndependent||type!=='formula'))typeSelect.append(node('option',label,{value}));
          typeSelect.value=column.type;typeSelect.onchange=()=>{
            const nextType=typeSelect.value;
            if(nextType==="number"&&rows.some(row=>{const id=row.cells?.[column.id],value=data.fieldValues?.[id];return value!==undefined&&value!==""&&!Number.isFinite(Number(value));})){
              alert("欄內已有非數值內容，請先清除或修正儲存格，再變更為數值欄。");typeSelect.value=column.type;return;
            }
            for(const row of rows)fieldActions.onColumnTypeChange?.(row.cells?.[column.id],nextType,column.unit??"");
            onChange({...section,tableColumns:columns.map(item=>item.id===column.id?{...item,type:nextType}:item)});
          };
          const changeColumn=patch=>onChange({...section,tableColumns:columns.map(item=>item.id===column.id?{...item,...patch}:item)});
          const fields=[field('欄名',column.label,value=>{for(const tableRow of rows)fieldActions.onDefinitionChange?.(tableRow.cells?.[column.id],{label:value});onChange({...section,tableColumns:columns.map(item=>item.id===column.id?{...item,label:value}:item)});}),typeSelect];
          if(column.type==='number')fields.push(field('單位',column.unit??'',value=>{for(const tableRow of rows)fieldActions.onDefinitionChange?.(tableRow.cells?.[column.id],{unit:value});onChange({...section,tableColumns:columns.map(item=>item.id===column.id?{...item,unit:value}:item)});}));
          fields.push(field('欄寬（px）',column.width??'',width=>changeColumn({width:width===''?null:Math.max(64,Math.min(width,480))}),{type:'number',min:64,max:480}));
          const align=node('select',null,{ariaLabel:'文字對齊'});
          for(const [value,label] of [['left','靠左'],['center','置中'],['right','靠右']])align.append(node('option',label,{value}));
          align.value=column.align??'left';align.onchange=()=>changeColumn({align:align.value});fields.push(align);
          const writable=node('input',null,{type:'checkbox',checked:column.editable!==false});
          writable.onchange=()=>changeColumn({editable:writable.checked});
          const writableLabel=node('label','允許直接編輯');writableLabel.append(writable);fields.push(writableLabel);
          if(['text','long_text','number','dice','color','option'].includes(column.type))
            fields.push(field('新增列預設值',column.defaultValue??'',defaultValue=>changeColumn({defaultValue}),{type:column.type==='number'?'number':'text'}));
          if(column.type==='formula')fields.push(formulaEditor('同列公式',column.formula??'',formula=>changeColumn({formula}),data,columns));
          if(column.type==='option')fields.push(field('選項（以頓號分隔）',(column.choices??[]).join('、'),value=>changeColumn({choices:value.split('、').map(choice=>choice.trim()).filter(Boolean)})));
          if(column.type==='checkbox')fields.push(field('新增列預設值',column.defaultValue===true,defaultValue=>
            changeColumn({defaultValue}),{type:'checkbox'}));
          fields.push(field('欄位背景色',column.background??'#ffffff',background=>changeColumn({background}),{type:'color'}),
            field('欄位粗體',column.bold===true,bold=>changeColumn({bold}),{type:'checkbox'}));
          const reorder=delta=>{
            const order=[...columns];[order[index],order[index+delta]]=[order[index+delta],order[index]];
            onChange({...section,tableColumns:order});
          };
          if(index>0)fields.push(button('欄位前移',()=>reorder(-1)));
          if(index<columns.length-1)fields.push(button('欄位後移',()=>reorder(1)));
          fields.push(button('移除欄',()=>{
            if(!confirmReferences([column.id,...rows.map(row=>row.cells?.[column.id]).filter(Boolean)]))return;
            for(const row of rows)archiveField(row.cells?.[column.id]);
            onChange({...section,tableColumns:columns.filter(item=>item.id!==column.id),statistics:rows.map(row=>{const cells={...(row.cells??{})};delete cells[column.id];return {...row,cells}})});
          }));
          tableRowView(fields);
        });
        const addColumn=node('select',null,{ariaLabel:'新增表格欄類型'});
        addColumn.append(node('option','選擇欄位類型',{value:''}));
        for(const [value,label] of CHARACTER_TABLE_TYPES.filter(([type])=>!data.noteIndependent||type!=='formula'))addColumn.append(node('option',label,{value}));
        host.append(group(addColumn,button('新增欄',()=>{
          if(!addColumn.value)return;
          const id=crypto.randomUUID(),column={id,label:CHARACTER_TABLE_TYPES.find(([type])=>type===addColumn.value)[1],type:addColumn.value},statistics=rows.map(tableRow=>{
            const fieldId=crypto.randomUUID();fieldActions.onCreateField?.(fieldId,column.label,column.type,column.type==='number'?0:'',{tableId:section.tableId,rowId:tableRow.id,columnId:id,...(column.unit?{unit:column.unit}:{})});
            return {...tableRow,cells:{...(tableRow.cells??{}),[id]:fieldId}};
          });
          onChange({...section,tableColumns:[...columns,column],statistics});
        })));
      }
      if(structural)host.append(group(
        field('表頭背景色',section.tableAppearance?.headerBackground??'#ffffff',headerBackground=>
          onChange({...section,tableAppearance:{...section.tableAppearance,headerBackground}}),{type:'color'}),
        field('交錯列背景色',section.tableAppearance?.stripeBackground??'#ffffff',stripeBackground=>
          onChange({...section,tableAppearance:{...section.tableAppearance,stripeBackground}}),{type:'color'}),
        field('顯示表格邊框',section.tableAppearance?.border!==false,border=>
          onChange({...section,tableAppearance:{...section.tableAppearance,border}}),{type:'checkbox'})));
      rows.forEach((tableRow,rowIndex)=>{
        const cells=[];
        for(const column of columns){
          const id=tableRow.cells?.[column.id],value=Object.hasOwn(data.fieldValues??{},id)?data.fieldValues[id]:'';
          const setValue=value=>fieldActions.onValueChange?.(id,value);
          if(column.type==='formula'){
            const result=tableFormulas.get(id);
            const output=node('output',result?.error?'公式錯誤：'+result.error:result?.value??'');
            output.dataset.formulaOutput=id;cells.push(output);
          }else if(column.type==='checkbox'||column.type==='option'||column.type==='image'){
            const label=node('label',column.label,{className:'character-editor-field'});
            const checkbox=column.type==='checkbox';
            const control=checkbox?node('input',null,{type:'checkbox',checked:value===true,disabled:structural||column.editable===false})
              :node('select',null,{disabled:structural||column.editable===false});
            if(!checkbox){
              control.append(node('option','未選取',{value:''}));
              const choices=column.type==='image'?assets.filter(file=>file.mimeType?.startsWith('image/')).map(file=>[file.id,file.name])
                :(column.choices??[]).map(choice=>[choice,choice]);
              for(const [key,text] of choices)control.append(node('option',text,{value:key}));
              control.value=value;
            }
            control.dataset.fieldId=id;
            control.onchange=()=>setValue(checkbox?control.checked:control.value);
            label.append(control);cells.push(label);
          }else cells.push(field(column.label,value,v=>setValue(v),{
            tag:column.type==='long_text'?'textarea':'input',
            type:column.type==='number'?'number':column.type==='color'?'color':'text',disabled:structural||column.editable===false,fieldId:id}));

        }
        const operations=[];
        if(structural){
          const styles=node('details');
          styles.append(node('summary','列與儲存格外觀'));
          const changeRow=patch=>onChange({...section,statistics:rows.map(row=>row.id===tableRow.id?{...row,...patch}:row)});
          const rowStyle=tableRow.appearance??{};
          const changeAppearance=patch=>changeRow({appearance:{...rowStyle,...patch}});
          styles.append(group(field('列高（px）',rowStyle.height??'',height=>changeAppearance({height}),
              {type:'number',min:24,max:240}),
            field('列背景色',rowStyle.background??'#ffffff',background=>changeAppearance({background}),{type:'color'}),
            field('列粗體',rowStyle.bold===true,bold=>changeAppearance({bold}),{type:'checkbox'})));
          for(const column of columns){
            const appearance=tableRow.cellAppearance?.[column.id]??{};
            const changeCell=patch=>changeRow({cellAppearance:{...tableRow.cellAppearance,
              [column.id]:{...appearance,...patch}}});
            const cell=node('details');
            const alignment=node('select',null,{ariaLabel:'儲存格文字對齊'});
            for(const [value,label] of [['','沿用欄位'],['left','靠左'],['center','置中'],['right','靠右']])
              alignment.append(node('option',label,{value}));
            alignment.value=appearance.align??'';
            alignment.onchange=()=>changeCell({align:alignment.value});
            cell.append(node('summary',column.label),group(alignment,
              field('儲存格背景色',appearance.background??'#ffffff',background=>changeCell({background}),{type:'color'}),
              field('儲存格粗體',appearance.bold===true,bold=>changeCell({bold}),{type:'checkbox'})));
            styles.append(cell);
          }
          operations.push(styles);
        }
        const moveRow=delta=>{
          const next=[...rows];
          [next[rowIndex],next[rowIndex+delta]]=[next[rowIndex+delta],next[rowIndex]];
          onChange({...section,statistics:next});
        };
        if(rowIndex>0)operations.push(button('列上移',()=>moveRow(-1)));
        if(rowIndex<rows.length-1)operations.push(button('列下移',()=>moveRow(1)));
        operations.push(button('移除列',()=>{
          if(!confirmReferences(Object.values(tableRow.cells??{})))return;
          for(const id of Object.values(tableRow.cells??{}))archiveField(id);
          onChange({...section,statistics:rows.filter(item=>item.id!==tableRow.id)});
        }));
        tableRowView([...cells,...operations]);
      });
      host.append(button('新增列',()=>{
        const id=crypto.randomUUID(),cells={};
        for(const column of columns){const fieldId=crypto.randomUUID();cells[column.id]=fieldId;fieldActions.onCreateField?.(fieldId,column.label,column.type,column.defaultValue??(column.type==='number'?0:''),{tableId:section.tableId,rowId:id,columnId:column.id,...(column.unit?{unit:column.unit}:{})});}
        add('statistics',{id,cells});
      }));
      break;
    }
    case 'gallery':{
      (section.gallery??[]).forEach((entry,index)=>{
        row([
          field('圖片名稱',data.fieldValues?.[entry.labelFieldId]??'',value=>fieldActions.onValueChange?.(entry.labelFieldId,value),{disabled:structural}),
          field('圖片網址',data.fieldValues?.[entry.urlFieldId]??'',value=>fieldActions.onValueChange?.(entry.urlFieldId,value),{disabled:structural})
        ],()=>{
          fieldActions.onArchiveFields?.([entry.labelFieldId,entry.urlFieldId]);
          remove('gallery',index);
        });
      });
      const linked=section.galleryAssetIds??[];
      for(const id of linked){
        const asset=assets.find(file=>file.id===id);
        const caption=asset?.name??'找不到此角色素材';
        const line=node('div',null,{className:'character-editor-row'});
        line.append(node('span',caption));
        if(!structural)line.append(button('移除圖片',()=>onChange({...section,galleryAssetIds:linked.filter(value=>value!==id)})));
        host.append(line);
      }
      if(!structural){
        const select=node('select',null,{ariaLabel:'選取角色素材圖片'});
        select.append(node('option','選取角色素材圖片',{value:''}));
        for(const file of assets.filter(file=>file.id&&file.mimeType?.startsWith('image/')&&!linked.includes(file.id)))
          select.append(node('option',file.name||'圖片',{value:file.id}));
        host.append(group(select,button('加入相冊',()=>{
          if(!select.value)return;
          onChange({...section,galleryAssetIds:[...linked,select.value]});
        })));
      }
      if(structural)host.append(button('新增圖片連結',()=>{
        const id=crypto.randomUUID(),label=id+':label',url=id+':url';
        fieldActions.onCreateField?.(label,'圖片名稱','text','');fieldActions.onCreateField?.(url,'圖片網址','text','');
        add('gallery',{id,labelFieldId:label,urlFieldId:url});
      }));
      break;
    }
    case 'music':{
      (section.music??[]).forEach((entry,index)=>row([field('名稱',data.fieldValues?.[entry.labelFieldId]??'',value=>fieldActions.onValueChange?.(entry.labelFieldId,value),{disabled:structural})],()=>{fieldActions.onArchiveFields?.([entry.labelFieldId]);remove('music',index);}));
      if(structural)host.append(button('新增曲目',()=>{const id=crypto.randomUUID(),label=id+':label';fieldActions.onCreateField?.(label,'名稱','text','');add('music',{id,labelFieldId:label,artist:'',coverAssetId:null});}));
      break;
    }
    case 'links':{
      const key='externalLinks';
      (section[key]??[]).forEach((entry,index)=>row([
        field('名稱',data.fieldValues?.[entry.labelFieldId]??'',value=>fieldActions.onValueChange?.(entry.labelFieldId,value),{disabled:structural}),
        field('網址',data.fieldValues?.[entry.urlFieldId]??'',value=>fieldActions.onValueChange?.(entry.urlFieldId,value),{disabled:structural})
      ],()=>{
        fieldActions.onArchiveFields?.([entry.labelFieldId,entry.urlFieldId]);
        remove(key,index);
      }));
      if(structural)host.append(button('新增連結',()=>{
        const id=crypto.randomUUID(),label=id+':label',url=id+':url';
        fieldActions.onCreateField?.(label,'名稱','text','');fieldActions.onCreateField?.(url,'網址','text','');
        add(key,{id,labelFieldId:label,urlFieldId:url});
      }));
      break;
    }
  }
  return host;
}
function basicEditor(data,mode,onChange,isWorld=false,assets=[],onAssetPreview=()=>{},imageActions){
  const basic={...(data.basic??{})},host=node('section',null,{className:'character-basic-editor'});
  if(mode==='read'&&!isWorld)host.setAttribute('aria-label',basic.name||'未命名角色');
  if(!isWorld){
    const photos=assets.filter(file=>file.id&&file.mimeType?.startsWith('image/'));
    const select=node('select',null,{ariaLabel:'角色照片',disabled:mode==='read'});
    select.append(node('option','未設定照片',{value:''}));
    for(const image of photos)select.append(node('option',image.name||'圖片',{value:image.id}));
    select.value=basic.avatarAssetId??'';
    const label=node('label','角色照片',{className:'character-editor-field'});label.append(select);if(mode!=='read'&&photos.length){const tools=node('details');tools.append(node('summary','角色照片'),label);host.append(tools);}
    const preview=node('img',null,{className:'character-basic-photo',alt:'角色照片'});
    const showPhoto=()=>{
      const image=photos.find(file=>file.id===select.value);
      preview.hidden=!image;preview.dataset.assetId=image?.id??'';
      if(image)onAssetPreview(preview,image);
    };
    select.onchange=()=>{basic.avatarAssetId=select.value;onChange({...data,basic:{...basic}},false);showPhoto();};
    host.append(preview);showPhoto();
    if(mode!=='read'&&imageActions)host.append(imageActions());
  }
  const fields=isWorld?[['name','世界名稱']]:[['name','姓名'],['age','年齡'],['gender','性別'],['race','種族']];
  for(const [key,label] of fields){
    if(mode==='read'){
      const display=node('div',null,{className:'character-basic-value'});
      display.append(node('span',label),node('strong',basic[key]||'—'));host.append(display);
      continue;
    }
    const display=node('div',null,{className:'character-basic-value'});
    let value=basic[key]??'';
    const showValue=()=>{
      display.replaceChildren(node('span',label),button(value||'新增'+label,()=>{
        const editor=node('input',null,{value,ariaLabel:label});
        editor.addEventListener('blur',()=>{
          if(editor.value!==value){
            value=editor.value;
            basic[key]=value;
            onChange({...data,basic:{...basic}},key==='name');
          }
          showValue();
        },{once:true});
        editor.onkeydown=event=>{
          if(event.isComposing)return;
          if(event.key==='Escape')editor.value=value;
          if(event.key==='Escape'||event.key==='Enter'){event.preventDefault();editor.blur();display.querySelector('button')?.focus({preventScroll:true});}
        };
        fitCharacterInlineInput(editor,display.querySelector('button'));
        display.replaceChildren(node('span',label),editor);
        editor.focus({preventScroll:true});
        editor.select();
      }));
    };
    showValue();
    host.append(display);
  }
  return host;
}
function cloneBlock(block){
  return {...clone(block),id:crypto.randomUUID(),contents:(block.contents??[]).map(component=>({...clone(component),id:crypto.randomUUID()}))};
}
export function renderCharacterEditor(item,data,{mode='use',onChange=()=>{},onSave,onWorldMap=()=>null,onAssetPreview=()=>{},onAddImages,onMusicSource,onMusicPlayback,onWardrobe,toolbar,onResources,icon}={}){
  const workspaceButton=(label,glyph,action)=>{
    const control=button(icon?'':({
      leftPanel:'▤',rightPanel:'⚙',drag:'⠿',expand:'⌃',next:'›',close:'×',select:'⋯',
      move:'↔',resize:'↘',undo:'↶',redo:'↷',add:'+',
    }[glyph]??'⋯'),action);
    control.className='character-workspace-button interface-icon-button';
    control.title=label;
    control.setAttribute('aria-label',label);
    icon?.(control,glyph);
    return control;
  };
  const componentMenu=(label,items)=>{
    const {menu,actions}=createActionMenu(label,{compact:true,icon});
    for(const control of items){
      const glyph=menuIcons.find(([pattern])=>pattern.test(control.textContent))?.[1];
      icon?.(control,glyph??'more');
      const action=control.onclick;
      control.onclick=event=>{
        action(event);
        closeActionMenu(actions);
      };
      actions.append(control);
    }
    return menu;
  };
  data=stabilizeCharacterFields(data);
  let assets=item.assets??[];
  const independentNote=item.kind==='note';
  let activeNoteLayer='text',activeNoteTool='note_text';const hiddenNoteLayers=new Set(),lockedNoteLayers=new Set();
  const noteTypes=['note_text','note_table','note_math','note_graph','note_geometry'];
  const workGroups=independentNote?componentGroups.map(([title,icon,types,descriptions],i)=>[title,icon,[...(i===0?noteTypes.filter(t=>t!=='note_math'):[]),...types.filter(t=>!isRetiredNoteComponent(t)&&!['character_table','statistics','table_view','formula','heading','plain_text','rich_text','stats','rating','radar','tendency'].includes(t))],descriptions]):componentGroups;
  const supportsDashboard=isCardWork(item.kind)||(item.kind==='template'&&item.templateCategory!=='world');
  const canShowWardrobe=Boolean(onWardrobe)||supportsDashboard&&item.kind==='template';
  const getPages=()=>characterPages(data,{wardrobe:canShowWardrobe});
  const previousTab=selectedTabs.get(item.id);
  let activeTab=getPages().some(tab=>tab.id===previousTab)?previousTab:getPages()[0]?.id??'base';
  const selectPage=id=>{
    activeTab=id;selectedComponent=undefined;additionalSelection.clear();inspectorField=undefined;
    scrollTop=0;selectedTabs.set(item.id,id);
  };
  const tableSelections=new Map();
  let editable=mode!=='read', editingMode=editable?mode:'use', scrollTop=0, renderedPage;
  const collapsedBlocks=new Set();
  const narrowTools=()=>typeof matchMedia==='function'&&matchMedia('(max-width: 899px)').matches;
  let selectedCurve=-1;let selectedComponent, additionalSelection=new Set(), inspectorField, inspectorSection='component', panelTab='components', leftOpen=!narrowTools(), rightOpen=!independentNote&&!narrowTools(), observers=[];
  const showProperties=()=>{rightOpen=true;if(narrowTools())leftOpen=false;};
  let lastValueClick,componentClipboard;
  const undo=[],redo=[],geometrySessions=new Map(),markSessions=new Map();
  const changeHistory=(from,to)=>{
    if(!from.length)return;geometrySessions.clear();markSessions.clear();
    to.push(data);
    const previousName=data.basic?.name;
    data=from.pop();
    onChange(data,previousName!==data.basic?.name);
    render();
  };
  const root=node('section',null,{className:'character-editor'+(supportsDashboard?' character-workspace':'')});
  let scrollHost;
  let keyboardBaseline=0,keyboardOpen=false;
  const desktopCanvas=()=>typeof matchMedia==='function'&&matchMedia('(pointer: fine) and (hover: hover) and (min-width: 651px)').matches;
  const defaultCanvasZoom=()=>independentNote?1:characterDefaultZoom(desktopCanvas());
  const pageDecorationExpanded=new Map(),titleOptionsExpanded=new Map();
  let editCanvasZoom=defaultCanvasZoom(),canvasZoom=editable?editCanvasZoom:independentNote?1:characterReadZoom(desktopCanvas());
  // Zoom is a workspace preference, not a change to the character layout.
  const mountCanvasZoom=(host,content)=>{
    const stage=node('div',null,{className:'character-canvas-stage'});
    const pan=node('div',null,{className:'character-canvas-pan'});if(independentNote)host.dataset.noteCanvas='true';
    Object.assign(pan.style,{boxSizing:'border-box',width:'max-content',minWidth:'100%',display:'grid',justifyItems:'center'});
    stage.append(content);pan.append(stage);host.append(pan);
    let initialized=false;
    host.canvasPanOrigin={x:0,y:0};
    const update=()=>{
      if(!host.isConnected||!host.clientWidth||!host.clientHeight)return;
      const style=getComputedStyle(host),width=Math.max(1,host.clientWidth-(parseFloat(style.paddingLeft)||0)-(parseFloat(style.paddingRight)||0));
      const left=host.scrollLeft,top=host.scrollTop;
      content.style.width=width+'px';
      content.style.maxWidth='none';
      content.style.setProperty('--character-sheet-margin',characterCanvasMetrics(width,0,canvasZoom).margin+'px');
      content.style.transform='scale('+canvasZoom+')';if(independentNote){pan.style.width=Math.max(width,width*canvasZoom)+'px';pan.style.minWidth='0';}
      const size=characterCanvasMetrics(width,content.offsetHeight,canvasZoom);
      stage.style.width=size.width+'px';
      stage.style.height=size.height+'px';
      if(!initialized){
        initialized=true;
        host.scrollLeft=Math.max(0,(size.width-width)/2);
        host.scrollTop=0;
      }else{
        if(host.scrollLeft!==left)host.scrollLeft=left;
        if(host.scrollTop!==top)host.scrollTop=top;
      }
    };
    const anchor=(x,y)=>{const bounds=stage.getBoundingClientRect();return {x:(x-bounds.left)/canvasZoom,y:(y-bounds.top)/canvasZoom};};
    const apply=(value,x,y,local=anchor(x,y))=>{
      canvasZoom=Math.max(.5,Math.min(3,value));update();
      const after=stage.getBoundingClientRect();
      host.scrollLeft+=after.left+local.x*canvasZoom-x;host.scrollTop+=after.top+local.y*canvasZoom-y;
      root.querySelectorAll('[data-canvas-zoom-value]').forEach(control=>{control.textContent=Math.round(canvasZoom*100)+'%';});
    };
    const center=()=>{const rect=host.getBoundingClientRect();return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};};
    host.canvasZoomBy=(factor)=>{const {x,y}=center();apply(canvasZoom*factor,x,y);};
    host.canvasZoomReset=()=>{const {x,y}=center();apply(defaultCanvasZoom(),x,y);};
    const resetTo=(value,preserveY=false)=>{const top=host.scrollTop/canvasZoom;canvasZoom=value;update();host.scrollLeft=0;host.scrollTop=preserveY?top*canvasZoom:0;root.querySelectorAll('[data-canvas-zoom-value]').forEach(control=>{control.textContent=Math.round(canvasZoom*100)+'%';});};
    host.canvasZoomFit=({preserveY=false}={})=>resetTo(1,preserveY);
    host.canvasZoomBest=()=>resetTo(defaultCanvasZoom(),true);
    if(mode==='read'){
      let drag,suppressClick=false;
      host.addEventListener('pointerdown',event=>{
        if(event.pointerType!=='mouse'||event.button!==0||event.shiftKey||!characterReadPanTarget(event.target))return;
        suppressClick=false;
        if(host.scrollWidth<=host.clientWidth+1)return;
        drag={id:event.pointerId,x:event.clientX,left:host.scrollLeft,moved:false};
      });
      host.addEventListener('pointermove',event=>{
        if(!drag||event.pointerId!==drag.id)return;
        if(!(event.buttons&1)){drag=undefined;delete host.dataset.readDragging;return;}
        const dx=event.clientX-drag.x;
        if(!drag.moved&&Math.abs(dx)<4)return;
        if(!drag.moved){drag.moved=true;host.setPointerCapture?.(event.pointerId);host.dataset.readDragging='true';}
        event.preventDefault();host.scrollLeft=drag.left-dx;
      });
      const endDrag=event=>{
        if(!drag||event.pointerId!==drag.id)return;
        suppressClick=drag.moved;drag=undefined;delete host.dataset.readDragging;
      };
      for(const type of ['pointerup','pointercancel','lostpointercapture'])host.addEventListener(type,endDrag);
      host.addEventListener('pointerleave',event=>{if(drag&&!drag.moved)endDrag(event);});
      host.addEventListener('click',event=>{if(!suppressClick)return;suppressClick=false;event.preventDefault();event.stopPropagation();},true);
      host.addEventListener('dblclick',event=>{
        if(!characterReadPanTarget(event.target)||event.shiftKey)return;
        event.preventDefault();window.getSelection?.()?.removeAllRanges();host.canvasZoomBest();
      });
    }
    const observer=new ResizeObserver(update);observer.observe(host);observer.observe(content);observers.push(observer);
    let gesture,safariGesture;
    const measure=touches=>({distance:Math.hypot(touches[0].clientX-touches[1].clientX,touches[0].clientY-touches[1].clientY),x:(touches[0].clientX+touches[1].clientX)/2,y:(touches[0].clientY+touches[1].clientY)/2});
    host.addEventListener('touchstart',event=>{if(event.touches.length!==2)return;if(event.cancelable)event.preventDefault();const m=measure(event.touches);gesture={...m,zoom:canvasZoom,local:anchor(m.x,m.y)};},{passive:false});
    host.addEventListener('touchmove',event=>{if(event.touches.length!==2||!gesture)return;if(event.cancelable)event.preventDefault();const m=measure(event.touches);if(gesture.distance>0)apply(gesture.zoom*m.distance/gesture.distance,m.x,m.y,gesture.local);},{passive:false});
    const finish=()=>{gesture=undefined;};host.addEventListener('touchend',finish);host.addEventListener('touchcancel',finish);
    host.addEventListener('wheel',event=>{if(!event.ctrlKey&&!event.metaKey)return;event.preventDefault();apply(canvasZoom*Math.exp(-event.deltaY*.002),event.clientX,event.clientY);},{passive:false});
    // Safari's proprietary gesture events must not scale the full page.
    const safariPoint=event=>{const fallback=center();return {x:Number.isFinite(event.clientX)?event.clientX:fallback.x,y:Number.isFinite(event.clientY)?event.clientY:fallback.y};};
    host.addEventListener('gesturestart',event=>{event.preventDefault();const {x,y}=safariPoint(event);safariGesture={zoom:canvasZoom,local:anchor(x,y)};},{passive:false});
    host.addEventListener('gesturechange',event=>{event.preventDefault();if(!gesture&&safariGesture){const {x,y}=safariPoint(event);apply(safariGesture.zoom*event.scale,x,y,safariGesture.local);}},{passive:false});
    host.addEventListener('gestureend',event=>{event.preventDefault();safariGesture=undefined;},{passive:false});
    host.updateCanvasZoom=update;
    return update;
  };
  let renderGeneration=0;
  const scrollPositions=new Map();
  const scrollRegions=['.character-content-scroll','.character-tools-panel','.character-properties-panel','.character-tabbar'];
  const openLongText=new Set();
  const formDrafts=new Map();
  const layoutToolbar=node('div',null,{className:'character-editor-toolbar'});
  if(toolbar&&!supportsDashboard)toolbar.append(layoutToolbar);
  root.setGridStyle=style=>{root.dataset.gridStyle=writeCharacterGridStyle(style);};
  root.setMode=next=>{
    if(next===mode)return;
    const logicalScroll=(scrollHost?scrollHost.scrollTop-(scrollHost.canvasPanOrigin?.y??0):scrollTop)/canvasZoom;
    if(mode!=='read'){editingMode=mode;editCanvasZoom=canvasZoom;}
    mode=next==='read'?'read':editingMode;
    editable=mode!=='read';
    canvasZoom=independentNote?canvasZoom:editable?editCanvasZoom:characterReadZoom(desktopCanvas(),editCanvasZoom);
    const previousScroll=logicalScroll*canvasZoom;
    if(!editable){selectedComponent=undefined;additionalSelection.clear();inspectorField=undefined;}
    scrollTop=previousScroll;
    render();
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      const currentScroll=root.querySelector('.character-workbench .character-content-scroll');
      if(currentScroll)currentScroll.scrollTop=previousScroll+(currentScroll.canvasPanOrigin?.y??0);
    }));
  };
  const refreshValues=()=>{
    const results=evaluateCharacterFormulas(data);
    for(const output of root.querySelectorAll('[data-formula-output]')){
      const value=results.get(output.dataset.formulaOutput);
      output.textContent=value?.error?'公式錯誤：'+value.error:value?.value??'公式尚未計算';
    }
    for(const total of root.querySelectorAll('[data-table-total-fields]')){
      const values=JSON.parse(total.dataset.tableTotalFields).map(id=>Number(data.fieldValues?.[id]??0));
      total.textContent=String(values.reduce((sum,value)=>sum+(Number.isFinite(value)?value:0),0))+
        (total.dataset.unit?' '+total.dataset.unit:'');
    }
    for(const control of root.querySelectorAll('[data-field-display]')){
      const raw=data.fieldValues?.[control.dataset.fieldDisplay];
      if(control.dataset.displayType==='palette'){control.style.background=raw===''||raw==null?'transparent':paletteBackground(raw);continue;}
      const value=String(raw??'');
      control.dataset.value=value;
      control.dataset.empty=String(value==='');
      control.textContent=control.dataset.displayType==='checkbox'?(value==='true'?'已勾選':'未勾選'):value||(control.closest('.character-multi-field')?'—':'未填寫');
    }
    for(const input of root.querySelectorAll('[data-field-id]')){
      if(input===document.activeElement)continue;
      const value=data.fieldValues?.[input.dataset.fieldId];
      if(input.type==='checkbox')input.checked=value===true;
      else if(input.value!==String(value??''))input.value=value??'';
    }
  };
  const rememberChange=()=>{
    if(!supportsDashboard)return;
    undo.push(data);
    if(undo.length>40)undo.shift();
    redo.length=0;
  };
  const prepareDeletion=next=>{
    if(item.kind==='note'){
      const plan=planCharacterDeletion(data,next);return plan.data;
    }
    if(item.kind!=='character')return next;
    const plan=planCharacterDeletion(data,next);
    if(plan.impacts.length&&!confirm('以下資料將失去來源，相關引用與公式可能無法使用：\n'+plan.impacts.map(impact=>impact.label+'：'+impact.locations.join('、')).join('\n')+'\n確認刪除？'))return null;
    return plan.data;
  };
  const commit=(next,rename=false)=>{
    if(next===data)return true;
    next=prepareDeletion(next);if(!next)return false;
    rememberChange();
    data=stabilizeCharacterFields(next);onChange(data,rename);refreshValues();
    const undoButton=root.querySelector('[data-undo]')??toolbar?.querySelector('[data-undo]'),redoButton=root.querySelector('[data-redo]')??toolbar?.querySelector('[data-redo]');
    if(undoButton)undoButton.disabled=!undo.length;
    if(redoButton)redoButton.disabled=!redo.length;
    return true;
  };
  const imageActions=(attach,remove,{category,single=false,label='加入圖片',componentId}={})=>{
    const controls=node('div',null,{className:'character-image-actions'});
    const targetTab=activeTab;
    const message=node('p','',{role:'status'});
    const trigger=button(label,()=>{
      if(trigger.disabled)return;
      trigger.disabled=true;
      message.textContent='正在處理圖片…';
      void (async()=>{
        try{
          const imported=await onAddImages(undefined,{category,single,source:'library'});
          if(!imported?.length)return;
          if(!root.isConnected){diag('元件圖片引用','中止');throw new Error('編輯介面已更新，請重新選取圖片。');}
          if(componentId&&!childrenFor(data,targetTab).some(component=>component.id===componentId)){diag('元件圖片引用','中止');throw new Error('原元件已不存在，請重新選取。');}
          assets=[...new Map([...assets,...imported].map(file=>[file.id,file])).values()];
          attach(imported.map(file=>file.id),targetTab);
          diag('元件圖片引用','已更新',{count:imported.length});
          if(componentId&&activeTab===targetTab)selectedComponent=componentId;
          render();
        }catch(error){diagError('元件圖片引用',error);message.textContent=error.message;return;}
        finally{trigger.disabled=false;if(message.textContent==='正在處理圖片…')message.textContent='';}
      })();
    });
    trigger.className='interface-ghost-button character-image-trigger';
    icon?.(trigger,'image');
    controls.append(trigger);
    if(remove&&(!componentId||selectedComponent===componentId)){
      const detach=button('移除圖片引用',()=>{remove();render();});
      detach.className='interface-ghost-button';detach.dataset.danger='true';
      controls.append(detach);
    }
    controls.append(message);
    return controls;
  };
  const findComponent=id=>[...root.querySelectorAll('[data-component-id]')].find(card=>card.dataset.componentId===id);
  const openComponentForm=(component,requestedMode=mode,host)=>{
    const modal=host??node('dialog',null,{className:'interface-dialog character-component-dialog',ariaLabel:'編輯元件'});
    const form=node('div',null);
    const message=node('p','',{role:'status'});
    let base=data,working=clone(base),busy=false;
    const tab=activeTab;
    const formMode=requestedMode;
    const stage=next=>{
      working=next;
      if(host)formDrafts.set(component.id,{base,working});
    };
    function drawForm(){
      const current=childrenFor(working,tab).find(value=>value.id===component.id);
      if(!current)return;
      const change=next=>{
        stage(updateAt(working,tab,current.id,value=>mergeFormChanges(current,next,value)));
        const lists=['keyValues','stats','ratings','tendency','gallery','galleryAssetIds','externalLinks','music','statistics','tableColumns'];
        if(next.richTextFieldId!==current.richTextFieldId||lists.some(key=>
          (next[key]?.length??0)!==(current[key]?.length??0)||
          next[key]?.some((entry,index)=>entry?.fieldId!==current[key]?.[index]?.fieldId||entry?.id!==current[key]?.[index]?.id)))drawForm();
      };
      form.replaceChildren(...(formMode==='layout'&&!host?[field('元件名稱',current.title,title=>stage(updateAt(working,tab,current.id,section=>({...section,title}))))]:[]),
        itemForm(current,formMode,change,working,assets,{
          onValueChange:(id,value)=>stage(updateCharacterFieldValue(working,id,value)),
          onDefinitionChange:(id,patch)=>{stage(updateCharacterFieldDefinition(working,id,patch));if(patch.type)drawForm();},
          onCreateField:(id,label,type,value,extra={})=>stage({...working,fieldDefinitions:{...working.fieldDefinitions,[id]:{id,label,type,...extra}},fieldValues:{...working.fieldValues,[id]:value}}),
          onArchiveFields:ids=>{stage({...working,fieldDefinitions:{...working.fieldDefinitions,...Object.fromEntries(ids.filter(Boolean).map(id=>[id,{...working.fieldDefinitions[id],orphaned:true}]))}});},
          onColumnTypeChange:(id,type,unit)=>{
            if(!working.fieldDefinitions?.[id])return;
            const old=working.fieldValues?.[id];
            const value=old===''||old===undefined?'':type==='number'?Number(old):type==='checkbox'?old===true:String(old);
            stage({...working,fieldDefinitions:{...working.fieldDefinitions,[id]:{...working.fieldDefinitions[id],type,unit}},fieldValues:{...working.fieldValues,[id]:value}});
          },
        }));
    }
    const save=async()=>{
      if(busy)return;
      busy=true;message.textContent='正在儲存…';
      try{
        const latestComponent=childrenFor(data,tab).find(value=>value.id===component.id);
        if(!latestComponent)throw new Error('此元件已移除');
        const startingComponent=childrenFor(base,tab).find(value=>value.id===component.id);
        const changedComponent=childrenFor(working,tab).find(value=>value.id===component.id);
        let next=updateAt(data,tab,component.id,value=>changedComponent?mergeFormChanges(startingComponent,changedComponent,value):null);
        for(const key of ['fieldDefinitions','fieldValues']){
          next={...next,[key]:{...next[key]}};
          for(const id of Object.keys(working[key]??{})){
            const updated=working[key][id];
            if(JSON.stringify(base[key]?.[id])!==JSON.stringify(updated))next[key][id]=updated;
          }
        }
        next=prepareDeletion(next);if(!next){message.textContent='已取消刪除';return;}
        next=stabilizeCharacterFields(next);
        validateCharacterBlocks(next);
        if(onSave){await onSave(next,false);rememberChange();data=next;}
        else commit(next);
        if(!host)modal.close();
        formDrafts.delete(component.id);
        render();
      }catch(error){message.textContent=error.message;}
      finally{busy=false;}
    };
    if(host){
      const apply=button('套用設定',save);apply.className='primary';
      host.append(form,message,apply);
      host.addEventListener('toggle',()=>{
        if(host.open&&!form.children.length){
          const pending=formDrafts.get(component.id);
          base=pending?.base??data;working=pending?.working??clone(base);drawForm();
        }
      });
      return;
    }
    const controls=group(button('儲存並返回',save),button('繼續編輯',()=>modal.querySelector('input, textarea, select')?.focus()));
    if(formMode==='layout')controls.append(button('刪除元件',async()=>{
      if(busy||!confirm('刪除此元件？已存在的欄位值會保留。'))return;
      stage(updateCharacterNode(working,component.id,()=>null,tab));
      await save();
    }));
    modal.append(dialogHeader(component.title||'編輯元件',()=>void save(),{icon}),form,message,controls);
    modal.addEventListener('cancel',event=>{event.preventDefault();void save();});
    modal.addEventListener('click',event=>{
      if(event.target!==modal)return;
      const {left,right,top,bottom}=modal.getBoundingClientRect();
      if(event.clientX<left||event.clientX>right||event.clientY<top||event.clientY>bottom)void save();
    });
    modal.addEventListener('close',()=>modal.remove(),{once:true});
    drawForm();showInterfaceDialog(modal);
  };
  const render=()=>{
    for(const observer of observers)observer.disconnect();
    observers=[];
    if(scrollHost&&renderedPage===activeTab){
      scrollTop=scrollHost.scrollTop-(scrollHost.canvasPanOrigin?.y??0);
      for(const details of scrollHost.querySelectorAll?.('[data-long-text]')??[]){
        if(details.open)openLongText.add(details.dataset.longText);
        else openLongText.delete(details.dataset.longText);
      }
    }
    const generation=++renderGeneration;
    const samePage=renderedPage===activeTab;
    if(!samePage)scrollPositions.delete('.character-content-scroll');
    for(const selector of scrollRegions){
      const region=root.querySelector?.(selector);
      if(region&&!region.hidden&&(samePage||selector!=='.character-content-scroll'))
        scrollPositions.set(selector,{top:region.scrollTop-(region.canvasPanOrigin?.y??0),left:region.scrollLeft-(region.canvasPanOrigin?.x??0)});
    }
    // Build the next view off-DOM: never leave the live workspace empty during an edit.
    const nextChildren=[];
    const installView=()=>{
      const oldScroll=root.querySelector?.('.character-content-scroll');
      const newScroll=nextChildren.map(child=>child.querySelector?.('.character-content-scroll')).find(Boolean);
      if(samePage&&oldScroll&&newScroll&&!newScroll.canvasZoomBy){
        // Keep the scroll container connected while replacing its contents.
        oldScroll.replaceChildren(...newScroll.childNodes);
        newScroll.replaceWith(oldScroll);
        scrollHost=oldScroll;
      }
      root.replaceChildren(...nextChildren);
      if(editable&&supportsDashboard&&typeof window!=='undefined'&&window.addEventListener){
        const viewport=window.visualViewport;
        const listeners=new AbortController(),options={signal:listeners.signal};
        const updateKeyboard=()=>{
          if(!root.isConnected)return;
          const focused=document.activeElement;
          const typing=!!focused?.closest?.('textarea,[contenteditable="true"],input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=color]):not([type=file]):not([type=submit]):not([type=reset])');
          const scale=viewport?.scale??1,height=viewport?.height??window.innerHeight;
          if(!keyboardBaseline)keyboardBaseline=Math.max(window.innerHeight,height);
          keyboardOpen=characterKeyboardOpen({baseline:keyboardBaseline,height,typing,wasOpen:keyboardOpen,scale});
          if(!typing&&!keyboardOpen&&Math.abs(scale-1)<=.02)keyboardBaseline=height;
          root.toggleAttribute('data-keyboard-open',keyboardOpen);
          const workbench=root.querySelector('.character-workbench[data-mobile-sheet]');
          workbench?.toggleAttribute('data-sheet-keyboard',keyboardOpen);
          workbench?.querySelector('.character-sheet-handle')?.setAttribute('aria-expanded',String(rightOpen&&!keyboardOpen));
        };
        viewport?.addEventListener('resize',updateKeyboard,options);
        viewport?.addEventListener('scroll',updateKeyboard,options);
        window.addEventListener('resize',updateKeyboard,options);
        if(independentNote){
          const layout=matchMedia('(max-width: 899px)');
          layout.addEventListener('change',()=>{
            if(!root.isConnected)return;
            // Save an active inline edit before replacing the responsive panel controls.
            if(document.activeElement?.matches('.note-inline-editor'))document.activeElement.blur();
            if(layout.matches&&leftOpen&&rightOpen)leftOpen=false;
            render();
          },options);
        }
        root.addEventListener('focusin',updateKeyboard,options);
        root.addEventListener('focusout',()=>queueMicrotask(updateKeyboard),options);
        observers.push({disconnect:()=>listeners.abort()});
        updateKeyboard();
        queueMicrotask(updateKeyboard);
      }
      scrollHost?.updateCanvasZoom?.();
      for(const grid of root.querySelectorAll?.('.character-placement-grid')??[])grid.characterGrid?.sync?.();
      scrollHost?.updateCanvasZoom?.();
      const restored=[];
      for(const selector of scrollRegions){
        const region=root.querySelector?.(selector),position=scrollPositions.get(selector);
        if(!region||region.hidden||!position)continue;
        region.scrollTop=position.top+(region.canvasPanOrigin?.y??0);region.scrollLeft=position.left+(region.canvasPanOrigin?.x??0);
        restored.push({region,position,top:region.scrollTop,left:region.scrollLeft});
      }
      // A delayed layout may initially clamp scroll offsets. Retry once without overriding a new user scroll.
      if(restored.length&&typeof requestAnimationFrame==='function')requestAnimationFrame(()=>{
        if(generation!==renderGeneration||!root.isConnected)return;
        for(const {region,position,top,left} of restored){
          if(!region.isConnected||region.scrollTop!==top||region.scrollLeft!==left)continue;
          region.scrollTop=position.top+(region.canvasPanOrigin?.y??0);region.scrollLeft=position.left+(region.canvasPanOrigin?.x??0);
        }
      });
    };
    scrollHost=undefined;
    root.dataset.mode=mode;
    root.dataset.gridStyle=readCharacterGridStyle();
    toolbar?.querySelector?.('.character-header-design-tools')?.remove();
    renderedPage=activeTab;
    const isWorld=item.kind==='world'||(item.kind==='template'&&item.templateCategory==='world');
    const header=node('div',null,{className:'character-editor-toolbar'});
    const tabs=getPages();
    if(!tabs.some(tab=>tab.id===activeTab))selectPage(tabs[0]?.id??'base');
    const page=tabs.find(tab=>tab.id===activeTab);
    const special=Boolean(page?.special);
    const dashboard=supportsDashboard&&editable&&!special;
    root.dataset.design=String(dashboard);
    root.onkeydown=null;
    if(toolbar&&!supportsDashboard)layoutToolbar.replaceChildren();
    if(!supportsDashboard&&!toolbar)header.append(node('h2',isWorld?'世界觀內容':'角色資料'));
    if(mode==='layout'&&!supportsDashboard&&!special){
      header.append(button(data.basicBlock?.enabled===false?'顯示基本資料':'隱藏基本資料',()=>commit({...data,basicBlock:{...data.basicBlock,enabled:data.basicBlock?.enabled===false}})));
    }
    if(!toolbar&&!supportsDashboard)nextChildren.push(header);
    const pageBar=node('div',null,{className:'character-page-bar'});
    const tabbar=node('nav',null,{className:'character-tabbar',ariaLabel:(kinds[item.kind]??'角色卡')+'分頁'});
    const canManage=editable&&(supportsDashboard||mode==='layout');
    const allPages=()=>characterPages({...data,basePageHidden:false,hiddenPageIds:[],wardrobePage:true},{wardrobe:canShowWardrobe});
    const appendPage=(next,id)=>{
      commit({...next,pageOrder:[...allPages().map(tab=>tab.id),id]});selectPage(id);render();
    };
    const hidePage=(tab)=>{
      const next=removeCharacterPage(data,tab.id);
      if(next===data)return;
      if(activeTab===tab.id){const remaining=characterPages(next,{wardrobe:canShowWardrobe});selectPage(remaining[Math.min(tabs.findIndex(t=>t.id===tab.id),remaining.length-1)]?.id??'base');}
      commit({...next,pageOrder:allPages().map(t=>t.id)});render();
    };
    const deletePage=tab=>{
      const next=deleteCharacterPage(data,tab.id);if(next===data)return;
      if(!commit(next))return;
      if(activeTab===tab.id)selectPage(getPages().find(t=>!t.special)?.id??'base');
      render();
    };
    const restorePage=tab=>{
      const next=tab.id==='wardrobe'?{...data,wardrobePage:true}:tab.id==='base'?{...data,basePageHidden:false}:{...data,hiddenPageIds:(data.hiddenPageIds??[]).filter(id=>id!==tab.id)};
      commit({...next,pageOrder:allPages().map(t=>t.id)});selectPage(tab.id);render();
    };
    const panelFor=(anchor,label)=>{
      const panel=node('div',null,{className:'work-actions-menu character-page-popover'});
      panel.setAttribute('popover','auto');panel.setAttribute('aria-label',label);
      anchor.setAttribute('aria-expanded','false');anchor.setAttribute('aria-haspopup','true');
      const id='character-page-menu-'+crypto.randomUUID();panel.id=id;
      anchor.setAttribute('popovertarget',id);anchor.setAttribute('aria-controls',id);
      // Native popover invokers count as inside the light-dismiss boundary.
      // The click handler owns toggling, so prevent the native default toggle.
      anchor.addEventListener('click',event=>event.preventDefault());
      panel.addEventListener('beforetoggle',event=>{const arrow=anchor.querySelector('.character-page-arrow');if(arrow)arrow.textContent=event.newState==='open'?'▴':'▾';});
      bindActionMenu(anchor,panel);return panel;
    };
    const togglePanel=panel=>{if(panel.matches(':popover-open'))panel.hidePopover();else panel.showPopover();};
    if(canManage){
      const manage=button('☰',()=>togglePanel(manager));manage.classList.add('character-page-manage');manage.setAttribute('aria-label','管理頁面');
      const manager=panelFor(manage,'管理頁面');
      for(const tab of allPages()){
        const visible=tabs.some(t=>t.id===tab.id);
        const row=node('div',null,{className:'character-page-manager-row'});
        const open=button(tab.title,()=>{if(visible){selectPage(tab.id);render();}else restorePage(tab);});
        const visibility=button(visible?'隱藏':'顯示',()=>visible?hidePage(tab):restorePage(tab));
        visibility.disabled=visible&&!tab.special&&tabs.filter(t=>!t.special).length<=1;
        row.append(open,visibility);manager.append(row);
      }
      for(const [category,label] of Object.entries(characterMediaCategories)){
        if(!data.media?.[category]?.length||data.tabs?.some(tab=>tab.mediaCategory===category))continue;
        manager.append(button('顯示既有'+label,()=>{const restored=createCharacterMediaPage(category,data.media[category]);appendPage({...data,tabs:[...(data.tabs??[]),restored]},restored.id);}));
      }
      pageBar.append(manage,manager);
    }
    pageBar.append(tabbar);
    let drag;
    const reorder=(id,target)=>{
      const visible=tabs.map(t=>t.id),from=visible.indexOf(id),to=visible.indexOf(target);
      if(from<0||to<0||from===to)return;
      visible.splice(from,1);visible.splice(to,0,id);
      const set=new Set(visible);let i=0;
      const pageOrder=allPages().map(t=>set.has(t.id)?visible[i++]:t.id);
      commit({...data,pageOrder});render();
    };
    for(const tab of tabs){
      let suppressClick=false;
      const control=button(tab.title,()=>{
        if(suppressClick){suppressClick=false;return;}
        if(activeTab===tab.id&&canManage){togglePanel(menu);return;}
        selectPage(tab.id);render();root.querySelector('[aria-current="page"]')?.focus();
      });
      control.dataset.pageId=tab.id;
      let menu;
      if(activeTab===tab.id){
        control.setAttribute('aria-current','page');
        if(canManage){
          const arrow=node('span','▾',{className:'character-page-arrow'});arrow.setAttribute('aria-hidden','true');control.append(arrow);control.setAttribute('aria-label',tab.title);
          menu=panelFor(control,tab.title+'的更多操作');
          if(!tab.special){
            menu.append(button('重新命名',()=>{
              closeActionMenu(menu);
              const input=node('input',null,{value:tab.title,maxLength:80,ariaLabel:'頁面名稱',className:'character-page-rename'});
              let done=false;const finish=cancel=>{if(done)return;done=true;const title=input.value.trim();if(!cancel&&title&&title!==tab.title)commit(tab.id==='base'?{...data,basePageTitle:title}:{...data,tabs:data.tabs.map(t=>t.id===tab.id?{...t,title}:t)});render();};
              input.onblur=()=>finish(false);input.onkeydown=e=>{if(!e.isComposing&&['Enter','Escape'].includes(e.key)){e.preventDefault();finish(e.key==='Escape');}};
              fitCharacterInlineInput(input,control);control.replaceWith(input);input.focus({preventScroll:true});input.select();
            }),button('複製頁面',()=>{
              const id=crypto.randomUUID();let next=data;
              const sections=tabSections(data,tab.id).map(block=>{const result=duplicateCharacterComponent(next,block,{shareValues:!independentNote});next=result.data;return result.duplicate;});
              appendPage({...next,tabs:[...(next.tabs??[]),{id,title:tab.title+'副本',sections}]},id);
            }));
          }
          const hide=button('隱藏頁面',()=>hidePage(tab));hide.disabled=!tab.special&&tabs.filter(t=>!t.special).length<=1;menu.append(hide);
          if(!tab.special){const del=button('刪除頁面',()=>{if(confirm('刪除頁面及內容？原始素材與套裝會保留。'))deletePage(tab);});del.dataset.danger='true';del.disabled=hide.disabled;menu.append(del);}
        }
      }
      if(tab.special)control.classList.add('character-special-page');
      if(canManage){
        control.oncontextmenu=e=>e.preventDefault();
        control.onpointerdown=e=>{
          if(!e.isPrimary||e.button!==0)return;suppressClick=false;
          const state={id:e.pointerId,x:e.clientX,y:e.clientY,armed:false,target:tab.id};
          drag=state;state.timer=setTimeout(()=>{if(drag!==state)return;state.armed=true;control.dataset.pageDragging='true';try{control.setPointerCapture?.(state.id);}catch{}},350);
        };
        control.onpointermove=e=>{
          const state=drag;if(!state||state.id!==e.pointerId)return;
          if(!state.armed){if(Math.hypot(e.clientX-state.x,e.clientY-state.y)>8){clearTimeout(state.timer);drag=undefined;}return;}
          e.preventDefault();
          const edge=tabbar.getBoundingClientRect();if(e.clientX<edge.left+24)tabbar.scrollLeft-=12;else if(e.clientX>edge.right-24)tabbar.scrollLeft+=12;
          const candidates=[...tabbar.querySelectorAll('button[data-page-id]')];
          const target=candidates.reduce((best,el)=>{const b=el.getBoundingClientRect(),distance=Math.abs(e.clientX-(b.left+b.width/2));return !best||distance<best.distance?{el,distance}:best;},null)?.el;
          state.target=target?.dataset.pageId??tab.id;for(const el of candidates)el.toggleAttribute('data-page-drop',el===target&&el!==control);
        };
        const finish=e=>{const state=drag;if(!state||state.id!==e.pointerId)return;clearTimeout(state.timer);drag=undefined;delete control.dataset.pageDragging;for(const el of tabbar.querySelectorAll('[data-page-drop]'))el.removeAttribute('data-page-drop');if(state.armed){suppressClick=true;if(e.type==='pointerup')reorder(tab.id,state.target);}};
        control.onpointerup=finish;control.onpointercancel=finish;control.onlostpointercapture=finish;
        control.onpointerleave=e=>{if(drag&&!drag.armed&&e.pointerType==='mouse'){clearTimeout(drag.timer);drag=undefined;}};
      }
      tabbar.append(control);if(menu)pageBar.append(menu);
      if(tab.id===activeTab&&(!samePage||!scrollPositions.has('.character-tabbar')))queueMicrotask(()=>{if(control.isConnected){const a=control.getBoundingClientRect(),b=tabbar.getBoundingClientRect();if(a.left<b.left)tabbar.scrollLeft+=a.left-b.left;else if(a.right>b.right)tabbar.scrollLeft+=a.right-b.right;}});
    }
    if(canManage){const add=button('＋',()=>{const id=crypto.randomUUID();appendPage({...data,tabs:[...(data.tabs??[]),{id,title:'未命名頁面',sections:[]}]},id);});add.classList.add('character-page-add-tab');add.setAttribute('aria-label','新增頁面');pageBar.append(add);}
    if(special){
      nextChildren.push(onWardrobe?.(mode)??node('p','套用模板後可在這一頁管理套裝。'),pageBar);
      installView();
      return root;
    }
    const content=node('div',null,{className:'character-editor-content'});
    if(supportsDashboard)content.dataset.gridSheet='true';
    const appearance=pageAppearance(data,activeTab);
    content.dataset.pageTheme=appearance.theme;
    for(const [key,value] of Object.entries(activePageThemeColors(appearance)))content.style.setProperty?.('--page-'+key,value);
    const componentBackground=pageComponentBackground(appearance);
    content.style.setProperty?.('--page-component-background',componentBackground);
    const decoration=(kind)=>{const config=appearance[kind];if(!config?.enabled)return null;const bar=node(kind==='header'?'header':'footer',null,{className:'character-page-decoration character-page-'+kind});bar.dataset.line=String(config.line!==false);for(const key of ['left','center','right'])bar.append(node('span',config[key]??''));return bar;};
    if(!supportsDashboard&&page)content.append(node('h2',page.title,{className:'character-page-title'}));
    const blockDrag=dragging=>content.classList.toggle('character-editor-block-drag',dragging);
    if(activeTab==='base'&&data.basicBlock?.enabled!==false&&!supportsDashboard)content.append(basicEditor(data,mode,(next,rename)=>{commit({...data,basic:next.basic},rename&&next.basic.name!==item.title)},isWorld,assets,onAssetPreview,onAddImages?()=>imageActions(
      ([id])=>commit({...data,basic:{...data.basic,avatarAssetId:id}}),
      data.basic?.avatarAssetId?()=>commit({...data,basic:{...data.basic,avatarAssetId:''}}):null,
      {single:true,label:data.basic?.avatarAssetId?'更換角色照片':'加入角色照片'}):undefined));
    const storedBlocks=tabSections(data,activeTab);
    const rootBlock=storedBlocks.find(block=>block.pageRoot);
    const pageContents=rootBlock?rootBlock.contents??[]:storedBlocks.flatMap(block=>{
      if(block.type!=='group'||block.pageContainer)return [block];
      const heading=block.title&&block.showTitle!==false?{
        id:'page-heading:'+block.id,type:'heading',title:block.title,size:{span:12},
        ...(block.appearance?{appearance:{...block.appearance}}:{}),
      }:null;
      return [...(heading?[heading]:[]),...(block.contents??[])];
    });
    const pageRoot={...(rootBlock??{}),id:rootBlock?.id??storedBlocks[0]?.id??('page-root:'+activeTab),
      type:'group',title:'',showTitle:false,pageRoot:true,contents:pageContents};
    if(supportsDashboard)data=withBlocks(data,[pageRoot],activeTab);
    const blocks=supportsDashboard?[pageRoot]:storedBlocks;
    const markTools=new Map();
    let markView;
    const left=node('aside',null,{className:'character-workbench-panel',ariaLabel:'版面工具'});
    const right=node('aside',null,{className:'character-workbench-panel',ariaLabel:'元件屬性'});
    const addBlock=()=>{
      const block=newCharacterComponent('group');
      commit(withBlocks(data,[{...pageRoot,contents:[...pageRoot.contents,block]}],activeTab));render();
    };
    const focusSelection=()=>{
      const selection=findComponent(selectedComponent)?.firstElementChild;
      if(selection){selection.focus({preventScroll:true});return;}
      const block=[...root.querySelectorAll('[data-block-id]')].find(node=>node.dataset.blockId===selectedComponent);
      block?.querySelector('.work-actions-trigger')?.focus({preventScroll:true});
    };
    const selectComponent=(id,{properties=false,fieldId,curve=-1}={})=>{
      selectedCurve=curve;if(id&&id!==selectedComponent)geometrySessions.delete(id);
      additionalSelection.clear();
      if(selectedComponent!==id||!fieldId)inspectorSection='component';selectedComponent=id;inspectorField=fieldId;if(fieldId&&['tags','radar','stats','rating','tendency','quadrant','palette'].includes(characterHierarchy(blocks).find(item=>item.id===id)?.type))inspectorSection='field';
      if(!id)lastValueClick=undefined;
      if(independentNote&&id){
        const found=characterHierarchy(blocks).find(c=>c.id===id);
        if(found){
          activeNoteLayer=noteComponentLayer(found.type);
          activeNoteTool=found.type;
          if(found.type!=='note_geometry'||!narrowTools())showProperties();
        }
      }
      if(properties||(!independentNote&&id&&narrowTools()))showProperties();
      render();
      if(properties&&!narrowTools())root.querySelector('.character-properties-heading')?.focus({preventScroll:true});
      else if(id&&!fieldId)focusSelection();
      else if(!id)root.querySelector('.character-content-scroll')?.focus({preventScroll:true});
    };
    const toggleComponentSelection=(id,grid)=>{
      const siblings=new Set(Array.from(grid.children).map(child=>child.dataset.componentId).filter(Boolean));
      if(!selectedComponent||!siblings.has(selectedComponent)){selectComponent(id);return;}
      if(id===selectedComponent){
        if(!additionalSelection.size){selectComponent(undefined);return;}
        selectedComponent=additionalSelection.values().next().value;additionalSelection.delete(selectedComponent);
      }else if(additionalSelection.has(id))additionalSelection.delete(id);
      else additionalSelection.add(id);
      inspectorField=undefined;inspectorSection='component';lastValueClick=undefined;render();focusSelection();
    };
    const addComponent=(type,targetId,beforeId)=>{
      const component=newCharacterComponent(type);if(independentNote&&type==='note_geometry')component.geometry={...component.geometry,shapes:[]};
      if(independentNote){activeNoteLayer=noteToolLayer(type);activeNoteTool=type;hiddenNoteLayers.delete(activeNoteLayer);component.appearance={...component.appearance,border:false,padding:false,showBackground:false};component.showTitle=false;if(type==='note_text'){component.runs=[{text:'',role:'body',bold:false,color:lastNoteColor('text')}];component.noteAutoWidth=true;}}
      const next=!supportsDashboard
        ?targetId?updateAt(data,activeTab,targetId,container=>{
          const siblings=container.contents??[];
          const index=beforeId?siblings.findIndex(entry=>entry.id===beforeId):-1;
          if(index<0)return {...container,contents:[...siblings,component]};
          return {...container,contents:[...siblings.slice(0,index),component,...siblings.slice(index)]};
        }):withBlocks(data,[...blocks,{...newCharacterComponent('group'),title:'內容',contents:[component]}],activeTab)
        :targetId&&targetId!==pageRoot.id?updateAt(data,activeTab,targetId,container=>{
        const siblings=container.contents??[];
        const index=beforeId?siblings.findIndex(entry=>entry.id===beforeId):-1;
        if(index<0)return {...container,contents:[...siblings,component]};
        return {...container,contents:[...siblings.slice(0,index),component,...siblings.slice(index)]};
      }):withBlocks(data,[{...pageRoot,contents:beforeId?
        [...pageRoot.contents.slice(0,pageRoot.contents.findIndex(entry=>entry.id===beforeId)),component,
          ...pageRoot.contents.slice(pageRoot.contents.findIndex(entry=>entry.id===beforeId))]:[...pageRoot.contents,component]}],activeTab);
      return {component,next};
    };
    const addDefaultField=component=>{
      const id=crypto.randomUUID();
      const next={...data,fieldDefinitions:{...data.fieldDefinitions,[id]:{id,label:component.type==='palette'?'新色票':'新欄位',type:component.type==='palette'?'palette':'text'}},
        fieldValues:{...data.fieldValues,[id]:''}};
      commit(updateAt(next,activeTab,component.id,current=>({...current,keyValues:[...(current.keyValues??[]),{id,fieldId:id,span:1,fullRow:false}]})));
      selectedComponent=component.id;inspectorField=id;
      render();
      if(component.type==='palette'){inspectorSection='field';render();}else findComponent(component.id)?.querySelector('[data-field-display="'+id+'"]')?.beginCharacterFieldEdit?.();
    };
    const openPicker=(containerId,fieldComponent,beforeId,initialType)=>{
      const title=fieldComponent?'新增欄位':'新增元件';
      const modal=node('dialog',null,{className:'interface-dialog character-picker',ariaLabel:title});
      const header=dialogHeader(title,()=>modal.close(),{icon});
      const search=node('input',null,{type:'search',ariaLabel:'搜尋元件',placeholder:'搜尋元件'});
      const results=node('div',null,{className:'character-picker-results'});
      const containers=characterHierarchy(blocks).filter(isContainer);
      const selectedContainer=containers.find(entry=>entry.id===selectedComponent);
      const parent=containers.find(entry=>entry.contents?.some(child=>child.id===selectedComponent));
      const destination=node('select',null,{ariaLabel:'新增元件所在區塊'});
      if(!fieldComponent&&!containerId){
         if(!containers.length)destination.append(node('option','頁面',{value:''}));
        for(const entry of containers)destination.append(node('option',entry.title,{value:entry.id}));
        destination.value=selectedContainer?.id??parent?.id??containers[0]?.id??'';
      }
      const add=(type,label)=>{
        if(independentNote&&(isRetiredNoteComponent(type)||!fieldComponent&&fieldKinds.some(([kind])=>kind===type)))return;
        const existing=Boolean(fieldComponent),fieldType=fieldKinds.some(([kind])=>kind===type);
        const targetId=containerId||destination.value;
        const {component,next:inserted}=existing?{component:childrenFor(data,activeTab).find(entry=>entry.id===fieldComponent.id),next:data}:
          addComponent(fieldType?'key_value':type,targetId,beforeId);
        if(!component)return;
        let next=inserted, fieldId;
        if(fieldType){
           fieldId=existing?crypto.randomUUID():component.keyValues[0].id;
          const title=type==='text'?'新欄位':label;
           const keyValues=existing?[...(component.keyValues??[]),{id:fieldId,fieldId,span:1}]:
             [{id:fieldId,fieldId,span:1}];
           const updated={...component,keyValues};
           next={...next,fieldDefinitions:{...next.fieldDefinitions,[fieldId]:{id:fieldId,label:title,type}},fieldValues:{...next.fieldValues,[fieldId]:type==='palette'?normalizePaletteValue(''):''}};
          next=updateAt(next,activeTab,component.id,()=>updated);
        }
        if(targetId)collapsedBlocks.delete(targetId);
        commit(next);
        modal.close();
        if(narrowTools())leftOpen=false;
        render();
        continueAfterInsert(component,type,fieldId);
      };
      const refresh=()=>{
        const groups=fieldComponent?[['欄位類型','Aa',fieldKinds.map(([type])=>type),[]]]:workGroups;
        const labels=new Map([...CHARACTER_COMPONENT_TYPES.map(({type,label})=>[type,label]),...fieldKinds]);
        const matches=search.value.trim().toLocaleLowerCase();
        results.replaceChildren();
        for(const [groupTitle,,types,descriptions] of groups){
          const section=node('section');section.append(node('h3',groupTitle));
          types.forEach((type,index)=>{
            if(independentNote&&(isRetiredNoteComponent(type)||['table_view','formula'].includes(type)||!fieldComponent&&fieldKinds.some(([kind])=>kind===type)))return;
            const name=labels.get(type),description=independentNote?undefined:descriptions[index];
            if(![name,description,groupTitle].join(' ').toLocaleLowerCase().includes(matches))return;
            const row=button(null,()=>add(type,name));
            const mark=node('span',null,{className:'interface-choice-icon'});
            icon?.(mark,typeIcons[type]);
            const text=node('span');text.append(node('strong',name));
            if(description)text.append(node('small',description));
            row.append(mark,text);section.append(row);
          });
          if(section.children.length>1)results.append(section);
        }
        if(!results.children.length)results.append(node('p','找不到符合的元件'));
      };
      search.oninput=refresh;
      if(initialType)search.value=CHARACTER_COMPONENT_TYPES.find(entry=>entry.type===initialType)?.label??'';
      const context=node('div',null,{className:'character-picker-context'});
      if(containerId){
        const parentLabel=containers.find(container=>container.id===containerId)?.title;
        const at=childrenFor(data,activeTab).find(entry=>entry.id===beforeId)?.title;
        context.append(node('p',fieldComponent?'加入「'+fieldComponent.title+'」新增欄位':
          at?'插入「'+at+'」之前':parentLabel?'加入「'+parentLabel+'」':''));
      }else if(!fieldComponent){
        const label=node('label','插入位置');label.append(destination);context.append(label);
      }
      results.tabIndex=0;
      modal.append(header,...(!fieldComponent?[searchField(search,{icon})]:[]),context,results);
      const close=header.querySelector('button');close.autofocus=true;
      modal.addEventListener('close',()=>modal.remove(),{once:true});
      refresh();showInterfaceDialog(modal);
      if(matchMedia('(pointer:fine) and (hover:hover)').matches&&!fieldComponent)search.focus({preventScroll:true});
    };
    const continueAfterInsert=(component,type,fieldId)=>{
      const surface=findComponent(component.id);
      const direct=fieldId?surface?.querySelector('[data-field-display="'+fieldId+'"]'):null;
      if(type==='option'){
        selectComponent(component.id,{properties:true,fieldId});
      }else if(direct||type==='key_value'){
        selectedComponent=component.id;inspectorField=fieldId??direct?.dataset.fieldDisplay??surface?.querySelector('[data-field-display]')?.dataset.fieldDisplay;
        render();
        const trigger=findComponent(component.id)?.querySelector('[data-field-display="'+inspectorField+'"]');
        
        if(trigger?.beginCharacterFieldEdit)trigger.beginCharacterFieldEdit();else trigger?.click();
      }else if(['image','gallery'].includes(type)){
        selectComponent(component.id);
      }else if(type==='plain_text'){
        selectComponent(component.id);
        findComponent(component.id)?.querySelector('.character-plain-text-value')?.beginCharacterFieldEdit?.();
      }else if(type==='rich_text'){
        selectComponent(component.id);
        const trigger=findComponent(component.id)?.querySelector('.character-long-preview');
        trigger?.beginCharacterFieldEdit?.();
      }else selectComponent(component.id,{properties:['formula','table_view'].includes(type)});
    };
    const acceptDrop=(event,targetId,beforeId)=>{
      delete root.dataset.dragging;
      const type=event.dataTransfer?.getData(dragNewType);
      const source=event.dataTransfer?.getData('application/x-fictio-component');
      if(type&&Object.hasOwn(typeIcons,type)&&(!noteTypes.includes(type)||independentNote)&&type!=='note_math'&&(!independentNote||!isRetiredNoteComponent(type)&&!['character_table','statistics','table_view','formula','heading','plain_text','rich_text','stats','rating','radar','tendency'].includes(type))&&CHARACTER_COMPONENT_TYPES.some(entry=>entry.type===type)){
        const {component,next}=addComponent(type,targetId,beforeId);
        commit(next);selectComponent(component.id);return;
      }
      if(source&&source!==beforeId){
        if(data.componentLayouts?.[source]?.locked)return;
        commit(moveCharacterComponent(data,source,targetId,beforeId,activeTab));render();
      }
    };
    const acceptsDrop=event=>event.dataTransfer?.types.some(type=>type===dragNewType||type==='application/x-fictio-component');
    const propertyHeading=node('h2','屬性',{tabIndex:-1,className:'character-properties-heading'});
    if(dashboard){
      const undoButton=workspaceButton('復原','undo',()=>changeHistory(undo,redo));undoButton.disabled=!undo.length;
      const redoButton=workspaceButton('重做','redo',()=>changeHistory(redo,undo));redoButton.disabled=!redo.length;
      undoButton.dataset.undo='';redoButton.dataset.redo='';
      const closeLeft=workspaceButton('收合工具面板','leftPanel',()=>{leftOpen=false;render();root.querySelector('[data-workspace-left]')?.focus({preventScroll:true});});
      const closeRight=workspaceButton('收合屬性面板','rightPanel',()=>{rightOpen=false;render();root.querySelector('[data-workspace-right]')?.focus({preventScroll:true});});
      const leftTitle=node('div',null,{className:'character-panel-heading'});
      leftTitle.append(closeLeft,node('h2',({components:'新增元件',data:'資料管理',appearance:'分頁外觀'})[panelTab]));
      const rightTitle=node('div',null,{className:'character-panel-heading character-properties-header'});
      rightTitle.append(propertyHeading,closeRight);
      closeLeft.setAttribute('aria-expanded','true');closeRight.setAttribute('aria-expanded','true');
      left.classList.add('character-tools-panel');
      right.classList.add('character-properties-panel');
      left.id='character-tools-'+item.id;
      right.id='character-properties-'+item.id;
      closeLeft.setAttribute('aria-controls',left.id);closeRight.setAttribute('aria-controls',right.id);
      if(!independentNote)left.append(leftTitle);if(independentNote)closeRight.remove();right.append(rightTitle);
      const tools=segmentedControl('創作工具',independentNote
        ?[...NOTE_TOOL_GROUPS.map(([key,label])=>[key,label.replace(/層$/,'')]),['appearance','外觀']]
        :[['components','元件'],['data','資料'],['appearance','外觀']],
        independentNote&&panelTab==='components'?activeNoteLayer:panelTab,key=>{
          if(independentNote&&key!=='appearance'){
            panelTab='components';
            if(activeNoteLayer!==key){
              activeNoteLayer=key;activeNoteTool=undefined;
              selectedComponent=undefined;additionalSelection.clear();inspectorField=undefined;
              inspectorSection='component';lastValueClick=undefined;
            }
          }else panelTab=key;
          render();
        });
      tools.classList.add('character-tool-tabs');if(independentNote)tools.classList.add('note-flat-tabs');
      left.append(tools);

      if(!toolbar)left.append(group(undoButton,redoButton));
      if(onResources){
        const resources=button('圖片與素材',onResources);icon?.(resources,'gallery');left.append(resources);
      }
      if(panelTab==='data'){
        for(const definition of characterReferenceFields(data)){const id=definition.id;
           const fieldRow=node('details');fieldRow.append(node('summary',definition.label||'未命名欄位'));
          const dependencies=characterFieldDependents(data,id);
          fieldRow.append(node('p',dependencies.length?'使用於 '+dependencies.join('、'):'尚未連結元件或公式'));
          left.append(fieldRow);
        }
        if(!characterReferenceFields(data).length)left.append(node('p','此作品尚無可引用資料'));
      }
      if(panelTab==='appearance'){
        const appearancePageId=activeTab,sideSettings=appearance.side;
        const patchPage=values=>{commit(updatePageAppearance(data,appearancePageId,values));render();};
        const patch=values=>patchPage({side:{...pageAppearance(data,appearancePageId).side,...values}});
        const themePanel=node('section',null,{className:'character-theme-settings'});
        const themeBody=node('div',null,{className:'character-theme-settings-body'});
        const themeKey=appearancePageId+':theme';
        let themeExpanded=pageDecorationExpanded.get(themeKey)??false;
        const themeHeading=button('分頁主題',()=>{themeExpanded=!themeExpanded;pageDecorationExpanded.set(themeKey,themeExpanded);syncTheme();});
        themeHeading.className='character-theme-disclosure';
        const themeArrow=node('span',null,{className:'character-theme-chevron',ariaHidden:'true'});themeHeading.append(themeArrow);
        const syncTheme=()=>{themeBody.hidden=!themeExpanded;themeHeading.setAttribute('aria-expanded',String(themeExpanded));};
        themePanel.append(themeHeading,themeBody);left.append(themePanel);syncTheme();
        const presets=node('div',null,{className:'character-theme-presets',role:'group',ariaLabel:'固定主題'});
        for(const [theme,label] of PAGE_THEMES){
          const choice=button('',()=>patchPage({theme,lastPreset:theme}));
          choice.className='character-theme-card';choice.setAttribute('aria-label',label);choice.setAttribute('aria-pressed',String(appearance.theme===theme));
          const strip=node('span',null,{className:'character-theme-strip'});
          for(const color of Object.values(pageThemeColors(theme))){const chip=node('span');chip.style.backgroundColor=color;strip.append(chip);}
          const title=node('span',label,{className:'character-theme-card-label'});
          if(appearance.theme===theme)title.append(node('span','✓',{className:'character-theme-card-check',ariaHidden:'true'}));
          choice.append(strip,title);presets.append(choice);
        }
        themeBody.append(presets);
        const customPanel=node('div',null,{className:'character-custom-theme'});
        const heading=node('label','自訂配色',{className:'character-custom-theme-heading'});
        const enabled=node('input',null,{type:'checkbox',checked:appearance.theme==='custom',ariaLabel:'採用自訂配色'});
        enabled.onchange=()=>patchPage({theme:enabled.checked?'custom':appearance.lastPreset});heading.append(enabled);customPanel.append(heading);
        const colors=appearance.customColors,colorSettings=node('div',null,{className:'character-page-theme-colors'});
        for(const [key,label] of [['background','背景色'],['title','標題色'],['text','文字色'],['line','線條色'],['accent','強調色']]){
          const row=node('div',null,{className:'character-custom-color-row'}),caption=node('span',label);
          const hex=node('input',null,{type:'text',value:colors[key].toUpperCase(),ariaLabel:label+'色碼',maxLength:7});
          const input=node('input',null,{type:'color',value:colors[key],ariaLabel:label});
          const save=value=>patchPage({customColors:{...pageAppearance(data,appearancePageId).customColors,[key]:value.toLowerCase()}});
          input.oninput=()=>{hex.value=input.value.toUpperCase();if(appearance.theme==='custom')content.style.setProperty('--page-'+key,input.value);};
          input.onchange=()=>save(input.value);
          hex.onchange=()=>{const value=hex.value.trim();if(/^#?[0-9a-f]{6}$/i.test(value))save(value.startsWith('#')?value:'#'+value);else hex.value=colors[key].toUpperCase();};
          row.append(caption,hex,input);colorSettings.append(row);
        }
        const reset=button('恢復預設配色',()=>patchPage({customColors:pageThemeColors('default')}));reset.className='character-custom-theme-reset';
        reset.prepend(node('span','↶',{ariaHidden:'true'}));customPanel.append(colorSettings,reset);themeBody.append(customPanel);
        for(const [kind,label] of [['header','頁首'],['footer','頁尾']]){
          const config=appearance[kind]??{},panel=node('div',null,{className:'character-decoration-settings'});
          const change=values=>patchPage({[kind]:{...pageAppearance(data,appearancePageId)[kind],...values}});
          const row=node('div',null,{className:'character-decoration-settings-row'});
          const check=node('input',null,{type:'checkbox',checked:config.enabled===true,ariaLabel:'顯示'+label});
          const details=node('div',null,{className:'character-decoration-settings-body'});
          const stateKey=appearancePageId+':'+kind;
          let expanded=pageDecorationExpanded.has(stateKey)?pageDecorationExpanded.get(stateKey):false;
          const disclosure=button('',()=>{expanded=!expanded;pageDecorationExpanded.set(stateKey,expanded);sync();});
          disclosure.className='character-decoration-disclosure';disclosure.setAttribute('aria-label','展開或收合'+label+'設定');
          const sync=()=>{details.hidden=!expanded;disclosure.setAttribute('aria-expanded',String(expanded));disclosure.dataset.expanded=String(expanded);};
          check.onchange=()=>{change({enabled:check.checked});};
          const caption=node('span',label);caption.onclick=()=>disclosure.click();
          row.append(check,caption,disclosure);panel.append(row,details);
          for(const [key,caption] of [['left','左側文字'],['center','中央文字'],['right','右側文字']]){const fieldRow=field(caption,config[key]??'',()=>{});const input=fieldRow.querySelector('input');input.oninput=null;input.onchange=()=>change({[key]:input.value});details.append(fieldRow);}
          const line=node('input',null,{type:'checkbox',checked:config.line!==false});line.onchange=()=>change({line:line.checked});const lineRow=node('label','分隔線',{className:'character-boolean-setting'});lineRow.append(line);details.append(lineRow);
          sync();left.append(panel);
        }
        const previews=node('div',null,{className:'character-side-settings'});
        for(const [key,label] of [['leftAssetId','左側'],['rightAssetId','右側']]){
          const panel=node('div',null,{className:'character-side-setting'});panel.append(node('span',label));
          const file=assets.find(asset=>asset.id===sideSettings[key]);
          const choose=button(file?'':'＋',async()=>{
            if(!onAddImages||choose.disabled)return;choose.disabled=true;
            try{const imported=await onAddImages(undefined,{single:true,source:'library'});if(!imported?.length||!root.isConnected)return;assets=[...new Map([...assets,...imported].map(asset=>[asset.id,asset])).values()];patch({[key]:imported[0].id});}catch(error){status.textContent=error.message;}finally{choose.disabled=false;}
          });
          choose.className='character-side-preview';choose.setAttribute('aria-label',(file?'替換':'加入')+label+'側幅圖片');choose.disabled=!onAddImages;
          if(file){const image=node('img',null,{alt:file.name??label});onAssetPreview(image,file);image.onclick=null;image.onkeydown=null;image.removeAttribute('role');image.removeAttribute('tabindex');image.removeAttribute('aria-label');image.draggable=false;choose.append(image);}
          const status=node('p','',{role:'status'});panel.append(choose,status);
          if(file)panel.append(button('移除圖片',()=>patch({[key]:null})));
          previews.append(panel);
        }
        left.append(node('h3','側幅圖片'),previews,segmentedControl('圖片呈現方式',[['cover','填滿側幅'],['contain','完整顯示']],sideSettings.fit==='contain'?'contain':'cover',fit=>patch({fit})),node('p','僅於寬版檢視模式顯示。',{className:'character-inspector-context'}));
      }
      if(panelTab==='components'&&independentNote){
        const quick=node('div',null,{className:'character-quick-tools note-quick-tools'});
        for(const [key,,items] of NOTE_TOOL_GROUPS){
          if(key!==activeNoteLayer)continue;
          for(const [type,name] of items){
            const tool=button(name,()=>{
              activeNoteLayer=key;activeNoteTool=type;hiddenNoteLayers.delete(key);
              if(key==='mark'){
                selectedComponent=undefined;additionalSelection.clear();
                if(narrowTools())leftOpen=false;
                if(!markView?.noteGeometryCommand||narrowTools())render();
                root.querySelector('.note-annotation-layer')?.noteGeometryCommand?.('tool',type);
                return;
              }
              const {component,next}=addComponent(type,pageRoot.id);commit(next);if(narrowTools())leftOpen=false;selectComponent(component.id);
              if(type==='note_text')findComponent(component.id)?.querySelector('.note-component')?.beginNoteEdit?.();
            });
            tool.setAttribute('aria-pressed',String(activeNoteTool===type&&activeNoteLayer===key));
            if(key==='mark'){
              markTools.set(type,tool);
              const glyph=node('span',({arrow:'↗',line:'╱',rect:'□',ellipse:'○',brace:'}',curve:'∿',wave:'〰',text:'T'})[type]??'•',{className:'note-mark-tool-icon'});glyph.setAttribute('aria-hidden','true');tool.prepend(glyph);
            }else{
              icon?.(tool,typeIcons[type]);
              tool.draggable=true;
              tool.ondragstart=event=>{event.dataTransfer.setData(dragNewType,type);root.dataset.dragging='true';};
              tool.ondragend=()=>{delete root.dataset.dragging;};
            }
            quick.append(tool);
          }
        }
        left.append(quick);
      }
      if(panelTab==='components'&&!independentNote){
        const quick=node('div',null,{className:'character-quick-tools'});
        for(const [category,,types] of workGroups){
        quick.append(node('h3',category,{className:'character-tool-category'}));
        for(const type of types){
          if(independentNote&&['table_view','formula'].includes(type))continue;
          const label=type==='table_view'?'表格引用':CHARACTER_COMPONENT_TYPES.find(entry=>entry.type===type).label;
          const tool=button(label,()=>{
            const {component,next}=addComponent(type,supportsDashboard?pageRoot.id:undefined);
            commit(next);if(narrowTools())leftOpen=false;selectComponent(component.id);
          });
          icon?.(tool,typeIcons[type]);
          tool.draggable=true;
          tool.ondragstart=event=>{
            event.dataTransfer.setData(dragNewType,type);
            // Keep the panel mounted during the drag.
            root.dataset.dragging='true';
          };
          tool.ondragend=()=>{delete root.dataset.dragging;};
          quick.append(tool);
        }
        }
        left.append(quick);
      }
    }
    if(mode==='layout'&&!supportsDashboard){
      content.append(button('＋新增區塊',()=>{
        const title=prompt('區塊名稱','新區塊')?.trim();if(!title)return;
        const next=withBlocks(data,[...blocks,{id:crypto.randomUUID(),type:'group',title,contents:[]}],activeTab);commit(next);render();
      }));
    }
    if(!pageContents.length&&(supportsDashboard||activeTab!=='base'||data.basicBlock?.enabled===false)){
      const empty=node('div',null,{className:'character-page-empty'});
      empty.append(node('p','這個頁面尚無內容'));
      if(editable&&supportsDashboard)empty.append(button('＋ 新增元件',()=>openPicker()));
      content.append(empty);
    }
    const formulaResults=evaluateCharacterFormulas(data);
    const diagramSelected=independentNote&&dashboard&&characterHierarchy(blocks).find(c=>c.id===selectedComponent&&['note_graph','note_geometry'].includes(c.type));
    const editMarks=independentNote&&dashboard&&activeNoteLayer==='mark'&&
      !lockedNoteLayers.has('mark')&&!hiddenNoteLayers.has('mark');
    const markPanel=editMarks?node('section',null,{className:'note-geometry-panel',ariaLabel:'標記圖層'}):null;
    if(editMarks&&!markSessions.has(activeTab))markSessions.set(activeTab,{});
    let syncGraphToolbar=()=>{},syncGeometryToolbar=()=>{};
    const diagramPanel=diagramSelected?node('section',null,{className:diagramSelected.type==='note_geometry'?'note-geometry-panel':'note-diagram-sidebar',ariaLabel:diagramSelected.type==='note_geometry'?'圖層管理':'圖形與函數設定'}):null;
    const geometryTools=diagramSelected?.type==='note_geometry'?node('div',null,{className:'note-geometry-tools',ariaLabel:'新增幾何圖形'}):null;
    if(geometryTools){
      left.append(geometryTools);
      if(!geometrySessions.has(diagramSelected.id))geometrySessions.set(diagramSelected.id,{});
    }
    const deleteGeometryGroup=()=>{const modal=node('dialog',null,{className:'interface-dialog note-dialog'});const cancel=button('取消',()=>modal.close()),remove=button('刪除整組',()=>{if(commit(updateCharacterNode(data,selectedComponent,()=>null,activeTab))){modal.close();selectedComponent=undefined;additionalSelection.clear();render();}});remove.dataset.danger='true';modal.append(node('h2','刪除整組幾何圖形？'),node('p','將移除組內所有圖層，可使用復原還原。'),cancel,remove);modal.onclose=()=>modal.remove();document.body.append(modal);modal.showModal();};
    const renderGrid=(block,nested=false)=>{
      const layoutMode=nested?(block.layoutMode??(block.type==='columns'?'grid':'stack')):'grid';
      const columnCount=nested&&layoutMode==='grid'?Math.max(1,Math.min(4,Number(block.columnCount)|| (block.type==='columns'?4:2))):nested?1:4;
      const grid=node('div',null,{className:supportsDashboard?'character-placement-grid':'character-editor-grid'});
      if(block.pageRoot)grid.dataset.pageGrid='true';
      if(independentNote)grid.dataset.noteGrid='true';
      if(nested){
        grid.dataset.containerLayout=layoutMode;
        if(supportsDashboard)grid.dataset.pageGrid='true';
        grid.style.setProperty?.('--container-columns',String(columnCount));
        if(!supportsDashboard)grid.style.gridTemplateColumns=layoutMode==='grid'?`repeat(${columnCount},minmax(0,1fr))`:'minmax(0,1fr)';
        if(layoutMode==='grid')grid.classList?.add('character-multi-column','character-container-grid');
      }
      grid.ondragover=event=>{
        if(!acceptsDrop(event))return;
        event.preventDefault();event.stopPropagation();grid.dataset.dropTarget='true';
      };
      grid.ondragleave=event=>{if(!grid.contains(event.relatedTarget))delete grid.dataset.dropTarget;};
      grid.ondrop=event=>{
        if(!acceptsDrop(event))return;
        event.preventDefault();event.stopPropagation();delete grid.dataset.dropTarget;acceptDrop(event,block.id);
      };
      const entries=[];
      if(!block.contents?.length&&!supportsDashboard)grid.append(node('p',mode==='layout'?'尚無元件':'此區塊尚無內容'));
      for(const component of block.contents??[]){
        const surface=node('article',null,{className:'character-editor-component'});
        const card=supportsDashboard?node('div',null,{className:'character-grid-cell'}):surface;
        if(supportsDashboard){card.append(surface);entries.push({component,card,body:surface});}
        const target=supportsDashboard?surface:card;
        const singleImage=component.type==='image'&&supportsDashboard;
        const hasSingleImage=singleImage&&Boolean(component.galleryAssetIds?.length);
        if(singleImage){surface.dataset.singleImage='true';surface.dataset.hasImage=String(hasSingleImage);surface.dataset.imageFrame=String(component.appearance?.border===true);}
        {
          const {border}=component.appearance??{};
          surface.style.backgroundColor=component.appearance?.showBackground===true?componentBackground:'transparent';
          if(border===false){surface.style.borderColor='transparent';surface.dataset.borderless='true';}
        }
        card.dataset.componentId=component.id;if(component.type==='note_geometry'&&selectedComponent===component.id)card.dataset.geometryInner=String(true);
        if(independentNote){const layer=noteComponentLayer(component.type);card.dataset.noteLayer=layer;card.dataset.layerInactive=String(dashboard&&(activeNoteLayer!==layer||lockedNoteLayers.has(layer)));card.dataset.layerHidden=String(hiddenNoteLayers.has(layer));}
        if(!supportsDashboard){
          const span=Math.max(1,Math.min(12,component.size?.span??4));
          const nestedSpan=nested?Math.max(1,Math.min(columnCount,Math.ceil(span/12*columnCount))):span;
          card.style.gridColumn='span '+nestedSpan;
        }
        if(component.size?.height&&!independentNote)target.style.minHeight=component.size.height+'px';
        const mapBlock=isWorld&&component.type==='map'?onWorldMap({component,mode,onChange:next=>commit(updateAt(data,activeTab,component.id,()=>next))}):null;
        const viewComponent=materializeCharacterTable(data,component);
        if(component.appearance?.border===true||['key_value','palette'].includes(component.type)&&component.appearance?.border!==false)surface.dataset.explicitBorder='true';
        if(supportsDashboard)surface.dataset.innerPadding=String(component.appearance?.padding??(!independentNote&&!singleImage));
        const renameTitle=dashboard?title=>{
           commit(updateAt(data,activeTab,component.id,current=>({...current,title})));
           target.setAttribute('aria-label','元件 '+title);
           if(selectedComponent===component.id){const input=right.querySelector('input[aria-label="元件名稱"]');if(input)input.value=title;}
         }:undefined;
         if(isContainer(component)){
           surface.dataset.container='true';
          surface.style.borderColor=component.appearance?.border===true?'var(--line)':'transparent';
          if(!supportsDashboard)surface.style.padding='.2rem 0';
          if(component.title&&component.showTitle!==false){
             const heading=renderCharacterComponent({...component,type:'heading',appearance:{...component.appearance,titleFontRole:component.appearance?.titleFontRole??'heading'}},formulaResults,{onRename:renameTitle}).querySelector('h3');if(heading)target.append(heading);
           }
          target.append(renderGrid(component,true));
          if(dashboard&&selectedComponent===component.id){const add=button('＋ 新增元件',()=>openPicker(component.id));add.classList.add('character-container-add');target.append(add);}
         }else if(independentNote&&noteTypes.includes(component.type)){
           const selected=selectedComponent===component.id;
           const geometry=component.type==='note_geometry';
           const graph=component.type==='note_graph';
           const hostOptions={
             icon,
             editable:dashboard&&selected&&(!geometry||!data.componentLayouts?.[component.id]?.locked),
             editorPanel:selected?diagramPanel:undefined,
             toolPanel:selected?geometryTools:undefined,
             geometrySession:selected?geometrySessions.get(component.id):undefined,
             onDeleteGroup:geometry?deleteGeometryGroup:undefined,
             onGeometryActivate:dashboard&&geometry&&!selected?event=>{
               selectComponent(component.id);
               findComponent(component.id)?.querySelector('.note-component')?.beginGeometryMove?.(event);
             }:undefined,
             onShapeUpdate:()=>syncGeometryToolbar(),
             selectedCurve,
             onCurveSelect:dashboard&&graph?index=>{
               if(selectedComponent!==component.id)selectComponent(component.id,{curve:index});
               else{selectedCurve=index;syncGraphToolbar();}
             }:undefined,
             onCurveUpdate:()=>syncGraphToolbar(),
             onChange:(patch,redraw=true)=>{
               commit(updateAt(data,activeTab,component.id,current=>({...current,...patch})));
               if(redraw)render();
             },
           };
           target.append((geometry||graph?renderNoteDiagram:renderNoteComponent)(component,hostOptions));
         }
        else target.append(mapBlock??(viewComponent?renderCharacterComponent(viewComponent,formulaResults,
          {assets,onAssetPreview,icon,onMusicPlayback,fieldDefinitions:data.fieldDefinitions,fieldValues:data.fieldValues,
            editable:editable&&isCardWork(item.kind),
            tableOptions:{data,selected:dashboard&&selectedComponent===component.id,selection:tableSelections.get(component.id)??[],editable:editable&&isCardWork(item.kind)&&(!dashboard||selectedComponent===component.id),onSelect:(from,to)=>{const g=component.grid;tableSelections.set(component.id,selectedCells(g,from,to).map(c=>c.id));if(narrowTools())showProperties();render();},onGridChange:grid=>{commit(updateAt(data,activeTab,component.id,current=>({...current,grid})));render();},onCellChange:(sourceId,cellId,value)=>{const source=tablesIn(data).find(t=>t.id===sourceId);if(!source)return;const next=structuredClone(data);const walk=nodes=>{for(const n of nodes??[]){if(n.id===sourceId){const cell=n.grid.cells.flat().find(c=>c.id===cellId);if(cell&&cell.editable!==false)cell.value=value;}walk(n.contents)}};walk(next.sections);for(const page of next.tabs??[])walk(page.sections);commit(next);render();}},
            onTextChange:editable&&component.type==='plain_text'?plainText=>{commit(updateAt(data,activeTab,component.id,current=>({...current,plainText})));const input=right.querySelector?.('[data-plain-text-inspector]');if(input)input.value=plainText;}:undefined,
            onTextActivate:dashboard&&component.type==='plain_text'?()=>{if(selectedComponent!==component.id){selectComponent(component.id);return;}findComponent(component.id)?.querySelector('.character-plain-text-value')?.beginCharacterFieldEdit?.();}:undefined,
            onEditRequest:dashboard&&selectedComponent===component.id&&
              !['heading','plain_text','tags','divider','formula','image','character_table','statistics','key_value','palette','radar','stats','rating','tendency','quadrant','rich_text','music'].includes(component.type)
              ?()=>openComponentForm(component,'use'):undefined,
            onAddField:dashboard&&selectedComponent===component.id&&['key_value','palette'].includes(component.type)?()=>addDefaultField(component):undefined,
            selectedFieldId:dashboard&&selectedComponent===component.id?inspectorField:undefined,
            onAlignmentWidth:dashboard&&selectedComponent===component.id?(groupId,width)=>{commit(updateAt(data,activeTab,component.id,current=>characterAlignmentChange(current,{type:'width',groupId,width})));render();}:undefined,
             onAddTableRow:dashboard&&selectedComponent===component.id&&component.type==='statistics'?()=>{
               const rowId=crypto.randomUUID(),definitions={...data.fieldDefinitions},values={...data.fieldValues},cells={};
               for(const column of component.tableColumns??[]){
                 const fieldId=crypto.randomUUID();
                 cells[column.id]=fieldId;
                 definitions[fieldId]={id:fieldId,label:column.label,type:column.type,
                   tableId:component.tableId,rowId,columnId:column.id,...(column.unit?{unit:column.unit}:{})};
                 values[fieldId]=column.defaultValue??(column.type==='number'?0:'');
               }
               const next=updateAt({...data,fieldDefinitions:definitions,fieldValues:values},activeTab,component.id,current=>({
                 ...current,statistics:[...(current.statistics??[]),{id:rowId,cells}],
               }));
               commit(next);render();
             }:undefined,
             onTendencyRename:dashboard&&component.type==='tendency'?(id,side,label)=>{const def=data.fieldDefinitions[id];const left=side==='left'?label:def.left??'左',right=side==='right'?label:def.right??'右';commit(updateCharacterFieldDefinition(data,id,{[side]:label,label:left+'／'+right}));render();}:undefined,
              onQuadrantRename:dashboard&&component.type==='quadrant'?(id,side,label)=>{commit(updateAt(data,activeTab,component.id,current=>({...current,quadrants:current.quadrants.map(item=>item.id===id?{...item,[side]:label}:item)})));render();}:undefined,
             onFieldSelect:dashboard&&['tags','key_value','palette','radar','stats','rating','tendency','quadrant','music'].includes(component.type)?id=>{if(['tags','radar','stats','rating','tendency','quadrant','music'].includes(component.type))inspectorSection='field';selectComponent(component.id,{fieldId:id});}:undefined,
              onFieldActivate:dashboard?(id,part)=>{
                if(selectedComponent!==component.id||inspectorField!==id){selectComponent(component.id,{fieldId:id});return;}
                const selector=part==='name'?'[data-field-label]':part==='content'?'[data-content-field]':'[data-field-display]';
                const control=Array.from(findComponent(component.id)?.querySelectorAll(selector)??[]).find(el=>(part==='name'?el.dataset.fieldLabel:part==='content'?el.dataset.contentField:el.dataset.fieldDisplay)===id);
                control?.beginCharacterFieldEdit?.();
              }:undefined,
              onFieldRename:dashboard&&['tags','key_value','palette','radar','stats','rating','tendency','quadrant'].includes(component.type)?(id,label)=>{
                commit(updateCharacterFieldDefinition(data,id,{label}));
                if(['tags','radar','stats','rating','tendency','quadrant'].includes(component.type)){render();return;}
                for(const target of root.querySelectorAll('[data-field-label]'))if(target.dataset.fieldLabel===id){target.textContent=label;if(target.tagName==='BUTTON')target.setAttribute('aria-label','編輯欄位名稱 '+label);}
                for(const target of root.querySelectorAll('[data-field-display]'))if(target.dataset.fieldDisplay===id)target.setAttribute('aria-label','編輯欄位 '+label);
              }:undefined,
              onRename:renameTitle,
            onFieldChange:(id,value,column)=>{
              const previous=data.fieldValues?.[id];
              if(previous===value||column?.type==='number'&&value!==''&&previous===Number(value))return;
               const renamed=data.fieldDefinitions?.[id]?.basicName;
               const changed=updateCharacterFieldValue(data,id,value);
               commit(renamed?{...changed,basic:{...changed.basic,name:String(value)}}:changed,renamed);
              if(column?.type==='image'||column?.type==='palette'||['tags','rating'].includes(component.type))render();
            },
            onRemoveImage:dashboard&&selectedComponent===component.id&&isCardWork(item.kind)&&component.type==='gallery'?id=>{
              commit(updateAt(data,activeTab,component.id,value=>({...value,
                galleryAssetIds:value.galleryAssetIds.filter(assetId=>assetId!==id),
              })));
              render();
            }:undefined}):node('p','尚未連結資料表格')));
        if(component.type==='rich_text'){
          const details=target.querySelector?.('.character-component details');
          if(details){details.dataset.longText=component.id;details.open=openLongText.has(component.id);}
        }
        if((mode==='use'&&!supportsDashboard)||(mode==='layout'&&!supportsDashboard)){
          const editButton=button('⚙',()=>openComponentForm(component));
          editButton.setAttribute('aria-label','編輯元件 '+component.title);
          target.append(editButton);
        }
        if(editable&&onAddImages&&['image','gallery'].includes(component.type)&&(component.type!=='gallery'||!dashboard||selectedComponent===component.id)){
          const single=component.type==='image';
          const hasImage=Boolean(component.galleryAssetIds?.length);
          const setImages=(ids,tab=activeTab)=>commit(updateAt(data,tab,component.id,value=>({
            ...value,galleryAssetIds:single?ids:[...new Set([...(value.galleryAssetIds??[]),...ids])],
          })));
          const imageControls=imageActions(setImages,single&&hasImage&&!singleImage?()=>setImages([]):null,{
            category:page?.mediaCategory,single,label:single&&hasImage?'替換圖片':'加入圖片',componentId:component.id,
          });
          if(singleImage){
            if(!hasImage){imageControls.classList.add('character-empty-image-action');const add=imageControls.querySelector('button');add.textContent='＋';add.setAttribute('aria-label','加入圖片');}
            else imageControls.classList.add('character-replace-image-action');
            if(!hasImage||selectedComponent===component.id)target.append(imageControls);
          }else target.append(imageControls);
        }
        if(dashboard){
          target.tabIndex=0;
          target.setAttribute('aria-label','元件 '+(component.title||'元件'));
          const locked=data.componentLayouts?.[component.id]?.locked===true||(independentNote&&lockedNoteLayers.has(noteComponentLayer(component.type)));
          const selected=selectedComponent===component.id||additionalSelection.has(component.id);
          target.dataset.componentSelected=String(selected);card.dataset.positionLocked=String(locked);
          if(selected&&selectedComponent!==component.id){card.dataset.selected='true';target.classList.add('character-selected-component');}
          target.addEventListener('click',event=>{if(!event.shiftKey||event.target.closest('[data-component-id]')!==card||
             event.target.closest('input,textarea,select,[contenteditable],.character-unified-table,.note-geometry-canvas[data-shape-editing=true]'))return;event.preventDefault();event.stopImmediatePropagation();toggleComponentSelection(component.id,grid);},true);
          if(independentNote&&component.type==='note_text'){
            target.addEventListener('click',event=>{
              if(event.shiftKey||event.target.closest('textarea,input,button,select,[contenteditable]')||event.target.closest('[data-component-id]')!==card)return;
              const now=performance.now(),last=root.noteLastTap;
              root.noteLastTap={id:component.id,time:now,x:event.clientX,y:event.clientY};
              if(last?.id===component.id&&now-last.time<450&&Math.hypot(event.clientX-last.x,event.clientY-last.y)<30){
                event.preventDefault();event.stopImmediatePropagation();root.noteLastTap=null;
                if(selectedComponent!==component.id)selectComponent(component.id);
                findComponent(component.id)?.querySelector('.note-component')?.beginNoteEdit?.();
              }
            },true);
            target.addEventListener('dblclick',event=>{if(event.target.closest('textarea,input,[contenteditable]'))return;event.preventDefault();event.stopPropagation();findComponent(component.id)?.querySelector('.note-component')?.beginNoteEdit?.();});
          }
          // A click on an unselected component is selection only, even on an inline editor.
          // Capture before title, field, image or text handlers; preserve Shift multi-selection.
          target.addEventListener('click',event=>{
            if(event.shiftKey||selectedComponent===component.id||event.target.closest('[data-component-id]')!==card)return;
            event.preventDefault();event.stopImmediatePropagation();
            selectComponent(component.id);
          },true);
          target.addEventListener('keydown',event=>{
            if(event.target!==target||!['Enter',' '].includes(event.key))return;
            event.preventDefault();if(event.shiftKey)toggleComponentSelection(component.id,grid);else selectComponent(component.id);
          });
          target.addEventListener('click',event=>{
            if(independentNote&&(component.type==='note_text'||component.type==='note_geometry'||component.type==='note_graph')&&selectedComponent===component.id)return;
            if(event.target.closest('[data-component-id]')!==card||
              event.target.closest('button,input,textarea,select,summary,a,[contenteditable],.work-actions-menu,.character-field-pair')||
              window.getSelection()?.toString())return;
            lastValueClick=undefined;if(!selected||!additionalSelection.size)selectComponent(component.id);
          });
          const updatePosition=(patch)=>{
            if(data.componentLayouts?.[component.id]?.locked||(independentNote&&lockedNoteLayers.has(noteComponentLayer(component.type))))return;
            const layout=data.componentLayouts??{},prior=layout[component.id]??{};
            const position={...prior,...patch};
            if(independentNote&&component.type==='note_text'&&Object.hasOwn(patch,'w')&&patch.w!==grid.characterGrid?.placed?.get(component.id)?.w) data=updateAt(data,activeTab,component.id,current=>({...current,noteAutoWidth:false}));
            const focused=document.activeElement?.dataset.gridHandle;
            if(selectedComponent!==component.id)inspectorField=undefined;
            selectedComponent=component.id;
            commit({...data,componentLayouts:{...layout,[component.id]:position}});
            render();
            if(focused)findComponent(component.id)?.querySelector('[data-grid-handle="'+focused+'"]')?.focus({preventScroll:true});
          };
          if(selected&&!locked)characterGridDrag(target,grid,component.id,'move',updatePosition,{direct:true,
            moveIds:()=>[selectedComponent,...additionalSelection].filter(id=>!data.componentLayouts?.[id]?.locked&&grid.characterGrid?.placed?.has(id)),
            updateGroup:patches=>{
              const layouts={...data.componentLayouts};
              for(const [id,box] of patches){if(layouts[id]?.locked)return;layouts[id]={...layouts[id],...box,height:null,fixed:true};}
              commit({...data,componentLayouts:layouts});render();
            }
          });
          card.updateCharacterPosition=updatePosition;
          card.ondragover=event=>{
            if(!acceptsDrop(event))return;
            event.preventDefault();event.stopPropagation();markDropTarget(card,event);
          };
          card.ondragleave=event=>{if(!card.contains(event.relatedTarget))clearDropTarget(card);};
          card.ondrop=event=>{
            if(!acceptsDrop(event))return;
            event.preventDefault();event.stopPropagation();
            const after=card.dataset.dropPosition==='after';clearDropTarget(card);
            const index=block.contents.findIndex(entry=>entry.id===component.id);
            acceptDrop(event,block.id,after?block.contents[index+1]?.id:component.id);
          };
        }
        if(dashboard&&selectedComponent===component.id){
            target.classList.add('character-selected-component');
            const updatePosition=card.updateCharacterPosition;
            const controls=node('div',null,{className:'character-selection-tools'});
            card.dataset.selected='true';
            card.append(controls);
            for(const control of target.querySelectorAll('.character-field-add,.character-inline-add,.character-content-edit,.character-container-add')){
              if(control.closest('.character-grid-cell')===card)controls.append(control);
            }
            if(component.type==='gallery'){const add=target.querySelector('.character-image-actions');if(add)controls.append(add);}
            if(!data.componentLayouts?.[component.id]?.locked&&!additionalSelection.size)for(const [direction,label,key] of [
              ['nw','左上角等比例調整元件尺寸','nw'],['n','從上方調整元件高度','n'],
              ['ne','右上角等比例調整元件尺寸','ne'],['e','調整元件寬度','width'],
              ['se','等比例調整元件尺寸','resize'],['s','調整元件高度','height'],
              ['sw','左下角等比例調整元件尺寸','sw'],['w','從左方調整元件寬度','w'],
            ]){
              const handle=workspaceButton(label,'resize',()=>{});
              handle.classList.add('character-grid-handle','character-edge-handle','character-handle-'+direction);
              handle.dataset.gridHandle=key;handle.replaceChildren();card.append(handle);
              characterGridDrag(handle,grid,component.id,'resize-'+direction,updatePosition);
            }
            if(hasSingleImage){const replace=target.querySelector('.character-replace-image-action');if(replace)controls.append(replace);}
             const selectedField=component.keyValues?.some(entry=>entry.fieldId===inspectorField)?data.fieldDefinitions?.[inspectorField]:undefined;
            propertyHeading.textContent='屬性';
            right.dataset.componentType=component.type;
            if(component.type==='character_table')right.append(unifiedTableInspector(component,data,tableSelections.get(component.id)??[],grid=>{commit(updateAt(data,activeTab,component.id,current=>({...current,grid})));render();}));
            const compactFieldHeader=(panel,label,previous,next,remove)=>{
              const row=node('div',null,{className:'character-inspector-field-header'});
              row.append(node('span',label||'未選取欄位',{className:'character-inspector-field-caption'}));
              if(previous&&next){
                const actions=node('div',null,{className:'character-inspector-field-actions'});
                for(const [control,glyph,title] of [[previous,'↑','欄位前移'],[next,'↓','欄位後移']]){
                  control.textContent=glyph;control.title=title;control.setAttribute('aria-label',title);control.classList.add('character-inspector-icon-action');actions.append(control);
                }
                row.append(actions);
              }
              panel.prepend(row);
              if(remove){remove.dataset.fieldRemove='true';panel.append(remove);}
            };
            const compactValueRow=(panel,label,score)=>{
              const row=node('div',null,{className:'character-inspector-value-row'});row.append(node('span',label),score);panel.append(row);
            };
            
            if(['key_value','palette'].includes(component.type)){
              const layout=node('fieldset',null,{className:'character-inspector-group'});
              if(component.type==='palette'){
                layout.append(node('legend','欄位排列'));
                const step=node('div',null,{className:'character-inspector-stepper'}),count=component.columnCount??4;
                const change=value=>{commit(updateAt(data,activeTab,component.id,current=>resizeCharacterFieldColumns(current,Math.max(1,Math.min(12,Math.round(Number(value)||count))))));render();};
                const minus=button('−',()=>change(count-1)),plus=button('＋',()=>change(count+1));minus.disabled=count<=1;plus.disabled=count>=12;
                const input=node('input',null,{type:'number',min:1,max:12,value:count,ariaLabel:'欄位格數'});input.onchange=()=>change(input.value);step.append(minus,input,plus);const row=node('div',null,{className:'character-inspector-inline'});row.append(node('span','欄位格數'),step);layout.append(row);
              }else layout.append(node('legend','欄位排列'),node('span','每排格數'),segmentedControl('每排格數',
                [1,2,3,4].map(n=>[String(n),String(n)]),String(component.columnCount??2),value=>{
                  commit(updateAt(data,activeTab,component.id,current=>resizeCharacterFieldColumns(current,Number(value))));render();
                }));
              right.append(layout);
              const individual=node('fieldset',null,{className:'character-inspector-group character-individual-settings',disabled:!selectedField});
              individual.setAttribute('aria-label','欄位設定');
              const fieldId=inspectorField,index=component.keyValues.findIndex(entry=>entry.fieldId===fieldId),entry=component.keyValues[index];
              const kind=node('select',null,{ariaLabel:'欄位類型'});
              for(const [value,label] of fieldKinds)kind.append(node('option',label,{value}));
              kind.value=selectedField?.type??'';
              const feedback=node('p','',{role:'status',className:'interface-error'});
              const updateDefinition=patch=>{
                if(!selectedField)return;
                if(patch.type===selectedField.type)return;
                const value=data.fieldValues?.[fieldId];
                if(patch.type==='number'&&value!==undefined&&value!==''&&!Number.isFinite(Number(value))){
                  feedback.textContent='目前內容無法轉為數值，請先修改欄位內容。';kind.value=selectedField.type;return;
                }
                if(patch.type==='checkbox'&&value!==undefined&&value!==''&&typeof value!=='boolean'){
                  feedback.textContent='請先清空原有內容，再改為核取方塊。';kind.value=selectedField.type;return;
                }
                let next=updateCharacterFieldDefinition(data,fieldId,patch);
                if(patch.type==='number'&&value!==undefined)next=updateCharacterFieldValue(next,fieldId,value);
                if(patch.type==='palette')next=updateCharacterFieldValue(next,fieldId,normalizePaletteValue(''));
                commit(next);
              };
              kind.onchange=()=>{const before=data;updateDefinition({type:kind.value});if(data!==before)render();};
              const typeLabel=node('label','欄位類型');typeLabel.append(kind);
              if(component.type!=='palette')individual.append(typeLabel,feedback);
              if(selectedField?.type==='option')individual.append(field('選項（以頓號分隔）',(selectedField.choices??[]).join('、'),value=>updateDefinition({choices:value.split('、').map(x=>x.trim()).filter(Boolean)})));
              const spanRow=node('div',null,{className:'character-inspector-inline'});spanRow.append(node('span','欄位佔格'),segmentedControl('欄位佔格',
                Array.from({length:component.columnCount??2},(_,i)=>[String(i+1),String(i+1)]),
                selectedField?String(Math.min(entry.span??1,component.columnCount??2)):'',value=>{
                  if(!entry)return;
                  commit(updateAt(data,activeTab,component.id,current=>({...current,keyValues:current.keyValues.map(item=>item.id===entry.id?{...item,span:Number(value),fullRow:(current.columnCount??2)>1?Number(value)===(current.columnCount??2):Boolean(item.fullRow)}:item)})));render();
                }));
              individual.append(spanRow);
              if(entry&&component.type==='key_value'&&selectedField?.type!=='palette')individual.append(node('span','欄位對齊'),segmentedControl('欄位對齊',[['left','靠左'],['spread','兩端'],['vertical','上下']],characterFieldArrangement(component,entry),value=>{commit(updateAt(data,activeTab,component.id,current=>characterFieldArrangementChange(current,{type:'field',entryId:entry.id,value})));render();}));
              if(entry&&selectedField?.type!=='palette'){
                const groups=characterAlignmentGroups(component),active=entry.alignmentGroupId??'default';
                const change=action=>{commit(updateAt(data,activeTab,component.id,current=>characterAlignmentChange(current,{entryId:entry.id,...action})));render();};
                const details=node('div',null,{className:'character-alignment-settings'});
                const heading=node('div',null,{className:'character-alignment-heading'});heading.append(node('span','對齊組'),button('＋',()=>change({type:'add'})));heading.lastChild.setAttribute('aria-label','新增對齊組');details.append(heading);
                for(const [index,group] of groups.entries()){
                  const row=node('div',null,{className:'character-alignment-option'});
                  const count=component.keyValues.filter(item=>(item.alignmentGroupId??'default')===group.id).length;
                  const name=index===0?'預設組':'對齊組 '+(index+1);
                  const choose=button(name,()=>change({type:'assign',groupId:group.id}));choose.setAttribute('aria-pressed',String(active===group.id));choose.append(node('small',count+' 個欄位'));row.append(choose);
                  if(index!==0)row.append(componentMenu(name+'的更多操作',[button('刪除對齊組',()=>change({type:'delete',groupId:group.id}))]));
                  const preview=node('div',null,{className:'character-alignment-preview'});preview.style.setProperty('--alignment-preview',Math.min(90,group.width/24*100)+'%');row.append(preview);details.append(row);
                }
                const reset=button('恢復系統預設',()=>change({type:'reset'}));reset.classList.add('character-alignment-reset');details.append(reset);individual.append(details);
              }
              if(selectedField?.type==='palette'){
                const palette=normalizePaletteValue(data.fieldValues?.[fieldId]);
                const apply=patch=>{commit(updateCharacterFieldValue(data,fieldId,{...normalizePaletteValue(data.fieldValues?.[fieldId]),...patch}));render();};
                individual.append(node('span','色彩模式'),segmentedControl('色彩模式',[['solid','單色'],['layer','分層'],['gradient','漸層']],palette.mode,mode=>apply({mode})));
                if(palette.mode!=='solid')individual.append(node('span','色彩數量'),segmentedControl('色彩數量',[['2','2 色'],['3','3 色']],String(palette.count),count=>apply({count:Number(count)})));
                for(let i=0;i<(palette.mode==='solid'?1:palette.count);i++){
                  const input=node('input',null,{type:'color',value:palette.colors[i],ariaLabel:['主色','第二色','第三色'][i]});
                  const colorValue=()=>{const current=normalizePaletteValue(data.fieldValues?.[fieldId]);const colors=[...current.colors];colors[i]=input.value;return {...current,colors};};
                  input.onpointerdown=event=>event.stopPropagation();
                  input.onclick=event=>event.stopPropagation();
                  input.oninput=()=>{const value=colorValue();for(const swatch of root.querySelectorAll('[data-display-type="palette"]'))if(swatch.dataset.fieldDisplay===fieldId)swatch.style.background=paletteBackground(value);};
                  input.onchange=()=>{const value=colorValue();if(normalizePaletteValue(data.fieldValues?.[fieldId]).colors[i]!==input.value)commit(updateCharacterFieldValue(data,fieldId,value));};
                  const label=node('label',['主色','第二色','第三色'][i]);label.append(input);individual.append(label);
                }
                individual.append(button('清空色票',()=>{if(confirm('清空色票設定？')){commit({...data,fieldValues:{...data.fieldValues,[fieldId]:''}});render();}}));
              }
              const reorder=delta=>{
                if(index<0||index+delta<0||index+delta>=component.keyValues.length)return;
                commit(updateAt(data,activeTab,component.id,current=>{const values=[...current.keyValues];[values[index],values[index+delta]]=[values[index+delta],values[index]];return {...current,keyValues:values};}));render();
              };
              const order=node('div',null,{className:'character-field-order'});
              const prev=button('欄位前移',()=>reorder(-1)),next=button('欄位後移',()=>reorder(1));
              prev.disabled=index<=0;next.disabled=index<0||index>=component.keyValues.length-1;order.append(prev,next);individual.append(order);
              if(component.keyValues.length>1){
                const removeField=button('從元件移除欄位',()=>{
                  if(!entry)return;
                  if(!confirm('從元件移除欄位？'))return;
                  commit(updateAt(data,activeTab,component.id,current=>({...current,keyValues:current.keyValues.filter(value=>value.id!==entry.id)})));
                  inspectorField=undefined;render();
                });removeField.dataset.danger='true';removeField.dataset.fieldRemove='true';individual.append(removeField);
              }
              individual.dataset.inspectorSection='field';right.append(individual);
            }
            if(component.type==='quadrant'){
              const items=component.quadrants??[],index=Math.max(0,items.findIndex(item=>item.id===inspectorField)),entry=items[index];
              const panel=node('fieldset',null,{className:'character-inspector-group'});panel.dataset.inspectorSection='field';
              if(entry){
                 for(const [axis,id] of [['X',entry.xFieldId],['Y',entry.yFieldId]]){
                  const norm=value=>Math.round(Math.max(-100,Math.min(100,Number(value)||0))),initial=norm(data.fieldValues[id]);
                  const slider=node('input',null,{type:'range',min:-100,max:100,step:1,value:initial,ariaLabel:axis+' 軸滑桿'}),numeric=node('input',null,{type:'number',min:-100,max:100,step:1,value:initial,ariaLabel:axis+' 軸數值'});
                  const preview=value=>{const fresh=renderCharacterComponent(component,formulaResults,{fieldDefinitions:data.fieldDefinitions,fieldValues:{...data.fieldValues,[id]:value},selectedFieldId:entry.id,onQuadrantRename:(itemId,side,label)=>{commit(updateAt(data,activeTab,component.id,current=>({...current,quadrants:current.quadrants.map(item=>item.id===itemId?{...item,[side]:label}:item)})));render();},onFieldSelect:fieldId=>{inspectorSection='field';selectComponent(component.id,{fieldId});}});const old=target.querySelectorAll('.character-quadrant-chart')[index],next=fresh.querySelectorAll('.character-quadrant-chart')[index];if(old&&next)old.replaceWith(next);};
                  const save=value=>{if(value!==''&&Number.isFinite(Number(value)))commit(updateCharacterFieldValue(data,id,norm(value)));render();};
                  slider.oninput=()=>{numeric.value=slider.value;preview(norm(slider.value));};slider.onchange=()=>save(slider.value);numeric.oninput=()=>{if(numeric.value!==''){slider.value=String(norm(numeric.value));preview(norm(numeric.value));}};numeric.onchange=()=>save(numeric.value);
                  const score=node('div',null,{className:'character-radar-score'});score.append(slider,numeric);compactValueRow(panel,axis+' 軸',score);
                }
                }
              right.append(panel);
            }
            if(['stats','rating','tendency'].includes(component.type)){
              const type=component.type,key=type==='stats'?'stats':type==='rating'?'ratings':'tendency',items=component[key]??[];
              const panel=node('fieldset',null,{className:'character-inspector-group'});panel.dataset.inspectorSection='field';
              const index=items.findIndex(entry=>entry.fieldId===inspectorField),entry=items[index],id=entry?.fieldId,definition=data.fieldDefinitions?.[id];
              panel.classList.add('character-individual-settings');panel.disabled=!definition;
              if(definition){
                const patch=change=>{commit(updateCharacterFieldDefinition(data,id,change));render();};
                const edit=(name,value,apply,options={})=>{const control=field(name,value,()=>{},options),input=control.querySelector('input');input.onchange=()=>apply(input.value);panel.append(control);};
                const max=type==='rating'?5:type==='tendency'?100:Number(definition.max)||100,step=type==='rating'||type==='tendency'?1:.1;
                const norm=value=>Number((Math.round(Math.max(0,Math.min(max,Number(value)||0))/step)*step).toFixed(1));
                const slider=node('input',null,{type:'range',min:0,max,step,value:norm(data.fieldValues[id]),ariaLabel:'數值滑桿'}),numeric=node('input',null,{type:'number',min:0,max,step,value:norm(data.fieldValues[id]),ariaLabel:'數值'});
                const save=value=>{if(value!==''&&Number.isFinite(Number(value)))commit(updateCharacterFieldValue(data,id,norm(value)));render();};
                slider.oninput=()=>{numeric.value=String(norm(slider.value));};slider.onchange=()=>save(slider.value);numeric.oninput=()=>{if(numeric.value!=='')slider.value=String(norm(numeric.value));};numeric.onchange=()=>save(numeric.value);
                const score=node('div',null,{className:'character-radar-score'});score.append(slider,numeric,node('span','/ '+max));compactValueRow(panel,'數值',score);
                if(type==='stats'){edit('上限',max,value=>{if(Number(value)>0&&Number.isFinite(Number(value)))patch({max:Number(value)});},{type:'number',min:1});}
                const reorder=delta=>{const to=index+delta;if(to<0||to>=items.length)return;commit(updateAt(data,activeTab,component.id,current=>{const list=[...current[key]];[list[index],list[to]]=[list[to],list[index]];return {...current,[key]:list};}));render();};
                const prev=button('欄位前移',()=>reorder(-1)),next=button('欄位後移',()=>reorder(1));prev.disabled=index===0;next.disabled=index===items.length-1;
                if(!independentNote&&(type==='stats'||type==='rating')){const linked=node('select',null,{ariaLabel:'資料引用'});linked.append(node('option','目前資料：'+definition.label,{value:''}));for(const d of characterReferenceFields(data))if(d.type==='number'&&!d.orphaned&&!items.some(item=>item.fieldId===d.id))linked.append(node('option',d.label,{value:d.id}));linked.onchange=()=>{if(!linked.value)return;const fieldId=linked.value;commit(updateAt(data,activeTab,component.id,current=>({...current,[key]:current[key].map(item=>item.id===entry.id?{...item,fieldId}:item)})));inspectorField=fieldId;render();};const ref=node('label','資料引用');ref.append(linked);panel.append(ref);}
                const remove=button('從元件移除欄位',()=>{if(items.length<=1||!confirm('移除欄位？其他元件不會被刪除。'))return;commit(updateAt(data,activeTab,component.id,current=>({...current,[key]:current[key].filter(item=>item.id!==entry.id)})));inspectorField=undefined;render();});remove.disabled=items.length<=1;remove.dataset.danger='true';compactFieldHeader(panel,type==='tendency'?(definition.left??'左')+'／'+(definition.right??'右'):definition.label,prev,next,remove);
              }
              if(!definition)compactFieldHeader(panel,'請點擊編輯區的欄位');
              const add=()=>{const id=crypto.randomUUID(),definition={id,type:'number',label:type==='tendency'?'左／右':type==='rating'?'新評分':'新分數',max:type==='rating'?5:100,...(type==='tendency'?{left:'左',right:'右'}:{})};const next={...data,fieldDefinitions:{...data.fieldDefinitions,[id]:definition},fieldValues:{...data.fieldValues,[id]:type==='tendency'?50:0}};commit(updateAt(next,activeTab,component.id,current=>({...current,[key]:[...(current[key]??[]),{id,fieldId:id}]})));inspectorField=id;inspectorSection='field';render();};
              right.append(panel);const addControl=button('＋',add);addControl.className='character-inline-add character-field-add';addControl.setAttribute('aria-label','新增欄位');addControl.title='新增欄位';controls.append(addControl);
            }
            if(component.type==='radar'){
              const panel=node('fieldset',null,{className:'character-inspector-group'});
              panel.dataset.inspectorSection='field';
              const stats=component.stats??[], index=stats.findIndex(stat=>stat.fieldId===inspectorField);
              panel.classList.add('character-individual-settings');panel.disabled=index<0;
              if(index>=0){
                const stat=stats[index],id=stat.fieldId,definition=data.fieldDefinitions[id],max=5;
                const normalize=value=>Math.round(Math.max(0,Math.min(max,Number(value)||0))*10)/10;
                const initial=normalize(data.fieldValues[id]);
                const score=node('div',null,{className:'character-radar-score'});
                const slider=node('input',null,{type:'range',min:0,max,step:.1,value:initial,ariaLabel:'數值滑桿'});
                const numeric=node('input',null,{type:'number',min:0,max,step:.1,value:initial.toFixed(1),ariaLabel:'數值'});
                const preview=value=>{const values={...data.fieldValues,[id]:value};const fresh=renderCharacterComponent(component,formulaResults,{fieldDefinitions:data.fieldDefinitions,fieldValues:values,onFieldSelect:fieldId=>{inspectorSection='field';selectComponent(component.id,{fieldId});},selectedFieldId:id,onFieldRename:(fieldId,label)=>{commit(updateCharacterFieldDefinition(data,fieldId,{label}));render();}});const chart=target.querySelector('.character-radar-chart');if(chart)chart.replaceWith(fresh.querySelector('.character-radar-chart'));};
                const save=value=>{const n=normalize(value);if(data.fieldValues[id]!==n)commit(updateCharacterFieldValue(data,id,n));render();};
                slider.oninput=()=>{numeric.value=normalize(slider.value).toFixed(1);preview(normalize(slider.value));};
                slider.onchange=()=>save(slider.value);
                numeric.oninput=()=>{if(numeric.value!==''&&Number.isFinite(Number(numeric.value))){slider.value=String(normalize(numeric.value));preview(normalize(numeric.value));}};
                numeric.onchange=()=>{if(numeric.value===''||!Number.isFinite(Number(numeric.value))){numeric.value=initial.toFixed(1);slider.value=String(initial);preview(initial);return;}save(numeric.value);};
                score.append(slider,numeric,node('span','/ 5'));compactValueRow(panel,'數值',score);
                const reorder=delta=>{const to=index+delta;if(to<0||to>=stats.length)return;commit(updateAt(data,activeTab,component.id,current=>{const list=[...current.stats];[list[index],list[to]]=[list[to],list[index]];return {...current,stats:list};}));render();};
                const previous=button('欄位前移',()=>reorder(-1)),next=button('欄位後移',()=>reorder(1));previous.disabled=index===0;next.disabled=index===stats.length-1;
                const linked=node('select',null,{ariaLabel:'資料引用'});linked.append(node('option','目前資料：'+definition.label,{value:''}));
                for(const candidate of characterReferenceFields(data))if(candidate.type==='number'&&!candidate.orphaned&&!stats.some(s=>s.fieldId===candidate.id))linked.append(node('option',candidate.label,{value:candidate.id}));
                linked.onchange=()=>{if(!linked.value)return;const fieldId=linked.value;commit(updateAt(data,activeTab,component.id,current=>({...current,stats:current.stats.map(s=>s.id===stat.id?{...s,fieldId}:s)})));inspectorField=fieldId;render();};
                if(!independentNote){const reference=node('label','資料引用');reference.append(linked);panel.append(reference);}
                const remove=button('從元件移除欄位',()=>{if(stats.length<=3||!confirm('移除欄位？其他元件不會被刪除。'))return;commit(updateAt(data,activeTab,component.id,current=>({...current,stats:current.stats.filter(s=>s.id!==stat.id)})));inspectorField=undefined;render();});remove.disabled=stats.length<=3;remove.dataset.danger='true';compactFieldHeader(panel,definition.label,previous,next,remove);
              }
              if(index<0)compactFieldHeader(panel,'請點擊圖中的維度');
              const add=()=>{const id=crypto.randomUUID(),next={...data,fieldDefinitions:{...data.fieldDefinitions,[id]:{id,label:'維度 '+(stats.length+1),type:'number',max:5,unit:''}},fieldValues:{...data.fieldValues,[id]:0}};commit(updateAt(next,activeTab,component.id,current=>({...current,stats:[...(current.stats??[]),{id,fieldId:id}]})));inspectorField=id;inspectorSection='field';render();};
              right.append(panel);
              const addControl=button('＋',add);addControl.className='character-inline-add character-field-add';addControl.setAttribute('aria-label','新增雷達圖欄位');addControl.title='新增雷達圖欄位';controls.append(addControl);
            }
            if(component.type==='tags'){
              const groups=component.tagGroups??[],index=groups.findIndex(entry=>entry.fieldId===inspectorField),entry=groups[index];
              const panel=node('fieldset',null,{className:'character-inspector-group character-individual-settings'});panel.dataset.inspectorSection='field';
              const changeGroups=tagGroups=>{commit(updateAt(data,activeTab,component.id,current=>({...current,tagGroups})));render();};
              const editTags=(id,values)=>{commit(updateCharacterFieldValue(data,id,characterTagValue(values)));render();};
              if(entry){
                const id=entry.fieldId,definition=data.fieldDefinitions[id],values=characterTagValues(data.fieldValues[id]);
                const reorder=delta=>{const list=[...groups],to=index+delta;if(to<0||to>=list.length)return;[list[index],list[to]]=[list[to],list[index]];changeGroups(list);};
                const prev=button('欄位前移',()=>reorder(-1)),next=button('欄位後移',()=>reorder(1));prev.disabled=index===0;next.disabled=index===groups.length-1;
                const remove=button('移除分類',()=>{if(!confirm('移除分類？其他元件不會被刪除。'))return;inspectorField=undefined;changeGroups(groups.filter(x=>x.id!==entry.id));});remove.dataset.danger='true';
                compactFieldHeader(panel,definition?.label??'分類',prev,next,remove);
                const name=field('分類名稱',definition?.label??'',()=>{});const nameInput=name.querySelector('input');nameInput.oninput=null;nameInput.onchange=()=>{commit(updateCharacterFieldDefinition(data,id,{label:nameInput.value}));render();};panel.append(name);
                values.forEach((value,i)=>{const row=node('div',null,{className:'character-tag-inspector-row'});const input=node('input',null,{value,placeholder:'未命名標籤',ariaLabel:'標籤 '+(i+1)});input.oninput=()=>{const next=characterTagValues(data.fieldValues[id]);next[i]=input.value.trim();commit(updateCharacterFieldValue(data,id,characterTagValue(next)));};input.onchange=null;input.oninput=()=>{const next=characterTagValues(data.fieldValues[id]);next[i]=input.value.trim();commit(updateCharacterFieldValue(data,id,characterTagValue(next)));const chips=target.querySelectorAll('.character-tag-chip[data-tag-group]');for(const chip of chips)if(chip.dataset.tagGroup===id&&Number(chip.dataset.tagIndex)===i){chip.textContent=next[i]||'未命名標籤';chip.dataset.empty=String(!next[i]);chip.setAttribute('aria-label','編輯標籤 '+(next[i]||'未命名標籤'));}};
                  const removeTag=button('刪除',()=>editTags(id,characterTagValues(data.fieldValues[id]).filter((_,j)=>j!==i)));removeTag.dataset.danger='true';const up=button('↑',()=>{const next=characterTagValues(data.fieldValues[id]);[next[i-1],next[i]]=[next[i],next[i-1]];editTags(id,next);});up.disabled=i===0;const down=button('↓',()=>{const next=characterTagValues(data.fieldValues[id]);[next[i],next[i+1]]=[next[i+1],next[i]];editTags(id,next);});down.disabled=i===values.length-1;row.append(input,up,down,removeTag);panel.append(row);});
                const addTag=button('＋ 新增標籤',()=>editTags(id,[...characterTagValues(data.fieldValues[id]),'']));addTag.className='character-inline-add';addTag.setAttribute('aria-label','新增空白標籤');panel.append(addTag);
              }else compactFieldHeader(panel,'請點擊標籤分類');
              right.append(panel);
              const add=button('＋',()=>{const id=crypto.randomUUID(),next={...data,fieldDefinitions:{...data.fieldDefinitions,[id]:{id,label:'新分類',type:'long_text'}},fieldValues:{...data.fieldValues,[id]:''}};commit(updateAt(next,activeTab,component.id,current=>({...current,tagGroups:[...(current.tagGroups??[]),{id,fieldId:id}]})));inspectorField=id;inspectorSection='field';render();});
              add.className='character-inline-add character-field-add';add.title='新增標籤分類';add.setAttribute('aria-label','新增標籤分類');controls.append(add);
            }
            if(component.type==='music'){
              const tracks=component.music??[],index=tracks.findIndex(track=>track.id===inspectorField),track=tracks[index];
              const panel=node('fieldset',null,{className:'character-inspector-group character-individual-settings'});panel.dataset.inspectorSection='field';panel.disabled=!track;
              if(track){
                const patch=change=>{commit(updateAt(data,activeTab,component.id,current=>({...current,music:current.music.map(item=>item.id===track.id?{...item,...change}:item)})));render();};
                const editField=(label,id)=>field(label,data.fieldValues?.[id]??'',value=>{commit(updateCharacterFieldValue(data,id,value));render();});
                const reorder=delta=>{const to=index+delta;if(to<0||to>=tracks.length)return;const list=[...tracks];[list[index],list[to]]=[list[to],list[index]];commit(updateAt(data,activeTab,component.id,current=>({...current,music:list})));render();};
                const prev=button('欄位前移',()=>reorder(-1)),next=button('欄位後移',()=>reorder(1));prev.disabled=index===0;next.disabled=index===tracks.length-1;
                const remove=button('移除曲目',()=>{if(!confirm('移除曲目？原始欄位資料會保留。'))return;commit(updateAt(data,activeTab,component.id,current=>({...current,music:current.music.filter(item=>item.id!==track.id)})));inspectorField=undefined;render();});remove.dataset.danger='true';
                const cover=node('select',null,{ariaLabel:'專輯圖片'});cover.append(node('option','預設唱片',{value:''}));
                for(const asset of assets.filter(item=>String(item.mimeType??item.mime_type??item.type??'').startsWith('image/')||/\.(png|jpe?g|webp|gif|avif)$/i.test(item.name??'')))cover.append(node('option',asset.name||'圖片',{value:asset.id}));
                cover.value=track.coverAssetId??'';cover.onchange=()=>patch({coverAssetId:cover.value||null});
                const coverLabel=node('label','專輯圖片');coverLabel.append(cover);
                panel.append(editField('曲目名稱',track.labelFieldId),field('演出者',track.artist??'',artist=>patch({artist})),coverLabel);
                const sourceStatus=node('p',track.mediaSource?.name||'尚未選取音源',{role:'status'});
                if(onMusicSource){
                  const targetTab=activeTab,componentId=component.id,trackId=track.id;
                  const assign=source=>{
                    if(!root.isConnected)return;
                    let applied=false;
                    const next=updateAt(data,targetTab,componentId,current=>{
                      if(!current.music?.some(item=>item.id===trackId))return current;
                      applied=true;return {...current,music:current.music.map(item=>item.id===trackId?{...item,mediaSource:source}:item)};
                    });
                    if(applied){commit(next);render();}
                  };
                  const selectSource=button('從素材集選取影音',()=>void chooseSource());
                  const upload=node('input',null,{type:'file',accept:'audio/*,video/*',ariaLabel:'上傳音源'});
                  const chooseSource=async file=>{
                    selectSource.disabled=true;upload.disabled=true;sourceStatus.textContent='正在處理音源…';
                    try{const source=await onMusicSource(file);if(source)assign(source);else sourceStatus.textContent=track.mediaSource?.name||'尚未選取音源';}
                    catch(error){sourceStatus.textContent=error.message;}
                    finally{selectSource.disabled=false;upload.disabled=false;upload.value='';}
                  };
                  upload.onchange=()=>{if(upload.files[0])void chooseSource(upload.files[0]);};
                  const uploadLabel=node('label','上傳影音（32 MiB 以下）');uploadLabel.append(upload);
                  panel.append(sourceStatus,selectSource,uploadLabel);
                  if(track.mediaSource)panel.append(button('移除音源引用',()=>assign(null)));
                }
                compactFieldHeader(panel,data.fieldValues?.[track.labelFieldId]||'未命名曲目',prev,next,remove);
              }else compactFieldHeader(panel,'請點擊播放器中的曲目');
              right.append(panel);
              const add=button('＋',()=>{const id=crypto.randomUUID(),label=id+':label';const next={...data,fieldDefinitions:{...data.fieldDefinitions,[label]:{id:label,label:'名稱',type:'text'}},fieldValues:{...data.fieldValues,[label]:'新曲目'}};commit(updateAt(next,activeTab,component.id,current=>({...current,music:[...(current.music??[]),{id,labelFieldId:label,artist:'',coverAssetId:null}]})));inspectorField=id;inspectorSection='field';render();});
              add.className='character-inline-add character-field-add';add.title='新增曲目';add.setAttribute('aria-label','新增曲目');controls.append(add);
            }
            {
              const settings=node('div',null,{className:'character-multi-field-settings'});
              const rename=field('元件名稱',component.title??'',title=>commit(updateAt(data,activeTab,component.id,current=>({...current,title}))));
              const nameInput=rename.querySelector('input');nameInput.placeholder='命名元件標題';nameInput.setAttribute('aria-label','元件名稱');nameInput.addEventListener('change',()=>render());
              const basic=node('fieldset',null,{className:'character-inspector-group'});basic.setAttribute('aria-label','元件名稱');basic.append(rename);
              const updateProperty=patch=>{commit(updateAt(data,activeTab,component.id,current=>({...current,...patch})));render();};
              const deferredField=(label,value,apply,options={})=>{const row=field(label,value,()=>{},options);const input=row.querySelector('input,textarea');input.oninput=null;input.onchange=()=>apply(options.type==='number'?Number(input.value):input.value);return row;};
              if(component.type!=='divider'&&!independentNote){
                const a=component.appearance??{},patch=change=>updateProperty({appearance:{...component.appearance,...change}});
                const header=node('fieldset',null,{className:'character-inspector-group character-title-settings',ariaLabel:'標題設定'});
                const headerRow=(label,checked,apply,input,options)=>{
                  const row=node('div',null,{className:'character-title-setting-row'});
                  const check=node('input',null,{type:'checkbox',checked,ariaLabel:'顯示'+label});check.onchange=()=>apply(check.checked);
                  const caption=node('label',null,{className:'character-title-setting-label'});caption.append(check,node('span',label));
                  input.setAttribute('aria-label',label==='元件標題'?'元件名稱':label);
                  row.append(caption,input);
                  if(options){
                    const key=component.id+':'+label,details=node('details',null,{className:'character-title-setting-details',open:titleOptionsExpanded.get(key)===true});
                    const summary=node('summary',null,{ariaLabel:label+'設定',title:label+'設定'});
                    const body=node('div',null,{className:'character-title-setting-options'});body.append(...options);
                    details.append(summary);row.append(details);header.append(row,body);
                    body.hidden=!details.open;details.ontoggle=()=>{body.hidden=!details.open;titleOptionsExpanded.set(key,details.open);};
                  }else{row.append(node('span',null,{className:'character-title-setting-spacer'}));header.append(row);}
                };
                const fonts=[['main','主標題'],['heading','元件標題'],['body','內文'],['support','輔助'],['note','註記']],colors=[['title','標題色'],['text','文字色'],['accent','強調色'],['line','線條色'],['background','背景色']];
                const roleOptions=(part,defaultFont,defaultColor)=>[node('span','字級'),segmentedControl('字級',fonts,a[part+'FontRole']??defaultFont,value=>patch({[part+'FontRole']:value})),node('span','文字顏色'),segmentedControl('文字顏色',colors,a[part+'ColorRole']??defaultColor,value=>patch({[part+'ColorRole']:value}))];
                const titleOptions=[...roleOptions('title',component.type==='heading'?'main':'heading','title'),node('span','標題對齊'),segmentedControl('標題對齊',[['left','靠左'],['center','置中'],['right','靠右']],a.titleAlign??'left',titleAlign=>patch({titleAlign}))];
                const subtitleOptions=[...roleOptions('subtitle','note','text'),node('span','副標題位置'),segmentedControl('副標題位置',[['left','左側'],['right','右側'],['bottom','下方']],a.subtitlePosition??'right',subtitlePosition=>patch({subtitlePosition})),deferredField('自訂比例（%）',a.subtitleSize??55,n=>patch({subtitleFontRole:undefined,subtitleSize:Math.max(50,Math.min(150,n||55))}),{type:'number',min:50,max:150}),deferredField('字距（%）',a.subtitleSpacing??10,n=>patch({subtitleSpacing:Math.max(0,Math.min(30,n||0))}),{type:'number',min:0,max:30})];
                const subtitle=deferredField('副標題',component.subtitle??'',subtitle=>updateProperty({subtitle})).querySelector('input');
                const number=deferredField('前綴文字',component.titleNumber??'',titleNumber=>updateProperty({titleNumber})).querySelector('input');
                headerRow('元件標題',component.showTitle!==false,showTitle=>updateProperty({showTitle}),nameInput,titleOptions);
                headerRow('副標題',a.showSubtitle!==false,showSubtitle=>patch({showSubtitle}),subtitle,subtitleOptions);
                headerRow('前綴文字',a.showTitleNumber!==false,showTitleNumber=>patch({showTitleNumber}),number,roleOptions('prefix','note','accent'));
                rename.remove();basic.prepend(header);
              }
              if(singleImage)basic.append(deferredField('圖片說明',component.imageCaption??'',imageCaption=>updateProperty({imageCaption}),{tag:'textarea'}));
              if(component.type==='plain_text'&&!independentNote){
                const textSettings=node('fieldset',null,{className:'character-inspector-group',ariaLabel:'文字設定'});
                const stylePatch=change=>updateProperty({appearance:{...component.appearance,...change}}),a=component.appearance??{};
                textSettings.append(node('span','標準字級'),segmentedControl('標準字級',[['266.6666666666667','主標題'],['133.33333333333334','元件標題'],['100','內文'],['86.66666666666667','輔助'],['73.33333333333333','註記']],String(a.textSize??100),value=>stylePatch({textSize:Number(value)})),deferredField('字級（%）',a.textSize??100,value=>stylePatch({textSize:Math.max(50,Math.min(300,value||100))}),{type:'number',min:50,max:300}),
                  node('span','字重'),segmentedControl('字重',[['400','一般'],['500','中等'],['700','粗體']],String(a.textWeight??400),value=>stylePatch({textWeight:Number(value)})),
                  deferredField('字距（%）',a.textSpacing??0,value=>stylePatch({textSpacing:Math.max(0,Math.min(20,value||0))}),{type:'number',min:0,max:20}),
                  node('span','水平對齊'),segmentedControl('水平對齊',[['left','靠左'],['center','置中'],['right','靠右']],a.textAlign??'left',textAlign=>stylePatch({textAlign})),
                  node('span','垂直對齊'),segmentedControl('垂直對齊',[['top','靠上'],['center','置中'],['bottom','靠下']],a.textVerticalAlign??'top',textVerticalAlign=>stylePatch({textVerticalAlign})),
                  node('span','文字顏色來源'),segmentedControl('文字顏色來源',[['title','主題標題色'],['text','主題文字色'],['custom','自訂顏色']],a.textColorSource??(a.textColor?'custom':'text'),textColorSource=>stylePatch({textColorSource})));if((a.textColorSource??(a.textColor?'custom':'text'))==='custom')textSettings.append(deferredField('自訂文字顏色',a.textColor||'#302b26',textColor=>stylePatch({textColor,textColorSource:'custom'}),{type:'color'}));
                if(component.showTitle===false){const convert=button('轉為標題元件',()=>{const size=(Number(a.textSize)||100)*.75;const role=[['main',200],['heading',100],['body',75],['support',65],['note',55]].reduce((best,entry)=>Math.abs(entry[1]-size)<Math.abs(best[1]-size)?entry:best)[0];updateProperty({type:'heading',title:component.plainText||component.title||'新標題',showTitle:true,appearance:{...a,titleFontRole:role,titleColorRole:a.textColorSource==='title'?'title':'text',titleAlign:a.textAlign??'left',titleWeight:a.textWeight??400,titleSpacing:a.textSpacing??0}});});textSettings.append(convert);}
                basic.append(textSettings);
              }
              if(independentNote&&component.type!=='divider'){const visible=node('input',null,{type:'checkbox',checked:component.showTitle!==false});visible.onchange=()=>updateProperty({showTitle:visible.checked});const label=node('label','顯示標題');label.append(visible);basic.append(label);}
              const noteTextInspector=independentNote&&['note_text','note_math'].includes(component.type);if(!noteTextInspector)settings.append(basic);
              const toggle=(label,checked,apply)=>{
                const control=node('input',null,{type:'checkbox',checked});
                control.onchange=()=>{apply(control.checked);render();};
                const row=node('label',label,{className:'character-boolean-setting'});row.append(control);return row;
              };
              const arrangement=node('fieldset',null,{className:'character-inspector-group'});arrangement.setAttribute('aria-label','尺寸與排列');
              const resizeDimension=(axis,value)=>{const state=grid.characterGrid,box=state?.placed?.get(component.id);if(!box)return;const n=Math.max(1,Math.min(axis==='w'?state.columns-box.x:4096,Math.round(Number(value)||box[axis])));const patch={x:box.x,y:box.y,w:box.w,h:box.h,[axis]:n,height:null};if(!independentNote&&[...state.placed].some(([id,b])=>id!==component.id&&sameGridLayer(state.layers,component.id,id)&&patch.x<b.x+b.w&&b.x<patch.x+patch.w&&patch.y<b.y+b.h&&b.y<patch.y+patch.h))return;updatePosition(patch);};
              if(grid.dataset.pageGrid==='true'){const dimensions=node('div',null,{className:'character-inspector-dimensions'});for(const [axis,label] of [['w','寬度（格）'],['h','高度（格）']]){const control=field(label,data.componentLayouts?.[component.id]?.[axis]??'',value=>resizeDimension(axis,value),{type:'number',min:1,disabled:Boolean(data.componentLayouts?.[component.id]?.locked)||additionalSelection.size>0});dimensions.append(control);const input=control.querySelector('input');queueMicrotask(()=>{const box=grid.characterGrid?.placed?.get(component.id);if(box&&input)input.value=box[axis];});}arrangement.append(dimensions);}
              if(noteTextInspector){arrangement.prepend(node('strong','位置與尺寸'));const position=node('div',null,{className:'character-inspector-dimensions'});for(const [axis,label] of [['x','X'],['y','Y']]){const control=field(label,data.componentLayouts?.[component.id]?.[axis]??0,value=>{const state=grid.characterGrid,box=state?.placed?.get(component.id);if(!box)return;const n=Math.max(0,Math.min(axis==='x'?state.columns-box.w:4096,Math.round(Number(value)||0)));updatePosition({...box,[axis]:n});},{type:'number',min:0,disabled:Boolean(data.componentLayouts?.[component.id]?.locked)});position.append(control);queueMicrotask(()=>{const box=grid.characterGrid?.placed?.get(component.id);if(box)control.querySelector('input').value=box[axis];});}arrangement.insertBefore(position,arrangement.children[1]??null);if(component.type==='note_text')arrangement.append(node('span','寬度模式'),segmentedControl('寬度模式',[['auto','自動'],['fixed','固定']],component.noteAutoWidth?'auto':'fixed',v=>{commit(updateAt(data,activeTab,component.id,current=>({...current,noteAutoWidth:v==='auto'})));render();}));settings.classList.add('note-text-inspector');}settings.append(arrangement);const appearance=node('fieldset',null,{className:'character-inspector-group'});appearance.setAttribute('aria-label','外觀');
              const layout=Array.from(right.querySelectorAll('fieldset')).find(group=>group.querySelector('legend')?.textContent==='欄位排列');
              if(layout){arrangement.append(...Array.from(layout.children).slice(1));layout.remove();}
              if(component.type==='key_value')arrangement.append(node('span','排列密度'),segmentedControl('排列密度',[['compact','緊湊'],['standard','標準'],['spacious','寬鬆']],component.appearance?.fieldDensity??'standard',fieldDensity=>updateProperty({appearance:{...component.appearance,fieldDensity}})));
              if(component.type==='key_value')arrangement.append(toggle('內容自動換行',component.appearance?.fieldWrap===true,fieldWrap=>updateProperty({appearance:{...component.appearance,fieldWrap}})),toggle('換行不縮排',component.appearance?.fieldBelowTitle===true,fieldBelowTitle=>updateProperty({appearance:{...component.appearance,fieldBelowTitle}})));if(component.type==='radar')arrangement.append(deferredField('圖表說明',component.appearance?.chartCaption??'',chartCaption=>updateProperty({appearance:{...component.appearance,chartCaption}})));if(component.type==='key_value'){
                const mode=component.appearance?.fieldArrangementMode==='custom'?'custom':'uniform';
                const key=component.id+':field-arrangement',details=node('details',null,{className:'character-field-arrangement-details',open:titleOptionsExpanded.get(key)===true});
                const summary=node('summary',null,{ariaLabel:'欄位對齊設定'});summary.append(node('span','欄位對齊'),node('span',mode==='custom'?'自訂':'統一',{className:'character-field-arrangement-mode'}));
                const body=node('div',null,{className:'character-field-arrangement-options'});
                const change=action=>{titleOptionsExpanded.set(key,true);commit(updateAt(data,activeTab,component.id,current=>characterFieldArrangementChange(current,action)));render();};
                body.append(segmentedControl('欄位對齊模式',[['uniform','統一'],['custom','自訂']],mode,mode=>change({type:'mode',mode})));
                if(mode==='uniform')body.append(segmentedControl('統一欄位對齊',[['left','靠左'],['spread','兩端'],['vertical','上下']],component.appearance?.fieldArrangement??'left',value=>change({type:'uniform',value})));
                details.append(summary,body);details.ontoggle=()=>titleOptionsExpanded.set(key,details.open);arrangement.append(details);
              }
              if(['tendency','rating'].includes(component.type))arrangement.append(node('span','每排格數'),segmentedControl('每排格數',
                [1,2].map(n=>[String(n),String(n)]),String(component.columnCount??1),value=>{
                  commit(updateAt(data,activeTab,component.id,current=>resizeCharacterFieldColumns(current,Number(value))));render();
                }));
              const patchAppearance=patch=>commit(updateAt(data,activeTab,component.id,current=>({...current,appearance:{...current.appearance,...patch}})));
              appearance.append(
                toggle('外框',['key_value','palette'].includes(component.type)?component.appearance?.border!==false:component.appearance?.border===true,border=>patchAppearance({border})),
                toggle('內部留白',component.appearance?.padding??!singleImage,padding=>{
                  const state=grid.characterGrid,box=state?.placed?.get(component.id);
                  let next=updateAt(data,activeTab,component.id,current=>({...current,appearance:{...current.appearance,padding}}));
                  if(state?.square&&box&& !singleImage&&!data.componentLayouts?.[component.id]?.locked){const layouts=next.componentLayouts??{},prior=layouts[component.id]??{};next={...next,componentLayouts:{...layouts,[component.id]:{...prior,x:box.x,y:box.y,w:box.w,h:box.h}}};}
                  commit(next);
                }),
                toggle('背景',component.appearance?.showBackground===true,showBackground=>patchAppearance({showBackground})));

              if(!independentNote&&component.type!=='divider'&&component.showTitle!==false)appearance.append(toggle('標題分隔線',component.appearance?.titleLine===true,titleLine=>patchAppearance({titleLine})));
              if(component.type==='palette')appearance.append(node('span','色票名稱位置'),segmentedControl('色票名稱位置',[['top','上方'],['bottom','下方'],['none','隱藏']],component.appearance?.paletteLabel??'top',paletteLabel=>{patchAppearance({paletteLabel});render();}),toggle('顯示色碼',component.appearance?.paletteCodes===true,paletteCodes=>patchAppearance({paletteCodes})),deferredField('色票高度（格）',component.appearance?.paletteHeightCells??(component.appearance?.paletteHeight?component.appearance.paletteHeight/16:4),n=>{patchAppearance({paletteHeightCells:Math.max(1,Math.min(12,n||4))});render();},{type:'number',min:1,max:12}));
              if(component.type==='tags')appearance.append(node('span','分類排列'),segmentedControl('分類排列',[['stack','上下'],['inline','左右']],component.appearance?.tagLayout??'stack',tagLayout=>{patchAppearance({tagLayout});render();}),toggle('標籤背景',component.appearance?.tagBackground??component.appearance?.tagStyle==='filled',tagBackground=>patchAppearance({tagBackground})),node('span','標籤樣式'),segmentedControl('標籤樣式',[['outline','外框'],['filled','色塊'],['plain','純文字']],component.appearance?.tagStyle??'outline',tagStyle=>{patchAppearance({tagStyle});render();}));
              if(component.type==='music'){
                const config=component.musicAppearance??{},patch=change=>{commit(updateAt(data,activeTab,component.id,current=>({...current,musicAppearance:{...current.musicAppearance,...change}})));render();};
                const layout=node('div',null,{className:'character-inspector-inline'});layout.append(node('span','播放器樣式'),segmentedControl('播放器樣式',[['vinyl','唱片'],['album','專輯'],['compact','極簡']],config.style??'album',style=>patch({style})));appearance.append(layout);
                for(const [key,label,initial] of [['showCover','專輯圖片',true],['rotate','旋轉動畫',true],['showProgress','播放進度',true],['showPlaylist','播放清單',true],['loop','循環播放',false],['shuffle','隨機播放',false]])appearance.append(toggle(label,config[key]??initial,value=>patch({[key]:value})));
                const volume=node('input',null,{type:'range',min:0,max:100,value:config.volume??70,ariaLabel:'音量'});const amount=node('span',String(config.volume??70)+'%');volume.oninput=()=>{amount.textContent=volume.value+'%';};volume.onchange=()=>patch({volume:Number(volume.value)});const row=node('div',null,{className:'character-inspector-value-row'}),score=node('div',null,{className:'character-music-volume-setting'});score.append(volume,amount);row.append(node('span','音量'),score);appearance.append(row);
              }
              if(component.type==='radar'){
                const pattern=node('div',null,{className:'character-inspector-inline'});
                const label=node('span','圖樣');
                const choices=node('div',null,{className:'character-inspector-tabs character-inspector-segments',ariaLabel:'圖樣'});
                choices.setAttribute('role','group');
                for(const [key,name] of [['circle','圓形'],['polygon','角型']]){
                  const control=button('',()=>{patchAppearance({radarShape:key});render();});control.title=name;control.setAttribute('aria-label',name);
                  const ns='http://www.w3.org/2000/svg',preview=document.createElementNS(ns,'svg');
                  preview.setAttribute('viewBox','0 0 32 32');preview.setAttribute('width','22');preview.setAttribute('height','22');preview.setAttribute('aria-hidden','true');preview.setAttribute('focusable','false');preview.style.flexShrink='0';preview.style.display='block';
                  const shape=(tag,attrs)=>{const element=document.createElementNS(ns,tag);for(const [attr,value] of Object.entries(attrs))element.setAttribute(attr,String(value));preview.append(element);};
                  const vertices=Array.from({length:5},(_,i)=>{const angle=-Math.PI/2+i*2*Math.PI/5;return [Math.cos(angle),Math.sin(angle)];});
                  for(const radius of [4,8,12]){
                    const stroke={fill:'none',stroke:'currentColor','stroke-width':1.2,'stroke-linejoin':'round'};
                    if(key==='circle')shape('circle',{cx:16,cy:16,r:radius,...stroke});
                    else shape('polygon',{points:vertices.map(([x,y])=>[16+x*radius,16+y*radius].join(',')).join(' '),...stroke});
                  }
                  for(const [x,y] of vertices)shape('line',{x1:16,y1:16,x2:16+x*12,y2:16+y*12,stroke:'currentColor','stroke-width':.8});
                  control.append(preview);
                  control.setAttribute('aria-pressed',String((component.appearance?.radarShape==='polygon'?'polygon':'circle')===key));choices.append(control);
                }
                pattern.append(label,choices);appearance.append(pattern);
              }
              if(component.type==='stats'){
                const style=node('select',null,{ariaLabel:'數值顯示'});
                for(const [value,label] of [['progress','進度條'],['number','數值'],['slider','滑桿'],['counter','計數器'],['uses','使用次數'],['ring','環形數值'],['compound','複合數值']])style.append(node('option',label,{value}));
                style.value=component.numericPresentation??'progress';style.onchange=()=>{commit(updateAt(data,activeTab,component.id,current=>({...current,numericPresentation:style.value})));render();};const label=node('label','數值顯示');label.append(style);appearance.append(label);
              }
              if(noteTextInspector){appearance.prepend(node('strong','外觀'));const more=node('details',null,{className:'note-text-more'});more.append(node('summary','更多設定'),basic);settings.append(appearance,more);}else settings.append(appearance);
              if(!independentNote&&['key_value','palette'].includes(component.type)){
                const lines=characterFieldLines(component.appearance);
                for(const [value,label] of [['underline','底線'],['divider','分隔線'],['vertical','垂直線']])appearance.append(toggle(label,lines[value],checked=>patchAppearance({[value]:checked})));
              }
              settings.dataset.inspectorSection='component';right.insertBefore(settings,right.children[1]??null);
              if(['tags','key_value','palette','radar','stats','rating','tendency','quadrant','music'].includes(component.type)){
                const tabs=node('div',null,{className:'character-inspector-tabs',ariaLabel:'屬性分類'});
                tabs.setAttribute('role','group');
                const show=which=>{for(const child of right.children){if(child===tabs||child.contains(propertyHeading))continue;child.hidden=which==='field'?child.dataset.inspectorSection!=='field':child.dataset.inspectorSection==='field';}for(const control of tabs.children)control.setAttribute('aria-pressed',String(control.dataset.section===which));};
                for(const [key,label] of [['component','元件'],['field',component.type==='music'?'曲目':component.type==='tags'?'分類':'欄位']]){const control=button(label,()=>{inspectorSection=key;show(key);});control.dataset.section=key;tabs.append(control);}
                propertyHeading.after(tabs);queueMicrotask(()=>show(inspectorSection));
              }
            }
            const advancedSettings=!noteTypes.includes(component.type)&&!isContainer(component)&&!['plain_text','heading','tags','key_value','palette','radar','stats','rating','tendency','quadrant','music'].includes(component.type)&&!singleImage?button(!independentNote&&characterSupportsReferences(component.type)?'進階設定與資料引用':'進階設定',()=>openComponentForm(component,'layout')):null;
            const remove=button('刪除元件',()=>{
              if(!confirm(isContainer(component)?'刪除容器及其中元件？共用素材不會被刪除。':'刪除元件？共用素材不會被刪除。'))return;
              commit(updateCharacterNode(data,component.id,()=>null,activeTab));
              selectedComponent=undefined;additionalSelection.clear();inspectorField=undefined;render();
            });
            remove.dataset.danger='true';
            const positionLocked=data.componentLayouts?.[component.id]?.locked===true;
            const lockButton=button(positionLocked?'🔒':'🔓',()=>{
              const state=grid.characterGrid,box=state?.placed?.get(component.id);if(!box)return;
              const layouts={...data.componentLayouts},prior=layouts[component.id]??{};
              layouts[component.id]={...prior,...box,height:null,locked:!positionLocked,fixed:positionLocked?Boolean(prior.fixed):true};
              commit({...data,componentLayouts:layouts});render();
            });
            lockButton.className='character-position-lock';lockButton.setAttribute('aria-label',positionLocked?'解除位置鎖定':'鎖定位置');lockButton.title=positionLocked?'解除位置鎖定':'鎖定位置';lockButton.setAttribute('aria-pressed',String(positionLocked));
            lockButton.replaceChildren();const lockSvg=document.createElementNS('http://www.w3.org/2000/svg','svg');lockSvg.setAttribute('viewBox','0 0 24 24');lockSvg.setAttribute('width','18');lockSvg.setAttribute('height','18');lockSvg.setAttribute('fill','none');lockSvg.setAttribute('stroke','currentColor');lockSvg.setAttribute('stroke-width','1.7');lockSvg.setAttribute('stroke-linecap','round');lockSvg.setAttribute('stroke-linejoin','round');lockSvg.setAttribute('aria-hidden','true');
            for(const d of ['M5 11h14v10H5z',positionLocked?'M8 11V7a4 4 0 0 1 8 0v4':'M8 11V7a4 4 0 0 1 8 0','M12 15v2']){const path=document.createElementNS('http://www.w3.org/2000/svg','path');path.setAttribute('d',d);lockSvg.append(path);}lockButton.append(lockSvg);
            const moveAction=button('移動至其他分頁或容器',()=>openDestination());moveAction.disabled=positionLocked;
            if(independentNote&&['note_text','note_math'].includes(component.type)){propertyHeading.textContent='文字元件';const actions=node('div',null,{className:'note-text-actions'});const copy=button('複製元件',()=>copySelected(false));for(const [control,glyph,label] of [[copy,'⧉','複製元件'],[remove,'×','刪除元件']]){control.textContent=glyph;control.title=label;control.setAttribute('aria-label',label);}actions.append(lockButton,copy,remove);propertyHeading.parentElement.append(actions);const more=right.querySelector('.note-text-more');if(more)more.append(moveAction);else right.append(moveAction);}else if(independentNote){right.append(lockButton,moveAction,button('複製元件',()=>copySelected(false)),remove);}else controls.append(lockButton,componentMenu((component.title||'元件')+'的元件操作',[
              moveAction,
              button('複製元件',()=>copySelected(false)),remove
            ]));
            if(advancedSettings)right.append(advancedSettings);
             if(component.type==='image'){
              const settings=node('div',null,{className:'character-inspector-group',ariaLabel:'圖片設定'});
              const scale=node('input',null,{type:'range',min:25,max:200,step:5,value:component.imageScale??100});
              const label=node('label','圖片縮放 '+(component.imageScale??100)+'%');label.append(scale);
              scale.oninput=()=>{label.firstChild.textContent='圖片縮放 '+scale.value+'%';const image=target.querySelector('img.gallery-image');if(image)image.style.transform=`scale(${Number(scale.value)/100})`;};
              scale.onchange=()=>{commit(updateAt(data,activeTab,component.id,current=>({...current,imageScale:Number(scale.value)})));render();};
              settings.append(label,button('恢復預設比例',()=>{commit(updateAt(data,activeTab,component.id,current=>({...current,imageScale:100})));render();}),button('貼合圖片比例',()=>{const state=grid.characterGrid,box=state?.placed?.get(component.id),image=target.querySelector('img.gallery-image');if(!box||!image?.naturalWidth||!image.naturalHeight)return;const style=getComputedStyle(target);const sum=keys=>keys.reduce((n,k)=>n+(parseFloat(style[k])||0),0);const patch=fitCharacterImageBox(box,state,component.id,image.naturalWidth/image.naturalHeight,sum(['paddingLeft','paddingRight','borderLeftWidth','borderRightWidth']),sum(['paddingTop','paddingBottom','borderTopWidth','borderBottomWidth']));if(patch)updatePosition(patch);}));right.append(settings);
             }
             if(component.type==='gallery'){
              const presentation=node('div',null,{className:'character-inspector-group',ariaLabel:'圖片呈現'});
              const fit=node('select',null,{ariaLabel:'圖片顯示方式'});
              for(const [value,label] of [['contain','完整顯示'],['cover','填滿並裁切']])fit.append(node('option',label,{value}));
              fit.value=component.imageFit??'contain';
              fit.onchange=()=>commit(updateAt(data,activeTab,component.id,current=>({...current,imageFit:fit.value})));
              const fitLabel=node('label','圖片顯示方式');fitLabel.append(fit);
              const ratio=node('select',null,{ariaLabel:'圖片比例'});
              for(const [value,label] of [['natural','原始比例'],['1 / 1','正方形'],['4 / 5','直式 4:5'],['16 / 9','橫式 16:9']])ratio.append(node('option',label,{value}));
              ratio.value=component.imageAspectRatio??'natural';
              ratio.onchange=()=>commit(updateAt(data,activeTab,component.id,current=>({...current,imageAspectRatio:ratio.value==='natural'?null:ratio.value})));
              const ratioLabel=node('label','圖片比例');ratioLabel.append(ratio);
              presentation.append(fitLabel,ratioLabel);right.append(presentation);
            }
            if(isContainer(component)){
              const settings=node('div',null,{className:'character-inspector-group',ariaLabel:'容器排列'});
              const layoutRow=node('div',null,{className:'character-inspector-inline'});layoutRow.append(node('span','排列方式'));
              const layout=component.layoutMode??(component.type==='columns'?'grid':'stack');
              layoutRow.append(segmentedControl('容器排列方式',[
                ['stack','垂直排列','list'],['grid','多欄網格','columns'],
              ],layout,layoutMode=>{
                commit(updateAt(data,activeTab,component.id,current=>({...current,layoutMode})));
                render();
              },{icon}));
              settings.append(layoutRow);
              if(layout==='grid'){
                const count=node('select',null,{ariaLabel:'容器欄數'});
                for(const value of [1,2,3,4])count.append(node('option',String(value)+' 欄',{value:String(value)}));
                count.value=String(component.columnCount??(component.type==='columns'?4:2));
                count.onchange=()=>{
                  commit(updateAt(data,activeTab,component.id,current=>({...current,columnCount:Number(count.value)})));
                  render();
                };
                settings.append(count);
              }
              
              if(!supportsDashboard){
                settings.append(field('內容寬度（12 欄）',component.size?.span??4,value=>commit(updateAt(data,activeTab,component.id,current=>({...current,size:{...current.size,span:Math.max(1,Math.min(12,Number(value)||4))}}))),
                  {type:'number',min:1,max:12}),
                  field('固定高度（px；留白為自動）',component.size?.height??'',value=>commit(updateAt(data,activeTab,component.id,current=>({...current,size:{...current.size,height:value===''?null:Math.max(80,Math.min(1200,Number(value)||80))}}))),
                    {type:'number',min:80,max:1200}));
              }
              right.append(settings);
            }
            function copySelected(shareValues){
              if(independentNote&&characterHierarchy([component]).some(c=>isRetiredNoteComponent(c.type)))return;
              const {duplicate,data:copy}=duplicateCharacterComponent(data,component,{shareValues:!independentNote&&shareValues});
              const layouts={...copy.componentLayouts};const original=data.componentLayouts?.[component.id];if(original)layouts[duplicate.id]={...original,fixed:false,locked:false};
              commit(appendTo({...copy,componentLayouts:layouts},activeTab,block.id,duplicate));
              selectedComponent=duplicate.id;additionalSelection.clear();inspectorField=undefined;render();
            }
            const destination=node('select',null,{ariaLabel:'移動元件至分頁與區塊'});
            destination.append(node('option','選擇目標區塊',{value:''}));
            const descendants=new Set(characterHierarchy([component]).map(entry=>entry.id));
            for(const tab of tabs.filter(value=>!value.special)){
              const containers=childrenFor(data,tab.id).filter(isContainer);
              if(!containers.length&&tab.id!==activeTab)
                destination.append(node('option',tab.title+'／新增區塊',{value:JSON.stringify([tab.id,null])}));
              for(const entry of containers){
                if(!descendants.has(entry.id)&&(tab.id!==activeTab||entry.id!==block.id))
                  destination.append(node('option',tab.title+'／'+entry.title,{value:JSON.stringify([tab.id,entry.id])}));
              }
            }
            destination.onchange=()=>{
              if(!destination.value||data.componentLayouts?.[component.id]?.locked)return;
              const [tabId,blockId]=JSON.parse(destination.value);
              const removed=updateCharacterNode(data,component.id,()=>null,activeTab);
              const next=blockId?appendTo(removed,tabId,blockId,component):
                withBlocks(removed,[...tabSections(removed,tabId),{id:crypto.randomUUID(),type:'group',title:'內容',contents:[component]}],tabId);
              commit(next);
              selectPage(tabId);render();
            };
            function openDestination(){
              const dialog=node('dialog',null,{className:'interface-dialog',ariaLabel:'移動元件'});
              const close=()=>dialog.close();
              dialog.append(dialogHeader('移動元件',close,{icon}));
              const destinationLabel=node('label','移動元件至其他區塊');destinationLabel.append(destination);dialog.append(destinationLabel);
              destination.addEventListener('change',()=>{if(destination.value)close();},{once:true});
              dialog.addEventListener('close',()=>dialog.remove(),{once:true});showInterfaceDialog(dialog);
            }

        }
        if(mode==='layout'&&!supportsDashboard){
          const controls=node('div',null,{className:'character-editor-controls'});
          const componentHandle=button('拖曳元件',()=>{});
          touchReorder(componentHandle,(x,y)=>{const target=document.elementFromPoint(x,y)?.closest('.character-editor-component');const targetBlock=target?.closest('.character-editor-block');const targetBlockId=targetBlock?.dataset.blockId;if(targetBlockId){commit(moveCharacterComponent(data,component.id,targetBlockId,target?.dataset.componentId,activeTab));render();}});
          controls.append(componentHandle,field('元件名稱',component.title,value=>commit(updateAt(data,activeTab,component.id,next=>({...next,title:value})))),
            field('欄寬（4–12）',component.size?.span??4,value=>commit(updateAt(data,activeTab,component.id,next=>({...next,size:{...next.size,span:Math.max(4,Math.min(12,value))}}))),{type:'number',min:4,max:12}),
            field('高度（120–1600）',component.size?.height??240,value=>commit(updateAt(data,activeTab,component.id,next=>({...next,size:{...next.size,height:Math.max(120,Math.min(1600,value))}}))),{type:'number',min:120,max:1600}));
          const move=node('select',null,{ariaLabel:'移動元件至區塊'});
          for(const group of blocks)move.append(node('option',group.title,{value:group.id}));
          move.value=block.id;
          move.onchange=()=>{const next=moveCharacterComponent(data,component.id,move.value,undefined,activeTab);commit(next);render();};
          const moveLabel=node('label','移至區塊',{className:'character-editor-field'});moveLabel.append(move);controls.append(moveLabel);
          const index=block.contents.findIndex(x=>x.id===component.id);
          controls.append(button('↑',()=>{const next=clone(data),all=tabSections(next,activeTab),items=all.find(x=>x.id===block.id).contents;if(index>0)[items[index-1],items[index]]=[items[index],items[index-1]];commit(next);render();}),
            button('↓',()=>{const next=clone(data),all=tabSections(next,activeTab),items=all.find(x=>x.id===block.id).contents;if(index<items.length-1)[items[index+1],items[index]]=[items[index],items[index+1]];commit(next);render();}));
          card.append(controls);
          card.style.position='relative';
          const resizeHandle=button('↘',()=>{});
          resizeHandle.setAttribute('aria-label','拖曳調整元件寬度與高度');
          Object.assign(resizeHandle.style,{position:'absolute',right:'2px',bottom:'2px',zIndex:'2',width:'28px',height:'28px',padding:'0',cursor:'nwse-resize',touchAction:'none',userSelect:'none'});
          resizeHandle.onpointerdown=event=>{
            if(!event.isPrimary)return;
            event.preventDefault();resizeHandle.setPointerCapture?.(event.pointerId);
            const startX=event.clientX,startY=event.clientY;
            const startSpan=component.size?.span??4,startHeight=component.size?.height??240;
            const move=pointer=>{
              const span=Math.max(4,Math.min(12,startSpan+Math.round((pointer.clientX-startX)/Math.max(1,grid.clientWidth/12))));
              const height=Math.max(120,Math.min(1600,startHeight+Math.round(pointer.clientY-startY)));
              if(span!==startSpan||height!==startHeight)commit(updateAt(data,activeTab,component.id,current=>({...current,size:{...current.size,span,height}})));
            };
            resizeHandle.onpointermove=move;
            resizeHandle.onpointerup=()=>{resizeHandle.onpointermove=null;resizeHandle.onpointerup=null;resizeHandle.onpointercancel=null;};
            resizeHandle.onpointercancel=resizeHandle.onpointerup;
          };
          card.append(resizeHandle);
          card.draggable=true;
          card.ondragstart=event=>event.dataTransfer?.setData('application/x-fictio-component',component.id);
          card.ondragenter=event=>{event.preventDefault();markDropTarget(card,event);};
          card.ondragover=event=>{event.preventDefault();markDropTarget(card,event);};
          card.ondragleave=event=>{if(!card.contains(event.relatedTarget))clearDropTarget(card);};
          card.ondrop=event=>{
            event.preventDefault();event.stopPropagation();
            const after=card.dataset.dropPosition==='after';clearDropTarget(card);
            const source=event.dataTransfer?.getData('application/x-fictio-component');
            if(source&&source!==component.id){
              const siblings=block.contents??[],index=siblings.findIndex(value=>value.id===component.id);
              const beforeId=after?siblings[index+1]?.id:component.id;
              const next=moveCharacterComponent(data,source,block.id,beforeId,activeTab);
              commit(next);render();
            }
          };
        }
        grid.append(card);
      }
      if(supportsDashboard){
        const observer=mountCharacterGrid(grid,entries,data.componentLayouts,{layered:independentNote});
        if(observer)observers.push(observer);
      }
      return grid;
    };
    for(const block of blocks){
      if(block.pageRoot){
        const pageGrid=renderGrid(block);
        const empty=content.querySelector?.('.character-page-empty');
        if(empty)pageGrid.append(empty);
        if(independentNote){
          const pageId=activeTab;
          const updateMarks=shapes=>({...data,pageAnnotations:{...data.pageAnnotations,[pageId]:shapes}});
          const {view,observer}=mountNoteAnnotations(pageGrid,
            hiddenNoteLayers.has('mark')?[]:data.pageAnnotations?.[pageId]??[],{
              editable:editMarks,editorPanel:markPanel,session:markSessions.get(pageId),icon,
              names:Object.fromEntries(NOTE_TOOL_GROUPS.find(([key])=>key==='mark')[2]),
              onChange:shapes=>commit(updateMarks(shapes)),
              onUpdate:()=>syncGeometryToolbar(),
              onLegacyResolved:shapes=>{if(dashboard){data=updateMarks(shapes);onChange(data,false);}},
            });
          markView=view;
          if(observer)observers.push(observer);
        }
        content.append(pageGrid);
        continue;
      }
      const section=node('section',null,{className:'character-editor-block'});
      const title=node('header',null,{className:'character-editor-block-title'});
      section.dataset.blockId=block.id;
      if(editable&&supportsDashboard){
        const index=blocks.findIndex(x=>x.id===block.id);
        const move=delta=>{
          const before=blocks[index+(delta<0?-1:2)]?.id;
          commit(reorderCharacterBlock(data,block.id,before,activeTab));render();
        };
        if(selectedComponent===block.id){
          section.classList.add('character-selected-block');
          propertyHeading.textContent='區塊屬性';
          right.append(node('p',block.title,{className:'character-inspector-context'}),
            field('區塊名稱',block.title,title=>commit(updateAt(data,activeTab,block.id,entry=>({...entry,title})))));
          const visible=node('input',null,{type:'checkbox',checked:block.showTitle!==false});
          visible.onchange=()=>commit(updateAt(data,activeTab,block.id,entry=>({...entry,showTitle:visible.checked})));
          const fieldLabel=node('label','顯示區塊標題',{className:'character-boolean-setting'});
          fieldLabel.prepend(visible);right.append(fieldLabel);
        }
        const blockHandle=workspaceButton('拖曳區塊','drag',()=>{});
        blockHandle.draggable=true;
        blockHandle.ondragstart=event=>{
          event.dataTransfer?.setData('application/x-fictio-block',block.id);
          blockDrag(true);
        };
        blockHandle.ondragend=()=>blockDrag(false);
        touchReorder(blockHandle,(x,y)=>{
          const id=document.elementFromPoint(x,y)?.closest('.character-editor-block')?.dataset.blockId;
          if(id&&id!==block.id){commit(reorderCharacterBlock(data,block.id,id,activeTab));render();}
        },blockDrag);
        const name=button(block.title||'未命名區塊',()=>{
          const currentTitle=tabSections(data,activeTab).find(entry=>entry.id===block.id)?.title??'';
          const input=node('input',null,{value:currentTitle,ariaLabel:'區塊名稱'});
          input.onblur=()=>{
            const title=input.value.trim();
            if(title!==currentTitle)commit(updateAt(data,activeTab,block.id,value=>({...value,title})));
            name.textContent=title||'未命名區塊';
            input.replaceWith(name);
          };
          input.onkeydown=event=>{
            if(event.isComposing||!['Escape','Enter'].includes(event.key))return;
            event.preventDefault();
            if(event.key==='Escape')input.value=currentTitle;
            input.blur();name.focus({preventScroll:true});
          };
          fitCharacterInlineInput(input,name);name.replaceWith(input);input.focus({preventScroll:true});input.select();
        });
        name.className='character-block-name';
        const collapsed=collapsedBlocks.has(block.id);
        const fold=workspaceButton(collapsed?'展開區塊':'收合區塊','expand',()=>{
          if(collapsed)collapsedBlocks.delete(block.id);
          else collapsedBlocks.add(block.id);
          render();
        });
        fold.setAttribute('aria-expanded',String(!collapsed));
        fold.classList.add('character-section-fold');
        const remove=button('刪除區塊',()=>{
          if(block.contents?.length&&!confirm('刪除區塊及其中的元件？共用素材不會被刪除。'))return;
          commit(withBlocks(data,blocks.filter(value=>value.id!==block.id),activeTab));render();
        });
        remove.dataset.danger='true';
        const heading=node('h3');heading.append(name);
        title.append(blockHandle,heading,fold,componentMenu((block.title||'未命名區塊')+'的區塊操作',[
          ...(index>0?[button('上移區塊',()=>move(-1))]:[]),
          ...(index<blocks.length-1?[button('下移區塊',()=>move(1))]:[]),
          button('區塊屬性',()=>selectComponent(block.id,{properties:true})),
          button('在上方新增區塊',()=>addBlock(block.id)),remove,
        ]));
      }else if(mode==='layout'){
        const name=field('區塊名稱',block.title,value=>commit(withBlocks(data,blocks.map(x=>x.id===block.id?{...x,title:value}:x),activeTab)));
        title.append(name);
        const index=blocks.findIndex(x=>x.id===block.id);
        const blockHandle=button('拖曳區塊',()=>{});
        touchReorder(blockHandle,(x,y)=>{const target=document.elementFromPoint(x,y)?.closest('.character-editor-block');const targetId=target?.dataset.blockId;if(targetId&&targetId!==block.id){commit(reorderCharacterBlock(data,block.id,targetId,activeTab));render();}},blockDrag);
        title.append(blockHandle,button('↑',()=>{const next=clone(blocks);if(index>0)[next[index-1],next[index]]=[next[index],next[index-1]];commit(withBlocks(data,next,activeTab));render();}),
          button('↓',()=>{const next=clone(blocks);if(index<next.length-1)[next[index+1],next[index]]=[next[index],next[index+1]];commit(withBlocks(data,next,activeTab));render();}),
          button('刪除區塊',()=>{if(block.contents?.length&&!confirm('刪除區塊及其中的元件？'))return;commit(withBlocks(data,blocks.filter(x=>x.id!==block.id),activeTab));render();}));
      }else if(block.showTitle!==false)title.append(node('h3',block.title));
      if(block.appearance?.border===false)section.classList.add('character-open-section');
      if(mode==='layout'&&!supportsDashboard){
        title.draggable=true;
        title.ondragstart=event=>{
          event.dataTransfer?.setData('application/x-fictio-block',block.id);
          blockDrag(true);
        };
        title.ondragend=()=>blockDrag(false);
      }
      if(editable&&supportsDashboard||mode==='layout'){
        section.ondragenter=event=>{event.preventDefault();markDropTarget(section,event);};
        section.ondragover=event=>{event.preventDefault();markDropTarget(section,event);};
        section.ondragleave=event=>{if(!section.contains(event.relatedTarget))clearDropTarget(section);};
        section.ondrop=event=>{
          event.preventDefault();blockDrag(false);
          const after=section.dataset.dropPosition==='after';clearDropTarget(section);
          const source=event.dataTransfer?.getData('application/x-fictio-block');
          if(source&&source!==block.id){
            const index=blocks.findIndex(value=>value.id===block.id),beforeId=after?blocks[index+1]?.id:block.id;
            commit(reorderCharacterBlock(data,source,beforeId,activeTab));render();
          }
        };
      }
      if((editable&&supportsDashboard)||mode==='layout'||block.showTitle!==false)section.append(title);
      if(editable&&collapsedBlocks.has(block.id)){content.append(section);continue;}
      const grid=renderGrid(block);
      if(mode==='layout'&&!supportsDashboard){
        const add=node('select',null,{ariaLabel:'元件類型'});add.append(node('option','選擇元件類型',{value:''}));
        for(const type of CHARACTER_COMPONENT_TYPES.filter(type=>!type.type.startsWith('note_')&&(isWorld||type.type!=='map')))add.append(node('option',type.label,{value:type.type}));
        section.append(group(add,button('新增元件',()=>{if(!add.value)return;const component=newCharacterComponent(add.value);const target=blocks.find(value=>value.id===block.id);const next=withBlocks(data,blocks.map(value=>value.id===block.id?{...value,contents:[...(value.contents??[]),component]}:value),activeTab);commit(next);render();})));
      }
      section.append(grid);
      if(editable&&supportsDashboard){
        const add=button('＋ 新增元件',()=>openPicker(block.id));
        add.className='character-inline-add';
        section.append(add);
      }
      content.append(section);
    }
    if(supportsDashboard){
      const workbench=node('div',null,{className:'character-workbench'});
      if(independentNote)workbench.classList.add('note-workbench');
      const contentScroll=node('div',null,{className:'character-content-scroll',tabIndex:0,ariaLabel:(kinds[item.kind]??'角色卡')+'內容'});
      const headerDecoration=decoration('header'),footerDecoration=decoration('footer');if(headerDecoration)content.prepend(headerDecoration);if(footerDecoration)content.append(footerDecoration);
      const zoomable=!special&&typeof ResizeObserver!=='undefined';
      if(zoomable){mountCanvasZoom(contentScroll,content);}else contentScroll.append(content);
      if(zoomable){
        const zoom=node('div',null,{className:'character-canvas-zoom-controls'});
        const minus=button('−',()=>root.querySelector('.character-content-scroll')?.canvasZoomBy?.(1/1.2));minus.setAttribute('aria-label','縮小畫布');
        const reset=button(Math.round(canvasZoom*100)+'%',()=>root.querySelector('.character-content-scroll')?.canvasZoomReset?.());reset.dataset.canvasZoomValue='';reset.title='恢復畫布 '+Math.round(defaultCanvasZoom()*100)+'%';
        const plus=button('＋',()=>root.querySelector('.character-content-scroll')?.canvasZoomBy?.(1.2));plus.setAttribute('aria-label','放大畫布');
        const fit=button('符合寬度',()=>root.querySelector('.character-content-scroll')?.canvasZoomFit?.());fit.setAttribute('aria-label','畫布符合可用寬度');zoom.append(minus,reset,plus,fit);workbench.append(zoom);
      }
      scrollHost=contentScroll;
      left.hidden=!dashboard||!leftOpen;
      if(markPanel){
        propertyHeading.textContent='標記';
        right.setAttribute('aria-label','標記圖層');
        right.classList.add('note-diagram-properties','note-geometry-properties');
        right.replaceChildren(propertyHeading.parentElement,markPanel);
      }else if(dashboard&&!selectedComponent)right.append(node('p','選取元件以調整屬性',{className:'character-inspector-context'}));
      const mobileSheet=dashboard&&!independentNote&&narrowTools();
      right.hidden=!dashboard||(!rightOpen&&!mobileSheet);
      workbench.dataset.left=String(!left.hidden);workbench.dataset.right=String(dashboard&&rightOpen);
      if(diagramPanel){
        right.classList.add('note-diagram-properties');
        if(geometryTools){
          propertyHeading.textContent='圖層';
          right.setAttribute('aria-label','圖層');
          right.classList.add('note-geometry-properties');
          const header=propertyHeading.parentElement;
          const groupLock=right.querySelector('.character-position-lock');
          if(groupLock){
            const label=groupLock.getAttribute('aria-pressed')==='true'?'解鎖整組位置':'鎖定整組位置';
            groupLock.title=label;
            groupLock.setAttribute('aria-label',label);
            header.append(groupLock);
          }
          right.replaceChildren(header,diagramPanel);
        }else{
          propertyHeading.textContent='函數圖';
          right.setAttribute('aria-label','函數圖設定');
          const header=propertyHeading.parentElement;
          const layout=node('details',null,{className:'note-graph-layout'});
          layout.append(node('summary','元件版面'),...[...right.children].filter(child=>child!==header));
          right.replaceChildren(header,diagramPanel,layout);
        }
      }
      workbench.append(left,contentScroll,right);
      if(mobileSheet){
        workbench.dataset.mobileSheet='';
        right.inert=!rightOpen;
        const handle=button('',()=>{if(!swiped){rightOpen?rightOpen=false:showProperties();render();}});
        handle.className='character-sheet-handle';
        handle.setAttribute('aria-label',rightOpen?'收合屬性面板':'展開屬性面板');
        handle.setAttribute('aria-expanded',String(rightOpen));handle.setAttribute('aria-controls',right.id);
        handle.dataset.workspaceRight='';
        let startY,swiped=false;
        handle.onpointerdown=event=>{startY=event.clientY;swiped=false;handle.setPointerCapture?.(event.pointerId);};
        handle.onpointerup=event=>{if(startY===undefined)return;const dy=event.clientY-startY;startY=undefined;if(Math.abs(dy)<24)return;swiped=true;const next=dy<0;if(next!==rightOpen){if(next)showProperties();else rightOpen=false;render();}};
        handle.onpointercancel=()=>{startY=undefined;swiped=false;};
        workbench.append(handle);

      }
      if(editable&&pageContents.length&&!independentNote){
        const add=button('＋',()=>openPicker());add.className='character-inline-add character-page-add';add.setAttribute('aria-label','快捷新增元件');add.title='新增元件';workbench.append(add);
      }
      for(const [side,key] of [['left','leftAssetId'],['right','rightAssetId']]){
        const rail=node('div',null,{className:'character-side-rail character-side-rail-'+side});
        const file=assets.find(asset=>asset.id===appearance.side?.[key]);
        if(!editable&&file){const image=node('img',null,{alt:''});image.style.objectFit=appearance.side?.fit==='contain'?'contain':'cover';onAssetPreview(image,file);rail.append(image);}
        workbench.append(rail);
      }
      if(dashboard){
        const edge=(side,label,glyph,panel,action)=>{
          const toggle=workspaceButton(label,glyph,action);
          toggle.classList.add('character-panel-edge-toggle','character-panel-edge-'+side);
          toggle.setAttribute('aria-controls',panel.id);
          toggle.setAttribute('aria-expanded','false');
          if(side==='left')toggle.dataset.workspaceLeft='';
          else toggle.dataset.workspaceRight='';
          workbench.append(toggle);
        };
        if(independentNote){
          workbench.classList.add('note-floating-panels');
          for(const [side,panel,open,label] of [
            ['left',left,leftOpen,'工具面板'],
            ['right',right,rightOpen,markPanel?'標記面板':geometryTools?'圖層面板':'屬性面板'],
          ]){
            const toggle=workspaceButton((open?'收合':'展開')+label,side==='left'?'leftPanel':'rightPanel',()=>{
              if(side==='left'){
                leftOpen=!leftOpen;
                if(leftOpen&&narrowTools())rightOpen=false;
              }else if(rightOpen)rightOpen=false;
              else showProperties();
              render();
              root.querySelector('[data-workspace-'+side+']')?.focus({preventScroll:true});
            });
            toggle.classList.add('character-panel-edge-toggle','character-panel-edge-'+side,'note-panel-floating');
            toggle.setAttribute('aria-controls',panel.id);
            toggle.setAttribute('aria-expanded',String(open));
            toggle.setAttribute('data-workspace-'+side,'');
            workbench.append(toggle);
          }
        }
        if(!independentNote&&!leftOpen)edge('left','展開新增元件','leftPanel',left,()=>{
          leftOpen=true;if(narrowTools())rightOpen=false;render();
          root.querySelector('.character-tools-panel .character-panel-heading button')?.focus({preventScroll:true});
        });
        if(!independentNote&&!rightOpen&&!mobileSheet)edge('right','展開元件屬性','rightPanel',right,()=>{
          showProperties();render();
          root.querySelector('.character-properties-panel .character-panel-heading button')?.focus({preventScroll:true});
        });
        if(toolbar){
          const controls=node('div',null,{className:'character-header-design-tools'});
          const back=workspaceButton('復原','undo',()=>changeHistory(undo,redo));back.dataset.undo='';back.disabled=!undo.length;
          const forward=workspaceButton('重做','redo',()=>changeHistory(redo,undo));forward.dataset.redo='';forward.disabled=!redo.length;
          controls.append(back,forward);
          toolbar.prepend(controls);
        }
      }
      if(dashboard){
        const dismiss=workspaceButton('關閉工具面板','close',()=>{
          const openLeft=!left.hidden;
          leftOpen=false;if(!independentNote){rightOpen=false;selectedComponent=undefined;additionalSelection.clear();inspectorField=undefined;lastValueClick=undefined;}render();
          root.querySelector(openLeft?'[data-workspace-left]':'[data-workspace-right]')?.focus({preventScroll:true});
        });
        dismiss.className='character-panel-backdrop';
        dismiss.tabIndex=-1;
        dismiss.hidden=left.hidden; // Only the left component picker is modal.
        workbench.append(dismiss);
        contentScroll.addEventListener('click',event=>{
          if(!selectedComponent||event.target.closest('button, input, textarea, select, a, summary, [contenteditable], [data-component-id], [data-block-id] header, .work-actions-menu'))return;
          selectComponent(undefined);
        });
        // The editor owns the shortcut only while its focused canvas is active.
        root.onkeydown=event=>{
          const ids=new Set([selectedComponent,...additionalSelection].filter(Boolean));
          const components=characterHierarchy(tabSections(data,activeTab)).filter(component=>ids.has(component.id)&&!component.pageRoot);
          const marks=editMarks?markView?.noteGeometryState?.():null;
          const markSelected=marks?.count>0&&['select','node'].includes(marks.tool);
          const command=characterShortcut(event,{hasSelection:components.length>0||markSelected&&['Backspace','Delete'].includes(event.key),hasClipboard:Boolean(componentClipboard),hasTextSelection:Boolean(window.getSelection?.()?.toString())});
          if(!command)return;
          event.preventDefault();event.stopPropagation();
          if(event.repeat)return;
          const focusCanvas=()=>{if(selectedComponent)focusSelection();else root.querySelector('.character-content-scroll')?.focus({preventScroll:true});};
          if(command==='undo'||command==='redo'){
            changeHistory(command==='undo'?undo:redo,command==='undo'?redo:undo);
            if(selectedComponent&&!childrenFor(data,activeTab).some(component=>component.id===selectedComponent)){selectedComponent=undefined;additionalSelection.clear();inspectorField=undefined;render();}
            focusCanvas();return;
          }
          const remove=()=>{
            if(!confirm(components.length>1?'刪除選取的 '+components.length+' 個元件？共用素材不會被刪除。':'刪除元件？共用素材不會被刪除。'))return false;
            let next=data;
            for(const component of components)next=updateCharacterNode(next,component.id,()=>null,activeTab);
            if(!commit(next))return false;selectedComponent=undefined;additionalSelection.clear();inspectorField=undefined;render();focusCanvas();return true;
          };
          if(command==='delete'){if(markSelected&&markView?.noteGeometryDeleteSelection?.())return;if(components.length===1&&components[0].type==='note_geometry'){const host=findComponent(components[0].id)?.querySelector('.note-component');if(host?.noteGeometryDeleteSelection?.())return;deleteGeometryGroup();return;}remove();return;}
          const snapshot=()=>{
            const positions={};
            for(const component of characterHierarchy(components)){
              const card=findComponent(component.id),box=card?.parentElement?.characterGrid?.placed?.get(component.id);
              const stored=data.componentLayouts?.[component.id];if(box||stored)positions[component.id]={...stored,...box};
            }
            return copyCharacterSelection(data,components,positions);
          };
          if(command==='copy'){componentClipboard=snapshot();return;}
          if(command==='cut'){const copied=snapshot();if(remove())componentClipboard=copied;return;}
          const clipboard=command==='duplicate'?snapshot():componentClipboard;
          const roots=tabSections(data,activeTab);
          const parent=characterHierarchy(roots).find(component=>component.contents?.some(child=>child.id===selectedComponent))??roots.find(component=>component.pageRoot);
          if(!parent)return;
          const siblingCards=(parent.contents??[]).map(component=>findComponent(component.id)).filter(Boolean);
          const destinationGrid=siblingCards[0]?.parentElement;
          const state=destinationGrid?.characterGrid;
          const occupied=state?.placed?[...state.placed.values()]:(parent.contents??[]).map(component=>data.componentLayouts?.[component.id]).filter(box=>box&&box.h!=null);
          if(independentNote&&characterHierarchy(clipboard?.components??[]).some(c=>isRetiredNoteComponent(c.type)))return;
          const result=pasteCharacterSelection(data,clipboard,activeTab,parent.id,{columns:state?.columns??(independentNote?NOTE_GRID_COLUMNS:36),occupied});
          if(!result.ids.length)return;
          commit(result.data);selectedComponent=result.ids[0];additionalSelection=new Set(result.ids.slice(1));inspectorField=undefined;inspectorSection='component';render();focusCanvas();
          findComponent(selectedComponent)?.scrollIntoView?.({block:'nearest',inline:'nearest'});
        };
        workbench.addEventListener('keydown',event=>{
          if(event.key!=='Escape'||event.defaultPrevented||root.querySelector('.note-geometry-toolbar :popover-open'))return;
          if(!dismiss.hidden&&narrowTools()){event.preventDefault();dismiss.click();}
          else if(rightOpen&&narrowTools()){event.preventDefault();rightOpen=false;render();root.querySelector('[data-workspace-right]')?.focus({preventScroll:true});}
          else if(selectedComponent){event.preventDefault();selectComponent(undefined);}
        });
      }
      if(independentNote&&dashboard){
        const bar=node('div',null,{className:'note-context-toolbar',ariaLabel:'筆記屬性'});
        const chosen=diagramSelected??characterHierarchy(blocks).find(c=>c.id===selectedComponent);

        const invoke=(command,value)=>{const host=findComponent(selectedComponent)?.querySelector('.note-component');if(host?.noteCommand)host.noteCommand(command,value);};
        const syncTextToolbar=()=>{const host=findComponent(selectedComponent)?.querySelector('.note-component'),state=host?.noteTextState?.();if(!state)return;const role=bar.querySelector('select[aria-label="字級"]');if(role)role.value=state.role;bar.querySelector('.note-toolbar-bold')?.setAttribute('aria-pressed',String(state.bold));for(const key of ['left','center','right'])bar.querySelector('.note-align-'+key)?.setAttribute('aria-pressed',String(state.align===key));const old=bar.querySelector('.note-color-control');if(old&&old.dataset.currentColor!==state.color){const next=noteColorControl({value:state.color,tool:'text',label:'文字顏色',onChange:value=>invoke('color',value)});next.dataset.currentColor=state.color;old.replaceWith(next);}};workbench.addEventListener('note-text-state',syncTextToolbar);queueMicrotask(syncTextToolbar);
        if(chosen&&['note_text','note_math'].includes(chosen.type)){
          const roles=node('select',null,{ariaLabel:'字級'});for(const [value,label] of [['title','標題'],['body','內文'],['note','註記']])roles.append(node('option',label,{value}));roles.value=chosen.mathStyle?.role??chosen.runs?.[0]?.role??'body';roles.onchange=()=>invoke('role',roles.value);bar.append(roles);
          const bold=button('B',()=>invoke('bold'));bold.setAttribute('aria-pressed',String(Boolean(chosen.mathStyle?.bold??chosen.runs?.[0]?.bold)));bold.classList.add('note-toolbar-bold');bold.title='粗體';bold.setAttribute('aria-label','粗體');bar.append(bold);
          bar.append(noteColorControl({value:chosen.mathStyle?.color||chosen.runs?.[0]?.color||lastNoteColor('text'),tool:'text',label:'文字顏色',onChange:value=>invoke('color',value)}));
          for(const [key,label,glyph] of [['left','靠左','≡'],['center','置中','≡'],['right','靠右','≡']]){const control=button(glyph,()=>invoke('align',key));control.className='note-align-'+key;control.title=label;control.setAttribute('aria-label',label);bar.append(control);}
          if(chosen.type==='note_text'){for(const [glyph,label,cmd] of [['☷','項目','bullet'],['≣','編號','number'],['∑','公式','inline']]){const control=button(glyph,()=>invoke(cmd));control.title=label;control.setAttribute('aria-label',label);bar.append(control);}}
          else bar.append(button('LaTeX',()=>findComponent(selectedComponent)?.querySelector('.note-component')?.beginNoteEdit?.()));
        }else if(chosen?.type==='note_graph'){
          const controls=node('div',null,{className:'note-curve-toolbar',hidden:true});
          const colorHost=node('div');
          const graphHost=()=>findComponent(chosen.id)?.querySelector('.note-component');
          const width=noteLineWidthControl(value=>graphHost()?.noteGraphCommand?.('width',value),
            {label:'曲線線寬',min:.3,max:8});
          const style=node('select',null,{ariaLabel:'曲線線型'});
          for(const [value,label] of [['solid','實線'],['dash','虛線'],['dot','點線']])style.append(node('option',label,{value}));
          controls.append(colorHost,width.field,style);
          bar.append(controls);
          style.onchange=()=>graphHost()?.noteGraphCommand?.('lineStyle',style.value);
          syncGraphToolbar=()=>{
            const curve=graphHost()?.noteGraphSelected?.();
            controls.hidden=!curve;
            if(!curve)return;
            const color=curve.color||lastNoteColor('geometry');
            if(colorHost.dataset.color!==color){
              colorHost.replaceChildren(noteColorControl({value:color,tool:'geometry',label:'曲線顏色',
                onChange:value=>graphHost()?.noteGraphCommand?.('color',value)}));
              colorHost.dataset.color=color;
            }
            width.update(curve.width??1.6);
            style.value=curve.lineStyle??(curve.dashed?'dash':'solid');
          };
          queueMicrotask(syncGraphToolbar);
        }else if(geometryTools||editMarks){
          const styleTool=editMarks?'mark':'geometry';
          const controls=node('div',null,{className:'note-geometry-toolbar'});
          bar.append(controls);
          const geometryHost=()=>editMarks?markView:findComponent(chosen.id)?.querySelector('.note-component');
          const command=(key,value)=>geometryHost()?.noteGeometryCommand?.(key,value);
          const setPressed=(control,pressed)=>control.setAttribute('aria-pressed',String(Boolean(pressed)));
          let state;
          const popup=(label)=>{
            const wrap=node('div',null,{className:'note-geometry-popover'});
            const body=node('div',null,{className:'note-geometry-popover-body'});
            body.setAttribute('popover','auto');
            const trigger=button(label,()=>{
              if(body.matches(':popover-open'))body.hidePopover();
              else body.showPopover();
            });
            trigger.setAttribute('aria-expanded','false');
            bindActionMenu(trigger,body);
            wrap.append(trigger,body);
            controls.append(wrap);
            return {
              body,
              show:visible=>{
                if(!visible&&body.matches(':popover-open'))body.hidePopover();
                wrap.hidden=!visible;
              },
            };
          };
          const numeric=(parent,label,key,min,{step='any',max}={})=>{
            const field=node('label',label,{className:'note-geometry-number'});
            const input=node('input',null,{type:'number',step,ariaLabel:label});
            if(min!=null)input.min=min;
            if(max!=null)input.max=max;
            let current='';
            input.onchange=()=>{
              if(input.value!==''&&input.validity.valid&&Number.isFinite(input.valueAsNumber)){
                command(key,input.valueAsNumber);
              }
              input.value=current;
            };
            input.onkeydown=event=>{if(event.key==='Enter')input.blur();};
            field.append(input);
            parent.append(field);
            return {
              field,
              update:value=>{
                const next=Number.isFinite(value)?String(Number(value.toFixed(3))):'';
                if(current!==next)input.value=next;
                current=next;
              },
            };
          };

          const transform=button('變換',()=>command('tool','select'));
          const editNodes=button('節點',()=>command('tool','node'));
          const modes=node('div',null,{className:'note-geometry-modes',ariaLabel:editMarks?'標記編輯模式':'幾何編輯模式'});
          modes.setAttribute('role','group');
          modes.append(transform,editNodes);
          controls.append(modes);

          const snapping=popup('吸附');
          const allSnap=()=>Object.values(state.settings).every(Boolean);
          const snapAll=button('',()=>command('snapAll',!allSnap()));
          snapping.body.append(snapAll);
          const snaps=[['grid','格線'],['vertex','頂點與端點'],['midpoint','線段中點'],
            ['intersection','路徑交點'],['edge','圖形邊緣與中心'],['path','路徑任意位置'],['angle','固定角度']].map(([key,label])=>{
            const control=button(label,()=>command('snap',key));
            snapping.body.append(control);
            return [key,control];
          });

          const stroke=node('div');
          const fill=node('div');
          controls.append(stroke,fill);
          const width=noteLineWidthControl(value=>command('width',value));
          controls.append(width.field);
          const lineStyle=node('select',null,{ariaLabel:'線型'});
          for(const [value,label] of [['solid','實線'],['dash','虛線'],['dot','點線']]){
            lineStyle.append(node('option',label,{value}));
          }
          const wave=node('option','波浪線',{value:'wave'});
          lineStyle.append(wave);
          lineStyle.onchange=()=>command('lineStyle',lineStyle.value);
          controls.append(lineStyle);
          const lineOptions=popup('端點樣式');
          const arrows=[['start','起點箭頭'],['end','終點箭頭']].map(([end,label])=>{
            const control=button(label,()=>command(end+'Arrow',!state.arrows[end]));
            lineOptions.body.append(control);
            return [end,control];
          });

          const text=popup('文字');
          const textValue=node('input',null,{ariaLabel:'文字標記',placeholder:'文字標記'});
          textValue.onchange=()=>command('text',textValue.value);
          text.body.append(textValue);
          const fontSize=numeric(text.body,'字級','fontSize',1);
          const vertices=node('div',null,{className:'note-geometry-modes',ariaLabel:'節點數量'});
          const vertexCount=numeric(vertices,'節點數','vertexCount',0,{step:1,max:100});
          vertexCount.field.title='0–2 為圓形，3 為三角形';
          const insertVertex=button('＋',()=>command('vertex','insert'));
          insertVertex.title='插入節點';
          insertVertex.setAttribute('aria-label','插入節點');
          const removeVertex=button('−',()=>command('vertex','remove'));
          removeVertex.title='移除節點';
          removeVertex.setAttribute('aria-label','移除節點');
          const regular=button('轉正圖形',()=>command('regular'));
          vertices.append(insertVertex,removeVertex,regular);
          controls.append(vertices);
          const groupTransform=popup('變換設定');
          const ratio=button('鎖定比例',()=>command('ratioLock'));
          const scale=button('同步縮放樣式',()=>command('scaleStyle'));
          groupTransform.body.append(ratio,scale,button('重設比例',()=>command('resetRatio')));
          const align=popup('對齊與群組');
          for(const [key,label] of [['left','靠左'],['center','水平置中'],['right','靠右'],['top','靠上'],
            ['middle','垂直置中'],['bottom','靠下'],['distributeX','水平等距'],['distributeY','垂直等距']]){
            align.body.append(button(label,()=>command('align',key)));
          }
          align.body.append(button('群組',()=>command('group')),button('取消群組',()=>command('ungroup')));
          const finish=button('完成',()=>command('finish'));
          const cancel=button('取消',()=>command('tool','select'));
          controls.append(finish,cancel);

          syncGeometryToolbar=()=>{
            state=geometryHost()?.noteGeometryState?.();
            controls.hidden=!state;
            if(!state)return;
            const drawing=!['select','node'].includes(state.tool);
            if(editMarks)for(const [key,control] of markTools)setPressed(control,state.tool===key);
            const hasBounds=Boolean(state.box)&&!drawing;
            setPressed(transform,state.tool==='select');
            setPressed(editNodes,state.tool==='node');
            snapAll.textContent=allSnap()?'停用全部':'啟用全部';
            for(const [key,control] of snaps)setPressed(control,state.settings[key]);

            const kind=state.type;
            const strokeColor=state.style.color??lastNoteColor(styleTool);
            if(stroke.dataset.color!==strokeColor){
              stroke.replaceChildren(noteColorControl({value:strokeColor,tool:styleTool,label:editMarks?'標記顏色':'圖形顏色',onChange:v=>command('color',v)}));
              stroke.dataset.color=strokeColor;
            }
            fill.hidden=!state.closed;
            if(fill.hidden)fill.querySelector(':popover-open')?.hidePopover();
            const fillColor=state.fill??'';
            if(!fill.hidden&&fill.dataset.color!==fillColor){
              fill.replaceChildren(noteColorControl({
                value:fillColor||'#ffffff',tool:styleTool,label:'填色',compact:true,
                onChange:v=>command('fill',v),onClear:()=>command('fill',null),
              }));
              fill.dataset.color=fillColor;
            }
            width.field.hidden=lineStyle.hidden=kind==='text';
            width.update(state.style.width??1.4);
            wave.hidden=!state.line;
            wave.disabled=!state.line;
            lineStyle.value=state.wave?'wave':state.style.lineStyle??(state.style.dashed?'dash':'solid');
            lineOptions.show(state.hasEnds);
            for(const [end,control] of arrows)setPressed(control,state.arrows[end]);
            text.show(kind==='text');
            textValue.value=state.style.text??'';
            fontSize.update(state.style.fontSize??12);

            const singleLine=hasBounds&&state.type&&state.line;
            const singleClosed=hasBounds&&state.type&&state.closed;
            const drawingClosed=drawing&&state.closed;
            vertices.hidden=!singleLine&&!singleClosed&&!drawingClosed;
            vertexCount.field.hidden=!singleClosed&&!drawingClosed;
            vertexCount.update(state.vertexCount);
            insertVertex.hidden=removeVertex.hidden=!(singleLine||singleClosed||drawingClosed);
            insertVertex.disabled=state.vertexCount>=100;
            removeVertex.disabled=state.vertexCount<=(singleLine?2:0);
            regular.hidden=!singleClosed;
            groupTransform.show(hasBounds&&(editMarks||state.count>1));
            setPressed(ratio,state.ratioLock);
            setPressed(scale,state.scaleStyle);
            align.show(hasBounds&&state.count>1);
            finish.hidden=!['polygon','polyline','angle'].includes(state.tool);
            cancel.hidden=!drawing;
          };
          queueMicrotask(syncGeometryToolbar);
        }
        if(!geometryTools&&!editMarks)bar.addEventListener('pointerdown',event=>{if(event.target.closest('button'))event.preventDefault();});
        nextChildren.push(bar);
      }
      if(independentNote&&!dashboard){
        nextChildren.push(node('div',null,{className:'note-context-toolbar',ariaHidden:'true'}));
      }
      nextChildren.push(workbench,pageBar);
    }else nextChildren.push(content,pageBar);
    installView();
    return root;
  };
  return render();
}
