import {tablesIn,cellAt,tableSizeMode} from './character-table.mjs';
export const tableValue=(cell,results)=>results.get(cell?.id)?.error??results.get(cell?.id)?.value??cell?.value??'';
export function matchesRule(value,rule){
 const a=String(value??''),b=String(rule.value??'');
 const compare=a!==''&&b!==''&&Number.isFinite(Number(a))&&Number.isFinite(Number(b))?Number(a)-Number(b):a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'});
 switch(rule.operator){case '!=':return compare!==0;case '>':return compare>0;case '>=':return compare>=0;case '<':return compare<0;case '<=':return compare<=0;case 'contains':return a.toLocaleLowerCase().includes(b.toLocaleLowerCase());case 'empty':return !a;case 'not_empty':return !!a;default:return compare===0;}
}
export function tableProjection(component,data,results=new Map()){
 const g=component.grid;if(!g.sourceId)return {grid:g,source:component};const source=tablesIn(data).find(t=>t.id===g.sourceId&&!t.grid.sourceId);if(!source)return {grid:g,source:null};
 const grid=source.grid,head=Math.max(0,Math.min(grid.rows.length,g.headerRows??1)),query=String(g.filter??'').toLocaleLowerCase(),columns=new Map(grid.columns.map((col,i)=>[col.id,i]));
 const pending=results.state==='pending'&&!results.hasPrevious;
 const rules=g.filters??[],sorts=g.sorts??[];
 const rows=grid.cells.map((row,index)=>({row,index}));const body=rows.slice(head).filter(({row})=>(!query||row.some(c=>String(tableValue(c,results)).toLocaleLowerCase().includes(query)))&&(rules.length===0||(g.filterMode==='any'?rules.some(r=>columns.has(r.columnId)&&matchesRule(tableValue(row[columns.get(r.columnId)],results),r)):rules.every(r=>columns.has(r.columnId)&&matchesRule(tableValue(row[columns.get(r.columnId)],results),r)))));
 body.sort((a,b)=>{for(const rule of sorts){const col=columns.get(rule.columnId);if(col==null)continue;const v=String(tableValue(a.row[col],results)).localeCompare(String(tableValue(b.row[col],results)),undefined,{numeric:true,sensitivity:'base'});if(v)return rule.direction==='desc'?-v:v;}return a.index-b.index;});
 const visible=[...rows.slice(0,head),...body];
 const order=[...new Set([...(g.columnOrder??[]),...grid.columns.map(c=>c.id)])].filter(id=>columns.has(id)&&(g.visibleColumnIds==null||g.visibleColumnIds.includes(id)));
 // Keep at least one column available if the source was structurally changed.
 if(!order.length)order.push(grid.columns[0].id);
 const projected={...grid,sizeMode:tableSizeMode(g),fitWidth:false,compact:g.compact??grid.compact,headerRows:head,rows:visible.map(({index})=>grid.rows[index]),columns:order.map(id=>({...grid.columns[columns.get(id)],width:g.columnWidths?.[id]??grid.columns[columns.get(id)].width})),cells:visible.map(({row})=>order.map(id=>{const cell=row[columns.get(id)];return {...cell,editable:g.editable!==false&&cell.editable!==false,style:{...cell.style,...g.styleOverrides?.[id],...g.styleOverrides?.[cell.id]}};})),merges:[]};
 projected.merges=grid.merges.filter(m=>{const p=m.ids.map(id=>cellAt(projected,id));if(!p.every(Boolean))return false;const rs=p.map(x=>x.r),cs=p.map(x=>x.c);return p[0].r===Math.min(...rs)&&p[0].c===Math.min(...cs)&&(Math.max(...rs)-Math.min(...rs)+1)*(Math.max(...cs)-Math.min(...cs)+1)===p.length;});
 return {source,grid:projected,pending};
}
