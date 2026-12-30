// A table contains independent cells. Coordinates are presentation; references bind to IDs.
const uid=()=>crypto.randomUUID();
export const CELL_TYPES=['text','long_text','number','checkbox','option','color','dice','image','formula'];
export const columnName=n=>{let s='';for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s};
export const address=(r,c)=>columnName(c)+(r+1);
const empty=(defaults={})=>({type:'text',editable:true,...structuredClone(defaults),value:defaults.type==='checkbox'?false:'',id:uid()});
export const tableSizeMode=g=>g.sizeMode??(g.fitWidth?'fit':'fixed');
export function createTable(rows=2,cols=2){
 return {sizeMode:'auto',rows:Array.from({length:rows},()=>({id:uid(),height:32})),columns:Array.from({length:cols},()=>({id:uid(),width:120})),cells:Array.from({length:rows},()=>Array.from({length:cols},empty)),merges:[]};
}
export function tablesIn(data){const list=[];const walk=(nodes,page)=>{for(const n of nodes??[]){if(n.type==='character_table')list.push({...n,page});walk(n.contents,page)}};walk(data.sections,data.basePageTitle??'基本資料');for(const p of data.tabs??[])walk(p.sections,p.title);return list}
export function cellAt(table,id){for(const [r,row] of table.cells.entries()){const c=row.findIndex(x=>x.id===id);if(c>=0)return {r,c,cell:row[c]}}return null}
export function changeTableSize(grid,axis,delta,index){
 const g=structuredClone(grid),items=axis==='row'?g.rows:g.columns;
 if(delta>0){if(items.length>=200)throw Error('最多 200 列或欄');index??=items.length;items.splice(index,0,{id:uid(),...(axis==='row'?{height:32}:{width:120})});if(axis==='row')g.cells.splice(index,0,g.columns.map(c=>empty(c.defaults)));else g.cells.forEach((row,r)=>row.splice(index,0,empty(g.rows[r].defaults)));}
 else {if(items.length<=1)return g;index??=items.length-1;const removed=axis==='row'?g.cells.splice(index,1).flat():g.cells.map(row=>row.splice(index,1)[0]);items.splice(index,1);const dead=new Set(removed.map(c=>c.id));g.merges=g.merges.filter(m=>!m.ids.some(id=>dead.has(id)));}
 // Any structural change touching merged rectangles unmerges them rather than leaving overlapping geometry.
 g.merges=g.merges.filter(m=>{const p=m.ids.map(id=>cellAt(g,id));return p.every(Boolean)&&new Set(p.map(x=>x.r)).size*new Set(p.map(x=>x.c)).size===p.length&&Math.max(...p.map(x=>x.r))-Math.min(...p.map(x=>x.r))+1===new Set(p.map(x=>x.r)).size&&Math.max(...p.map(x=>x.c))-Math.min(...p.map(x=>x.c))+1===new Set(p.map(x=>x.c)).size});
 return g;
}
export function selectedCells(grid,from,to=from){const a=cellAt(grid,from),b=cellAt(grid,to);if(!a||!b)return [];return grid.cells.slice(Math.min(a.r,b.r),Math.max(a.r,b.r)+1).flatMap(row=>row.slice(Math.min(a.c,b.c),Math.max(a.c,b.c)+1))}
export function mergeTableCells(grid,ids){const g=structuredClone(grid),set=new Set(ids);if(ids.length<2)return g;const p=ids.map(id=>cellAt(g,id));if(p.some(x=>!x)||set.size!==ids.length||(Math.max(...p.map(x=>x.r))-Math.min(...p.map(x=>x.r))+1)*(Math.max(...p.map(x=>x.c))-Math.min(...p.map(x=>x.c))+1)!==ids.length)throw Error('請選取矩形範圍');if(g.merges.some(m=>m.ids.some(id=>set.has(id))))throw Error('請先取消原有合併');g.merges.push({ids:g.cells.flat().filter(c=>set.has(c.id)).map(c=>c.id)});return g}
export function validateTable(grid){if(grid?.sizeMode!=null&&!['auto','fixed','fit'].includes(grid.sizeMode))throw Error('表格尺寸模式不合法');if(!grid||!grid.rows?.length||!grid.columns?.length||grid.rows.length>200||grid.columns.length>200||grid.cells?.length!==grid.rows.length)throw Error('表格尺寸不合法');const ids=new Set([...grid.rows,...grid.columns].map(x=>x.id));if(ids.size!==grid.rows.length+grid.columns.length||ids.has(undefined))throw Error('列欄識別不合法');for(const row of grid.cells){if(row.length!==grid.columns.length)throw Error('表格欄數不一致');for(const c of row){if(!c.id||ids.has(c.id)||!CELL_TYPES.includes(c.type))throw Error('儲存格不合法');ids.add(c.id);if(c.type==='number'&&c.value!==''&&!Number.isFinite(c.value))throw Error('數值不合法')}}}
export function remapTable(grid,map){const g=structuredClone(grid);const id=x=>map.get(x)??x;for(const a of [...g.rows,...g.columns,...g.cells.flat()])a.id=id(a.id);for(const c of g.cells.flat())if(c.formula)c.formula=c.formula.replace(/@\{([^}|]+)(\|[^}]+)?\}/g,(_,v,flags)=>'@{'+id(v)+(flags??'')+'}');for(const m of g.merges)m.ids=m.ids.map(id);if(g.sourceId)g.sourceId=id(g.sourceId);for(const rule of [...(g.filters??[]),...(g.sorts??[])])rule.columnId=id(rule.columnId);for(const key of ['visibleColumnIds','columnOrder'])if(g[key])g[key]=g[key].map(id);for(const key of ['columnWidths','styleOverrides'])if(g[key])g[key]=Object.fromEntries(Object.entries(g[key]).map(([k,v])=>[id(k),v]));return g}
// Only reference tokenization belongs here; all expression evaluation is delegated to Univer.
const refPattern=/"(?:[^"]|"")*"|@\{([^}|]+)(?:\|([rc]+))?\}|(?:(?:'((?:[^']|'')*)'|([A-Za-z_][\w.]*))!)?(\$?)([A-Za-z]+)(\$?)([1-9]\d*)(?![\w.(])/g;
const colIndex=s=>[...s.toUpperCase()].reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0)-1;
const refAddress=(r,c,flags='')=>(flags.includes('c')?'$':'')+columnName(c)+(flags.includes('r')?'$':'')+(r+1);
const quoted=t=>"'"+t.replace(/'/g,"''")+"'";
function transformRefs(source,callback){
 return String(source??'').replace(refPattern,(whole,id,flags,quote,name,ca,col,ra,row,offset,input)=>{
  if(whole.startsWith('"'))return whole;
  if(!id&&offset>0&&/[\w.]/.test(input[offset-1]))return whole;
  return callback({whole,id,flags:flags??((ra?'r':'')+(ca?'c':'')),label:quote?.replace(/''/g,"'")??name,r:Number(row)-1,c:col?colIndex(col):-1,offset,input});
 });
}
export function shiftTableFormula(source,dr,dc){
 return transformRefs(source,({whole,id,flags,label,r,c})=>{
  if(id)return whole;
  r+=flags.includes('r')?0:dr;c+=flags.includes('c')?0:dc;
  return r<0||c<0?'#REF!':(label?quoted(label)+'!':'')+refAddress(r,c,flags);
 });
}
export function displayTableFormula(source,component,data){
 const all=tablesIn(data);
 return transformRefs(source,({whole,id,flags})=>{
  if(!id)return whole;
  for(const t of all){const pos=cellAt(t.grid,id);if(pos)return (t.id===component.id?'':quoted(t.page+'/'+t.title)+'!')+refAddress(pos.r,pos.c,flags);}
  return '#REF!';
 });
}
export function bindTableFormula(source,table,data){
 if(String(source).length>12000)throw Error('公式過長');
 const all=tablesIn(data);let prior=null;
 return transformRefs(String(source).trim().replace(/^=/,''),({whole,id,flags,label,r,c,offset,input})=>{
  if(id)return whole;
  const continuation=prior&&/^\s*:\s*$/.test(input.slice(prior.end,offset));
  const candidates=label?all.filter(t=>t.title===label||t.page+'/'+t.title===label):[continuation?prior.table:table];
  if(candidates.length!==1)throw Error('#REF! 表格名稱不唯一或不存在');
  const target=candidates[0];if(target.grid.sourceId)throw Error('#REF! 請引用原始資料表格');const cell=target.grid.cells[r]?.[c];
  if(!cell)throw Error('#REF! 儲存格不存在');
  prior={table:target,end:offset+whole.length};
  return '@{'+cell.id+(flags?'|'+flags:'')+'}';
 });
}
export function engineFormula(source,component,index){
 let previous=null;
 const expression=transformRefs(source,({whole,id,flags,offset,input})=>{
  if(!id)return whole;
  const ref=index.get(id);if(!ref)return '#REF!';
  const continuation=previous&&previous.table===ref.table&&/^\s*:\s*$/.test(input.slice(previous.end,offset));
  previous={table:ref.table,end:offset+whole.length};
  return (!continuation&&ref.table!==component.id?quoted(ref.name)+'!':'')+refAddress(ref.r,ref.c,flags);
 });
 // Imports and external data functions are not permitted in shared character cards.
 const unquoted=expression.replace(/"(?:[^"]|"")*"/g,'');
 if(/\b(?:WEBSERVICE|RTD|IMPORT(?:DATA|HTML|XML|RANGE|FEED)|IMAGE|HYPERLINK|STOCKHISTORY|GOOGLEFINANCE|INDIRECT)\s*\(/i.test(unquoted)||/\[[^\]]+\].*!/.test(unquoted))throw Error('#VALUE! 不允許外部或動態資料來源');
 return '='+expression.replace(/^=/,'');
}
export async function evaluateTables(data){return (await import('./character-table-engine.mjs')).evaluateWorkbook(data);}
// Reuse calculation results for identical workbook inputs, including layout/style-only edits.
// Keep at most four input revisions; never share mutable source cells with an in-flight engine.
const caches=new WeakMap(), revisions=new Map(),lastGood=new Map();
let calculationQueue=Promise.resolve();
export function tableCalculationKey(data){
 return JSON.stringify(tablesIn(data).filter(t=>!t.grid.sourceId).map(t=>[t.id,t.grid.merges,t.grid.cells.map(row=>row.map(c=>[c.id,c.type,c.type==='formula'?c.formula:c.value]))]));
}
export function releaseTableWorkbook(data){
 const source=tablesIn(data).filter(t=>!t.grid.sourceId);
 if(source.some(t=>t.grid.cells.flat().some(c=>c.type==='formula')))calculationQueue=calculationQueue.then(async()=>{await (await import('./character-table-engine.mjs')).releaseWorkbookFor(source.map(t=>t.id));}).catch(console.error);
}
const latestRevisions=new Map();
export function tableResults(data,onReady,latestOnly=false){
 let entry=caches.get(data);if(entry?.results.state==='superseded'){caches.delete(data);entry=null;}
 if(!entry){
  const key=tableCalculationKey(data);
  entry=revisions.get(key);
  if(!entry){
   const sourceKey=JSON.stringify(tablesIn(data).filter(t=>!t.grid.sourceId).map(t=>[t.id,t.grid.cells.map(row=>row.map(c=>c.id))]));
   if(latestOnly)latestRevisions.set(sourceKey,key);
   const results=new Map(lastGood.get(sourceKey)??[]);results.hasPrevious=lastGood.has(sourceKey);entry={results,listeners:new Set()};results.state='ready';
   revisions.set(key,entry);
   if(revisions.size>4)revisions.delete(revisions.keys().next().value);
   const snapshot=structuredClone(data),formulas=tablesIn(snapshot).filter(t=>!t.grid.sourceId).flatMap(t=>t.grid.cells.flat().filter(c=>c.type==='formula'));
   if(!formulas.length)results.clear();
   if(formulas.length){
    results.state='pending';
    const finish=(values,state)=>{results.clear();for(const [id,result] of values)results.set(id,result);results.state=state;if(state==='ready'){lastGood.set(sourceKey,new Map(results));results.hasPrevious=true;if(lastGood.size>4)lastGood.delete(lastGood.keys().next().value);}else revisions.delete(key);const listeners=[...entry.listeners];entry.listeners.clear();for(const listener of listeners)try{listener(results);}catch(error){console.error(error);}};
    // Univer's headless plugins have process-wide registries; do not overlap workbook lifecycles.
    calculationQueue=calculationQueue.then(async()=>{try{if(latestOnly&&latestRevisions.get(sourceKey)!==key){finish(results,'superseded');return;}finish(await evaluateTables(snapshot),'ready');}catch(error){finish(formulas.map(c=>[c.id,{error:'#ERROR! '+error.message}]),'error');}});
   }
  }else{revisions.delete(key);revisions.set(key,entry);}
  caches.set(data,entry);
 }
 if(latestOnly){const sourceKey=JSON.stringify(tablesIn(data).filter(t=>!t.grid.sourceId).map(t=>[t.id,t.grid.cells.map(row=>row.map(c=>c.id))]));latestRevisions.set(sourceKey,tableCalculationKey(data));if(latestRevisions.size>8)latestRevisions.delete(latestRevisions.keys().next().value);}
 if(onReady&&entry.results.state==='pending')entry.listeners.add(onReady);
 return entry.results;
}
