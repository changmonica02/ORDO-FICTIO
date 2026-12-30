import {Univer,LocaleType,mergeLocales,CellValueType,LifecycleService,LifecycleStages,ICommandService} from '@univerjs/core';
import {FUniver} from '@univerjs/core/facade';
import {UniverRenderEnginePlugin} from '@univerjs/engine-render';
import {UniverFormulaEnginePlugin,FormulaDataModel} from '@univerjs/engine-formula';
import {UniverDocsPlugin} from '@univerjs/docs';
import {UniverSheetsPlugin,SetRangeValuesMutation} from '@univerjs/sheets';
import {UniverSheetsFormulaPlugin,CalculationMode} from '@univerjs/sheets-formula';
import {UniverSheetsNumfmtPlugin} from '@univerjs/sheets-numfmt';
import EngineLocale from '@univerjs/engine-formula/locale/en-US';
import SheetLocale from '@univerjs/sheets/locale/en-US';
import FormulaLocale from '@univerjs/sheets-formula/locale/en-US';
import NumfmtLocale from '@univerjs/sheets-numfmt/locale/en-US';
import '@univerjs/engine-formula/facade';
import '@univerjs/sheets/facade';
import '@univerjs/sheets-formula/facade';
import '@univerjs/sheets-numfmt/facade';
import {tablesIn,cellAt,engineFormula,columnName} from './character-table.mjs';

let active=null,queue=Promise.resolve(),idleTimer;
export function releaseWorkbook(){clearTimeout(idleTimer);if(active){active.univer.dispose();active=null;}}
export function releaseWorkbookFor(ids){
 const next=queue.then(()=>{if(active&&JSON.stringify(Object.keys(active.source))===JSON.stringify(ids))releaseWorkbook();});queue=next.catch(()=>{});
 return next;
}
export function evaluateWorkbook(data){
 const snapshot=structuredClone(data);
 const next=queue.then(()=>calculateWorkbook(snapshot));queue=next.catch(()=>{});
 return next;
}
async function calculateWorkbook(data){
 const tables=tablesIn(data).filter(t=>!t.grid.sourceId),out=new Map();
 if(!tables.some(t=>t.grid.cells.some(row=>row.some(c=>c.type==='formula')))){releaseWorkbook();return out;}
 const index=new Map(),sheets={},order=[];
 tables.forEach((table,i)=>{const name='T'+(i+1);order.push(table.id);table.grid.cells.forEach((row,r)=>row.forEach((cell,c)=>index.set(cell.id,{table:table.id,name,r,c})));sheets[table.id]={id:table.id,name,rowCount:table.grid.rows.length,columnCount:table.grid.columns.length,cellData:{},mergeData:table.grid.merges.map(m=>{const cells=m.ids.map(id=>cellAt(table.grid,id));return {startRow:Math.min(...cells.map(p=>p.r)),endRow:Math.max(...cells.map(p=>p.r)),startColumn:Math.min(...cells.map(p=>p.c)),endColumn:Math.max(...cells.map(p=>p.c))};})};});
 // Stable-ID dependency preflight: reject circular formulas rather than accepting Univer's
 // cached circular result. Range dependencies include formula cells between endpoints.
 const graph=new Map(),formulaCells=new Map();
 for(const table of tables)for(const row of table.grid.cells)for(const cell of row)if(cell.type==='formula')formulaCells.set(cell.id,cell);
 for(const [id,cell] of formulaCells){
  const deps=new Set(),expression=String(cell.formula??'').replace(/"(?:[^"]|"")*"/g,'');
  for(const [,target] of expression.matchAll(/@\{([^}|]+)(?:\|[^}]+)?\}/g))if(formulaCells.has(target))deps.add(target);
  for(const [,start,end] of expression.matchAll(/@\{([^}|]+)(?:\|[^}]+)?\}\s*:\s*@\{([^}|]+)(?:\|[^}]+)?\}/g)){
   const a=index.get(start),b=index.get(end);if(!a||!b||a.table!==b.table)continue;
   const table=tables.find(t=>t.id===a.table);
   for(let r=Math.min(a.r,b.r);r<=Math.max(a.r,b.r);r++)for(let c=Math.min(a.c,b.c);c<=Math.max(a.c,b.c);c++){const target=table.grid.cells[r][c].id;if(formulaCells.has(target))deps.add(target);}
  }
  graph.set(id,[...deps]);
 }
 const states=new Map(),cyclic=new Set();
 for(const id of graph.keys()){
  if(states.has(id))continue;
  const path=[{id,offset:0}],positions=new Map([[id,0]]);states.set(id,1);
  while(path.length){const top=path.at(-1),next=graph.get(top.id)[top.offset++];if(next===undefined){states.set(top.id,2);positions.delete(top.id);path.pop();continue;}if(states.get(next)===1){for(let i=positions.get(next);i<path.length;i++)cyclic.add(path[i].id);}else if(!states.has(next)){positions.set(next,path.length);states.set(next,1);path.push({id:next,offset:0});}}
 }
 for(const table of tables)for(const [r,row] of table.grid.cells.entries())for(const [c,cell] of row.entries()){
  let v;
  if(cell.type==='formula'){if(cyclic.has(cell.id)){out.set(cell.id,{error:'#CYCLE! 循環引用'});v={f:'=#REF!'};}else try{v={f:engineFormula(cell.formula||'0',table,index)};}catch(e){out.set(cell.id,{error:e.message});v={f:'=#VALUE!'};}}
  else if(cell.value!==''&&cell.value!=null)v={v:typeof cell.value==='boolean'?Number(cell.value):cell.value,t:typeof cell.value==='boolean'?CellValueType.BOOLEAN:typeof cell.value==='number'?CellValueType.NUMBER:CellValueType.STRING};
  if(v)(sheets[table.id].cellData[r]??={})[c]=v;
 }
 const topology=JSON.stringify(tables.map(t=>[t.id,t.grid.rows.map(r=>r.id),t.grid.columns.map(c=>c.id),t.grid.cells.map(row=>row.map(c=>c.id)),t.grid.merges]));
 // Source data, not the computed spill cells, is the authoritative revision.
 const snapshot=Object.fromEntries(order.map(id=>[id,structuredClone(sheets[id].cellData)]));
 clearTimeout(idleTimer);
 try{
  if(active?.topology!==topology)releaseWorkbook();
  if(active){
   const changes={};
   for(const id of order)for(let r=0;r<sheets[id].rowCount;r++)for(let c=0;c<sheets[id].columnCount;c++){
    const before=active.source[id]?.[r]?.[c],after=snapshot[id]?.[r]?.[c];
    if(JSON.stringify(before)!==JSON.stringify(after))((changes[id]??={})[r]??={})[c]={v:null,f:null,p:null,t:null,...after};
   }
   // An authoritative write into an existing spill area must invalidate that array,
   // including its cached range. Rebuild only for this exceptional structural conflict.
   const spillModel=active.univer.__getInjector().get(FormulaDataModel).getArrayFormulaRange()[active.unitId]??{};
   if(Object.entries(changes).some(([id,rows])=>Object.entries(rows).some(([r,cols])=>Object.keys(cols).some(c=>Object.values(spillModel[id]??{}).some(anchors=>Object.values(anchors).some(rect=>Number(r)>=rect.startRow&&Number(r)<=rect.endRow&&Number(c)>=rect.startColumn&&Number(c)<=rect.endColumn))))))releaseWorkbook();
   else{
    const commands=active.univer.__getInjector().get(ICommandService);
    for(const [id,cellValue] of Object.entries(changes)){
     if(!commands.syncExecuteCommand(SetRangeValuesMutation.id,{unitId:active.unitId,subUnitId:id,cellValue}))throw Error('無法更新公式工作簿');
    }
    active.source=snapshot;
   }
  }
  if(!active){
   const unitId='character_'+crypto.randomUUID();
   const univer=new Univer({locale:LocaleType.EN_US,locales:{[LocaleType.EN_US]:mergeLocales(EngineLocale,SheetLocale,FormulaLocale,NumfmtLocale)}});
   try{
    univer.registerPlugin(UniverRenderEnginePlugin);
    univer.registerPlugin(UniverFormulaEnginePlugin);
    univer.registerPlugin(UniverDocsPlugin);
    univer.registerPlugin(UniverSheetsPlugin);
    univer.registerPlugin(UniverSheetsFormulaPlugin,{initialFormulaComputing:CalculationMode.NO_CALCULATION});
    univer.registerPlugin(UniverSheetsNumfmtPlugin);
    const api=FUniver.newAPI(univer),workbook=api.createWorkbook({id:unitId,name:'Character',sheetOrder:order,sheets});
    // Univer 1.7 starts FormulaCalculationTriggerController immediately only in
    // Node. Browser headless never mounts a renderer, so explicitly finish its lifecycle.
    const lifecycle=univer.__getInjector().get(LifecycleService);
    if(lifecycle.stage<LifecycleStages.Rendered)lifecycle.stage=LifecycleStages.Rendered;
    const calculator=api.getFormula();
    active={univer,workbook,calculator,unitId,topology,source:snapshot};
    calculator.executeCalculation();
   }catch(error){univer.dispose();active=null;throw error;}
  }
  const {univer,workbook,calculator,unitId}=active;
  await calculator.onCalculationResultApplied(15000);
  // The public range API exposes effective values; the pinned engine model supplies spill ownership.
  const model=univer.__getInjector().get(FormulaDataModel),ranges=model.getArrayFormulaRange()[unitId]??{};
  for(const table of tables){
   const sheet=workbook.getSheetBySheetId(table.id),g=table.grid,range=sheet.getRange('A1:'+columnName(g.columns.length-1)+g.rows.length),values=range.getValues(),errors=new Map(range.getFormulaError().map(e=>[e.row+':'+e.column,e.errorType]));
   const spills=new Map();
   for(const [r,cols] of Object.entries(ranges[table.id]??{}))for(const [c,rect] of Object.entries(cols)){
    const anchor=g.cells[r]?.[c];if(!anchor||errors.has(r+':'+c))continue;
    if(rect.endRow>=g.rows.length||rect.endColumn>=g.columns.length){out.set(anchor.id,{error:'#SPILL! 超出表格範圍'});continue;}
    const array=values.slice(rect.startRow,rect.endRow+1).map(row=>row.slice(rect.startColumn,rect.endColumn+1));
    out.set(anchor.id,{value:array[0]?.[0]??'',array});
    for(let rr=rect.startRow;rr<=rect.endRow;rr++)for(let cc=rect.startColumn;cc<=rect.endColumn;cc++)if(rr!==Number(r)||cc!==Number(c))spills.set(g.cells[rr][cc].id,anchor.id);
   }
   g.cells.forEach((row,r)=>row.forEach((cell,c)=>{
    if(out.has(cell.id))return;
    const error=errors.get(r+':'+c);
    if(cell.type==='formula'||spills.has(cell.id))out.set(cell.id,error?{error:String(error)}:cell.type==='formula'&&values[r]?.[c]==null?{error:'#ERROR! 未取得公式結果'}:{value:values[r]?.[c]??'',...(spills.has(cell.id)?{spillFrom:spills.get(cell.id)}:{})});
   }));
  }
  return out;
 }catch(error){releaseWorkbook();throw error;}
 finally{if(active){idleTimer=setTimeout(releaseWorkbook,120000);idleTimer.unref?.();}}
}
