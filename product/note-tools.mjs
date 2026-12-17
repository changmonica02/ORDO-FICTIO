import {noteMathTokens} from './note-math.mjs';
export const NOTE_TOOL_GROUPS=[
 ['mark','標記層',[['arrow','箭頭'],['line','連線'],['rect','框線'],['ellipse','圈選'],['brace','括號'],['curve','曲線'],['wave','波浪底線'],['text','註記']]],
 ['text','文字層',[['note_text','內容'],['note_table','表格'],['divider','分隔線'],['group','分組容器'],['columns','多欄容器'],['links','連結'],['tags','標籤'],['key_value','多欄位']]],
 ['graphic','圖形層',[['image','圖片'],['note_graph','函數圖'],['note_geometry','幾何圖']]]
];
export const isRetiredNoteComponent=type=>['gallery','palette','quadrant','music'].includes(type);
export function noteToolLayer(tool){return NOTE_TOOL_GROUPS.find(([, ,tools])=>tools.some(([id])=>id===tool))?.[0]??'text';}
export function noteFormatRange(runs,start,end,patch){if(start<end){const source=runs.map(r=>String(r.text??'')).join('');for(const token of noteMathTokens(source)){if(token.type==='math'&&start<token.end&&end>token.start){start=Math.min(start,token.start);end=Math.max(end,token.end);}}}let offset=0;return runs.flatMap(run=>{const text=String(run.text??''),a=Math.max(0,start-offset),b=Math.min(text.length,end-offset);offset+=text.length;if(a>=b)return [run];return [...(a>0?[{...run,text:text.slice(0,a)}]:[]),{...run,...patch,text:text.slice(a,b)},...(b<text.length?[{...run,text:text.slice(b)}]:[])];});}
