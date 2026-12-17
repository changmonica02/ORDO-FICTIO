import {legacyNoteMathSource} from './note-math.mjs';
import {newCharacterComponent} from './character-blocks.mjs';
import {defaultGraph} from './note-diagrams.mjs';
export function buildNoteExample(itemId){
 const layouts={},pageAnnotations={},pageAppearance={},tabs=[];
 const id=()=>crypto.randomUUID();
 const blue='#1675b9',red='#b32926',green='#448039',ink='#202020';
 const paper={theme:'custom',customColors:{background:'#f6f5e7',title:ink,text:ink,line:'#d0d0c8'}};
 pageAppearance.base=structuredClone(paper);
 const add=(list,type,props,x,y,w)=>{const c={...newCharacterComponent(type),...props,showTitle:false,appearance:{border:false,padding:false,showBackground:false}};list.push(c);layouts[c.id]={x,y,w,fixed:true};return c;};
 const r=(text,color='',role='body',bold=false)=>({text:legacyNoteMathSource(text),color,role,bold});
 const text=(list,content,x,y,w,role='body',color='')=>add(list,'note_text',{runs:typeof content==='string'?[r(content,color,role,false)]:content},x,y,w);
 const title=(l,s,x,y,w)=>{const c=text(l,s,x,y,w,'title');c.noteAutoWidth=true;return c;};
 const formulaRun=(tex,color=blue,role='body')=>r('\u0024\u0024'+tex+'\u0024\u0024',color,role);
 const math=(list,tex,x,y,w,color=blue,role='body')=>text(list,[formulaRun(tex,color,role)],x,y,w);
 const block=(l,x,y,w,rows)=>text(l,rows.flatMap((row,i)=>[...(i?[r('\n')]:[]),...row]),x,y,w);
 const note=(l,s,x,y,w,color=red)=>text(l,s,x,y,w,'note',color);
 const shape=(type,points,color=ink,extra={})=>({type,points,color,...extra});
 const rule=(x,y,end)=>shape('line',[[x,y],[end,y]],ink,{width:1});
 const geometry=(l,shapes,x,y,w)=>add(l,'note_geometry',{geometry:{shapes}},x,y,w);
 const graph=(l,curves,x,y,w,bounds={})=>add(l,'note_graph',{graph:{...defaultGraph(),grid:false,compact:true,arrows:true,ticks:true,tickLabels:false,labelMode:'end',xmin:-4,xmax:5,ymin:-4,ymax:5,...bounds,curves}},x,y,w);
 const curve=(expression,label,color=blue,dashed=false)=>({expression,label,color,dashed});
 const page=(title,contents,marks=[])=>{
  const pageId=id();
  tabs.push({id:pageId,title,sections:[{id:id(),type:'group',pageRoot:true,title:'',showTitle:false,contents}]});
  pageAppearance[pageId]=structuredClone(paper);
  pageAnnotations[pageId]=marks;
 };
 // Source-relative positions: 72 logical columns; no fixed paper height.
 // Page 1: compact pyramid and subdivision, all native editable shapes.
 const pyramid=[];
 text(pyramid,[r('角錐 ＝ ',ink,'title'),formulaRun('\\frac13',ink),r(' 底面積 × 高',ink)],5,4,20);
 // Editable tracing of the reference: one outer triangle, the small apex section,
 // and the three subdivided tetrahedral faces. All coordinates are local SVG units.
 geometry(pyramid,[
  shape('polygon',[[52,3],[3,97],[97,97]],ink,{width:1.8}),
  shape('line',[[52,3],[54,56]],ink,{width:1.3}),
  shape('line',[[36,31],[67,31]],ink,{width:1.3}),
  shape('polyline',[[3,97],[51,70],[97,97]],ink,{width:1.3}),
  shape('polyline',[[51,70],[54,56],[61,70],[51,70]],ink,{width:1.2}),
  shape('line',[[51,70],[45,70]],ink,{width:1.2}),
  shape('line',[[45,70],[54,56]],ink,{width:1.2}),
  shape('polyline',[[21,64],[29,78],[29,97]],ink,{width:1.3}),
  shape('polyline',[[76,64],[72,82],[68,97]],ink,{width:1.3}),
  shape('line',[[29,78],[45,70]],ink,{width:1.2}),
  shape('line',[[61,70],[72,82]],ink,{width:1.2})
 ],6,8,6);
 math(pyramid,'\\frac18',13,8,4,ink,'body');
 pageAnnotations.base=[shape('arrow',[[11.8,9.25],[13.15,9.25]],ink,{width:1.3})];
 // Page 2: chapter positions follow the original paper rather than uniform compression.
 const algebra=[];
 title(algebra,'乘法公式：',3,3,20);
 block(algebra,4,6,40,[[formulaRun('(a\\pm b)^3=a^3\\pm3a^2b+3ab^2\\pm b^3',ink)],[formulaRun('a^3\\pm b^3=(a\\pm b)(a^2\\mp ab+b^2)',ink)]]);
 title(algebra,'算幾不等式',3,13,20);
 math(algebra,'\\frac{x+y}{2}\\ge\\sqrt{xy}\\qquad(x,y\\ge0)',4,17,24);
 title(algebra,'柯西不等式',3,22,20);
 block(algebra,4,26,50,[[formulaRun('(x^2+y^2+z^2)(a^2+b^2+c^2)\\ge(ax+by+cz)^2')],[r('等號成立時，兩向量線性相依。',red,'note')]]);
 title(algebra,'二次函數：',3,34,20);title(algebra,'三次函數：',25,34,24);
 block(algebra,4,38,21,[[r('一般式：',blue),formulaRun('y=ax^2+bx+c')],[r('標準式：',blue),formulaRun('y=a(x-h)^2+k')],[r('頂點 ',ink),formulaRun('(h,k),\\ h=-\\frac b{2a}',red,'note')]]);
 block(algebra,26,38,37,[[r('一般式：',blue),formulaRun('y=ax^3+bx^2+cx+d')],[r('標準式：',blue),formulaRun('y=a(x-h)^3+p(x-h)+k')],[r('對稱中心：',ink),formulaRun('(h,k),\\ h=-\\frac b{3a}',red)]]);
 page('多項式與不等式',algebra);
 // Page 3: line, circle, vectors, and spatial geometry.
 const lines=[];
 title(lines,'直線',2,2,8);
 block(lines,3,7,27,[[r('① 點斜式',ink,'title')],[r('・已知線上一點 ',ink),formulaRun('(x_0,y_0)'),r(' 與斜率 ',ink),formulaRun('m')],[r('　'),formulaRun('y-y_0=m(x-x_0)')]]);
 block(lines,30,7,38,[[r('② 標準式（斜截式）',ink,'title')],[r('・已知 ',ink),formulaRun('y'),r(' 截距 ',ink),formulaRun('b'),r(' 與斜率 ',ink),formulaRun('m')],[r('　'),formulaRun('y=mx+b')]]);
 block(lines,3,17,23,[[r('③ 截距式',ink,'title')],[r('・已知 x 截距 a、y 截距 b',ink,'note')],[formulaRun('\\frac xa+\\frac yb=1\\quad(a,b\\ne0)')]]);
 block(lines,26,17,44,[[r('④ 一般式',ink,'title')],[formulaRun('L_1:ax+by+c=0'),formulaRun('\\quad\\perp\\quad',red),formulaRun('L_2:bx-ay+t=0')],[formulaRun('m_1=-\\frac ab\\qquad\\qquad m_2=\\frac ba',red)]]);
 title(lines,'圓',3,29,5);
 block(lines,3,33,17,[[r('圓心 (h,k)，半徑 r',ink)],[formulaRun('(x-h)^2+(y-k)^2=r^2')]]);
 title(lines,'點與圓的關係',20,30,30);
 math(lines,'(x_0-h)^2+(y_0-k)^2\\ \\begin{matrix}>\\\\=\\\\<\\end{matrix}\\ r^2\\quad\\textcolor{black}{\\text{則在}}\\quad\\textcolor{black}{\\begin{matrix}\\text{圓外}\\\\\\text{圓上}\\\\\\text{圓內}\\end{matrix}}',21,34,49,blue,'note');
 title(lines,'內積',3,45,10);note(lines,'一個向量在另一個向量方向上的投影',3,49,31,blue);
 math(lines,'\\vec a\\cdot\\vec b',3,53,6,red);
 math(lines,'\\vec a=(a_1,a_2)',9,53,12);
 math(lines,'\\vec b=(b_1,b_2)',21,53,13);
 math(lines,'\\begin{aligned}&=|a||b|\\cos\\theta\\\\&=a_1b_1+a_2b_2\\end{aligned}',3,57,31,ink);
 note(lines,'純量',29,50,6,red);
 title(lines,'外積',36,45,8);note(lines,'垂直於兩向量所在平面\\n大小為平行四邊形面積',45,45,26,blue);
 text(lines,[formulaRun('\\vec a\\times\\vec b',red),r('　'),formulaRun('\\vec a=(a_1,a_2,a_3),\\ \\vec b=(b_1,b_2,b_3)',blue,'note')],36,53,35);
 math(lines,'|\\vec a\\times\\vec b|=|a||b|\\sin\\theta',36,57,34,ink);
 const cross=math(lines,'\\left|\\begin{matrix}a_2&a_3&a_1&a_2\\\\b_2&b_3&b_1&b_2\\end{matrix}\\right|',39,60,17,blue);cross.noteAutoWidth=true;
 math(lines,'(a_2b_3-a_3b_2,\\ a_3b_1-a_1b_3,\\ a_1b_2-a_2b_1)',36,64,35,ink,'note');
 title(lines,'空間中的',2,69,10);
 text(lines,[r('直線：',ink),r('過點 ',blue,'note'),formulaRun('A(x_0,y_0,z_0)',blue,'note'),r('，方向向量 ',blue,'note'),formulaRun('(l,m,n)',blue,'note')],14,69,28);
 text(lines,[r('① 比例式　',ink),formulaRun('\\frac{x-x_0}{l}=\\frac{y-y_0}{m}=\\frac{z-z_0}{n}')],13,73,29);
 text(lines,[r('② 參數式　',ink),formulaRun('\\begin{cases}x=x_0+lt\\\\y=y_0+mt\\\\z=z_0+nt\\end{cases}',ink)],13,79,29);
 text(lines,[r('③ 兩面式　',ink),formulaRun('\\begin{aligned}E_1:a_1x+b_1y+c_1z&=d_1\\\\E_2:a_2x+b_2y+c_2z&=d_2\\end{aligned}')],13,86,29);
 note(lines,'方向向量為兩平面法向量的外積',17,92,25);
 text(lines,[r('平面：',ink,'title'),r('法向量垂直於此平面',red)],44,69,27);
 text(lines,[r('① 一般式　',ink),formulaRun('ax+by+cz=d')],44,74,27);
 text(lines,[r('② 截距式　',ink),formulaRun('\\frac xa+\\frac yb+\\frac zc=1')],44,80,27);
 page('直線、圓與向量',lines,[
  shape('rect',[[1.25,1.5],[7.5,5.5]]),shape('rect',[[2.25,28.5],[6,32.75]]),
  shape('rect',[[1.25,68.5],[11.5,72.75]]),
  rule(0,27.5,72),rule(1,43,71),rule(1,67.5,71),
  shape('line',[[43,69],[43,91]],ink,{lineStyle:'dash',width:1}),
  shape('curve',[[17,53],[21.5,50.5],[26.5,53]],red,{endArrow:true,width:1.3}),
  shape('curve',[[18,55.25],[22.5,58],[29,55.25]],red,{endArrow:true,width:1.3}),
  shape('wave',[[29,51.75],[31.5,51.75]],red,{width:1}),
  shape('line',[[40.5,61.5],[43,63.5]],red,{width:1.3}),
  shape('line',[[43,61.5],[40.5,63.5]],red,{width:1.3}),
  shape('wave',[[17,94.25],[35.25,94.25]],red,{width:1.2})
 ]);
 // Page 4: compact left-hand geometry and right-hand matrix operations.
 const dense=[];
 title(dense,'距離公式 d',2,2,22);
 text(dense,[r('1. 點 → 線　',ink,'note'),formulaRun('\\frac{|ax_0+by_0+c|}{\\sqrt{a^2+b^2}}',ink,'note')],2,5,33);
 text(dense,[r('2. 點 → 面　',ink,'note'),formulaRun('\\frac{|ax_0+by_0+cz_0+d_0|}{\\sqrt{a^2+b^2+c^2}}',ink,'note')],2,8,33);
 text(dense,[r('3. 點 → 點　',ink),formulaRun('\\sqrt{(x-a)^2+(y-b)^2+(z-c)^2}',ink,'note')],2,12,33);
 block(dense,2,15,33,[[r('4. 平行平面：取一點，用方法 2',ink,'note')],[r('5. 平行直線：取一點，用方法 1',ink,'note')]]);
 title(dense,'△ 面積公式',2,21,15);
 text(dense,[r('R：外接圓半徑　r：內切圓半徑　',blue,'note'),
  formulaRun('s=\\frac{a+b+c}{2}',blue,'note')],2,24,34);
 block(dense,3,27,20,[
  [r('1. 已知 SAS：',ink,'note'),formulaRun('\\frac12bc\\sin A',ink,'note')],
  [r('2. 外接圓：',ink,'note'),formulaRun('\\frac{abc}{4R}',ink,'note')],
  [r('3. 內切圓：',ink,'note'),formulaRun('rs',ink,'note')],
  [r('4. 已知三邊：',ink,'note'),formulaRun('\\sqrt{s(s-a)(s-b)(s-c)}',ink,'note')]
 ]);
 text(dense,[r('5. 四邊形對角線互垂直：',ink,'note'),formulaRun('\\frac12cd',ink,'note')],3,37,27);
 note(dense,'可求中線',24,38,9,red);
 geometry(dense,[shape('polygon',[[10,75],[43,15],[69,85]]),shape('line',[[43,15],[96,33]],blue,{dashed:true}),shape('line',[[69,85],[96,33]],ink,{dashed:true}),shape('line',[[10,75],[96,33]],red,{dashed:true}),shape('text',[[17,39]],ink,{text:'a',fontSize:9}),shape('text',[[33,91]],ink,{text:'b',fontSize:9}),shape('text',[[58,43]],ink,{text:'c',fontSize:9}),shape('text',[[31,61]],red,{text:'d',fontSize:9})],21,27,9);
 note(dense,'※ 平行四邊形：四邊平方和＝對角線平方和',3,41,34,blue);
 title(dense,'正弦 sin',3,45,16);math(dense,'\\frac a{\\sin A}=\\frac b{\\sin B}=\\frac c{\\sin C}=2R',3,48,17,ink);
 title(dense,'餘弦 cos',3,52,16);math(dense,'a^2=b^2+c^2-2bc\\cos A',3,55,17,ink);
 block(dense,21,45,14,[[r('弧度　',red,'title'),formulaRun('180^\\circ=\\pi',blue,'note')],[formulaRun('1\\text{ rad}\\approx57.3^\\circ',red,'note')],[r('弧度 × ',red,'note'),formulaRun('\\frac{180}{\\pi}',red,'note'),r('＝角度',red,'note')],[r('角度 × ',red,'note'),formulaRun('\\frac{\\pi}{180}',red,'note'),r('＝弧度',red,'note')]]);
 block(dense,3,59,33,[[r('和差角：',blue)],[formulaRun('\\sin(\\alpha\\pm\\beta)=\\sin\\alpha\\cos\\beta\\pm\\cos\\alpha\\sin\\beta',blue,'note')],[formulaRun('\\cos(\\alpha\\pm\\beta)=\\cos\\alpha\\cos\\beta\\mp\\sin\\alpha\\sin\\beta',blue,'note')],[formulaRun('\\tan(\\alpha\\pm\\beta)=\\frac{\\tan\\alpha\\pm\\tan\\beta}{1\\mp\\tan\\alpha\\tan\\beta}',blue,'note')]]);
 block(dense,3,70,33,[[r('倍角：',red),r('　由和差角公式得',blue,'note')],[formulaRun('\\sin2\\theta=2\\sin\\theta\\cos\\theta=\\frac{2\\tan\\theta}{1+\\tan^2\\theta}',red,'note')],[formulaRun('\\cos2\\theta=\\cos^2\\theta-\\sin^2\\theta',red,'note')],[formulaRun('=2\\cos^2\\theta-1=1-2\\sin^2\\theta',red,'note')],[formulaRun('\\tan2\\theta=\\frac{2\\tan\\theta}{1-\\tan^2\\theta}',red,'note')]]);
 block(dense,3,83,16,[
  [r('半角：',blue)],
  [formulaRun('\\sin\\frac\\theta2=\\pm\\sqrt{\\frac{1-\\cos\\theta}{2}}',blue,'note')],
  [formulaRun('\\cos\\frac\\theta2=\\pm\\sqrt{\\frac{1+\\cos\\theta}{2}}',blue,'note')]
 ]);
 math(dense,'\\tan\\frac\\theta2=\\frac{\\sin\\theta}{1+\\cos\\theta}=\\frac{1-\\cos\\theta}{\\sin\\theta}',3,93,32,blue,'note');
 block(dense,20,84,16,[[r('三倍角：',ink),r('一正一負',blue,'note')],[formulaRun('\\sin3\\theta=3\\sin\\theta-4\\sin^3\\theta',ink,'note')],[formulaRun('\\cos3\\theta=4\\cos^3\\theta-3\\cos\\theta',ink,'note')]]);
 title(dense,'矩陣',38,4,7);
 block(dense,38,7,10,[[r('① 2×3 矩陣',blue,'note')],[formulaRun('A=\\begin{bmatrix}1&2&3\\\\4&5&6\\end{bmatrix}',ink,'note')]]);
 block(dense,49,7,10,[[r('② 單位矩陣',blue,'note')],[r('主對角線為 1',blue,'note')],[formulaRun('I=\\begin{bmatrix}1&0\\\\0&1\\end{bmatrix}',ink,'note')]]);
 block(dense,60,7,10,[[r('③ 零矩陣',blue,'note')],[r('所有元素為 0',blue,'note')],[formulaRun('O=\\begin{bmatrix}0&0\\\\0&0\\end{bmatrix}',ink,'note')]]);
 block(dense,38,16,33,[[r('1. 矩陣加減：',ink),r('相同位置直接運算',blue)],[r('　→ 維度',blue,'note'),r('必須一致',red,'note')]]);
 text(dense,[r('2. 矩陣純量乘法：',ink),r('每個元素乘以該數字',blue,'note')],38,21,33);
 math(dense,'2\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}=\\begin{bmatrix}2&4\\\\6&8\\end{bmatrix},\\quad(kA)B=A(kB)',39,24,32,green,'note');
 block(dense,42,29,29,[[r('3. 矩陣乘法：',ink)],[r('　→ 內維度',blue,'note'),r('必須一致',red,'note')],[r('ex: ',green,'note'),formulaRun('AB',green,'note')]]);
 block(dense,38,36,34,[[formulaRun('\\begin{bmatrix}\\textcolor{red}{1}&\\textcolor{red}{2}\\\\3&4\\end{bmatrix}\\begin{bmatrix}\\textcolor{blue}{5}&6\\\\\\textcolor{blue}{7}&8\\end{bmatrix}=\\begin{bmatrix}\\textcolor{red}{1\\cdot5+2\\cdot7}&6+16\\\\15+28&18+32\\end{bmatrix}',green,'note')],[formulaRun('=\\begin{bmatrix}19&22\\\\43&50\\end{bmatrix}',green,'note')]]);
 block(dense,42,43,29,[[r('※ 結合律　',blue),formulaRun('(AB)C=A(BC)')],[r('　 分配律　',blue),formulaRun('A(B+C)=AB+AC')]]);
 block(dense,42,49,29,[[r('4. 反矩陣：',ink),r('相當於數字的倒數',red,'note')],[formulaRun('AA^{-1}=A^{-1}A=I',blue,'note')],[r('※ 公式　',ink,'note'),formulaRun('\\det A\\ne0',red,'note')]]);
 block(dense,44,56,21,[[formulaRun('A=\\begin{bmatrix}a&b\\\\c&d\\end{bmatrix}')],[formulaRun('A^{-1}=\\frac1{\\det A}\\begin{bmatrix}d&-b\\\\-c&a\\end{bmatrix}')]]);
 title(dense,'5. 轉移矩陣',42,67,28);math(dense,'\\begin{bmatrix}\\phantom{a}&\\phantom{b}\\\\\\phantom{c}&\\phantom{d}\\end{bmatrix}\\cdots\\begin{bmatrix}\\phantom{a}&\\phantom{b}\\\\\\phantom{c}&\\phantom{d}\\end{bmatrix}\\begin{bmatrix}x\\\\y\\end{bmatrix}',42,71,29);
 page('距離、三角函數與矩陣',dense,[
  shape('rect',[[37.5,3.5],[43.75,7.5]]),
  shape('brace',[[11.25,9.75],[11.25,5.5]],ink,{width:1}),
  shape('rect',[[23.5,37.75],[30.25,40.25]],red,{width:1}),
  shape('rect',[[20.5,44.25],[36,56.5]]),
  shape('rect',[[43.25,55.25],[65.75,65]],red),
  shape('rect',[[38.25,36.5],[42.75,38.25]],red,{width:1}),
  shape('rect',[[43.5,36.5],[45.5,39.75]],blue,{width:1}),
  shape('rect',[[19.5,83.75],[36.75,92.75]]),
  shape('wave',[[15,50.5],[17.25,50.5]],blue,{width:1}),
  shape('line',[[3,80.75],[16,80.75]],red,{lineStyle:'dot',width:1})
 ]);
 // Page 5: labels and formulas share baselines, as in the handwritten reference.
 const logs=[];
 const pair=(label,tex,y)=>text(logs,[r(label+' ',blue,'note'),formulaRun(tex,ink,'note')],1,y,18);
 note(logs,'合併',1,3,4,blue);
 block(logs,4,3,15,[[formulaRun('\\log_a x+\\log_a y=\\log_a xy',ink,'note')],[formulaRun('\\log_a x-\\log_a y=\\log_a\\frac xy',ink,'note')]]);
 pair('次方','\\log_{a^m} x^n=\\frac nm\\log_a x',11);
 pair('換底','\\log_b x=\\frac{\\log_a x}{\\log_a b}=\\frac1{\\log_x b}',15);
 pair('連鎖','\\log_b a\\log_c b=\\log_c a',19);
 pair('消底','a^{\\log_a x}=x',23);
 pair('底數對調','x^{\\log_a y}=y^{\\log_a x}',27);
 text(logs,[r('正整數位數 ',ink,'note'),formulaRun('\\lfloor\\log_{10}N\\rfloor+1',ink,'note')],1,31,17);
 note(logs,'例：2¹⁰⁰ 是幾位數？',1,34,18,blue);
 math(logs,'100\\log_{10}2\\approx30.10',2,37,17,blue,'note');
 note(logs,'位數：30+1＝31 位數',2,40,17,blue);
 text(logs,'圖形',19,2,15,'body',blue);
 graph(logs,[{...curve('logb(x,2)','log₂ x'),labelPoint:[5.8,2.54]},{...curve('logb(x,3)','log₃ x',red),labelPoint:[5.8,1.6]},{...curve('logb(x,5)','log₅ x',green),labelPoint:[5.8,1.1]},{...curve('logb(x,0.5)','log₀.₅ x',blue),labelPoint:[5.8,-2.54]},{...curve('logb(x,0.333333333333)','log₁⁄₃ x',red),labelPoint:[5.8,-1.6]},{...curve('logb(x,0.2)','log₁⁄₅ x',green),labelPoint:[5.8,-1.1]}],19,6,16,{xmin:-1,xmax:7,ymin:-3,ymax:3});
 text(logs,[r('指數與對數 ',red,'note'),r('關於 ',ink,'note'),formulaRun('y=x',red,'note'),r(' 對稱',ink,'note')],36,2,26);
 graph(logs,[{...curve('2^x','2ˣ'),labelPoint:[1.7,3.2]},{...curve('logb(x,2)','log₂ x'),labelPoint:[4,2]},{...curve('x','y=x',red,true),labelPoint:[3,3]}],36,6,20,{xmin:-2,xmax:5,ymin:-2,ymax:5,equalScale:true});
 text(logs,'變形',19,19,20,'body');
 math(logs,'y=\\log_2 x',19,22,13,blue,'note');
 math(logs,'y=|\\log_2 x|',33,22,13,ink,'note');
 math(logs,'y=\\log_2|x|',47,22,15,ink,'note');
 graph(logs,[curve('logb(x,2)','')],19,24,13,{xmin:-3,xmax:4,ymin:-3,ymax:3,labelMode:'none',ticks:false});
 graph(logs,[curve('abs(logb(x,2))','',ink)],33,24,13,{xmin:-3,xmax:4,ymin:-3,ymax:3,labelMode:'none',ticks:false});
 graph(logs,[curve('logb(abs(x),2)','',ink)],47,24,13,{xmin:-4,xmax:4,ymin:-3,ymax:3,labelMode:'none',ticks:false});
 text(logs,'1. 例題',36,42,34,'note');
 math(logs,'f(x)=\\frac{3^x+3^{-x}}{3^x-3^{-x}},\\quad f(a)=3,\\ f(b)=2',36,45,34,ink,'note');
 text(logs,'① 求 f(2a)',36,49,15,'note');
 text(logs,'② 求 f(a+b)',51,49,18,'note');
 block(logs,36,53,34,[[formulaRun('f(x)=\\frac{9^x+1}{9^x-1}',blue,'note'),r('　'),formulaRun('\\frac{9^a+1}{9^a-1}=3',blue,'note')],[formulaRun('9^a=2,\\quad9^b=3',blue,'note')],[formulaRun('f(2a)=\\frac53,\\quad f(a+b)=\\frac75',blue,'note')]]);
 page('指數與對數',logs,[
  shape('polyline',[[3.5,2.75],[3,2.75],[3,8.5],[3.5,8.5]],blue,{width:1.2}),
  rule(45,51,49),rule(62,51,66)
 ]);
 return {blocks_version:3,pagesVersion:1,noteGridColumns:72,noteMathSyntaxVersion:1,basic:{name:'數學筆記｜元件展示'},basePageTitle:'角錐',wardrobePage:false,basicBlock:{id:'basic:'+itemId,enabled:false},sections:[{id:'page-root:'+itemId,type:'group',pageRoot:true,title:'',showTitle:false,contents:pyramid}],tabs,componentLayouts:layouts,pageAnnotations,pageAppearance,fieldDefinitions:{},fieldValues:{},tableCollections:{},noteIndependent:true};
}
