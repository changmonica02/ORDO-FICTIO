// Restricted mathematical expressions: no JavaScript evaluation or global access.
const funcs={sin:Math.sin,cos:Math.cos,tan:Math.tan,abs:Math.abs,sqrt:Math.sqrt,ln:Math.log,log:Math.log10,exp:Math.exp,log2:Math.log2};
export function compileNoteFunction(source){
 const s=String(source).replace(/−/g,'-').replace(/π/g,'pi').replace(/^\s*y\s*=\s*/,'');
 if(s.length>256)throw Error('函數過長');
 const tokens=[];const re=/\s+|(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?|[a-z][a-z0-9]*|[()+\-*/^,]/giy;let pos=0;
 while(pos<s.length){re.lastIndex=pos;const m=re.exec(s);if(!m)throw Error('無法辨識的符號：'+s.slice(pos));pos=re.lastIndex;if(m[0].trim())tokens.push(m[0].toLowerCase());}
 let i=0;const eat=t=>tokens[i]===t?(i++,true):false;
 const atom=()=>{const t=tokens[i++];if(t==='('){const a=sum();if(!eat(')'))throw Error('缺少右括號');return a;}if(t==='x')return x=>x;if(t==='pi')return ()=>Math.PI;if(t==='e')return ()=>Math.E;if(t&&/^[\d.]/.test(t)){const v=Number(t);return ()=>v;}if(t==='logb'){if(!eat('('))throw Error('請輸入 logb(x,底數)');const a=sum();if(!eat(','))throw Error('缺少底數');const b=sum();if(!eat(')'))throw Error('缺少右括號');return x=>Math.log(a(x))/Math.log(b(x));}if(Object.hasOwn(funcs,t)){if(!eat('('))throw Error('缺少左括號');const a=sum();if(!eat(')'))throw Error('缺少右括號');return x=>funcs[t](a(x));}throw Error('未知函數或數值：'+(t??''));};
 const power=()=>{const a=atom();if(eat('^')){const b=unary();return x=>a(x)**b(x);}return a;};
 const unary=()=>eat('-')?((a)=>x=>-a(x))(unary()):eat('+')?unary():power();
 const product=()=>{let a=unary();while(tokens[i]==='*'||tokens[i]==='/'){const op=tokens[i++],left=a,b=unary();a=x=>op==='*'?left(x)*b(x):left(x)/b(x);}return a;};
 const sum=()=>{let a=product();while(tokens[i]==='+'||tokens[i]==='-'){const op=tokens[i++],left=a,b=product();a=x=>op==='+'?left(x)+b(x):left(x)-b(x);}return a;};
 const fn=sum();if(i!==tokens.length)throw Error('請使用明確乘號 *');return fn;
}
export const defaultGraph=()=>({xmin:-5,xmax:5,ymin:-5,ymax:5,grid:true,curves:[{expression:'x^2',color:'#287cb5',label:'y = x²'}]});
export const defaultGeometry=()=>({shapes:[{type:'polygon',points:[[15,80],[50,15],[85,80]],color:'#333333'},{type:'line',points:[[50,15],[50,80]],color:'#c34c42',dashed:true},{type:'text',points:[[53,48]],text:'h',color:'#c34c42'}]});
export const noteShapeTypes=['line','arrow','rect','ellipse','polygon','point','text','curve','brace','polyline','wave','angle'];
export function validateNoteShape(s){if(!noteShapeTypes.includes(s?.type)||!Array.isArray(s.points)||!s.points.length||s.points.length>100||s.points.some(p=>!Array.isArray(p)||p.length!==2||p.some(n=>!Number.isFinite(n)||Math.abs(n)>10000)))throw Error('圖形座標不合法');if(s.outline!=null&&(!Array.isArray(s.outline)||s.outline.length>2048||s.outline.some(p=>!Array.isArray(p)||p.length!==2||p.some(n=>!Number.isFinite(n)||Math.abs(n)>10000))))throw Error('圖形路徑不合法');return s;}
export function graphSegments(expression,bounds,n=600){const fn=compileNoteFunction(expression),parts=[];let part=[],prev;for(let i=0;i<=n;i++){const x=bounds.xmin+(bounds.xmax-bounds.xmin)*i/n,y=fn(x);if(!Number.isFinite(y)||Math.abs(y)>1e8||(prev!==undefined&&Math.abs(y-prev)>(bounds.ymax-bounds.ymin)*2)){if(part.length>1)parts.push(part);part=[];}if(Number.isFinite(y)&&Math.abs(y)<1e8)part.push([x,y]);prev=y;}if(part.length>1)parts.push(part);return parts;}

export function noteGraphTicks(min,max,step){if(!Number.isFinite(step)||step<=0)return [];const first=Math.ceil(min/step),last=Math.floor(max/step);if(last-first>100)return [];return Array.from({length:Math.max(0,last-first+1)},(_,i)=>(first+i)*step);}
export function noteCurveLabelPoint(parts,bounds,side='right'){const pts=parts.flat().filter(([x,y])=>x>=bounds.xmin&&x<=bounds.xmax&&y>=bounds.ymin&&y<=bounds.ymax);return side==='left'?pts[0]:pts.at(-1);}
export function noteWavePoints(a,b,amplitude=1,count=8){const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy)||1;return Array.from({length:count*8+1},(_,i)=>{const t=i/(count*8),offset=Math.sin(t*count*Math.PI*2)*amplitude;return [a[0]+dx*t-dy/length*offset,a[1]+dy*t+dx/length*offset];});}

export function noteShapeFromDrag(type,start,end,style={}){
 const [x,y]=start,[u,v]=end;
 const points=type==='curve'?[[x,y],[(x+u)/2,Math.min(y,v)-Math.max(1,Math.abs(u-x)*.18)],[u,v]]:type==='point'||type==='text'?[start]:[start,end];
 return {type,points,color:'#333333',...style};
}
export function notePointOnGrid(clientX,clientY,rect,columns,rows){
 return [Math.max(0,Math.min(columns,(clientX-rect.left)/rect.width*columns)),Math.max(0,Math.min(rows,(clientY-rect.top)/rect.height*rows))].map(v=>Math.round(v*4)/4);
}

export function noteAnnotationPoints(shape,placed,formulaBoxes){if(shape.type==='line'&&Array.isArray(shape.belowComponents)&&shape.belowComponents.length&&placed){const boxes=shape.belowComponents.map(id=>placed.get(id));if(boxes.every(Boolean)){const y=Math.max(...boxes.map(b=>b.y+b.h))+(shape.padding??1);return shape.points.map(([x])=>[x,y]);}}const anchor=shape.anchor;if(anchor&&Array.isArray(anchor.points)){const b=Number.isInteger(anchor.formulaIndex)?formulaBoxes?.get(anchor.componentId)?.[anchor.formulaIndex]:placed?.get(anchor.componentId);if(!b)return shape.points;return anchor.points.map(([x,y])=>[b.x+x*b.w,b.y+y*b.h]);}const ids=shape.componentIds;if(shape.type!=='rect'||!Array.isArray(ids)||!ids.length||!placed)return shape.points;const boxes=ids.map(id=>placed.get(id));if(boxes.some(b=>!b))return shape.points;const pad=Number.isFinite(shape.padding)?Math.max(0,shape.padding):.5;return [[Math.max(0,Math.min(...boxes.map(b=>b.x))-pad),Math.max(0,Math.min(...boxes.map(b=>b.y))-pad)],[Math.min(72,Math.max(...boxes.map(b=>b.x+b.w))+pad),Math.max(...boxes.map(b=>b.y+b.h))+pad]];}

// Braces are offset perpendicular to their baseline, including vertical braces.
export function noteBracePath(a,b){const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)||1,depth=Math.min(len*.22,Math.max(1,len*.09)),nx=dy/len*depth,ny=-dx/len*depth;const p=(t,o=0)=>[a[0]+dx*t+nx*o,a[1]+dy*t+ny*o].join(' ');return 'M'+p(0)+' Q'+p(0,1)+' '+p(.13,1)+' L'+p(.36,1)+' Q'+p(.5,1)+' '+p(.5,2)+' Q'+p(.5,1)+' '+p(.64,1)+' L'+p(.87,1)+' Q'+p(1,1)+' '+p(1);}

// Legacy associations are resolved once; new shapes always own their coordinates.
export function independentNoteShape(shape,placed,formulaBoxes){const {anchor,componentIds,belowComponents,padding,...rest}=shape;return {...rest,points:noteAnnotationPoints(shape,placed,formulaBoxes).map(p=>[...p])};}
export function moveNoteShapePoint(shape,index,point){if(!Number.isInteger(index)||index<0||index>=shape.points.length)return shape;return validateNoteShape({...shape,points:shape.points.map((p,i)=>i===index?[...point]:[...p])});}

export function noteLineEnds(shape){return {start:shape.startArrow===true,end:shape.endArrow??(shape.type==='arrow')};}
export function noteConstrainPoint(start,end,type,enabled=false){
 if(!enabled)return end;
 const dx=end[0]-start[0],dy=end[1]-start[1];
 if(type==='rect'||type==='ellipse'){const side=Math.min(Math.abs(dx),Math.abs(dy));return [start[0]+Math.sign(dx)*side,start[1]+Math.sign(dy)*side];}
 if(['line','arrow','brace','wave'].includes(type)){const length=Math.hypot(dx,dy),angle=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*Math.PI/4;return [start[0]+Math.cos(angle)*length,start[1]+Math.sin(angle)*length].map(v=>Math.round(v*1000)/1000);}
 return end;
}
export function noteInsertVertex(shape,index){if(!['polygon','polyline'].includes(shape.type)||shape.points.length>=100||index<0||index>=shape.points.length||(shape.type==='polyline'&&index===shape.points.length-1))return shape;const a=shape.points[index],b=shape.points[(index+1)%shape.points.length];return validateNoteShape({...shape,points:[...shape.points.slice(0,index+1),[(a[0]+b[0])/2,(a[1]+b[1])/2],...shape.points.slice(index+1)]});}
export function noteRemoveVertex(shape,index){if(!['polygon','polyline'].includes(shape.type)||shape.points.length<=(shape.type==='polygon'?3:2)||index<0||index>=shape.points.length)return shape;return validateNoteShape({...shape,points:shape.points.filter((_,i)=>i!==index)});}

export function noteGraphFrame(g){const compact=g.compact===true;let w=compact?294:280,h=compact?202:180,x0=compact?12:28,y0=8;if(g.equalScale){const unit=Math.min(w/(g.xmax-g.xmin),h/(g.ymax-g.ymin));const nw=unit*(g.xmax-g.xmin),nh=unit*(g.ymax-g.ymin);x0+=(w-nw)/2;y0+=(h-nh)/2;w=nw;h=nh;}return {x0,y0,w,h};}
export function noteGraphProject(g,p){const {x0,y0,w,h}=noteGraphFrame(g);return [x0+(p[0]-g.xmin)/(g.xmax-g.xmin)*w,y0+(g.ymax-p[1])/(g.ymax-g.ymin)*h];}
export function noteGraphUnproject(g,p){const {x0,y0,w,h}=noteGraphFrame(g);return [g.xmin+(p[0]-x0)/w*(g.xmax-g.xmin),g.ymax-(p[1]-y0)/h*(g.ymax-g.ymin)];}
export function validateNoteGraph(g){if(!['xmin','xmax','ymin','ymax'].every(k=>Number.isFinite(g[k])&&Math.abs(g[k])<=1e9)||g.xmax-g.xmin<1e-8||g.ymax-g.ymin<1e-8)throw Error('座標範圍不合法');for(const key of ['xTickStep','yTickStep'])if(g[key]!=null&&(!Number.isFinite(g[key])||g[key]<=0))throw Error('刻度間隔須大於零');if(!Array.isArray(g.curves)||g.curves.length>50)throw Error('曲線數量不合法');for(const c of g.curves)compileNoteFunction(c.expression);return g;}
