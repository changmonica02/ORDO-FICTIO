import {newCharacterComponent} from './character-blocks.mjs';
import {createNoteTable} from './note-format.mjs';
import {defaultGraph} from './note-diagrams.mjs';
export function buildNoteExample(itemId){
 const layouts={},pageAnnotations={};const id=()=>crypto.randomUUID();
 const add=(list,type,props,x,y,w)=>{const c={...newCharacterComponent(type),...props};list.push(c);layouts[c.id]={x,y,w,fixed:true};return c;};
 const text=(list,s,x,y,w,role='body',color='',bold=false)=>add(list,'note_text',{runs:[{text:s,role,color,bold}],showTitle:false,appearance:{border:false,padding:false}},x,y,w);
 const math=(list,tex,x,y,w)=>add(list,'note_math',{tex,mathAlign:'left',showTitle:false,appearance:{border:false,padding:false}},x,y,w);
 const blue='#247bb5',red='#b83b35',pages=[];
 const first=[];text(first,'直線與圓',0,0,36,'title','',true);
 text(first,'① 點斜式\n已知線上一點與斜率',0,3,17);math(first,'y-y_0=m(x-x_0)',0,7,17);
 text(first,'② 斜截式\n已知 y 截距與斜率',18,3,18);math(first,'y=mx+b',18,7,18);
 text(first,'③ 截距式',0,11,17);math(first,'\\frac{x}{a}+\\frac{y}{b}=1',0,14,17);
 text(first,'④ 一般式',18,11,18);math(first,'ax+by+c=0',18,14,18);
 text(first,'圓與向量',0,19,36,'title','',true);math(first,'(x-h)^2+(y-k)^2=r^2',0,23,18);
 add(first,'note_geometry',{geometry:{shapes:[{type:'ellipse',points:[[15,15],[85,85]],color:'#333333'},{type:'line',points:[[50,50],[75,25]],color:red},{type:'point',points:[[50,50]],color:blue},{type:'text',points:[[55,43]],text:'r',color:red}]}},20,23,15);
 text(first,'內積為純量，外積為向量。',0,31,18,'note',red);math(first,'\\vec a\\cdot\\vec b=|a||b|\\cos\\theta',0,35,18);
 pageAnnotations.base=[{type:'line',points:[[0,18],[36,18]],color:'#555555'},{type:'rect',points:[[0,30],[18,34]],color:red}];
 const second=[],s=id();text(second,'指數與對數',0,0,36,'title','',true);math(second,'\\log_a xy=\\log_a x+\\log_a y',0,4,36);
 add(second,'note_graph',{title:'對數與指數',showTitle:true,graph:{...defaultGraph(),xmin:-4,xmax:6,ymin:-4,ymax:6,curves:[{expression:'logb(x,2)',label:'y = log₂ x',color:blue},{expression:'2^x',label:'y = 2ˣ',color:red},{expression:'x',label:'y = x',color:'#666666',dashed:true}]}},0,9,36);
 text(second,'兩函數關於 y = x 對稱。',0,34,36,'note',red);pages.push({id:s,title:'函數圖形',sections:[{id:id(),type:'group',pageRoot:true,title:'',contents:second}]});
 const third=[],g=id();text(third,'面積與矩陣',0,0,36,'title','',true);math(third,'S=\\frac12 bc\\sin A',0,4,18);add(third,'note_geometry',{geometry:{shapes:[{type:'polygon',points:[[10,80],[45,15],[90,80]],color:'#333333'},{type:'line',points:[[45,15],[45,80]],color:red,dashed:true},{type:'text',points:[[50,50]],text:'h',color:red}]}},20,4,15);
 math(third,'\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}\\begin{bmatrix}5&6\\\\7&8\\end{bmatrix}=\\begin{bmatrix}19&22\\\\43&50\\end{bmatrix}',0,25,36);
 const table=createNoteTable(3,2);['矩陣','說明','單位矩陣','對角線為 1','零矩陣','元素皆為 0'].forEach((v,i)=>table.cells[i].runs=[{text:v,role:'body',bold:i<2,color:i<2?blue:''}]);add(third,'note_table',{noteTable:table},0,32,36);pages.push({id:g,title:'幾何與矩陣',sections:[{id:id(),type:'group',pageRoot:true,title:'',contents:third}]});
 return {blocks_version:3,pagesVersion:1,basic:{name:'數學筆記｜元件展示'},basePageTitle:'直線與圓',wardrobePage:false,basicBlock:{id:'basic:'+itemId,enabled:false},sections:[{id:'page-root:'+itemId,type:'group',pageRoot:true,title:'',contents:first}],tabs:pages,componentLayouts:layouts,pageAnnotations,fieldDefinitions:{},fieldValues:{},tableCollections:{},noteIndependent:true};
}
