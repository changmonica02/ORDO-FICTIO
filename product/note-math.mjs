// Delimiters pair only within one source line, independently of visual wrapping.
export function noteMathTokens(source){
 const text=String(source??''),tokens=[];let last=0;
 const regex=/\$\$([^\r\n]*?)\$\$/g;
 for(const match of text.matchAll(regex)){
  if(match.index>last)tokens.push({type:'text',start:last,end:match.index,text:text.slice(last,match.index)});
  const end=match.index+match[0].length;
  tokens.push({type:match[1].trim()?'math':'text',start:match.index,end,text:match[1].trim()?match[1]:match[0]});
  last=end;
 }
 if(last<text.length)tokens.push({type:'text',start:last,end:text.length,text:text.slice(last)});
 return tokens;
}
export function legacyNoteMathSource(text){return String(text??'').replace(/\\\(([^\r\n]*?)\\\)/g,(_,tex)=>'$$'+tex+'$$');}
export function migrateNoteMathComponent(component,legacy=false){
 if(component.type==='note_math'){const {tex,mathStyle,mathAlign,...rest}=component;return {...rest,type:'note_text',runs:[{role:'body',bold:false,color:'',...mathStyle,text:'$$'+String(tex??'')+'$$'}],textAlign:mathAlign??'center'};}
 if(!legacy)return component;
 const convert=runs=>runs?.map(run=>({...run,text:legacyNoteMathSource(run.text)}));
 if(component.type==='note_text')return {...component,runs:convert(component.runs)};
 if(component.type==='note_table'&&component.noteTable)return {...component,noteTable:{...component.noteTable,cells:component.noteTable.cells.map(cell=>({...cell,runs:convert(cell.runs)}))}};
 return component;
}
