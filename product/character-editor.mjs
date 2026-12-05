import {
  CHARACTER_COMPONENT_TYPES, characterBlocks, replaceCharacterBlocks,
  moveCharacterComponent, reorderCharacterBlock, updateCharacterComponent,
  newCharacterComponent,
} from './character-blocks.mjs';
import {renderCharacterComponent} from './character-view.mjs';

const node=(tag,text,props={})=>{const value=document.createElement(tag);if(text!=null)value.textContent=text;Object.assign(value,props);return value};
const selectedTabs=new Map();
const field=(label,value,onChange,{tag='input',type='text',min,max,disabled=false}={})=>{
  const wrap=node('label',label,{className:'character-editor-field'});
  const input=node(tag,null,tag==='input'?{type,disabled}:{disabled});
  input.value=value??'';
  if(min!==undefined)input.min=min;
  if(max!==undefined)input.max=max;
  input.oninput=()=>onChange(tag==='input'&&type==='number'?(input.value===''?0:Number(input.value)):input.value);
  wrap.append(input);
  return wrap;
};
const button=(label,onClick)=>{const value=node('button',label,{type:'button'});value.onclick=onClick;return value};
const group=(...children)=>{const value=node('div',null,{className:'character-editor-row'});value.append(...children);return value};
const clone=value=>structuredClone(value);
const tabSections=(data,tab)=>characterBlocks(data,tab);
const withBlocks=(data,blocks,tab)=>replaceCharacterBlocks(data,blocks,tab);
function updateAt(data,tab,componentId,change){
  const component=tabSections(data,tab).flatMap(block=>block.contents??[]).find(value=>value.id===componentId);
  if(!component)return data;
  return updateCharacterComponent(data,componentId,change(clone(component)),tab);
}
function itemForm(section,mode,onChange){
  const host=node('div',null,{className:'character-edit-fields'});
  const structural=mode==='layout';
  const updateList=(key,index,patch)=>{
    const list=clone(section[key]??[]);
    list[index]=typeof patch==='function'?patch(list[index]):{...list[index],...patch};
    onChange({...section,[key]:list});
  };
  const add=(key,value)=>onChange({...section,[key]:[...(section[key]??[]),value]});
  const remove=(key,index)=>onChange({...section,[key]:section[key].filter((_,i)=>i!==index)});
  const row=(children,removeAction)=>{const wrap=node('div',null,{className:'character-editor-row'});wrap.append(...children);if(structural)wrap.append(button('移除',removeAction));host.append(wrap)};
  switch(section.type){
    case 'key_value':
      (section.keyValues??[]).forEach((entry,i)=>row([
        field('欄位名稱',entry.key,v=>updateList('keyValues',i,{...entry,key:v}),{disabled:!structural}),
        field('內容',entry.value,v=>updateList('keyValues',i,{...entry,value:v}),{disabled:structural})
      ],()=>remove('keyValues',i)));
      if(structural)host.append(button('新增欄位',()=>add('keyValues',{key:'新欄位',value:''})));
      break;
    case 'rich_text':
      host.append(field('文字內容',section.richText,v=>onChange({...section,richText:v}),{tag:'textarea',disabled:structural}));break;
    case 'tags':
      host.append(field('標籤（以逗號分隔）',(section.tags??[]).join('、'),v=>onChange({...section,tags:v.split(/[、,，]/).map(x=>x.trim()).filter(Boolean)}),{disabled:structural}));
      if(section.richText!==undefined)host.append(field('補充文字',section.richText,v=>onChange({...section,richText:v}),{tag:'textarea',disabled:structural}));
      break;
    case 'stats':case 'radar':
      (section.stats??[]).forEach((stat,i)=>row([
        field('項目',stat.label,v=>updateList('stats',i,{...stat,label:v}),{disabled:!structural}),
        field('數值',stat.value,v=>updateList('stats',i,{...stat,value:v}),{type:'number',disabled:structural}),
        field('上限',stat.max,v=>updateList('stats',i,{...stat,max:v}),{type:'number',min:1,disabled:!structural})
      ],()=>remove('stats',i)));
      if(structural)host.append(button('新增分數',()=>add('stats',{label:'新項目',value:0,max:100})));
      break;
    case 'rating':
      (section.ratings??[]).forEach((entry,i)=>row([
        field('項目',entry.label,v=>updateList('ratings',i,{...entry,label:v}),{disabled:!structural}),
        field('評分（0–5）',entry.value,v=>updateList('ratings',i,{...entry,value:Math.max(0,Math.min(5,v))}),{type:'number',min:0,max:5,disabled:structural})
      ],()=>remove('ratings',i)));
      if(structural)host.append(button('新增評分',()=>add('ratings',{label:'新評分',value:0})));
      break;
    case 'tendency':
      (section.tendency??[]).forEach((entry,i)=>row([
        field('左側',entry.left,v=>updateList('tendency',i,{...entry,left:v}),{disabled:!structural}),
        field('偏向（0–100）',entry.value,v=>updateList('tendency',i,{...entry,value:Math.max(0,Math.min(100,v))}),{type:'number',min:0,max:100,disabled:structural}),
        field('右側',entry.right,v=>updateList('tendency',i,{...entry,right:v}),{disabled:!structural})
      ],()=>remove('tendency',i)));
      if(structural)host.append(button('新增偏向',()=>add('tendency',{left:'左',right:'右',value:50})));
      break;
    case 'statistics':
      (section.statistics??[]).forEach((entry,i)=>row([
        field('項目',entry.label,v=>updateList('statistics',i,{...entry,label:v}),{disabled:!structural}),
        field('介紹',entry.description,v=>updateList('statistics',i,{...entry,description:v}),{disabled:!structural}),
        field('數量',entry.count,v=>updateList('statistics',i,{...entry,count:v}),{type:'number',disabled:structural}),
        field('單位重量',entry.unitWeight,v=>updateList('statistics',i,{...entry,unitWeight:v}),{type:'number',disabled:structural}),
        field('單位',entry.unit,v=>updateList('statistics',i,{...entry,unit:v}),{disabled:!structural})
      ],()=>remove('statistics',i)));
      if(structural)host.append(button('新增統計列',()=>add('statistics',{label:'新項目',description:'',count:0,unitWeight:0,unit:''})));
      break;
    case 'relations':
      (section.relations??[]).forEach((entry,i)=>row([
        field('對象',entry.targetName,v=>updateList('relations',i,{...entry,targetName:v}),{disabled:!structural}),
        field('關係',entry.relationType,v=>updateList('relations',i,{...entry,relationType:v}),{disabled:!structural}),
        field('描述',entry.description,v=>updateList('relations',i,{...entry,description:v}),{disabled:structural})
      ],()=>remove('relations',i)));
      if(structural)host.append(button('新增關係',()=>add('relations',{targetName:'',relationType:'',description:''})));
      break;
    case 'palette':
      (section.palette??[]).forEach((entry,i)=>row([
        field('名稱',entry.label,v=>updateList('palette',i,{...entry,label:v}),{disabled:!structural}),
        field('色碼',entry.color,v=>updateList('palette',i,{...entry,color:v}),{disabled:structural})
      ],()=>remove('palette',i)));
      if(structural)host.append(button('新增色票',()=>add('palette',{label:'新色票',color:'#808080'})));
      break;
    case 'gallery':
      (section.gallery??[]).forEach((entry,i)=>{
        const value=typeof entry==='string'?{label:entry,url:''}:entry;
        row([
          field('圖片名稱',value.label,v=>updateList('gallery',i,old=>typeof old==='string'?v:{...old,label:v}),{disabled:!structural}),
          field('圖片網址',value.url,v=>updateList('gallery',i,old=>({...((typeof old==='string'?{}:old)),url:v})),{disabled:structural})
        ],()=>remove('gallery',i));
      });
      if(structural)host.append(button('新增圖片連結',()=>add('gallery',{label:'',url:''})));
      break;
    case 'links':case 'music':{
      const key=section.type==='music'?'music':'externalLinks';
      (section[key]??[]).forEach((entry,i)=>row([
        field('名稱',entry.label,v=>updateList(key,i,{...entry,label:v}),{disabled:!structural}),
        field('網址',entry.url,v=>updateList(key,i,{...entry,url:v}),{disabled:structural})
      ],()=>remove(key,i)));
      if(structural)host.append(button(section.type==='music'?'新增音樂連結':'新增連結',()=>add(key,{label:'',url:''})));
      break;
    }
  }
  return host;
}
function basicEditor(data,mode,onChange){
  const basic={...(data.basic??{})},host=node('section',null,{className:'character-basic-editor'});
  host.append(node('h2',basic.name||'未命名角色'));
  const disabled=mode!=='use';
  for(const [key,label] of [['name','名字'],['alias','別名'],['gender','性別'],['age','年齡'],['race','種族'],['role','角色'],['affiliation','所屬'],['quote','名言']]){
    host.append(field(label,basic[key],value=>onChange({...data,basic:{...basic,[key]:value}},key==='name'),{tag:key==='quote'?'textarea':'input',disabled}));
  }
  const custom=basic.customFields??[];
  custom.forEach((entry,index)=>{
    const wrap=node('div',null,{className:'character-editor-row'});
    wrap.append(field('自訂欄位',entry.key,v=>{const next=clone(custom);next[index]={...next[index],key:v};onChange({...data,basic:{...basic,customFields:next}})},{disabled}),
      field('內容',entry.value,v=>{const next=clone(custom);next[index]={...next[index],value:v};onChange({...data,basic:{...basic,customFields:next}})},{disabled}));
    if(mode==='layout')wrap.append(button('移除',()=>onChange({...data,basic:{...basic,customFields:custom.filter((_,i)=>i!==index)}})));
    host.append(wrap);
  });
  if(mode==='layout')host.append(button('新增基本欄位',()=>onChange({...data,basic:{...basic,customFields:[...custom,{id:crypto.randomUUID(),key:'',value:''}]}})));
  return host;
}
function cloneBlock(block){
  return {...clone(block),id:crypto.randomUUID(),contents:(block.contents??[]).map(component=>({...clone(component),id:crypto.randomUUID()}))};
}
export function renderCharacterEditor(item,data,{mode='use',onChange=()=>{}}={}){
  let activeTab=selectedTabs.get(item.id)??'base';
  const root=node('section',null,{className:'character-editor'});
  const commit=(next,rename=false)=>{data=next;onChange(next,rename)};
  const render=()=>{
    root.replaceChildren();
    const header=node('div',null,{className:'character-editor-toolbar'});
    header.append(node('h2','角色資料'));
    if(mode==='layout'){
      const columns=node('select',null,{ariaLabel:'版面欄數'});
      columns.append(node('option','單欄',{value:'single'}),node('option','雙欄',{value:'two_column'}));
      columns.value=data.layout??'single';
      columns.onchange=()=>commit({...data,layout:columns.value});
      header.append(columns,button(data.basicBlock?.enabled===false?'顯示基本資料':'隱藏基本資料',()=>commit({...data,basicBlock:{...data.basicBlock,enabled:data.basicBlock?.enabled===false}})));
    }
    root.append(header);
    const tabbar=node('nav',null,{className:'character-tabbar','aria-label':'角色卡分頁'});
    const tabs=[{id:'base',title:'基本頁'},...(data.tabs??[])];
    for(const tab of tabs){
      const buttonNode=button(tab.title,()=>{activeTab=tab.id;selectedTabs.set(item.id,activeTab);render();});
      buttonNode.setAttribute('aria-pressed',String(activeTab===tab.id));
      tabbar.append(buttonNode);
    }
    if(mode==='layout')tabbar.append(button('＋新增分頁',()=>{
      const title=prompt('輸入分頁名稱','補充頁')?.trim();if(!title)return;
      const id=crypto.randomUUID();commit({...data,tabs:[...(data.tabs??[]),{id,title,sections:[]}]});activeTab=id;selectedTabs.set(item.id,id);render();
    }));
    if(mode==='layout'&&activeTab!=='base'){
      tabbar.append(button('重新命名分頁',()=>{
        const current=data.tabs.find(tab=>tab.id===activeTab);const title=prompt('分頁名稱',current?.title??'')?.trim();
        if(title)commit({...data,tabs:data.tabs.map(tab=>tab.id===activeTab?{...tab,title}:tab)});
        render();
      }),button('刪除分頁',()=>{
        if(!confirm('刪除此分頁與其中所有元件？'))return;
        commit({...data,tabs:data.tabs.filter(tab=>tab.id!==activeTab)});activeTab='base';selectedTabs.set(item.id,activeTab);render();
      }));
    }
    root.append(tabbar);
    const content=node('div',null,{className:'character-editor-content'});
    if(activeTab==='base'&&data.basicBlock?.enabled!==false)content.append(basicEditor(data,mode,(next,rename)=>{commit(next,rename&&next.basic.name!==item.title)}));
    const blocks=tabSections(data,activeTab);
    if(mode==='layout'){
      content.append(button('＋新增區塊',()=>{
        const title=prompt('區塊名稱','新區塊')?.trim();if(!title)return;
        const next=withBlocks(data,[...blocks,{id:crypto.randomUUID(),type:'group',title,contents:[]}],activeTab);commit(next);render();
      }));
    }
    if(!blocks.length)content.append(node('p','尚無區塊'));
    for(const block of blocks){
      const section=node('section',null,{className:'character-editor-block'});
      const title=node('header',null,{className:'character-editor-block-title'});
      if(mode==='layout'){
        const name=field('區塊名稱',block.title,value=>commit(withBlocks(data,blocks.map(x=>x.id===block.id?{...x,title:value}:x),activeTab)));
        title.append(name);
        const index=blocks.findIndex(x=>x.id===block.id);
        title.append(button('↑',()=>{const next=clone(blocks);if(index>0)[next[index-1],next[index]]=[next[index],next[index-1]];commit(withBlocks(data,next,activeTab));render();}),
          button('↓',()=>{const next=clone(blocks);if(index<next.length-1)[next[index+1],next[index]]=[next[index],next[index+1]];commit(withBlocks(data,next,activeTab));render();}),
          button('刪除區塊',()=>{if(!confirm('刪除區塊及其中的元件？'))return;commit(withBlocks(data,blocks.filter(x=>x.id!==block.id),activeTab));render();}));
      }else title.append(node('h3',block.title));
      if(mode==='layout'){
        title.draggable=true;
        title.ondragstart=event=>event.dataTransfer?.setData('application/x-fictio-block',block.id);
        section.ondragover=event=>event.preventDefault();
        section.ondrop=event=>{event.preventDefault();const source=event.dataTransfer?.getData('application/x-fictio-block');if(source&&source!==block.id){commit(reorderCharacterBlock(data,source,block.id,activeTab));render();}};
      }
      section.append(title);
      const grid=node('div',null,{className:'character-editor-grid'});
      if(!block.contents?.length)grid.append(node('p',mode==='layout'?'尚無元件':'此區塊尚無內容'));
      for(const component of block.contents??[]){
        const card=node('article',null,{className:'character-editor-component'});
        card.dataset.componentId=component.id;
        card.style.gridColumn=data.layout==='two_column'?'span '+Math.max(4,Math.min(12,component.size?.span??6)):'span 12';
        if(component.size?.height)card.style.minHeight=component.size.height+'px';
        card.append(renderCharacterComponent(component));
        if(mode==='use'){
          card.append(itemForm(component,mode,next=>commit(updateAt(data,activeTab,component.id,()=>next))));
        }else if(mode==='layout'){
          const controls=node('div',null,{className:'character-editor-controls'});
          controls.append(field('元件名稱',component.title,value=>commit(updateAt(data,activeTab,component.id,next=>({...next,title:value})))),
            field('欄寬（4–12）',component.size?.span??4,value=>commit(updateAt(data,activeTab,component.id,next=>({...next,size:{...next.size,span:Math.max(4,Math.min(12,value))}}))),{type:'number',min:4,max:12}),
            field('高度（120–1600）',component.size?.height??240,value=>commit(updateAt(data,activeTab,component.id,next=>({...next,size:{...next.size,height:Math.max(120,Math.min(1600,value))}}))),{type:'number',min:120,max:1600}));
          const move=node('select',null,{ariaLabel:'移動元件至區塊'});
          for(const group of blocks)move.append(node('option',group.title,{value:group.id}));
          move.value=block.id;
          move.onchange=()=>{const next=moveCharacterComponent(data,component.id,move.value,undefined,activeTab);commit(next);render();};
          const moveLabel=node('label','移至區塊',{className:'character-editor-field'});moveLabel.append(move);controls.append(moveLabel);
          const index=block.contents.findIndex(x=>x.id===component.id);
          controls.append(button('↑',()=>{const next=clone(data),all=tabSections(next,activeTab),items=all.find(x=>x.id===block.id).contents;if(index>0)[items[index-1],items[index]]=[items[index],items[index-1]];commit(next);render();}),
            button('↓',()=>{const next=clone(data),all=tabSections(next,activeTab),items=all.find(x=>x.id===block.id).contents;if(index<items.length-1)[items[index+1],items[index]]=[items[index],items[index+1]];commit(next);render();}),
            button('刪除元件',()=>{if(!confirm('刪除此元件？'))return;commit(withBlocks(data,blocks.map(x=>({...x,contents:(x.contents??[]).filter(item=>item.id!==component.id)})),activeTab));render();}));
          controls.append(itemForm(component,mode,next=>commit(updateAt(data,activeTab,component.id,()=>next))));
          card.append(controls);
          card.draggable=true;
          card.ondragstart=event=>event.dataTransfer?.setData('application/x-fictio-component',component.id);
          card.ondragover=event=>event.preventDefault();
          card.ondrop=event=>{event.preventDefault();event.stopPropagation();const source=event.dataTransfer?.getData('application/x-fictio-component');if(source&&source!==component.id){const next=moveCharacterComponent(data,source,block.id,component.id,activeTab);commit(next);render();}};
        }
        grid.append(card);
      }
      if(mode==='layout'){
        const add=node('select',null,{ariaLabel:'元件類型'});add.append(node('option','選擇元件類型',{value:''}));
        for(const type of CHARACTER_COMPONENT_TYPES)add.append(node('option',type.label,{value:type.type}));
        section.append(group(add,button('新增元件',()=>{if(!add.value)return;const component=newCharacterComponent(add.value);const target=blocks.find(value=>value.id===block.id);const next=withBlocks(data,blocks.map(value=>value.id===block.id?{...value,contents:[...(value.contents??[]),component]}:value),activeTab);commit(next);render();})));
      }
      grid.ondragover=event=>event.preventDefault();
      grid.ondrop=event=>{event.preventDefault();const source=event.dataTransfer?.getData('application/x-fictio-component');if(source){const next=moveCharacterComponent(data,source,block.id,undefined,activeTab);commit(next);render();}};
      section.append(grid);
      content.append(section);
    }
    root.append(content);
    return root;
  };
  return render();
}