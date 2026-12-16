import {legacyNoteMathSource} from './note-math.mjs';
import {newCharacterComponent} from './character-blocks.mjs';
import {defaultGraph} from './note-diagrams.mjs';
export function buildNoteExample(itemId){
 let layoutScale=.72;const layouts={},pageAnnotations={},tabs=[];const id=()=>crypto.randomUUID();
 const blue='#1675b9',red='#b32926',green='#448039',ink='#202020';
 const add=(list,type,props,x,y,w)=>{const c={...newCharacterComponent(type),...props,showTitle:false,appearance:{border:false,padding:false,showBackground:false}};list.push(c);layouts[c.id]={x,y:Math.round(y*layoutScale),w,fixed:true};return c;};
 const r=(text,color='',role='body',bold=false)=>({text:legacyNoteMathSource(text),color,role,bold});
 const text=(list,content,x,y,w,role='body',color='')=>add(list,'note_text',{runs:typeof content==='string'?[r(content,color,role,false)]:content},x,y,w);
 const math=(list,tex,x,y,w,color=blue,role='body')=>add(list,'note_text',{runs:[r('\u0024\u0024'+tex+'\u0024\u0024',color,role)],textAlign:'left'},x,y,w);
 const title=(l,s,x,y,w)=>{const c=text(l,s,x,y,w,'title');c.noteAutoWidth=true;return c;};
 const formulaRun=(tex,color=blue,role='body')=>r('\u0024\u0024'+tex+'\u0024\u0024',color,role);
 const block=(l,x,y,w,rows)=>text(l,rows.flatMap((row,i)=>[...(i?[r('\n')]:[]),...row]),x,y,w);
 const note=(l,s,x,y,w,color=red)=>text(l,s,x,y,w,'note',color);
 const shape=(type,points,color=ink,extra={})=>({type,points,color,...extra});
 const geometry=(l,shapes,x,y,w)=>add(l,'note_geometry',{geometry:{shapes}},x,y,w);
 const graph=(l,curves,x,y,w,bounds={})=>add(l,'note_graph',{graph:{...defaultGraph(),grid:false,compact:true,arrows:true,ticks:true,tickLabels:false,labelMode:'end',xmin:-4,xmax:5,ymin:-4,ymax:5,...bounds,curves}},x,y,w);
 const curve=(expression,label,color=blue,dashed=false)=>({expression,label,color,dashed});
 const page=(title,contents,marks=[])=>{const pageId=id();tabs.push({id:pageId,title,sections:[{id:id(),type:'group',pageRoot:true,title:'',showTitle:false,contents}]});pageAnnotations[pageId]=marks.map(mark=>({...mark,points:mark.points.map(([x,y])=>[x,Math.round(y*layoutScale*4)/4])}));};
 // Source-relative positions: 72 logical columns; no fixed paper height.
 // Page 1: compact pyramid and subdivision, all native editable shapes.
 const pyramid=[];
 text(pyramid,[r('角錐 ＝ ',ink,'title'),formulaRun('\\frac13',ink),r(' 底面積 × 高',ink)],5,7,20);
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
 ],6,12,6);
 math(pyramid,'\\frac18',12,12.5,3,ink,'body');
 pageAnnotations.base=[shape('arrow',[[11.05,9.9],[11.8,9.9]],ink,{width:1.3})];
 // Page 2: chapter positions follow the original paper rather than uniform compression.
 const algebra=[];
 title(algebra,'乘法公式：',3,4,20);
 block(algebra,4,9,40,[[formulaRun('(a\\pm b)^3=a^3\\pm3a^2b+3ab^2\\pm b^3',ink)],[formulaRun('a^3\\pm b^3=(a\\pm b)(a^2\\mp ab+b^2)',ink)]]);
 title(algebra,'算幾不等式',3,20,20);
 math(algebra,'\\frac{x+y}{2}\\ge\\sqrt{xy}',4,26,20);
 title(algebra,'柯西不等式',3,34,20);
 block(algebra,4,40,50,[[formulaRun('(x^2+y^2+z^2)(a^2+b^2+c^2)\\ge(ax+by+cz)^2')],[r('等號成立：',ink),formulaRun('x:y:z=a:b:c',red)]]);
 title(algebra,'二次函數：',3,53,20);title(algebra,'三次函數：',25,53,24);
 block(algebra,4,58,21,[[r('一般式：',blue),formulaRun('y=ax^2+bx+c')],[r('標準式：',blue),formulaRun('y=a(x-h)^2+k')],[r('對稱軸：',ink),formulaRun('x=h=-\\frac b{2a}',red)]]);
 block(algebra,26,58,37,[[r('一般式：',blue),formulaRun('y=ax^3+bx^2+cx+d')],[r('標準式：',blue),formulaRun('y=a(x-h)^3+p(x-h)+k')],[r('對稱中心：',ink),formulaRun('(h,k),\\ h=-\\frac b{3a}',red)]]);
 page('多項式與不等式',algebra);
 // Page 3: line, circle, vectors, and spatial geometry.
 const lines=[];
 const lineTitle=title(lines,'直線',2,3,8);
 block(lines,3,12,27,[[r('① 點斜式',ink,'title')],[r('・已知線上一點 ',ink),formulaRun('(x_0,y_0)'),r(' 與斜率 ',ink),formulaRun('m')],[r('　'),formulaRun('y-y_0=m(x-x_0)')]]);
 block(lines,30,12,38,[[r('② 斜截式',ink,'title')],[r('・已知 ',ink),formulaRun('y'),r(' 截距 ',ink),formulaRun('b'),r(' 與斜率 ',ink),formulaRun('m')],[r('　'),formulaRun('y=mx+b')]]);
 block(lines,3,28,23,[[r('③ 截距式',ink,'title')],[r('・已知 x 截距 a、y 截距 b',ink,'note')],[formulaRun('\\frac xa+\\frac yb=1\\quad(a,b\\ne0)')]]);
 block(lines,26,28,44,[[r('④ 一般式',ink,'title')],[formulaRun('L_1:ax+by+c=0'),formulaRun('\\quad\\perp\\quad',red),formulaRun('L_2:bx-ay+t=0')],[formulaRun('m_1=-\\frac ab\\qquad\\qquad m_2=\\frac ba',red)]]);
 const lineSection=lines.map(c=>c.id);const circleTitle=title(lines,'圓',3,46,5);
 block(lines,3,53,17,[[r('圓心 (h,k)，半徑 r',ink)],[formulaRun('(x-h)^2+(y-k)^2=r^2')]]);
 title(lines,'點與圓的關係',20,48,30);
 math(lines,'(x_0-h)^2+(y_0-k)^2\\ \\begin{matrix}>\\\\=\\\\<\\end{matrix}\\ r^2\\quad\\textcolor{black}{\\text{則在}}\\quad\\textcolor{black}{\\begin{matrix}\\text{圓外}\\\\\\text{圓上}\\\\\\text{圓內}\\end{matrix}}',21,55,49,blue,'note');
 const circleSection=lines.filter(c=>!lineSection.includes(c.id)).map(c=>c.id);title(lines,'內積',3,71,10);note(lines,'一向量在另一向量方向上的投影關係',3,76,31,blue);
 text(lines,[formulaRun('\\vec a\\cdot\\vec b',red),r('　'),formulaRun('\\vec a=(a_1,a_2),\\ \\vec b=(b_1,b_2)')],3,83,31);
 math(lines,'\\begin{aligned}&=|a||b|\\cos\\theta\\\\&=a_1b_1+a_2b_2\\end{aligned}',3,90,31,ink);
 note(lines,'純量',29,80,6,red);
 title(lines,'外積',36,71,8);note(lines,'垂直於兩向量所在平面\\n大小為平行四邊形面積',45,71,26,blue);
 text(lines,[formulaRun('\\vec a\\times\\vec b',red),r('　'),formulaRun('\\vec a=(a_1,a_2,a_3),\\ \\vec b=(b_1,b_2,b_3)',blue,'note')],36,83,35);
 math(lines,'|\\vec a\\times\\vec b|=|a||b|\\sin\\theta',36,89,34,ink);
 const cross=math(lines,'\\left|\\begin{matrix}a_2&a_3&a_1&a_2\\\\b_2&b_3&b_1&b_2\\end{matrix}\\right|',39,94,17,blue);cross.noteAutoWidth=true;
 math(lines,'(a_2b_3-a_3b_2,\\ a_3b_1-a_1b_3,\\ a_1b_2-a_2b_1)',36,103,35,ink,'note');
 const vectorSection=lines.filter(c=>!lineSection.includes(c.id)&&!circleSection.includes(c.id)).map(c=>c.id);const spaceTitle=title(lines,'空間中的',2,112,10);
 text(lines,[r('直線：',ink,'title'),r('過點 ',blue),formulaRun('A(x_0,y_0,z_0)'),r(' 方向向量 ',blue),formulaRun('(l,m,n)')],14,112,28);
 text(lines,[r('① 比例式　',ink),formulaRun('\\frac{x-x_0}{l}=\\frac{y-y_0}{m}=\\frac{z-z_0}{n}')],13,119,29);
 text(lines,[r('② 參數式　',ink),formulaRun('\\begin{cases}x=x_0+lt\\\\y=y_0+mt\\\\z=z_0+nt\\end{cases}',ink)],13,129,29);
 text(lines,[r('③ 兩面式　',ink),formulaRun('\\begin{aligned}E_1:a_1x+b_1y+c_1z&=d_1\\\\E_2:a_2x+b_2y+c_2z&=d_2\\end{aligned}')],13,142,29);
 note(lines,'兩平面法向量的外積',21,152,21);
 text(lines,[r('平面：',ink,'title'),r('法向量垂直於此平面',red)],44,112,27);
 text(lines,[r('① 一般式　',ink),formulaRun('ax+by+cz=d')],44,120,27);
 text(lines,[r('② 截距式　',ink),formulaRun('\\frac xa+\\frac yb+\\frac zc=1')],44,130,27);
 page('直線、圓與向量',lines,[
  shape('rect',[[1.8,2],[8.6,9.4]],ink),shape('rect',[[2.5,45],[6.9,52]],ink),shape('rect',[[1.8,111],[12,119]],ink),
  shape('line',[[0,43],[72,43]],ink,{width:1}),shape('line',[[1,68],[71,68]],ink,{width:1}),shape('line',[[1,109],[71,109]],ink,{width:1}),shape('line',[[43,112],[43,151]],ink,{dashed:true,width:1}),
  shape('curve',[[16.4,82.7],[23,77.8],[25.8,82.1]],red,{width:1.2}),shape('curve',[[16.2,85.8],[22,90.8],[24.7,85.6]],red,{width:1.2}),
  shape('wave',[[28.7,78.7],[31.5,78.7]],red,{width:1}),shape('line',[[41.2,95.2],[44.1,100.4]],red),shape('line',[[44.1,95.2],[41.2,100.4]],red),
  shape('wave',[[21,151],[39.8,151]],red,{width:1.2})
 ]);
 // Page 4: compact left-hand geometry and right-hand matrix operations.
 const dense=[];
 title(dense,'距離公式 d',2,3,22);
 text(dense,[r('1. 點 → 線　',ink,'note'),formulaRun('\\frac{|ax_0+by_0+c|}{\\sqrt{a^2+b^2}}',ink,'note')],2,9,33);
 text(dense,[r('2. 點 → 面　',ink,'note'),formulaRun('\\frac{|ax_0+by_0+cz_0+d_0|}{\\sqrt{a^2+b^2+c^2}}',ink,'note')],2,14,33);
 text(dense,[r('3. 點 → 點　',ink),formulaRun('\\sqrt{(x-a)^2+(y-b)^2+(z-c)^2}',ink,'note')],2,19,33);
 block(dense,2,25,33,[[r('4. 面 → 面　取一點，用方法 2',ink)],[r('5. 線 → 線　取一點，用方法 1',ink)],[r('　　平行時',blue,'note')]]);
 text(dense,[r('△ 面積公式　',ink,'title'),r('R：外接圓半徑　r：內切圓半徑',blue,'note'),formulaRun('\\ s=\\frac{a+b+c}{2}',blue,'note')],2,36,33);
 block(dense,3,43,20,[[r('1. 已知 SAS：',ink,'note'),formulaRun('\\frac12bc\\sin A',ink)],[r('2. 外接圓：',ink,'note'),formulaRun('\\frac{abc}{4R}',ink)],[r('3. 內切圓：',ink,'note'),formulaRun('rs',ink)],[r('4. 已知三邊：',ink,'note'),formulaRun('\\sqrt{s(s-a)(s-b)(s-c)}',ink,'note')],[r('5. 對角線互垂直：',ink,'note'),formulaRun('\\frac12cd',ink)]]);
 geometry(dense,[shape('polygon',[[10,75],[43,15],[69,85]]),shape('line',[[43,15],[96,33]],blue,{dashed:true}),shape('line',[[69,85],[96,33]],ink,{dashed:true}),shape('line',[[10,75],[96,33]],red,{dashed:true}),shape('text',[[17,39]],ink,{text:'a',fontSize:9}),shape('text',[[33,91]],ink,{text:'b',fontSize:9}),shape('text',[[58,43]],ink,{text:'c',fontSize:9}),shape('text',[[31,61]],red,{text:'d',fontSize:9})],21,46,9);
 note(dense,'※ 平行四邊形：四邊平方和＝對角線平方和',3,64,32,blue);
 title(dense,'正弦 sin',3,72,16);math(dense,'\\frac a{\\sin A}=\\frac b{\\sin B}=\\frac c{\\sin C}=2R',3,77,17,ink);
 title(dense,'餘弦 cos',3,84,16);math(dense,'a^2=b^2+c^2-2bc\\cos A',3,89,17,ink);
 const radians=block(dense,21,72,14,[[r('弧度　',red,'title'),formulaRun('180^\\circ=\\pi',blue,'note')],[formulaRun('1\\text{ rad}\\approx57.3^\\circ',red,'note')],[r('弧度 × ',red,'note'),formulaRun('\\frac{180}{\\pi}',red,'note'),r('＝角度',red,'note')],[r('角度 × ',red,'note'),formulaRun('\\frac{\\pi}{180}',red,'note'),r('＝弧度',red,'note')]]);
 block(dense,3,96,32,[[r('和差角：',blue)],[formulaRun('\\sin(\\alpha\\pm\\beta)=\\sin\\alpha\\cos\\beta\\pm\\cos\\alpha\\sin\\beta',blue,'note')],[formulaRun('\\cos(\\alpha\\pm\\beta)=\\cos\\alpha\\cos\\beta\\mp\\sin\\alpha\\sin\\beta',blue,'note')],[formulaRun('\\tan(\\alpha\\pm\\beta)=\\frac{\\tan\\alpha\\pm\\tan\\beta}{1\\mp\\tan\\alpha\\tan\\beta}',blue,'note')]]);
 const doubleAngle=block(dense,3,115,32,[[r('倍角：',red),r('　由和差角公式得',blue,'note')],[formulaRun('\\sin2\\theta=2\\sin\\theta\\cos\\theta=\\frac{2\\tan\\theta}{1+\\tan^2\\theta}',red,'note')],[formulaRun('\\cos2\\theta=\\cos^2\\theta-\\sin^2\\theta',red,'note')],[formulaRun('=2\\cos^2\\theta-1=1-2\\sin^2\\theta',red,'note')],[formulaRun('\\tan2\\theta=\\frac{2\\tan\\theta}{1-\\tan^2\\theta}',red,'note')]]);
 block(dense,3,137,16,[[r('半角：',blue)],[formulaRun('\\sin\\frac\\theta2=\\pm\\sqrt{\\frac{1-\\cos\\theta}{2}}',blue,'note')],[formulaRun('\\cos\\frac\\theta2=\\pm\\sqrt{\\frac{1+\\cos\\theta}{2}}',blue,'note')],[formulaRun('\\tan\\frac\\theta2=\\frac{\\sin\\theta}{1+\\cos\\theta}',blue,'note')]]);
 const triple=block(dense,20,133,16,[[r('三倍角：',ink),r('一正一負',blue,'note')],[formulaRun('\\sin3\\theta=3\\sin\\theta-4\\sin^3\\theta',ink,'note')],[formulaRun('\\cos3\\theta=4\\cos^3\\theta-3\\cos\\theta',ink,'note')]]);
 const matrixTitle=title(dense,'矩陣',38,7,7);
 block(dense,38,12,10,[[r('① 2×3 矩陣',blue,'note')],[formulaRun('A=\\begin{bmatrix}1&2&3\\\\4&5&6\\end{bmatrix}',ink,'note')]]);
 block(dense,49,12,10,[[r('② 單位矩陣',blue,'note')],[formulaRun('I=\\begin{bmatrix}1&0\\\\0&1\\end{bmatrix}',ink,'note')]]);
 block(dense,60,12,10,[[r('③ 零矩陣',blue,'note')],[formulaRun('O=\\begin{bmatrix}0&0\\\\0&0\\end{bmatrix}',ink,'note')]]);
 block(dense,38,25,33,[[r('1. 矩陣加減：',ink),r('相同位置直接運算',blue)],[r('　→ 維度',blue,'note'),r('必須一致',red,'note')]]);
 text(dense,[r('2. 矩陣純量乘法：',ink),r('每個元素乘以該數字',blue,'note')],38,34,33);
 math(dense,'2\\begin{bmatrix}1&2\\\\3&4\\end{bmatrix}=\\begin{bmatrix}2&4\\\\6&8\\end{bmatrix},\\quad(kA)B=A(kB)',39,40,32,green,'note');
 block(dense,42,49,29,[[r('3. 矩陣乘法：',ink)],[r('　→ 內維度',blue,'note'),r('必須一致',red,'note')],[r('ex: ',green,'note'),formulaRun('AB',green,'note')]]);
 const product=block(dense,38,60,34,[[formulaRun('\\begin{bmatrix}\\textcolor{red}{1}&\\textcolor{red}{2}\\\\3&4\\end{bmatrix}\\begin{bmatrix}\\textcolor{blue}{5}&6\\\\\\textcolor{blue}{7}&8\\end{bmatrix}=\\begin{bmatrix}\\textcolor{red}{1\\cdot5+2\\cdot7}&6+16\\\\15+28&18+32\\end{bmatrix}',green,'note')],[formulaRun('=\\begin{bmatrix}19&22\\\\43&50\\end{bmatrix}',green,'note')]]);
 block(dense,42,74,29,[[r('※ 結合律　',blue),formulaRun('(AB)C=A(BC)')],[r('　 分配律　',blue),formulaRun('A(B+C)=AB+AC')]]);
 block(dense,42,86,29,[[r('4. 反矩陣：',ink),r('相當於數字的倒數',red,'note')],[formulaRun('AA^{-1}=A^{-1}A=I')],[r('※ 公式',ink)]]);
 const inverse=block(dense,44,98,21,[[formulaRun('A=\\begin{bmatrix}a&b\\\\c&d\\end{bmatrix}')],[formulaRun('A^{-1}=\\frac1{\\det A}\\begin{bmatrix}d&-b\\\\-c&a\\end{bmatrix}')]]);
 title(dense,'5. 轉移矩陣',42,118,28);math(dense,'\\begin{bmatrix}\\phantom{a}&\\phantom{b}\\\\\\phantom{c}&\\phantom{d}\\end{bmatrix}\\cdots\\begin{bmatrix}\\phantom{a}&\\phantom{b}\\\\\\phantom{c}&\\phantom{d}\\end{bmatrix}\\begin{bmatrix}x\\\\y\\end{bmatrix}',42,124,29);
 page('距離、三角函數與矩陣',dense,[
  shape('brace',[[12,9],[12,20]],ink,{width:1}),
  shape('rect',[[37.5,6],[43.2,12]],ink),shape('rect',[[20.5,71],[36,94]],ink),shape('rect',[[43.5,97],[66,113]],red),
  shape('rect',[[39.4,60.5],[43.8,63.2]],red,{width:1}),shape('rect',[[48.2,60.2],[50.4,66.2]],red,{width:1}),shape('rect',[[55.1,60.1],[60.4,63.3]],red,{width:1}),
  shape('rect',[[19.5,131.5],[36.5,149.5]],ink),shape('rect',[[9.2,119.2],[16.8,136.1]],blue,{width:1}),
  shape('arrow',[[58.8,106.2],[60.2,109.7]],red,{width:1}),shape('arrow',[[60.2,106.2],[58.8,109.7]],red,{width:1}),
  shape('wave',[[14.1,81],[17.1,81]],blue,{width:1}),shape('wave',[[21.6,124.7],[26.9,124.7]],blue,{width:1})
 ]);
 // Page 5: labels and formulas share baselines, as in the handwritten reference.
 layoutScale=.64;const logs=[];
 const pair=(label,tex,y)=>text(logs,[r(label+' ',blue,'note'),r('\u0024\u0024'+tex+'\u0024\u0024',ink,'note')],1,y,25);
 note(logs,'合併',1,5,4,blue);
 block(logs,5,5,20,[[formulaRun('\\log_a x+\\log_a y=\\log_a xy',ink,'note')],[formulaRun('\\log_a x-\\log_a y=\\log_a\\frac xy',ink,'note')]]);
 pair('次方','\\log_a x^n=n\\log_a x',16);
 pair('換底','\\log_b x=\\frac{\\log_a x}{\\log_a b}',22);
 pair('連鎖','\\log_b a\\log_c b=\\log_c a',28);
 pair('消底','a^{\\log_a x}=x',34);
 pair('底數對調','x^{\\log_a y}=y^{\\log_a x}',40);
 text(logs,[r('正整數位數 '),r('\u0024\u0024\\lfloor\\log_{10}N\\rfloor+1\u0024\u0024')],1,47,25,'note');
 note(logs,'例：2¹⁰⁰ 是幾位數？',1,52,25,blue);
 math(logs,'100\\log_{10}2\\approx30.10',2,57,24,blue,'note');
 note(logs,'位數：30+1＝31 位數',2,62,24,blue);
 text(logs,'圖形',26,2,15,'body',blue);
 graph(logs,[{...curve('logb(x,2)','log₂ x'),labelPoint:[5.8,2.54]},{...curve('logb(x,3)','log₃ x',red),labelPoint:[5.8,1.6]},{...curve('logb(x,5)','log₅ x',green),labelPoint:[5.8,1.1]},{...curve('logb(x,0.5)','log₀.₅ x',blue),labelPoint:[5.8,-2.54]},{...curve('logb(x,0.333333333333)','log₁⁄₃ x',red),labelPoint:[5.8,-1.6]},{...curve('logb(x,0.2)','log₁⁄₅ x',green),labelPoint:[5.8,-1.1]}],26,9,16,{xmin:-1,xmax:7,ymin:-3,ymax:3});
 text(logs,[r('指數與對數 ',red,'note'),r('關於 ',ink,'note'),r('\u0024\u0024y=x\u0024\u0024',red,'note')],43,2,27);
 graph(logs,[{...curve('2^x','2ˣ'),labelPoint:[1.7,3.2]},{...curve('logb(x,2)','log₂ x'),labelPoint:[4,2]},{...curve('x','y=x',red,true),labelPoint:[3,3]}],43,9,19,{xmin:-2,xmax:5,ymin:-3,ymax:5});
 text(logs,'變形',26,28,20,'body');
 text(logs,[r('\u0024\u0024y=\\log_2 x\u0024\u0024',blue,'note')],26,34,13);
 text(logs,[r('\u0024\u0024y=|\\log_2 x|\u0024\u0024',ink,'note')],40,34,13);
 text(logs,[r('\u0024\u0024y=\\log_2|x|\u0024\u0024',ink,'note')],54,34,15);
 graph(logs,[curve('logb(x,2)','')],26,39,13,{xmin:-3,xmax:4,ymin:-3,ymax:3,labelMode:'none',ticks:false});
 graph(logs,[curve('abs(logb(x,2))','',ink)],40,39,13,{xmin:-3,xmax:4,ymin:-3,ymax:3,labelMode:'none',ticks:false});
 graph(logs,[curve('logb(abs(x),2)','',ink)],54,39,13,{xmin:-4,xmax:4,ymin:-3,ymax:3,labelMode:'none',ticks:false});
 text(logs,'1. 例題',36,72,34,'note');
 math(logs,'f(x)=\\frac{3^x+3^{-x}}{3^x-3^{-x}},\\quad f(a)=3,\\ f(b)=2',36,76,34,ink,'note');
 text(logs,'① 求 f(2a)　② 求 f(a+b)',36,82,34,'note');
 block(logs,36,87,34,[[formulaRun('f(x)=\\frac{9^x+1}{9^x-1}',blue,'note'),r('　'),formulaRun('\\frac{9^a+1}{9^a-1}=3',blue,'note')],[formulaRun('9^a=2,\\quad9^b=3',blue,'note')],[formulaRun('f(2a)=\\frac53,\\quad f(a+b)=\\frac75',blue,'note')]]);
 page('指數與對數',logs,[shape('polyline',[[4.5,4.5],[3.7,4.5],[3.7,13.9],[4.5,13.9]],blue,{width:1.2}),shape('line',[[49.5,85.3],[53.1,85.3]],ink,{width:1}),shape('line',[[63.5,85.3],[68.2,85.3]],ink,{width:1})]);
 return {blocks_version:3,pagesVersion:1,noteGridColumns:72,noteMathSyntaxVersion:1,basic:{name:'數學筆記｜元件展示'},basePageTitle:'角錐',wardrobePage:false,basicBlock:{id:'basic:'+itemId,enabled:false},sections:[{id:'page-root:'+itemId,type:'group',pageRoot:true,title:'',showTitle:false,contents:pyramid}],tabs,componentLayouts:layouts,pageAnnotations,fieldDefinitions:{},fieldValues:{},tableCollections:{},noteIndependent:true};
}
