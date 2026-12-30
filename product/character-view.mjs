import {renderUnifiedTable} from './character-table-view.mjs';
import {pageAppearance,pageComponentBackground} from './character-appearance.mjs';
import {characterTagValues,characterTagValue} from './character-blocks.mjs';
import {evaluateCharacterFormulas, stabilizeCharacterFields, characterFieldRows, normalizePaletteValue, paletteBackground, characterAlignmentGroups, characterAlignmentWidth, characterFieldArrangement, characterFieldLines} from './character-blocks.mjs';
export const safeCharacterLink=value=>{const raw=typeof value==="string"?value.trim():"";if(!/^https?:/i.test(raw)||!["http://","https://"].some(prefix=>raw.toLowerCase().startsWith(prefix)))return null;try{const url=new URL(raw);return ["http:","https:"].includes(url.protocol)?url.href:null}catch{return null}};
const node=(tag,text,cls)=>{const value=document.createElement(tag);if(text!=null)value.textContent=String(text);if(cls)value.className=cls;return value};
// Preserve the unscaled display geometry when switching to an inline control.
export function characterAlignmentDragWidth(startWidth,delta,em,scale=1){
 return characterAlignmentWidth(startWidth+delta/(em*(scale>0?scale:1)));
}
export function fitCharacterInlineInput(input,source){
 if(!source?.getBoundingClientRect||typeof getComputedStyle!=="function")return input;
 const bounds=source.getBoundingClientRect(),style=getComputedStyle(source);
 input.classList.add("character-stable-input");
 Object.assign(input.style,{width:(source.offsetWidth||bounds.width)+"px",height:(source.offsetHeight||bounds.height)+"px",minWidth:"0",minHeight:"0",maxWidth:"100%",font:style.font,lineHeight:style.lineHeight,textAlign:style.textAlign,padding:style.padding,margin:style.margin,flex:style.flex,alignSelf:style.alignSelf,letterSpacing:style.letterSpacing});
 return input;
}
function mountChartLabelInput(input,label,article){
 const bounds=label.getBoundingClientRect(),parent=article.getBoundingClientRect(),style=getComputedStyle(label);
 const ratio=(article.offsetWidth?parent.width/article.offsetWidth:1)||1;
 input.classList.add("character-stable-input","character-chart-label-input");
 Object.assign(input.style,{position:"absolute",left:(bounds.left-parent.left)/ratio-article.clientLeft+article.scrollLeft+"px",top:(bounds.top-parent.top)/ratio-article.clientTop+article.scrollTop+"px",width:Math.max(1,bounds.width/ratio)+"px",height:Math.max(1,bounds.height/ratio)+"px",fontSize:bounds.height/ratio+"px",fontFamily:style.fontFamily,textAlign:label.getAttribute("text-anchor")==="middle"?"center":label.getAttribute("text-anchor")==="end"?"right":"left",zIndex:"10"});
 article.classList.add("character-chart-label-editing");
 label.style.visibility="hidden";article.append(input);
 return ()=>{label.style.visibility="";article.classList.remove("character-chart-label-editing");};
}
export function renderCharacterComponent(section,formulaValues=new Map(),{assets=[],onAssetPreview=()=>{},fieldDefinitions={},fieldValues={},editable=false,onFieldChange,onRemoveImage,onEditRequest,onAddField,onAddTableRow,onFieldProperties,onRename,selectedFieldId,onFieldSelect,onFieldActivate,onComponentSelect,onFieldRename,onAlignmentWidth,onQuadrantRename,onTendencyRename,onTextChange,onTextActivate,onMusicPlayback,icon,tableOptions}={}){
  const article=node("section",null,"character-component");
  if(section.appearance?.showBackground===true)article.style.backgroundColor="var(--page-component-background, #fffdf8)";
  if(["key_value","palette"].includes(section.type)){
   article.classList.add("character-multi-field");if(section.type==="palette")article.classList.add("character-palette-component");
   if(section.type==="key_value"){article.dataset.fieldDensity=section.appearance?.fieldDensity??"standard";article.dataset.fieldArrangement=section.appearance?.fieldArrangement??"left";article.dataset.fieldWrap=String(section.appearance?.fieldWrap===true);article.dataset.fieldBelowTitle=String(section.appearance?.fieldBelowTitle===true);}if(section.type==="palette")article.dataset.paletteLabel=section.appearance?.paletteLabel??"top";
   if(section.appearance?.border===false)article.dataset.borderless="true";
   if(section.appearance?.showBackground!==true)article.style.backgroundColor="transparent";
   const lines=characterFieldLines(section.appearance);for(const [key,value] of Object.entries(lines))article.dataset["line"+key[0].toUpperCase()+key.slice(1)]=String(value);
  }
 const headingAppearance=section.appearance??{};
 const fontRoles={main:"2em",heading:"1em",body:".75em",support:".65em",note:".55em"};
 const colorRoles={background:"var(--page-background,var(--paper))",title:"var(--page-title,var(--ink))",text:"var(--page-text,var(--ink))",line:"var(--page-line,var(--line))",accent:"var(--page-accent,var(--accent))"};
 const styleRole=(el,part,defaultFont)=>{const font=headingAppearance[part+"FontRole"]??defaultFont,color=headingAppearance[part+"ColorRole"];if(fontRoles[font])el.style.fontSize=`var(--character-font-${font},${fontRoles[font]})`;if(colorRoles[color])el.style.color=colorRoles[color];};
 if(section.title&&section.showTitle!==false&&section.type!=="divider"){
  const heading=node("h3",null);
  const subtitle=section.appearance?.showSubtitle!==false&&typeof section.subtitle==="string"?section.subtitle.trim():"";
  const titleAlign=["center","right"].includes(section.appearance?.titleAlign)?section.appearance.titleAlign:"left";
  const number=section.appearance?.showTitleNumber!==false?String(section.titleNumber??"").trim():"";
  const headingLine=section.appearance?.titleLine===true;
  if(titleAlign!=="left"||subtitle||number||headingLine){heading.className="character-component-heading";heading.dataset.titleAlign=titleAlign;if(subtitle)heading.dataset.subtitlePosition=["left","bottom"].includes(section.appearance?.subtitlePosition)?section.appearance.subtitlePosition:"right";}
  if(headingLine)heading.dataset.titleLine="true";
  if(number){const prefix=node("span",number,"character-heading-number");styleRole(prefix,"prefix");heading.append(prefix);}
  const styleTitle=el=>{styleRole(el,"title",section.type==="heading"?"main":undefined);if([400,500,700].includes(headingAppearance.titleWeight))el.style.fontWeight=String(headingAppearance.titleWeight);if(Number.isFinite(headingAppearance.titleSpacing))el.style.letterSpacing=headingAppearance.titleSpacing/100+"em";};
  if(onComponentSelect){
   const title=node('button',section.title,'character-content-trigger character-component-title');
   title.type='button';title.setAttribute('aria-label','選取 '+section.title);title.onclick=onComponentSelect;
   styleTitle(title);heading.append(title);
  }else if(onRename){
   const title=node("button",section.title,"character-content-trigger character-component-title");
   title.type="button";title.setAttribute("aria-label","重新命名 "+section.title);
   title.onclick=()=>{
    const input=node("input");
    input.value=title.textContent;
    input.setAttribute("aria-label","元件名稱");
    const finish=cancel=>{
     input.onblur=null;input.replaceWith(title);
     const next=input.value.trim();
     if(cancel||!next||next===title.textContent)return;
     onRename(next);title.textContent=next;
    };
    input.onblur=()=>finish(false);
    input.onkeydown=event=>{
     if(event.isComposing||!["Escape","Enter"].includes(event.key))return;
     event.preventDefault();finish(event.key==="Escape");title.focus({preventScroll:true});
    };
    fitCharacterInlineInput(input,title);title.replaceWith(input);input.focus({preventScroll:true});input.select();
   };
   styleTitle(title);heading.append(title);
  }else if(onEditRequest){
   const edit=node("button",section.title,"character-content-trigger");
   edit.type="button";edit.setAttribute("aria-label","編輯 "+section.title);edit.onclick=onEditRequest;
   styleTitle(edit);heading.append(edit);
  }else if(subtitle||number||headingLine||titleAlign!=="left"){const main=node("span",section.title,"character-heading-main");styleTitle(main);heading.append(main);}
  else{heading.textContent=section.title;styleTitle(heading);}
  if(subtitle){const sub=node("span",subtitle,"character-component-subtitle");sub.style.fontSize=Math.max(50,Math.min(150,Number(section.appearance?.subtitleSize??55)))+"%";sub.style.letterSpacing=Math.max(0,Math.min(30,Number(section.appearance?.subtitleSpacing??10)))/100+"em";styleRole(sub,"subtitle");heading.append(sub);}
  article.append(heading);
 }
 const lostFields=new Set();
 for(const [key,entries] of Object.entries(section))if(Array.isArray(entries)&&key!=='contents')for(const entry of entries){if(!entry||typeof entry!=='object')continue;for(const [name,id] of Object.entries(entry))if((name==='fieldId'||name.endsWith('FieldId'))&&fieldDefinitions[id]?.orphaned)lostFields.add(id);for(const id of Object.values(entry.cells??{}))if(fieldDefinitions[id]?.orphaned)lostFields.add(id);}
 if(lostFields.size){
  for(const id of lostFields){const notice=node(onFieldSelect?'button':'p',(fieldDefinitions[id]?.label??'欄位')+'：來源已刪除','character-content-trigger');if(onFieldSelect){notice.type='button';notice.onclick=()=>onFieldSelect(id);}article.append(notice);}
  return article;
 }
 const addPairs=items=>{const list=node("dl");for(const item of items??[]){list.append(node("dt",item.key??item.label??""),node("dd",item.value??""))}article.append(list)};
 const fieldValue=(id,fallback)=>Object.hasOwn(fieldValues,id)?fieldValues[id]:fallback;
 const numericLabel=(id,text,rename=onFieldRename)=>{
  const label=node(onFieldSelect?"button":"span",text,onFieldSelect?"character-content-trigger character-numeric-label":undefined);
  if(onFieldSelect){label.type="button";label.setAttribute("aria-pressed",String(selectedFieldId===id));label.onclick=event=>{
   event.stopPropagation();
   if(selectedFieldId!==id||!rename){onFieldSelect(id);return;}
   const input=node("input",null,"character-active-input character-numeric-name-input");input.value=text;input.setAttribute("aria-label","欄位名稱");input.onclick=event=>event.stopPropagation();
   let done=false;const finish=cancel=>{if(done)return;done=true;input.onblur=null;input.replaceWith(label);const next=input.value.trim();if(!cancel&&next&&next!==text)rename(id,next);};
   input.onblur=()=>finish(false);input.onkeydown=event=>{if(!event.isComposing&&["Enter","Escape"].includes(event.key)){event.preventDefault();event.stopPropagation();finish(event.key==="Escape");}};
   fitCharacterInlineInput(input,label);label.replaceWith(input);input.focus({preventScroll:true});input.select();
  };}
  return label;
 };
 const numericValue=(id,text)=>{const value=node(onFieldSelect?"button":"span",text,onFieldSelect?"character-content-trigger character-numeric-value":undefined);if(onFieldSelect){value.type="button";value.setAttribute("aria-pressed",String(selectedFieldId===id));value.onclick=event=>{event.stopPropagation();onFieldSelect(id);};}return value;};
 const contentEditor=container=>{
  if(!onEditRequest||["tags","rich_text","plain_text","key_value","palette","heading","divider","formula"].includes(section.type))return;
  const edit=node("button","編輯內容","interface-ghost-button character-content-edit");
  edit.type="button";
  edit.setAttribute("aria-label","編輯 "+section.title);
  edit.onclick=onEditRequest;
  container.append(edit);
 };
 const editCell=(cell,column,id,value)=>{
  if(!editable||!onFieldChange||!id||column.type==="formula"||column.editable===false)return false;
  const label=(column.label||"欄位")+"（表格儲存格）";
  const trigger=node("button",column.type==="image"?"選取圖片":null,"character-content-trigger character-cell-trigger");
  trigger.type="button";
  trigger.setAttribute("aria-label",label);
  if(column.type!=="image")trigger.append(...cell.childNodes);
  if(!trigger.textContent&&!trigger.children.length)trigger.textContent="—";
  cell.append(trigger);
  trigger.dataset.contentField=id;
  trigger.setAttribute("aria-pressed",String(selectedFieldId===id));
  trigger.beginCharacterFieldEdit=()=>{
   const latest=trigger.dataset.value??value;
    let control;
    if(column.type==="checkbox"){
     control=node("input");control.type="checkbox";control.checked=latest===true||latest==="true";
    }else if(column.type==="option"||column.type==="image"){
     control=node("select");const empty=node("option","未選取");empty.value="";control.append(empty);
     const choices=column.type==="image"?assets.filter(file=>file.mimeType?.startsWith("image/")).map(file=>[file.id,file.name??"圖片"])
      :(column.choices??[]).map(choice=>[choice,choice]);
     for(const [key,label] of choices){const option=node("option",label);option.value=key;control.append(option);}
     control.value=String(latest??"");
    }else{
     control=node(column.type==="long_text"?"textarea":"input");
     control.type=column.type==="number"?"number":column.type==="color"?"color":"text";
     if(control.type==='number')control.step='any';
     control.value=column.type==="color"&&/^#[0-9a-f]{6}$/i.test(latest??"")?latest:String(latest??"");
    }
   control.className="character-inline-cell character-active-input";
   control.setAttribute("aria-label",label);
   const initial=control.type==="checkbox"?control.checked:control.value;
   const finish=(cancel=false)=>{
    control.onblur=null;
    control.replaceWith(trigger);
    if(cancel||control.validity?.badInput)return;
    const next=control.type==="checkbox"?control.checked:control.value;
    if(next===initial)return;
    if(column.type!=="image"){
     trigger.dataset.value=String(next);
     trigger.textContent=next===""?"—":column.type==="checkbox"?(next?"✓":"—"):
      String(next)+(column.type==="number"&&column.unit?" "+column.unit:"");
    }
    onFieldChange(id,next,column);
   };
   control.onblur=()=>finish();
   control.onkeydown=event=>{
    if(!event.isComposing&&(event.key==="Escape"||event.key==="Enter"&&(column.type!=="long_text"||event.ctrlKey||event.metaKey))){
     event.preventDefault();finish(event.key==="Escape");trigger.focus({preventScroll:true});
    }
   };
   if(!["checkbox","color"].includes(control.type))fitCharacterInlineInput(control,trigger);trigger.replaceWith(control);control.focus({preventScroll:true});
  };
  trigger.onclick=()=>onFieldActivate?onFieldActivate(id,"content"):trigger.beginCharacterFieldEdit();
  return true;
 };
 switch(section.type){
  case "tags": {
   const host=node("div",null,"character-tags");host.dataset.tagStyle=["filled","plain"].includes(section.appearance?.tagStyle)?section.appearance.tagStyle:"outline";host.dataset.tagLayout=section.appearance?.tagLayout??"stack";host.dataset.tagBackground=String(section.appearance?.tagBackground??section.appearance?.tagStyle==="filled");
   for(const entry of section.tagGroups??[]){
    const id=entry.fieldId??entry.id,label=fieldDefinitions[id]?.label??entry.label??"",values=characterTagValues(fieldValue(id,entry.value??""));
    const group=node("div",null,"character-tag-group");group.dataset.fieldSelected=String(selectedFieldId===id);
    const title=node(onFieldSelect?"button":"div",label,"character-tag-category");if(onFieldSelect){
     title.type="button";title.dataset.fieldLabel=id;title.setAttribute("aria-label","編輯分類名稱 "+label);
     title.beginCharacterFieldEdit=()=>{
      if(!title.isConnected||!onFieldRename)return;
      const input=node("input",null,"character-active-input character-fixed-input");input.value=title.textContent;input.setAttribute("aria-label","分類名稱");fitCharacterInlineInput(input,title);
      let done=false;const finish=cancel=>{if(done)return;done=true;input.onblur=null;input.replaceWith(title);const next=input.value.trim();if(!cancel&&next&&next!==title.textContent){title.textContent=next;onFieldRename(id,next);}};
      input.onblur=()=>finish(false);input.onkeydown=event=>{if(!event.isComposing&&["Enter","Escape"].includes(event.key)){event.preventDefault();event.stopPropagation();finish(event.key==="Escape");}};title.replaceWith(input);input.focus({preventScroll:true});input.select();
     };
     title.onclick=event=>{event.stopPropagation();if(!onFieldRename||selectedFieldId!==id){onFieldSelect(id);return;}title.beginCharacterFieldEdit();};
    }
    group.append(title);const list=node("div",null,"character-tag-list");
    values.forEach((value,index)=>{
     const canEdit=Boolean(onFieldChange&&(editable||onFieldSelect));
     if(!value&&!canEdit)return;
     const tag=node(canEdit?"button":"span",value||"未命名標籤","character-tag-chip");tag.dataset.tagGroup=id;tag.dataset.tagIndex=String(index);tag.dataset.empty=String(!value);
     if(canEdit){tag.type="button";tag.dataset.contentField=id;tag.setAttribute("aria-label","編輯標籤 "+value);
      tag.onclick=()=>{if(onFieldSelect&&selectedFieldId!==id){onFieldSelect(id);return;}
       const input=node("input");input.value=tag.dataset.empty==="true"?"":tag.textContent;const initial=input.value;input.setAttribute("aria-label","標籤文字");fitCharacterInlineInput(input,tag);
       const finish=cancel=>{input.onblur=null;input.replaceWith(tag);if(cancel)return;const next=Array.from(list.children).filter(child=>child.dataset?.tagGroup===id).map(child=>child.dataset.empty==="true"?"":child.textContent);next[index]=input.value.trim();if(next[index]!==initial){tag.textContent=next[index]||"未命名標籤";tag.dataset.empty=String(!next[index]);onFieldChange(id,characterTagValue(next));}};
       input.onblur=()=>finish(false);input.onkeydown=event=>{if(!event.isComposing&&["Enter","Escape"].includes(event.key)){event.preventDefault();event.stopPropagation();finish(event.key==="Escape");}};tag.replaceWith(input);input.focus({preventScroll:true});input.select();
      };
     }list.append(tag);
    });
    if(onFieldSelect&&values.length===0){const empty=node("button","新增標籤","character-tag-chip");empty.type="button";empty.onclick=()=>onFieldSelect(id);list.append(empty);}
    group.append(list);host.append(group);
   }article.append(host);break;
  }
  case "heading": break;
  case "plain_text": {
   const appearance=section.appearance??{},text=section.plainText??"";
   article.classList.add("character-plain-text");
   const body=node("div",null,"character-plain-text-body");
   body.dataset.verticalAlign=["center","bottom"].includes(appearance.textVerticalAlign)?appearance.textVerticalAlign:"top";
   const canEdit=typeof onTextChange==="function";
   const display=node(canEdit?"button":"div",text||(canEdit?"輸入文字":""),"character-plain-text-value");
   const size=Number.isFinite(appearance.textSize)?Math.max(50,Math.min(300,appearance.textSize)):100;
   display.style.fontSize=size+"%";display.style.fontWeight=String([400,500,700].includes(appearance.textWeight)?appearance.textWeight:400);
   display.style.letterSpacing=(Number.isFinite(appearance.textSpacing)?Math.max(0,Math.min(20,appearance.textSpacing))/100:0)+"em";
   display.style.textAlign=["center","right"].includes(appearance.textAlign)?appearance.textAlign:"left";
   if(appearance.textColorSource==="title")display.style.color="var(--page-title,var(--ink))";else if(appearance.textColorSource==="text")display.style.color="var(--page-text,var(--ink))";else if(/^#[0-9a-f]{6}$/i.test(appearance.textColor??""))display.style.color=appearance.textColor;
   if(canEdit){
    display.type="button";display.dataset.contentField=section.id;display.dataset.empty=String(!text);display.setAttribute("aria-label","編輯文字");
    display.beginCharacterFieldEdit=()=>{
     if(!display.isConnected)return;
     const input=node("textarea",null,"character-plain-text-input");input.value=section.plainText??"";input.setAttribute("aria-label","文字內容");
     fitCharacterInlineInput(input,display);input.style.minHeight="1.5em";input.style.letterSpacing=display.style.letterSpacing;input.style.color=display.style.color;
     const finish=cancel=>{input.onblur=null;input.replaceWith(display);if(!cancel&&input.value!==section.plainText){section={...section,plainText:input.value};display.textContent=input.value||"輸入文字";display.dataset.empty=String(!input.value);onTextChange(input.value);}};
     input.onblur=()=>finish(false);input.onkeydown=event=>{if(event.isComposing)return;if(event.key==="Escape"||(event.key==="Enter"&&(event.ctrlKey||event.metaKey))){event.preventDefault();event.stopPropagation();finish(event.key==="Escape");display.focus({preventScroll:true});}};
     display.replaceWith(input);input.focus({preventScroll:true});
    };
    display.onclick=()=>onTextActivate?onTextActivate():display.beginCharacterFieldEdit();
   }
   body.append(display);article.append(body);break;
  }
  case "divider": article.append(node("hr"));break;
  case "group": case "columns": for(const child of section.contents??[])article.append(renderCharacterComponent(child,formulaValues,{assets,onAssetPreview,fieldDefinitions,fieldValues,editable,onFieldChange,selectedFieldId,onFieldSelect,onFieldActivate,onMusicPlayback,tableOptions}));break;
   case "palette":
   case "key_value": {
    const list=node("dl",null,"character-field-grid");
    const alignmentGroups=characterAlignmentGroups(section);
    list.dataset.columns=String(Math.max(1,Math.min(section.type==="palette"?12:4,Number(section.columnCount)||2)));
   for(const entries of characterFieldRows(section)){
     const row=node("div",null,"character-field-row");
     const totalColumns=Number(list.dataset.columns),used=entries.reduce((sum,{span})=>sum+span,0);row.style.gridTemplateColumns=[...entries.map(({span})=>`minmax(0,${span}fr)`),...(section.type==='key_value'&&used<totalColumns?[`minmax(0,${totalColumns-used}fr)`]:[])].join(" ");
     for(const {entry:item,span} of entries){
    const id=item.fieldId??item.id,definition=fieldDefinitions[id],label=definition?.label??item.key??"";
     const value=fieldValue(id,item.value??""),cell=node("dd",definition?.type==="palette"?null:definition?.type==="checkbox"?(value===true?"已勾選":"未勾選"):(value===""||value==null?"—":value));
    if(definition?.type==="palette"){
      const swatch=node(editable&&onFieldChange?"button":"div",null,"character-palette-swatch");
      swatch.style.background=value===""||value==null?"transparent":paletteBackground(value);swatch.style.aspectRatio=String(span)+" / 1";if(section.type==="palette"){const cells=section.appearance?.paletteHeightCells??(Number.isFinite(section.appearance?.paletteHeight)?section.appearance.paletteHeight/16:4);swatch.style.setProperty("--palette-height-cells",String(Math.max(1,Math.min(12,cells))));swatch.style.aspectRatio="auto";}
      if(editable&&onFieldChange){
        swatch.type="button";swatch.dataset.fieldDisplay=id;swatch.dataset.displayType="palette";swatch.setAttribute("aria-label","編輯欄位 "+label);
        swatch.beginCharacterFieldEdit=()=>{const input=node("input");input.type="color";input.value=normalizePaletteValue(value).colors[0];input.setAttribute("aria-label",label+" 主色");input.className="character-palette-picker";cell.append(input);input.onchange=()=>{const palette=normalizePaletteValue(value);palette.colors[0]=input.value;input.remove();onFieldChange(id,palette,definition);};input.onblur=()=>input.remove();input.focus({preventScroll:true});if(typeof input.showPicker==="function"){try{input.showPicker();}catch{input.click();}}else input.click();};
        swatch.onclick=event=>{if(event.target!==swatch)return;if(section.type==="palette"&&onFieldSelect)onFieldSelect(id);else if(onFieldActivate)onFieldActivate(id,"value");else swatch.beginCharacterFieldEdit();};
      }
      cell.replaceChildren(swatch);
    }else if(editable&&onFieldChange&&definition&&["text","long_text","number","checkbox","color","option","date"].includes(definition.type)){
     const edit=node("button",definition.type==="checkbox"?(value===true?"已勾選":"未勾選"):
      value===""||value==null?"—":value,"character-content-trigger");
     edit.dataset.empty=String(value===""||value==null);
     edit.dataset.displayType=definition.type;
     edit.type="button";edit.setAttribute("aria-label","編輯欄位 "+label);
     edit.dataset.fieldDisplay=id;edit.dataset.value=String(value??"");
     const beginEdit=()=>{
      if(!edit.isConnected)return;
      const bounds=edit.getBoundingClientRect();
      const input=node(definition.type==="long_text"?"textarea":definition.type==="option"?"select":"input");
      if(definition.type==="option"){
       const empty=node("option","未選取");empty.value="";input.append(empty);
       for(const choice of definition.choices??[]){const option=node("option",choice);option.value=choice;input.append(option);}
      }
      if(["number","checkbox","color","date"].includes(definition.type))input.type=definition.type;
      if(input.type==="number")input.step="any";
      if(input.type==="checkbox")input.checked=edit.dataset.value==="true";
      else input.value=edit.dataset.value;
      input.setAttribute("aria-label",edit.getAttribute("aria-label").slice("編輯欄位 ".length));
      input.className="character-active-input character-fixed-input";
      fitCharacterInlineInput(input,edit);
      const initial=input.type==="checkbox"?input.checked:input.value;
      const finish=(cancel=false)=>{
       input.onblur=null;input.replaceWith(edit);
       const next=input.type==="checkbox"?input.checked:input.value;
       if(!cancel&&!input.validity?.badInput&&next!==initial)onFieldChange(id,next,definition);
      };
      input.onblur=()=>finish();
      input.onkeydown=event=>{
       if(!event.isComposing&&(event.key==="Escape"||event.key==="Enter"&&
         (definition.type!=="long_text"||event.ctrlKey||event.metaKey))){
        event.preventDefault();input.onblur=null;finish(event.key==="Escape");edit.focus({preventScroll:true});
       }
      };
      edit.replaceWith(input);input.focus({preventScroll:true});
     };
     edit.beginCharacterFieldEdit=beginEdit;
     edit.onclick=()=>onFieldActivate?onFieldActivate(id,"value"):beginEdit();
      cell.onclick=event=>{if(event.target===cell)edit.onclick();};
     cell.replaceChildren(edit);
    }
    const term=node("dt",label);
    if(onFieldProperties||onFieldSelect){
     const settings=node("button",label||"未命名欄位","character-field-label");
     settings.type="button";settings.dataset.fieldLabel=id;settings.setAttribute("aria-label",onFieldRename?"編輯欄位名稱 "+label:label+"的欄位屬性");
     settings.setAttribute("aria-pressed",String(selectedFieldId===id));
     const beginName=()=>{
       if(!settings.isConnected||!onFieldRename)return;
       const input=node("input");input.value=settings.textContent;input.className="character-active-input character-fixed-input";fitCharacterInlineInput(input,settings);
       input.setAttribute("aria-label","欄位名稱");
       const finish=cancel=>{input.onblur=null;input.replaceWith(settings);const next=input.value.trim();if(!cancel&&next&&next!==settings.textContent){settings.textContent=next;onFieldRename(id,next);}};
       input.onblur=()=>finish(false);
       input.onkeydown=event=>{if(!event.isComposing&&["Enter","Escape"].includes(event.key)){event.preventDefault();finish(event.key==="Escape");settings.focus({preventScroll:true});}};
       settings.replaceWith(input);input.focus({preventScroll:true});input.select();
      };
      settings.beginCharacterFieldEdit=beginName;
      settings.onclick=()=>onFieldRename?onFieldActivate(id,"name"):onFieldSelect?onFieldSelect(id):onFieldProperties(id);
     term.replaceChildren(settings);
    }else term.dataset.fieldLabel=id;
     const pair=node("div",null,"character-field-pair");
     pair.dataset.fieldPair=id;
     if(section.type==="key_value")pair.dataset.fieldArrangement=characterFieldArrangement(section,item);
     if(definition?.type==="palette")pair.dataset.fieldKind="palette";
     if(onFieldSelect)pair.onclick=event=>{if(!event.target.closest('dd,button,input,textarea,select,a'))onFieldSelect(id);};
     if(selectedFieldId===id)pair.dataset.fieldSelected="true";
     pair.style.setProperty("--field-span",String(span));
     const content=node("div",null,"character-field-content");content.append(term,cell);if(section.type==="palette"&&definition?.type==="palette"&&section.appearance?.paletteCodes===true){const codes=node("div",null,"character-palette-codes");if(value!==""&&value!=null){const palette=normalizePaletteValue(value);for(const color of palette.colors.slice(0,palette.mode==="solid"?1:palette.count))codes.append(node("span",color.toUpperCase()));}content.append(codes);}pair.append(content);row.append(pair);
     if(definition?.type!=='palette'){
      const group=alignmentGroups.find(group=>group.id===item.alignmentGroupId)??alignmentGroups[0];
      pair.dataset.alignmentGroup=group.id;pair.style.setProperty('--character-name-width',group.width+'em');
      const line=node('span',null,'character-vertical-line');line.setAttribute('aria-hidden','true');content.append(line);
      if(selectedFieldId===id&&onAlignmentWidth&&pair.dataset.fieldArrangement!=="vertical"){
       const handle=node('button',null,'character-alignment-handle');handle.type='button';handle.setAttribute('aria-label','調整 '+label+' 的對齊組');handle.title='拖曳調整同組欄位';
       content.append(handle);
       const preview=width=>{for(const target of article.querySelectorAll('[data-alignment-group]'))if(target.dataset.alignmentGroup===group.id)target.style.setProperty('--character-name-width',width+'em');};
       let drag;
       handle.onclick=event=>{event.preventDefault();event.stopPropagation();};
       handle.onpointerdown=event=>{if(!event.isPrimary||event.button!==0)return;event.preventDefault();event.stopPropagation();const em=parseFloat(getComputedStyle(pair).fontSize)||16;const scale=pair.offsetWidth?pair.getBoundingClientRect().width/pair.offsetWidth:1;const rendered=term.getBoundingClientRect().width/(em*(scale||1));drag={id:event.pointerId,x:event.clientX,em,scale,width:rendered,next:group.width};handle.setPointerCapture(event.pointerId);};
       handle.onpointermove=event=>{if(!drag||event.pointerId!==drag.id)return;event.stopPropagation();const dx=event.clientX-drag.x;if(Math.abs(dx)<2&&!drag.moved)return;drag.moved=true;drag.next=characterAlignmentDragWidth(drag.width,dx,drag.em,drag.scale);preview(drag.next);};
       handle.onpointerup=event=>{if(!drag||event.pointerId!==drag.id)return;event.stopPropagation();const result=drag;drag=undefined;if(result.moved&&result.next!==group.width)onAlignmentWidth(group.id,result.next);else preview(group.width);};
       const cancel=()=>{if(drag){drag=undefined;preview(group.width);}};handle.onpointercancel=cancel;handle.onlostpointercapture=cancel;
       handle.onkeydown=event=>{if(!['ArrowLeft','ArrowRight'].includes(event.key))return;event.preventDefault();event.stopPropagation();onAlignmentWidth(group.id,characterAlignmentWidth(group.width+(event.key==='ArrowRight'?.25:-.25)));};
      }
     }
   }
   list.append(row);
   }
   article.append(list);
   if(onAddField){
    const add=node("button","＋","character-inline-add character-field-add");
    add.setAttribute("aria-label","新增欄位");add.title="新增欄位";
    add.type="button";add.onclick=onAddField;article.append(add);
   }
   break;
  }
  case "formula": {const result=formulaValues.get(section.id),out=node("output",result?.error?"公式錯誤："+result.error:result?.value??"公式尚未計算");out.dataset.formulaOutput=section.id;out.className=result?.error?'formula-error':'formula-result';article.append(out);break;}
  case "rich_text": {
   const id=section.richTextFieldId;
   let text=fieldValue(id,section.richText??"");
   const trigger=node("button",text||"未填寫","character-content-trigger character-long-preview");
   trigger.type="button";trigger.dataset.contentField=id??"";
   trigger.setAttribute("aria-label",section.title||"長文");
   trigger.beginCharacterFieldEdit=()=>{
    const overlay=node("div",null,"character-long-overlay");
    const panel=node("section",null,"character-long-panel");
    panel.setAttribute("role","dialog");panel.setAttribute("aria-modal","true");panel.setAttribute("aria-label",section.title||"長文");
    const heading=node("h3",section.title||"長文"),body=node("div",null,"character-long-body");
    let input=null;
    const read=()=>{body.textContent=text||"未填寫";body.style.whiteSpace="pre-wrap";};
    read();panel.append(heading,body);overlay.append(panel);document.body.append(overlay);
    body.onclick=()=>{if(input||!editable||!id||!onFieldChange)return;
      input=node("textarea",null,"character-long-input");input.value=text;input.setAttribute("aria-label",section.title||"長文");body.replaceChildren(input);input.focus({preventScroll:true});
    };
    overlay.onclick=event=>{if(event.target!==overlay)return;event.stopPropagation();
      if(input){const next=input.value;input=null;text=next;read();trigger.textContent=text||"未填寫";onFieldChange(id,next);return;}
      overlay.remove();
    };
   };
   trigger.onclick=()=>editable&&onFieldActivate?onFieldActivate(id,"content"):trigger.beginCharacterFieldEdit();
   article.classList.add("character-long-component");article.append(trigger);
   if(typeof ResizeObserver!=="undefined"){
    const update=()=>{if(!trigger.isConnected||!trigger.clientHeight)return;const style=getComputedStyle(trigger),lineHeight=parseFloat(style.lineHeight);if(!lineHeight)return;const available=trigger.clientHeight-(parseFloat(style.paddingTop)||0)-(parseFloat(style.paddingBottom)||0);trigger.style.setProperty("--long-lines",String(Math.max(1,Math.floor((available+0.5)/lineHeight))));};
    const observer=new ResizeObserver(update);observer.observe(trigger);
    requestAnimationFrame(update);
   }
   break;
  }
  case "stats": {const list=node("ul",null,section.numericPresentation==="compound"?"character-stats-list character-compound-values":"character-stats-list");for(const stat of section.stats??[]){const id=stat.fieldId??stat.id,definition=fieldDefinitions[id]??stat,max=Number(definition.max)||100,val=Number(fieldValue(id,stat.value??0))||0,label=definition.label??stat.label??"分數";const row=node("li",null,"character-numeric-row");const caption=node("div",null,"character-stat-caption");caption.append(numericLabel(id,label),numericValue(id,val+(definition.unit?" "+definition.unit:"")+" / "+max));row.append(caption);if(onFieldSelect){row.dataset.fieldSelected=String(selectedFieldId===id);row.onclick=()=>onFieldSelect(id);}if(section.numericPresentation==="ring"){
    const ring=node("span",null,"character-stat-ring");
    ring.style.setProperty("--stat-fraction",String(Math.max(0,Math.min(1,val/max))));
    ring.setAttribute("aria-hidden","true");row.append(ring);
   }else if(!["number","counter","uses","compound"].includes(section.numericPresentation)){
    const meter=node("progress");meter.max=max;meter.value=Math.max(0,Math.min(max,val));row.append(meter);
   }
   list.append(row)}article.append(list);break}
  case "radar": {
   const stats=(section.stats??[]).map(item=>{const id=item.fieldId??item.id,definition=fieldDefinitions[id]??item;return {...item,id,label:definition.label??item.label??"",value:fieldValue(id,item.value??0),max:5};}).filter(item=>item&&String(item.label??"").trim());
   if(!stats.length){article.append(node("p","尚無雷達圖項目"));break;}
   const namespace="http://www.w3.org/2000/svg",size=360,center=size/2,radius=100,padding=12,labelGap=18;
   article.classList.add("character-chart-component");
   const svg=document.createElementNS(namespace,"svg");svg.setAttribute("viewBox",`0 0 ${size} ${size}`);svg.setAttribute("role","img");svg.setAttribute("aria-label",section.title||"角色能力雷達圖");svg.classList?.add("character-radar-chart");
   const make=(tag,attrs={})=>{const value=document.createElementNS(namespace,tag);for(const [key,content] of Object.entries(attrs))value.setAttribute(key,String(content));return value;};
   const title=make("title");title.textContent=section.title||"角色能力雷達圖";svg.append(title);
   const angular=section.appearance?.radarShape==="polygon"&&stats.length>=3;
   for(const fraction of [.2,.4,.6,.8,1]){
    if(angular){
     const vertices=stats.map((_,index)=>{const angle=-Math.PI/2+2*Math.PI*index/stats.length;return `${center+Math.cos(angle)*radius*fraction},${center+Math.sin(angle)*radius*fraction}`;});
     svg.append(make("polygon",{points:vertices.join(" "),class:"radar-grid",fill:"none"}));
    }else svg.append(make("circle",{cx:center,cy:center,r:radius*fraction,class:"radar-grid",fill:"none"}));
   }
   let chartTop=center-radius,chartBottom=center+radius,chartLeft=center-radius,chartRight=center+radius;
   const points=stats.map((stat,index)=>{
    const angle=-Math.PI/2+2*Math.PI*index/stats.length,max=5;
    const value=Math.round(Math.max(0,Math.min(max,Number(stat.value)||0))*10)/10,distance=radius*value/max;
    const x=center+Math.cos(angle)*distance,y=center+Math.sin(angle)*distance;
    svg.append(make("line",{x1:center,y1:center,x2:center+Math.cos(angle)*radius,y2:center+Math.sin(angle)*radius,class:"radar-axis"}));
    const labelX=center+Math.cos(angle)*(radius+labelGap),labelY=center+Math.sin(angle)*(radius+labelGap);
    const anchor=labelX<center-5?"end":labelX>center+5?"start":"middle";
    const label=make("text",{x:labelX,y:labelY,"text-anchor":anchor,class:"radar-label"});
    const available=anchor==="start"?size-padding-labelX:anchor==="end"?labelX-padding:2*Math.min(labelX-padding,size-padding-labelX);
    const lines=[];let line="",width=0;
    for(const char of String(stat.label)){const charWidth=/[^\x00-\x7F]/.test(char)?18:11;if(line&&width+charWidth>available){lines.push(line);line="";width=0;}line+=char;width+=charWidth;}
    if(line)lines.push(line);
    const maxLines=Math.max(1,Math.floor((size-padding-labelY)/20)+1);
    const visible=lines.slice(0,maxLines);
    if(lines.length>visible.length)visible[visible.length-1]=Array.from(visible.at(-1)).slice(0,-1).join("")+"…";
    const top=Math.max(padding+9,Math.min(size-padding-9-(visible.length-1)*20,labelY-(visible.length-1)*10));
    chartTop=Math.min(chartTop,top-11);chartBottom=Math.max(chartBottom,top+(visible.length-1)*20+11);
    const textWidth=Math.max(0,...visible.map(line=>Array.from(line).reduce((sum,char)=>sum+(/[^\x00-\x7F]/.test(char)?18:11),0)));
    chartLeft=Math.min(chartLeft,labelX-(anchor==="end"?textWidth:anchor==="middle"?textWidth/2:0));
    chartRight=Math.max(chartRight,labelX+(anchor==="start"?textWidth:anchor==="middle"?textWidth/2:0));
    visible.forEach((line,i)=>{const span=make("tspan",{x:labelX,y:top+i*20});span.textContent=line;label.append(span);});
    const labelTitle=make("title");labelTitle.textContent=stat.label;label.append(labelTitle);
    if(onFieldSelect){
     label.setAttribute("role","button");label.setAttribute("tabindex","0");label.setAttribute("aria-label","編輯欄位 "+stat.label);label.setAttribute("aria-pressed",String(selectedFieldId===stat.id));label.dataset.fieldLabel=stat.id;
     label.beginCharacterFieldEdit=()=>{
      if(!onFieldRename||!label.isConnected)return;
      const input=node("input",null,"character-active-input");
      input.type="text";input.value=stat.label;input.setAttribute("aria-label","欄位名稱");
      const restore=mountChartLabelInput(input,label,article);
      let finished=false;
      const finish=cancel=>{if(finished)return;finished=true;const next=input.value.trim();restore();input.remove();if(!cancel&&next&&next!==stat.label)onFieldRename(stat.id,next);};
      input.onblur=()=>finish(false);input.onkeydown=event=>{if(!event.isComposing&&["Enter","Escape"].includes(event.key)){event.preventDefault();event.stopPropagation();finish(event.key==="Escape");}};
      input.focus({preventScroll:true});input.select();
     };
     const activate=event=>{event.stopPropagation();if(selectedFieldId===stat.id&&onFieldRename)label.beginCharacterFieldEdit();else onFieldSelect(stat.id);};
     label.onclick=activate;label.onkeydown=event=>{if(["Enter"," "].includes(event.key)){event.preventDefault();activate(event);}};
    }
    svg.append(label);
    return `${x.toFixed(2)},${y.toFixed(2)}`;
   });
   svg.append(make("polygon",{points:points.join(" "),class:"radar-value"}));for(const point of points){const [cx,cy]=point.split(",");svg.append(make("circle",{cx,cy,r:2.5,class:"radar-point"}));}
   const cropTop=Math.max(0,Math.floor(chartTop-6)),cropBottom=Math.min(size,Math.ceil(chartBottom+6));
   const cropLeft=Math.floor(chartLeft-6),cropRight=Math.ceil(chartRight+6);
   svg.setAttribute("viewBox",`${cropLeft} ${cropTop} ${cropRight-cropLeft} ${cropBottom-cropTop}`);
   article.append(svg);if(section.appearance?.chartCaption)article.append(node("p",section.appearance.chartCaption,"character-chart-caption"));
   break;
  }
   case "rating": {
    article.classList.add("character-multi-field");
    article.dataset.lineVertical="false";article.classList.add("character-rating-component");
    const list=node("dl",null,"character-field-grid");
    const columns=section.columnCount===2?2:1;
    list.dataset.columns=String(columns);
    const ratings=(section.ratings??[]).map(rating=>{
     const id=rating.fieldId??rating.id,definition=fieldDefinitions[id]??rating;
     return {id,label:String(definition.label??rating.label??"評分"),value:Math.round(Math.max(0,Math.min(5,Number(fieldValue(id,rating.value))||0)))};
    });
    const width=characterAlignmentWidth(Math.max(2,...ratings.map(({label})=>Array.from(label).reduce((size,char)=>size+(/^[\x00-\x7f]$/.test(char)?.65:1),0))));
    let row;
    for(const [index,{id,label,value}] of ratings.entries()){
     if(index%columns===0){row=node("div",null,"character-field-row");row.style.gridTemplateColumns=`repeat(${columns},minmax(0,1fr))`;list.append(row);}
     const pair=node("div",null,"character-field-pair");pair.dataset.fieldPair=id;pair.dataset.alignmentGroup="default";pair.style.setProperty("--character-name-width",width+"em");
     const content=node("div",null,"character-field-content"),term=node("dt"),cell=node("dd");
     term.append(numericLabel(id,label));
     const canEdit=editable&&typeof onFieldChange==="function",active=canEdit&&(!onFieldSelect||selectedFieldId===id);
     const score=onFieldSelect?numericValue(id,""):node(canEdit?"button":"span",null);
     score.classList.add("character-rating-score");
     if(canEdit||onFieldSelect){score.type="button";score.setAttribute("aria-label",label+" "+value+"/5"+(active?"，調整評分":"，選取欄位"));}
     const dots=[];
     for(let n=1;n<=5;n++){const dot=node("span",null,"character-rating-dot");dot.dataset.filled=String(n<=value);dot.dataset.ratingValue=String(n);dots.push(dot);score.append(dot);}
     const number=node("span",value+"/5","character-rating-number");score.append(number);cell.append(score);
     if(active){
      score.dataset.ratingEditable="true";
      let current=value;
      const save=raw=>{if(raw===""||!Number.isFinite(Number(raw)))return;const next=Math.round(Math.max(0,Math.min(5,Number(raw))));if(next===current)return;current=next;dots.forEach((dot,i)=>{dot.dataset.filled=String(i<next);});number.textContent=next+"/5";score.setAttribute("aria-label",label+" "+next+"/5，調整評分");onFieldChange(id,next);};
      const enterNumber=()=>{
       const input=node("input",null,"character-active-input character-rating-inline-input");input.type="number";input.min="0";input.max="5";input.step="1";input.value=String(current);input.setAttribute("aria-label",label+" 評分（0 至 5）");
       input.onclick=event=>event.stopPropagation();input.onpointerdown=event=>event.stopPropagation();
       let done=false;const finish=cancel=>{if(done)return;done=true;input.onblur=null;input.replaceWith(score);if(!cancel)save(input.value);};
       input.onblur=()=>finish(false);input.onkeydown=event=>{if(!event.isComposing&&["Enter","Escape"].includes(event.key)){event.preventDefault();event.stopPropagation();finish(event.key==="Escape");}};
       fitCharacterInlineInput(input,score);score.replaceWith(input);input.focus({preventScroll:true});input.select();
      };
      score.onpointerdown=event=>event.stopPropagation();
      score.onclick=event=>{event.stopPropagation();const n=event.target?.dataset?.ratingValue;if(n!==undefined)save(n);else enterNumber();};
      score.onkeydown=event=>{if(event.isComposing)return;const key=event.key;if(!["ArrowLeft","ArrowRight","ArrowDown","ArrowUp","Home","End"].includes(key))return;event.preventDefault();event.stopPropagation();save(key==="Home"?0:key==="End"?5:current+(["ArrowRight","ArrowUp"].includes(key)?1:-1));};
     }
     const line=node("span",null,"character-vertical-line");line.setAttribute("aria-hidden","true");
     content.append(term,cell,line);pair.append(content);row.append(pair);
     if(onFieldSelect){pair.dataset.fieldSelected=String(selectedFieldId===id);pair.onclick=()=>onFieldSelect(id);}
    }
    article.append(list);break;
   }
   case "quadrant": {
   article.classList.add("character-chart-component");
   for(const item of section.quadrants??[]){
    const svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("viewBox","0 0 320 320");svg.classList.add("character-quadrant-chart");
    const make=(tag,attrs)=>{const el=document.createElementNS("http://www.w3.org/2000/svg",tag);for(const [key,value] of Object.entries(attrs))el.setAttribute(key,String(value));return el;};
    for(let i=-4;i<=4;i++){const p=160+i*27.5;svg.append(make("path",{d:"M"+p+" 50V270 M50 "+p+"H270",class:"quadrant-grid",fill:"none"}));}
    svg.append(make("path",{d:"M50 160H270 M160 50V270",class:"quadrant-axis",fill:"none"}));
    const norm=v=>Math.max(-100,Math.min(100,Number(v)||0));
    svg.append(make("circle",{cx:160+norm(fieldValue(item.xFieldId,0))*1.1,cy:160-norm(fieldValue(item.yFieldId,0))*1.1,r:5,class:"quadrant-point"}));
    for(const [side,x,y,anchor] of [["top",160,30,"middle"],["bottom",160,290,"middle"],["left",30,160,"middle"],["right",290,160,"middle"]]){
     const label=make("text",{x,y,"text-anchor":anchor,class:"quadrant-label"});label.textContent=item[side];
     if(onFieldSelect){label.setAttribute("role","button");label.setAttribute("tabindex","0");label.dataset.fieldLabel=item.id;label.setAttribute("aria-pressed",String(selectedFieldId===item.id));const activate=event=>{event.stopPropagation();if(selectedFieldId!==item.id||!onQuadrantRename){onFieldSelect(item.id);return;}const input=node("input",null,"character-active-input");input.value=item[side];input.setAttribute("aria-label","方向名稱");const restore=mountChartLabelInput(input,label,article);let done=false;const finish=cancel=>{if(done)return;done=true;const value=input.value.trim();restore();input.remove();if(!cancel&&value&&value!==item[side])onQuadrantRename(item.id,side,value);};input.onblur=()=>finish(false);input.onkeydown=e=>{if(!e.isComposing&&["Enter","Escape"].includes(e.key)){e.preventDefault();e.stopPropagation();finish(e.key==="Escape");}};input.focus({preventScroll:true});input.select();};label.onclick=activate;label.onkeydown=e=>{if(["Enter"," "].includes(e.key)){e.preventDefault();activate(e);}};}
     svg.append(label);
    }
    if(onFieldSelect)svg.onclick=event=>{event.stopPropagation();onFieldSelect(item.id);};article.append(svg);
   }break;
  }
  case "tendency": {
    const grid=node("div",null,"character-tendency-grid");
    grid.dataset.columns=String(section.columnCount===2?2:1);
    const sideWidth=side=>Math.max(2,...(section.tendency??[]).map(item=>Array.from(String(fieldDefinitions[item.fieldId??item.id]?.[side]??item[side]??"")).reduce((n,ch)=>n+(/^[\x00-\x7f]$/.test(ch)?.6:1),0)));if(grid.style.setProperty){grid.style.setProperty("--tendency-left",sideWidth("left")+"em");grid.style.setProperty("--tendency-right",sideWidth("right")+"em");}
    for(const tendency of section.tendency??[]){
     const id=tendency.fieldId??tendency.id,definition=fieldDefinitions[id]??tendency,wrap=node("div",null,"tendency");
     const left=definition.left??tendency.left??"左",right=definition.right??tendency.right??"右";
     const side=key=>numericLabel(id,key==="left"?left:right,onTendencyRename?(_,label)=>onTendencyRename(id,key,label):null);
     const value=Math.max(0,Math.min(100,Number(fieldValue(id,tendency.value??50))||0));
     const axis=node("div",null,"character-tendency-axis"),indicator=node("span",null,"character-tendency-indicator");
     const track=node("span",null,"character-tendency-value");const setValue=n=>{indicator.style.left=n+"%";track.style.left=Math.min(n,50)+"%";track.style.width=Math.abs(n-50)+"%";};setValue(value);axis.append(track,indicator);
     if(editable&&onFieldChange&&(!onFieldSelect||selectedFieldId===id)){
      const control=node("input",null,"character-tendency-input");
      control.type="range";control.min="0";control.max="100";control.step="1";control.value=String(value);
      control.setAttribute("aria-label",left+"／"+right);
      control.onpointerdown=event=>event.stopPropagation();
      control.onclick=event=>event.stopPropagation();
      control.oninput=()=>setValue(Number(control.value));
      control.onchange=()=>{onFieldChange(id,Number(control.value));if(onFieldSelect)onFieldSelect(id);};
      axis.append(control);
     }
     wrap.append(side("left"),axis,side("right"));
     if(onFieldSelect){wrap.dataset.fieldSelected=String(selectedFieldId===id);wrap.onclick=event=>{event.stopPropagation();onFieldSelect(id);};}
     grid.append(wrap);
    }
    article.append(grid);
    break;
   }
  case "character_table": article.append(renderUnifiedTable(section,formulaValues,{assets,onAssetPreview,...tableOptions}));break;
  case "statistics": {
   const table=node("table"),columns=section.tableColumns??[];
   if(editable)table.classList.add("character-table-editing");
   if(["list","cards"].includes(section.collectionPresentation)){
    const records=node("ul",null,"character-collection "+section.collectionPresentation);
    for(const row of section.statistics??[]){
     const record=node("li"),details=node("dl");
     for(const column of columns){
      const id=row.cells?.[column.id],formula=formulaValues.get(id);
      const value=column.type==="formula"?(formula?.error?"公式錯誤："+formula.error:formula?.value):
       fieldValue(id,"");
      const cell=node("dd",column.type==="image"?"":column.type==="checkbox"?(value===true?"✓":""):value??"");
      if(column.type==="image"&&value){
       const file=assets.find(item=>item.id===value);
       if(file){const image=node("img");image.alt=file.name??"表格圖片";onAssetPreview(image,file);cell.append(image);}
       else cell.textContent="找不到此角色素材";
      }
      if(column.type==="formula")cell.dataset.formulaOutput=id;
      editCell(cell,column,id,value);
      details.append(node("dt",column.label),cell);
     }
     record.append(details);records.append(record);
    }
    article.append(records.children.length?records:node("p","沒有符合的資料"));
    break;
   }
   if(columns.length){
    const appearance=section.tableAppearance??{};
    const color=(element,value)=>{if(/^#[0-9a-f]{6}$/i.test(value??""))element.style.backgroundColor=value;};
    if(appearance.border===false)table.classList.add("table-no-border");
    const head=node("tr");
    const styleColumn=(cell,column)=>{
     if(["left","center","right"].includes(column.align))cell.style.textAlign=column.align;
     if(column.bold)cell.style.fontWeight="bold";
     color(cell,column.background);
     if(Number.isFinite(column.width))cell.style.minWidth=Math.min(480,Math.max(64,column.width))+"px";
    };
    for(const column of columns){const title=node("th",column.label||"欄位");styleColumn(title,column);color(title,appearance.headerBackground);head.append(title);}table.append(head);
    const totals=new Map(columns.filter(column=>column.type==="number").map(column=>[column.id,0]));
    for(const [index,dataRow] of (section.statistics??[]).entries()){
     const tr=node("tr");
     if(index%2===1)color(tr,appearance.stripeBackground);
     color(tr,dataRow.appearance?.background);
     if(dataRow.appearance?.bold)tr.style.fontWeight="bold";
     if(Number.isFinite(dataRow.appearance?.height))tr.style.height=Math.min(240,Math.max(24,dataRow.appearance.height))+"px";for(const column of columns){const id=dataRow.cells?.[column.id],raw=id?fieldValue(id,""): "",value=column.type==="number"?(raw===""?"":Number(raw)):raw;
      if(column.type==="number"&&value!=="")totals.set(column.id,totals.get(column.id)+value);
      const cell=node("td");
      if(column.type==="image"){
       const file=assets.find(item=>item.id===value);
       if(file){const image=node("img");image.alt=file.name??"表格圖片";onAssetPreview(image,file);cell.append(image);}
       else if(value)cell.textContent="找不到此角色素材";
      }else if(column.type==="formula"){
       const result=formulaValues.get(id),output=node("output",result?.error?"公式錯誤："+result.error:result?.value??"");
       output.dataset.formulaOutput=id;cell.append(output);
      }else if(column.type==="checkbox")cell.textContent=value===true?"✓":"";
      else if(column.type==="color"&&/^#[0-9a-f]{6}$/i.test(value)){
       const swatch=node("span",value,"swatch");swatch.style.setProperty("--swatch",value);cell.append(swatch);
      }else cell.textContent=value===""?"":column.type==="number"?String(value)+(column.unit?" "+column.unit:""):value??"";
      styleColumn(cell,column);
      styleColumn(cell,dataRow.cellAppearance?.[column.id]??{});
      editCell(cell,column,id,value);
      tr.append(cell);
     }table.append(tr);
    }
    const totalRow=node("tr");
    for(const [index,column] of columns.entries()){
     const numeric=column.type==='number',unit=column.unit??'';
     const cell=node(index===0?'th':'td',numeric?String(totals.get(column.id))+(unit?' '+unit:''):index===0?'合計':'');
     if(numeric){
      const ids=(section.statistics??[]).flatMap(row=>row.cells?.[column.id]?[row.cells[column.id]]:[]);
      cell.dataset.tableTotalFields=JSON.stringify(ids);
      cell.dataset.unit=unit;
     }
     totalRow.append(cell);
    }
    table.append(totalRow);
   }else{
    const head=node("tr"),headers=section.statisticHeaders??{label:"項目",description:"介紹",value:"數值",unit:"單位"};for(const key of ["label","description","value","unit"])head.append(node("th",headers[key]||({label:"項目",description:"介紹",value:"數值",unit:"單位"})[key]));table.append(head);let total=0;for(const row of section.statistics??[]){const value=Number(row.value??row.count)||0;total+=value;const tr=node("tr");for(const cell of [row.label,row.description,value,row.unit??""])tr.append(node("td",cell??""));table.append(tr)}const totalRow=node("tr");totalRow.append(node("th","合計"),node("td",""),node("td",total),node("td",""));table.append(totalRow);
    }article.append(table);
    if(editable&&onAddTableRow){const add=node("button","＋ 新增資料列","character-inline-add");add.type="button";add.onclick=onAddTableRow;article.append(add);}
    break}
  case "image": case "gallery": {const list=node("div",null,"gallery");const ids=section.galleryAssetIds??[];for(const id of section.type==="image"?ids.slice(0,1):ids){const file=assets.find(item=>item.id===id);if(!file){list.append(node("span","找不到此角色素材"));continue}const image=node("img",null,"gallery-image");image.alt=file.name||"角色素材";image.style.objectFit=section.imageFit==="cover"?"cover":"contain";if(section.type!=="image"&&["1 / 1","4 / 5","16 / 9"].includes(section.imageAspectRatio))image.style.aspectRatio=section.imageAspectRatio;onAssetPreview(image,file);const caption=node("figure");caption.append(image);if(section.type!=="image")caption.append(node("figcaption",file.name||"圖片"));if(section.type==="image"){image.style.objectFit="contain";image.style.aspectRatio="auto";image.style.transform=`scale(${Math.max(25,Math.min(200,Number(section.imageScale)||100))/100})`;if(editable){image.onclick=null;image.onkeydown=null;image.removeAttribute("role");image.removeAttribute("tabindex");image.removeAttribute("aria-label");image.draggable=false;}}if(onRemoveImage){const remove=node("button","移除引用");remove.type="button";remove.setAttribute("aria-label","移除 "+(file.name||"圖片")+" 的引用");remove.onclick=()=>onRemoveImage(id);caption.append(remove);}list.append(caption)}for(const item of section.gallery??[]){const caption=item.labelFieldId?fieldValue(item.labelFieldId,""):typeof item==="string"?item:item.label??item.url??"",rawUrl=item.urlFieldId?fieldValue(item.urlFieldId,""):typeof item==="string"?item:item.url??"",url=safeCharacterLink(rawUrl);if(url){const link=node("a");link.href=url;link.rel="noopener noreferrer";link.target="_blank";link.append(node("span",caption||"開啟圖片"));list.append(link)}else if(caption)list.append(node("span",caption))}article.append(list);if(section.type==="image"&&section.imageCaption?.trim())article.append(node("p",section.imageCaption,"character-image-caption"));break}
  case "music": {
   const options=section.musicAppearance??{},tracks=section.music??[];
   const player=node("div",null,"character-music-player");player.dataset.style=["vinyl","album","compact"].includes(options.style)?options.style:"album";
   let index=Math.max(0,tracks.findIndex(track=>track.id===selectedFieldId)),previewing=false;
   const main=node("div",null,"character-music-main"),cover=node("div",null,"character-music-cover"),body=node("div",null,"character-music-body"),name=node("div",null,"character-music-name"),artist=node("div",null,"character-music-artist"),transport=node("div",null,"character-music-transport"),playlist=node("div",null,"character-music-playlist"),status=node("span","音訊播放尚未啟用","character-music-status");
   const makeButton=(label,glyph,action)=>{const control=node("button",null,"character-music-control");if(glyph)icon?.(control,glyph);control.type="button";control.title=label;control.setAttribute("aria-label",label);control.onclick=event=>{event.stopPropagation();action?.();};return control;};
   const choose=i=>{if(i<0||i>=tracks.length)return;const audio=currentAudio(),wasPlaying=audio&&!audio.paused;index=i;previewing=false;if(onFieldSelect){onFieldSelect(tracks[i].id);return;}refresh();if(wasPlaying){if(tracks[i].mediaSource)void toggleTrack();else onMusicPlayback?.({action:"stop"});}};
   const prev=makeButton("上一首","musicPrevious",()=>choose(index-1)),play=makeButton("播放","musicPlay",()=>void toggleTrack()),next=makeButton("下一首","musicNext",()=>choose(index+1));play.disabled=true;
   const progress=node("input",null,"character-music-progress");progress.type="range";progress.min=0;progress.max=100;progress.value=0;progress.disabled=true;progress.setAttribute("aria-label","播放進度");
   const currentAudio=()=>onMusicPlayback?.({action:"get",track:tracks[index]});
   const updatePlayback=()=>{const audio=currentAudio(),track=tracks[index],playing=Boolean(audio&&!audio.paused);play.disabled=!onMusicPlayback||!track?.mediaSource;play.title=playing?"暫停":"播放";play.setAttribute("aria-label",play.title);play.replaceChildren();if(icon)icon(play,playing?"musicPause":"musicPlay");else play.textContent=playing?"Ⅱ":"▶";progress.disabled=!audio||!Number.isFinite(audio.duration)||audio.duration<=0;progress.value=progress.disabled?0:100*audio.currentTime/audio.duration;cover.dataset.rotating=String((playing||previewing)&&options.rotate!==false);status.textContent=audio?(audio.error?"無法播放音源":playing?"播放中":"已暫停"):track?.mediaSource?(onMusicPlayback?"可播放":"私人音源不公開"):"尚未設定音源";};
   const toggleTrack=async()=>{const track=tracks[index];if(!onMusicPlayback||!track?.mediaSource)return;try{await onMusicPlayback({action:"toggle",track,label:fieldValue(track.labelFieldId,track.label)||track.mediaSource.name,options});updatePlayback();}catch(error){status.textContent=error.message;}};
   progress.oninput=()=>{const audio=currentAudio();if(audio&&Number.isFinite(audio.duration))audio.currentTime=Number(progress.value)/100*audio.duration;};
   const animation=makeButton("預覽旋轉動畫","musicRotate",()=>{previewing=!previewing;cover.dataset.rotating=String(previewing);animation.setAttribute("aria-pressed",String(previewing));});animation.classList.add("character-music-animation-preview");animation.hidden=!(onFieldSelect&&options.rotate!==false&&options.showCover!==false&&player.dataset.style==="vinyl");
   const refresh=()=>{
    const track=tracks[index],label=track?(fieldValue(track.labelFieldId,track.label)||"未命名曲目"):"尚未新增曲目";
    name.textContent=label;artist.textContent=track?.artist||"";artist.hidden=!artist.textContent;cover.replaceChildren();cover.dataset.rotating=String(previewing&&options.rotate!==false);
    const file=assets.find(item=>item.id===track?.coverAssetId);if(file){const img=node("img");img.alt="專輯圖片";onAssetPreview(img,file);img.onclick=null;img.onkeydown=null;img.removeAttribute("role");img.removeAttribute("tabindex");img.draggable=false;cover.append(img);}else {const placeholder=node("span",null,"character-music-placeholder");icon?.(placeholder,player.dataset.style==="vinyl"?"musicDisc":"score");cover.append(placeholder);}
    cover.hidden=options.showCover===false;main.dataset.cover=String(!cover.hidden);
    prev.disabled=index<=0;next.disabled=index>=tracks.length-1;playlist.replaceChildren();
    for(const [i,item] of tracks.entries()){const row=makeButton("選取曲目 "+(fieldValue(item.labelFieldId,item.label)||"未命名曲目"),"",()=>choose(i));row.className="character-music-track";row.setAttribute("aria-pressed",String(i===index));row.append(node("span",String(i+1)),node("span",fieldValue(item.labelFieldId,item.label)||"未命名曲目"));playlist.append(row);}
    playlist.hidden=options.showPlaylist===false||tracks.length===0;
    updatePlayback();
   };
   name.onclick=()=>{if(onFieldSelect&&tracks[index])onFieldSelect(tracks[index].id);};
   play.classList.add("character-music-primary");
   const info=node("div",null,"character-music-info"),details=node("div",null,"character-music-details");
   const timeline=node("div",null,"character-music-timeline");
   info.append(name,artist);details.append(status);transport.append(prev,play,next,animation);
   if(options.showProgress!==false)timeline.append(progress);else timeline.hidden=true;
   body.append(info,transport);main.append(cover,body,timeline);player.append(main,details,playlist);
   refresh();
   if(onMusicPlayback&&typeof MutationObserver!=="undefined"){const listener=()=>updatePlayback();document.addEventListener("fictio-music-state",listener);const observer=new MutationObserver(()=>{if(!player.isConnected){document.removeEventListener("fictio-music-state",listener);observer.disconnect();}});observer.observe(document.body,{childList:true,subtree:true});}
   if(player.dataset.style==="compact"&&options.showPlaylist!==false&&tracks.length){
    const disclosure=node("details",null,"character-music-compact-playlist"),summary=node("summary","曲目清單");
    disclosure.append(summary,playlist);player.append(disclosure);
   }
   article.append(player);break;
  }
  case "links": {const items=section.externalLinks;const list=node("ul");for(const item of items??[]){const label=item.labelFieldId?fieldValue(item.labelFieldId,""):item.label,urlValue=item.urlFieldId?fieldValue(item.urlFieldId,""):item.url,url=safeCharacterLink(urlValue);const row=node("li");if(url){const link=node("a",label||url);link.href=url;link.target="_blank";link.rel="noopener noreferrer";row.append(link)}else row.append(node("span",label||"無效連結"));list.append(row)}article.append(list);break}
  default: article.append(node("p","此內容類型目前以唯讀方式保留。"));
 }
 contentEditor(article);
 return article;
}
export function renderCharacterCard(item,data){
 data=stabilizeCharacterFields(data);
 const root=node("article",null,"character-card");
 root.style.setProperty?.("--page-component-background",pageComponentBackground(pageAppearance(data,"base")));
 const basic=data.basic??{};root.append(node("h2",basic.name||item.title||"未命名角色"));
 const summary=[["別名",basic.alias],["性別",basic.gender],["年齡",basic.age],["種族",basic.race],["角色",basic.role],["所屬",basic.affiliation],["名言",basic.quote],...(basic.customFields??[]).map(x=>[x.key,x.value])].filter(x=>x[1]);
  if(summary.length&&!data.basicFieldsConsolidated){const list=node("dl");for(const [label,value] of summary){list.append(node("dt",label),node("dd",value))}root.append(list)}
 if(item.body&&!data.sections?.some(b=>(b.contents??[]).some(c=>c.type==="rich_text"&&(c.richText===item.body||data.fieldValues?.[c.richTextFieldId]===item.body))))root.append(node("p",item.body,"preview"));
 const formulaValues=evaluateCharacterFormulas(data);
 const fieldOptions={fieldDefinitions:data.fieldDefinitions,fieldValues:data.fieldValues,tableOptions:{data}};
 for(const section of data.sections??[])root.append(renderCharacterComponent(section,formulaValues,fieldOptions));
 for(const tab of data.tabs??[]){const group=node("section",null,"character-tab");group.style.setProperty?.("--page-component-background",pageComponentBackground(pageAppearance(data,tab.id)));group.append(node("h2",tab.title));for(const section of tab.sections??[])group.append(renderCharacterComponent(section,formulaValues,fieldOptions));root.append(group)}
 return root;
}

