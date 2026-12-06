export const CHARACTER_COMPONENT_TYPES=Object.freeze([{type:"key_value",label:"欄位"},{type:"rich_text",label:"長文"},{type:"tags",label:"標籤"},{type:"stats",label:"分數"},{type:"rating",label:"評分"},{type:"tendency",label:"偏向"},{type:"statistics",label:"統計"},{type:"relations",label:"關係"},{type:"radar",label:"雷達圖"},{type:"palette",label:"色票"},{type:"gallery",label:"相冊"},{type:"links",label:"連結"},{type:"music",label:"音樂"},{type:"map",label:"地圖"},{type:"formula",label:"公式"}]);
const TYPES=new Set(CHARACTER_COMPONENT_TYPES.map(x=>x.type));
export function normalizeCharacterBlocks(source,documentId){
 const data=structuredClone(source);if(data.blocks_version===2)return stabilizeCharacterFields(data);const seen=new Set();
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
 if(type==="statistics")value.statistics=[];if(type==="formula")value.formula="0";if(type==="relations")value.relations=[];if(type==="palette")value.palette=[];if(type==="gallery"){value.gallery=[];value.galleryAssetIds=[]}if(type==="links")value.externalLinks=[];if(type==="music")value.music=[];if(type==="map"){value.mapId=null;value.mapView={display:"terrain",style:"natural",overlays:{},detailsExpanded:false};value.size={span:12};}return value;
}
export function validateCharacterBlocks(data){
  const ids=new Set();
  const check=id=>{
    if(!id||ids.has(id))throw Error("區塊或組件 ID 重複／缺漏；未儲存。");
    ids.add(id);
  };
  if(data.basicBlock)check(data.basicBlock.id);
  for(const tab of data.tabs??[])check(tab.id);
  const sections=[data.sections,...(data.tabs??[]).map(tab=>tab.sections)];
  for(const groupList of sections){
    for(const block of groupList){
      check(block.id);
      if(block.type!=="group")throw Error("無效區塊");
      for(const component of block.contents??[]){
        check(component.id);
        if(component.size){
          const {span,height}=component.size;
          if(!Number.isInteger(span)||span<4||span>12||
            (height!==undefined&&(!Number.isFinite(height)||height<120||height>1600))){
            throw Error("組件尺寸不合法");
          }
        }
      }
    }
  }
  if(data.basicBlock?.enabled&&typeof data.basic?.name!=="string")throw Error("名字格式不合法");
}

export function characterFieldDefinition(data,id){return data.fieldDefinitions?.[id]??null}
export function characterFieldValue(data,id){return Object.hasOwn(data.fieldValues??{},id)?data.fieldValues[id]:undefined}
export function updateCharacterFieldValue(data,id,value){
 if(!characterFieldDefinition(data,id))throw Error("找不到欄位定義；原資料已保留。");
 return {...data,fieldValues:{...(data.fieldValues??{}),[id]:value}};
}
export function updateCharacterFieldDefinition(data,id,patch){
 const current=characterFieldDefinition(data,id);if(!current)throw Error("找不到欄位定義；原資料已保留。");
 return {...data,fieldDefinitions:{...(data.fieldDefinitions??{}),[id]:{...current,...patch,id}}};
}
export function stabilizeCharacterFields(data){
 const fieldDefinitions={...(data.fieldDefinitions??{})},fieldValues={...(data.fieldValues??{})};
 const stabilizeComponent=component=>{
  const next={...component};
  if(Array.isArray(next.keyValues))next.keyValues=next.keyValues.map((entry,index)=>{
   const id=entry.id||component.id+":field:"+index,fieldId=entry.fieldId||id;
   const definition=fieldDefinitions[fieldId];
   fieldDefinitions[fieldId]={...(definition??{}),id:fieldId,label:definition?.label??entry.key??"欄位",type:definition?.type??"text"};
   if(!Object.hasOwn(fieldValues,fieldId)&&entry.fieldId===undefined)fieldValues[fieldId]=entry.value??"";
   return {id,fieldId};
  });
  for(const [key,prefix] of [["stats","stat"],["statistics","row"]]){
   if(Array.isArray(next[key]))next[key]=next[key].map((entry,index)=>({...entry,id:entry.id||component.id+":"+prefix+":"+index}));
  }
  if(component.contents)next.contents=component.contents.map(stabilizeComponent);
  return next;
 };
 const stabilize=blocks=>(blocks??[]).map(block=>({...block,contents:(block.contents??[]).map(stabilizeComponent)}));
 return {...data,blocks_version:2,fieldDefinitions,fieldValues,sections:stabilize(data.sections),tabs:data.tabs?.map(tab=>({...tab,sections:stabilize(tab.sections)}))??[]};
}
function evaluateFormulaExpression(source,resolve){
 const tokens=[];let offset=0;
 while(offset<source.length){
  const rest=source.slice(offset);if(/^\s+/.test(rest)){offset+=rest.match(/^\s+/)[0].length;continue;}
  const number=rest.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?/i);
  if(number){tokens.push({type:'number',value:Number(number[0])});offset+=number[0].length;continue;}
  const reference=rest.match(/^@([A-Za-z0-9_:-]+)/);
  if(reference){tokens.push({type:'reference',value:reference[1]});offset+=reference[0].length;continue;}
  const operator=rest[0];if('+-*/()'.includes(operator)){tokens.push({type:operator});offset++;continue;}
  throw new Error('公式含有不支援的字元');
 }
 let cursor=0;
 const factor=()=>{
  const token=tokens[cursor++];
  if(!token)throw new Error('公式不完整');
  if(token.type==='number')return token.value;
  if(token.type==='reference')return resolve(token.value);
  if(token.type==='+'||token.type==='-'){const value=factor();return token.type==='-'?-value:value;}
  if(token.type==='('){const value=expression();if(tokens[cursor++]?.type!==')')throw new Error('公式括號不完整');return value;}
  throw new Error('公式語法不正確');
 };
 const term=()=>{let value=factor();while(tokens[cursor]?.type==='*'||tokens[cursor]?.type==='/'){const op=tokens[cursor++].type,right=factor();if(op==='/'&&right===0)throw new Error('公式不可除以 0');value=op==='*'?value*right:value/right;}return value;};
 const expression=()=>{let value=term();while(tokens[cursor]?.type==='+'||tokens[cursor]?.type==='-'){const op=tokens[cursor++].type,right=term();value=op==='+'?value+right:value-right;}return value;};
 const value=expression();if(cursor!==tokens.length||!Number.isFinite(value))throw new Error('公式結果不是有效數值');return value;
}
export function evaluateCharacterFormulas(data){
 const fields=new Map(),formulas=new Map();
 const collect=blocks=>{for(const block of blocks??[])for(const component of block.contents??[]){
  if(component.type==='formula')formulas.set(component.id,String(component.formula??''));
  for(const key of ['keyValues','stats','statistics'])for(const item of component[key]??[]){
   if(!item.id)continue;
   const raw=key==='keyValues'?item.value:key==='stats'?item.value:item.value??item.count;
   if(raw!==''&&raw!==undefined&&Number.isFinite(Number(raw)))fields.set(item.id,Number(raw));
  }
 }};
 collect(data.sections);for(const tab of data.tabs??[])collect(tab.sections);
 for(const [id,raw] of Object.entries(data.fieldValues??{}))if(raw!==""&&raw!==undefined&&Number.isFinite(Number(raw)))fields.set(id,Number(raw));
 const results=new Map();
 const resolve=(id,stack)=>{
  if(stack.has(id))throw new Error('偵測到公式循環引用');
  if(formulas.has(id)){const next=new Set(stack);next.add(id);return evaluateFormulaExpression(formulas.get(id),ref=>resolve(ref,next));}
  if(!fields.has(id))throw new Error('找不到欄位識別碼：'+id);
  return fields.get(id);
 };
 for(const id of formulas.keys()){
  try{results.set(id,{value:resolve(id,new Set())});}
  catch(error){results.set(id,{error:error.message});}
 }
 return results;
}
