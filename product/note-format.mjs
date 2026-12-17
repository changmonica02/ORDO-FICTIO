export const NOTE_ROLES=['title','body','note'];
export const noteStyle=(style={})=>({role:NOTE_ROLES.includes(style.role)?style.role:'body',bold:style.bold===true,color:/^#[0-9a-f]{6}$/i.test(style.color??'')?style.color:''});
export const noteText=(text='',style={})=>[{text:String(text),...noteStyle(style)}];
export const emptyCell=(r,c)=>({r,c,rs:1,cs:1,runs:noteText()});
export function createNoteTable(rows=3,cols=3){return {rows,cols,widths:Array(cols).fill(120),heights:Array(rows).fill(36),cells:Array.from({length:rows*cols},(_,i)=>emptyCell(Math.floor(i/cols),i%cols))};}
export function validateNoteTable(t){
 if(!Number.isInteger(t?.rows)||!Number.isInteger(t?.cols)||t.rows<1||t.cols<1||t.rows>100||t.cols>50)throw Error('表格尺寸不合法');
 const used=new Set();for(const c of t.cells??[]){if(![c.r,c.c,c.rs,c.cs].every(Number.isInteger)||c.r<0||c.c<0||c.rs<1||c.cs<1||c.r+c.rs>t.rows||c.c+c.cs>t.cols)throw Error('儲存格範圍不合法');for(let r=c.r;r<c.r+c.rs;r++)for(let k=c.c;k<c.c+c.cs;k++){const key=r+':'+k;if(used.has(key))throw Error('儲存格重疊');used.add(key);}}
 if(used.size!==t.rows*t.cols)throw Error('表格有缺漏');return t;
}
export function changeNoteTable(source,action){
 const t=structuredClone(source);validateNoteTable(t);const {type}=action;
 if(type==='merge'){
  const {r,c,rs,cs}=action;if(rs*cs<2)return t;
  const overlap=t.cells.filter(x=>x.r<r+rs&&x.r+x.rs>r&&x.c<c+cs&&x.c+x.cs>c);
  if(overlap.some(x=>x.r<r||x.c<c||x.r+x.rs>r+rs||x.c+x.cs>c+cs))throw Error('選取範圍須包含完整合併儲存格');
  const runs=overlap.sort((a,b)=>a.r-b.r||a.c-b.c).flatMap((x,i)=>[...(i?[{text:'\n',role:'body'}]:[]),...x.runs]);
  t.cells=t.cells.filter(x=>!overlap.includes(x));t.cells.push({...emptyCell(r,c),rs,cs,runs});
 }else if(type==='split'){
  const x=t.cells.find(x=>x.r===action.r&&x.c===action.c);if(!x)return t;
  t.cells=t.cells.filter(c=>c!==x);for(let r=x.r;r<x.r+x.rs;r++)for(let c=x.c;c<x.c+x.cs;c++)t.cells.push(r===x.r&&c===x.c?{...x,rs:1,cs:1}:emptyCell(r,c));
 }else if(type==='insert'||type==='delete'){
  const row=action.axis==='row',axis=row?'r':'c',span=row?'rs':'cs',count=row?'rows':'cols',sizes=row?'heights':'widths',at=action.index;
  if(type==='insert'){
   if(at<0||at>t[count]||t[count]>=(row?100:50))return t;
   for(const x of t.cells){if(x[axis]>=at)x[axis]++;else if(x[axis]+x[span]>at)x[span]++;}
   t[count]++;t[sizes].splice(at,0,row?36:120);
  }else{
   if(t[count]<=1||at<0||at>=t[count])return t;
   t.cells=t.cells.filter(x=>{if(x[axis]>at)x[axis]--;else if(x[axis]+x[span]>at){if(x[span]===1)return false;x[span]--;}return true;});
   t[count]--;t[sizes].splice(at,1);
  }
  for(let r=0;r<t.rows;r++)for(let c=0;c<t.cols;c++)if(!t.cells.some(x=>r>=x.r&&r<x.r+x.rs&&c>=x.c&&c<x.c+x.cs))t.cells.push(emptyCell(r,c));
 }else if(type==='cell'){
  const x=t.cells.find(x=>x.r===action.r&&x.c===action.c);if(x)Object.assign(x,action.patch);
 }else if(type==='size'){
  const arr=action.axis==='row'?t.heights:t.widths;arr[action.index]=Math.max(20,Math.min(1000,Number(action.value)||36));
 }
 return validateNoteTable(t);
}
export function legacyNoteTable(component,values){
 const columns=component.tableColumns??[],rows=component.statistics??[],t=createNoteTable(Math.max(1,rows.length+1),Math.max(1,columns.length));
 for(const c of t.cells)c.runs=noteText(c.r===0?columns[c.c]?.label??'':String(values[rows[c.r-1]?.cells?.[columns[c.c]?.id]]??''),{bold:c.r===0});
 return t;
}
