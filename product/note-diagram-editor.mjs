import {createActionMenu,closeActionMenu} from './action-menu.mjs';
import {geometrySnapDefaults,geometryBounds,geometryTransform,geometryResize,geometrySnap,geometryAlign,geometryMoveNode} from './note-geometry.mjs';
import {noteColorControl,lastNoteColor} from './note-colors.mjs';
import {defaultGraph,defaultGeometry,graphSegments,validateNoteShape,noteShapeTypes,noteGraphTicks,noteCurveLabelPoint,noteWavePoints,noteShapeFromDrag,notePointOnGrid,noteAnnotationPoints,noteBracePath,independentNoteShape,moveNoteShapePoint,noteLineEnds,noteConstrainPoint,noteInsertVertex,noteRemoveVertex,noteGraphFrame,noteGraphProject,noteGraphUnproject,validateNoteGraph} from './note-diagrams.mjs';
const ns='http://www.w3.org/2000/svg';
const svg=(tag,attrs={})=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n;};
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const btn=(text,fn)=>{const n=el('button',text);n.type='button';n.onclick=fn;return n;};
const input=(label,value,type='text')=>{const l=el('label',label),n=el('input');n.type=type;n.value=value;l.append(n);return [l,n];};
const color=s=>/^#[0-9a-f]{6}$/i.test(s??'')?s:'#333333';
function dialog(title,body,save){const d=el('dialog');d.className='interface-dialog note-dialog';const error=el('p');d.append(el('h2',title),body,error,btn('取消',()=>d.close()),btn('儲存',()=>{try{save();d.close();}catch(e){error.textContent=e.message;}}));d.onclose=()=>d.remove();document.body.append(d);d.showModal();}
function drawShape(root,s,scale=1){try{validateNoteShape(s);}catch{return;}const p=s.points.map(([x,y])=>[x*scale,y*scale]),[a,b=a,c=b]=p,stroke=color(s.color),attrs={stroke,'stroke-width':(s.width??1.4)*(scale===1?.65:scale/11*.55),fill:['rect','ellipse','polygon'].includes(s.type)&&s.fill?color(s.fill):'none',...((s.lineStyle??(s.dashed?'dash':'solid'))==='dot'?{'stroke-dasharray':'1 '+Math.max(2,scale*.35),'stroke-linecap':'round'}:(s.lineStyle??(s.dashed?'dash':'solid'))==='dash'?{'stroke-dasharray':scale===1?'3 3':`${scale*.4} ${scale*.35}`}:{})};let n;
 if(s.outline?.length){n=svg('polyline',{...attrs,points:s.outline.map(p=>p.map(v=>v*scale).join(',')).join(' ')});}
 else if(s.type==='text'){n=svg('text',{x:a[0],y:a[1],fill:stroke,'font-size':s.fontSize??12,...(s.rotation?{transform:'rotate('+s.rotation+' '+a.join(' ')+')'}:{})});n.textContent=s.text??'';}
 else if(s.type==='point')n=svg('circle',{cx:a[0],cy:a[1],r:(s.radius??2.5),fill:stroke});
 else if(s.type==='rect')n=svg('rect',{...attrs,x:Math.min(a[0],b[0]),y:Math.min(a[1],b[1]),width:Math.abs(b[0]-a[0]),height:Math.abs(b[1]-a[1])});
 else if(s.type==='ellipse')n=svg('ellipse',{...attrs,cx:(a[0]+b[0])/2,cy:(a[1]+b[1])/2,rx:Math.abs(b[0]-a[0])/2,ry:Math.abs(b[1]-a[1])/2});
 else if(s.type==='polyline'||s.type==='wave')n=svg('polyline',{...attrs,points:(s.type==='wave'?noteWavePoints(a,b,Math.max(.7,scale*.15),Math.max(2,Math.min(24,Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/8)))):p).map(x=>x.join(',')).join(' ')});
 else if(s.type==='angle'){const u=Math.atan2(a[1]-b[1],a[0]-b[0]),v=Math.atan2(c[1]-b[1],c[0]-b[0]),delta=((v-u+3*Math.PI)%(2*Math.PI))-Math.PI,r=Math.min(Math.hypot(a[0]-b[0],a[1]-b[1]),Math.hypot(c[0]-b[0],c[1]-b[1]))*.3;n=svg('path',{...attrs,d:'M'+[b[0]+r*Math.cos(u),b[1]+r*Math.sin(u)].join(' ')+' A'+r+' '+r+' 0 0 '+(delta>0?1:0)+' '+[b[0]+r*Math.cos(u+delta),b[1]+r*Math.sin(u+delta)].join(' ')});}
 else if(s.type==='polygon')n=svg('polygon',{...attrs,points:p.map(x=>x.join(',')).join(' ')});
 else if(s.type==='curve'||s.type==='brace')n=svg('path',{...attrs,d:s.type==='curve'?'M'+a.join(' ')+' Q'+b.join(' ')+' '+c.join(' '):noteBracePath(a,b)});
 else{n=svg('line',{...attrs,x1:a[0],y1:a[1],x2:b[0],y2:b[1]});if(['line','arrow'].includes(s.type)){const ends=noteLineEnds(s),head=(from,to)=>{const angle=Math.atan2(to[1]-from[1],to[0]-from[0]),size=(s.arrowSize??4)*(scale===1?1:scale*.55/4);root.append(svg('path',{...attrs,'stroke-dasharray':'none',d:'M'+(to[0]-size*Math.cos(angle-.5))+' '+(to[1]-size*Math.sin(angle-.5))+' L'+to.join(' ')+' L'+(to[0]-size*Math.cos(angle+.5))+' '+(to[1]-size*Math.sin(angle+.5))}));};if(ends.start)head(b,a);if(ends.end)head(a,b);}}
 root.append(n);
}

// SVG hit targets remain generous even for very thin visible strokes.
function mountShapeHandles(layer,getShapes,paint,pointAt,onSave,{enabled=true,initial=-1,onSelect}={}){
 let selected=initial??-1,drag=null;
 const controls=svg('g',{'class':'note-shape-controls'});
 const redraw=()=>{controls.replaceChildren();if(selected<0)return;const shape=getShapes()[selected];if(!shape)return;
  const unit=Number(layer.dataset.shapeUnit)||1,scale=layer.getBoundingClientRect().width/(layer.viewBox.baseVal.width||1)||1,r=5/scale;
  if(shape.type==='curve'&&shape.points.length===3)controls.append(svg('polyline',{points:shape.points.map(p=>p.map(v=>v*unit).join(',')).join(' '),fill:'none',stroke:'#287cb5','stroke-dasharray':'4 3','pointer-events':'none','vector-effect':'non-scaling-stroke'}));
  shape.points.forEach(([x,y],i)=>{const handle=svg('circle',{cx:x*unit,cy:y*unit,r,fill:'white',stroke:'#287cb5','stroke-width':1.5,'vector-effect':'non-scaling-stroke','data-note-point':i,'aria-label':shape.type==='curve'&&i===1?'曲線控制點':'圖形端點 '+(i+1)});controls.append(handle);});
 };
 const select=i=>{selected=i;redraw();};
 const refresh=()=>{layer.append(controls);redraw();};
 if(!enabled)return {refresh:()=>{}};
 layer.addEventListener('pointerdown',event=>{const handle=event.target.closest?.('[data-note-point]');if(handle&&selected>=0){event.preventDefault();event.stopPropagation();drag={pointer:event.pointerId,index:Number(handle.dataset.notePoint),shape:selected,original:structuredClone(getShapes())};layer.setPointerCapture(event.pointerId);return;}const target=event.target.closest?.('[data-note-shape]');if(target){event.preventDefault();event.stopPropagation();select(Number(target.dataset.noteShape));onSelect?.(selected);}else if(event.target===layer)select(-1);});
 layer.addEventListener('pointermove',event=>{if(!drag||event.pointerId!==drag.pointer)return;event.preventDefault();const next=drag.original.map((s,i)=>i===drag.shape?moveNoteShapePoint(s,drag.index,pointAt(event)):s);paint(next);});
 const finish=(event,cancel=false)=>{if(!drag||event.pointerId!==drag.pointer)return;const old=drag;drag=null;if(layer.hasPointerCapture(event.pointerId))layer.releasePointerCapture(event.pointerId);if(cancel){paint(old.original);return;}const next=old.original.map((s,i)=>i===old.shape?moveNoteShapePoint(s,old.index,pointAt(event)):s);paint(next);onSave(next);};
 layer.addEventListener('pointerup',event=>finish(event));layer.addEventListener('pointercancel',event=>finish(event,true));layer.addEventListener('lostpointercapture',event=>finish(event,true));
 return {refresh};
}
function drawSelectableShape(layer,shape,index,unit=1,editable=false){if(shape.hidden)return;const group=svg('g',{'data-note-shape':index});drawShape(group,shape,unit);if(editable){for(const child of [...group.children]){const hit=child.cloneNode(true);hit.removeAttribute('stroke-dasharray');hit.setAttribute('stroke','transparent');hit.setAttribute('stroke-width','12');hit.setAttribute('vector-effect','non-scaling-stroke');hit.setAttribute('pointer-events',['rect','ellipse','polygon','text','point'].includes(shape.type)&&child.getAttribute('fill')!=='none'?'all':'stroke');hit.setAttribute('fill','transparent');group.append(hit);}}layer.append(group);}

function graphView(g,{selected=-1,onSelect,onLabelMove}={}){
 const compact=g.compact===true,root=svg('svg',{viewBox:'0 0 320 220',class:'note-diagram',role:'img','aria-label':'函數座標圖'});
 if(onSelect)root.dataset.graphEditing='true';
 const {w,h,x0,y0}=noteGraphFrame(g),x=v=>noteGraphProject(g,[v,0])[0],y=v=>noteGraphProject(g,[0,v])[1];
 const clip='plot-'+crypto.randomUUID(),defs=svg('defs'),cp=svg('clipPath',{id:clip});cp.append(svg('rect',{x:x0,y:y0,width:w,height:h}));defs.append(cp);root.append(defs);const body=svg('g',{'clip-path':'url(#'+clip+')'});root.append(body);
 const axisX=Math.max(x0,Math.min(x0+w,x(0))),axisY=Math.max(y0,Math.min(y0+h,y(0))),axes={stroke:'currentColor','stroke-width':1,fill:'none'};
 const xt=noteGraphTicks(g.xmin,g.xmax,g.xTickStep??g.tickStep??1),yt=noteGraphTicks(g.ymin,g.ymax,g.yTickStep??g.tickStep??1);
 if(g.grid!==false){for(const v of xt)body.append(svg('path',{d:'M'+x(v)+' '+y0+'V'+(y0+h),stroke:'currentColor','stroke-opacity':g.gridOpacity??.13,fill:'none'}));for(const v of yt)body.append(svg('path',{d:'M'+x0+' '+y(v)+'H'+(x0+w),stroke:'currentColor','stroke-opacity':g.gridOpacity??.13,fill:'none'}));}
 const showX=g.xAxis??(g.axes!==false),showY=g.yAxis??(g.axes!==false);
 if(showX){root.append(svg('path',{...axes,d:'M'+x0+' '+axisY+'H'+(x0+w)}));if(g.xArrow??(g.arrows!==false))root.append(svg('path',{...axes,d:'M'+(x0+w-6)+' '+(axisY-4)+'L'+(x0+w)+' '+axisY+'L'+(x0+w-6)+' '+(axisY+4)}));}
 if(showY){root.append(svg('path',{...axes,d:'M'+axisX+' '+(y0+h)+'V'+y0}));if(g.yArrow??(g.arrows!==false))root.append(svg('path',{...axes,d:'M'+(axisX-4)+' '+(y0+6)+'L'+axisX+' '+y0+'L'+(axisX+4)+' '+(y0+6)}));}
 if(showX&&(g.xTicks??(g.ticks!==false)))for(const v of xt){const xx=x(v);root.append(svg('path',{...axes,d:'M'+xx+' '+(axisY-3)+'v6'}));if((g.xTickLabels??(g.tickLabels!==false&&!compact))&&v!==0){const l=svg('text',{x:xx,y:axisY+13,'font-size':9,'text-anchor':'middle',fill:'currentColor'});l.textContent=Number(v.toFixed(3));root.append(l);}}
 if(showY&&(g.yTicks??(g.ticks!==false)))for(const v of yt){const yy=y(v);root.append(svg('path',{...axes,d:'M'+(axisX-3)+' '+yy+'h6'}));if((g.yTickLabels??(g.tickLabels!==false&&!compact))&&v!==0){const l=svg('text',{x:axisX-5,y:yy+3,'font-size':9,'text-anchor':'end',fill:'currentColor'});l.textContent=Number(v.toFixed(3));root.append(l);}}
 if(g.originLabel&&showX&&showY){const l=svg('text',{x:axisX-4,y:axisY+12,'font-size':9,'text-anchor':'end',fill:'currentColor'});l.textContent='0';root.append(l);}
 const errors=[],labels=[];for(const [i,curve] of (g.curves??[]).entries()){if(curve.visible===false)continue;try{const parts=graphSegments(curve.expression,g);for(const part of parts){const points=part.map(([a,b])=>x(a)+','+y(b)).join(' '),width=Number(curve.width)||1.6,style=curve.lineStyle??(curve.dashed?'dash':'solid');body.append(svg('polyline',{points,stroke:color(curve.color),'stroke-width':width+(i===selected?.8:0),fill:'none',...(style==='dash'?{'stroke-dasharray':'5 4'}:style==='dot'?{'stroke-dasharray':'1 4','stroke-linecap':'round'}:{})}));if(onSelect){const hit=svg('polyline',{points,stroke:'transparent','stroke-width':18,'vector-effect':'non-scaling-stroke',fill:'none','pointer-events':'stroke','data-curve-index':i});hit.onpointerdown=event=>{event.preventDefault();event.stopPropagation();onSelect(i);};body.append(hit);}}
 if((curve.labelMode??g.labelMode)==='end'&&curve.label&&curve.labelVisible!==false){const pt=Array.isArray(curve.labelPoint)?curve.labelPoint:noteCurveLabelPoint(parts,g,curve.labelSide);if(pt){const manual=Array.isArray(curve.labelPosition),p=manual?noteGraphProject(g,curve.labelPosition):[x(pt[0])+Number(curve.labelDx??-3),y(pt[1])+Number(curve.labelDy??-5)],label=svg('text',{x:Math.max(12,Math.min(307,p[0])),y:Math.max(11,Math.min(214,p[1])),'font-size':curve.labelSize??11,'text-anchor':curve.labelSide==='left'?'start':'end',fill:color(curve.color),'data-curve-label':i});label.textContent=curve.label;labels.push(label);if(onLabelMove){let drag=null;label.onpointerdown=event=>{event.preventDefault();event.stopPropagation();drag={id:event.pointerId,x:event.clientX,y:event.clientY};label.setPointerCapture(event.pointerId);};const pos=event=>{const pt=new DOMPoint(event.clientX,event.clientY).matrixTransform(root.getScreenCTM().inverse());return [Math.max(12,Math.min(307,pt.x)),Math.max(11,Math.min(214,pt.y))];};label.onpointermove=event=>{if(drag?.id!==event.pointerId)return;const [a,b]=pos(event);label.setAttribute('x',a);label.setAttribute('y',b);};label.onpointerup=event=>{if(drag?.id!==event.pointerId)return;const moved=Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>3;drag=null;if(moved)onLabelMove(i,noteGraphUnproject(g,pos(event)));else onSelect?.(i);};label.onpointercancel=()=>{drag=null;onSelect?.(i);};}}}
 }catch(e){errors.push(curve.expression+'：'+e.message);}}
 root.append(...labels);const host=el('div');host.append(root);if((g.labelMode??'legend')==='legend')for(const [i,c] of (g.curves??[]).entries()){if(c.visible===false||c.labelVisible===false)continue;const l=el('span',c.label||c.expression);l.style.color=color(c.color);l.className='note-curve-label';if(onSelect)l.onclick=()=>onSelect(i);host.append(l);}for(const err of errors)host.append(el('p',err));return host;
}
function mountGraphEditor(initial,canvas,panel,onChange,{host,selectedCurve=-1,onCurveSelect,onCurveUpdate}={}){
 let next=structuredClone(initial),valid=structuredClone(initial),selected=selectedCurve,tab='curves';const box=el('div'),tabs=el('div'),fields=el('div'),error=el('p');error.setAttribute('role','status');box.className='note-graph-settings';box.append(tabs,fields,error);panel.append(box);
 const choose=i=>{selected=i;draw();paint();onCurveSelect?.(i);};
 const paint=()=>{canvas.replaceChildren(graphView(valid,{selected,onSelect:choose,onLabelMove:(i,point)=>{selected=i;next.curves[i].labelPosition=point;apply();draw();onCurveSelect?.(i);}}));canvas.firstElementChild?.addEventListener('pointerdown',event=>{if(event.target.closest('[data-curve-index],[data-curve-label]'))return;if(event.target.closest('svg'))choose(-1);});};
 const apply=(persist=true)=>{try{validateNoteGraph(next);valid=structuredClone(next);error.textContent='';paint();if(persist){onChange({graph:structuredClone(valid)},false);onCurveUpdate?.();}return true;}catch(e){error.textContent=e.message;return false;}};
 const textField=(parent,label,value,fn,type='text')=>{const [l,n]=input(label,value,type);n.oninput=()=>{fn(type==='number'?(n.value===''?NaN:Number(n.value)):n.value);apply(false);};n.onchange=()=>{if(apply())refreshList();};parent.append(l);return n;};
 const toggle=(parent,label,value,fn)=>{const l=el('label',label),n=el('input');n.type='checkbox';n.checked=value;n.onchange=()=>{fn(n.checked);apply();};l.append(n);parent.append(l);};
 const choice=(parent,label,value,options,fn)=>{const l=el('label',label),n=el('select');for(const [v,t] of options){const o=el('option',t);o.value=v;n.append(o);}n.value=value;n.onchange=()=>{fn(n.value);apply();};l.append(n);parent.append(l);};
 let list;const refreshList=()=>{if(!list||!list.isConnected)return;list.replaceChildren();next.curves.forEach((c,i)=>{const control=btn(c.label||c.expression||'未命名函數',()=>choose(i));control.style.setProperty('--curve-color',color(c.color));control.className='note-graph-curve-choice';control.setAttribute('aria-pressed',String(i===selected));list.append(control);});};
 function draw(){tabs.replaceChildren();tabs.append(el('strong','函數'));fields.replaceChildren();list=undefined;
 {list=el('div');list.className='note-graph-curve-list';fields.append(list);refreshList();fields.append(btn('＋ 新增函數',()=>{if(next.curves.length>=50)return;next.curves.push({expression:'x',label:'',color:'#c34c42'});selected=next.curves.length-1;apply();draw();onCurveSelect?.(selected);}));const c=next.curves[selected];if(c){const field=el('div');field.className='note-graph-curve-fields';textField(field,'函數式',c.expression,v=>c.expression=v);textField(field,'標籤',c.label??'',v=>c.label=v);choice(field,'線型',c.lineStyle??(c.dashed?'dash':'solid'),[['solid','實線'],['dash','虛線'],['dot','點線']],v=>{c.lineStyle=v;delete c.dashed;});toggle(field,'顯示曲線',c.visible!==false,v=>c.visible=v);toggle(field,'顯示標籤',c.labelVisible!==false,v=>c.labelVisible=v);choice(field,'標籤位置',c.labelMode??gLabel(),[['end','曲線旁'],['legend','下方圖例'],['none','隱藏']],v=>{c.labelMode=v;});field.append(btn('重設標籤位置',()=>{delete c.labelPosition;delete c.labelPoint;delete c.labelDx;delete c.labelDy;apply();}),btn('複製曲線',()=>{if(next.curves.length>=50)return;next.curves.splice(selected+1,0,structuredClone(c));selected++;apply();draw();onCurveSelect?.(selected);}),btn('移除曲線',()=>{next.curves.splice(selected,1);selected=next.curves.length?Math.max(0,selected-1):-1;apply();draw();onCurveSelect?.(selected);}));fields.append(field);}}
 {fields.append(el('h4','座標與顯示設定'));for(const [k,l] of [['xmin','X 最小值'],['xmax','X 最大值'],['ymin','Y 最小值'],['ymax','Y 最大值'],['xTickStep','X 刻度間隔'],['yTickStep','Y 刻度間隔']])textField(fields,l,next[k]??next.tickStep??1,v=>next[k]=v,'number');for(const [k,l,old,def] of [['xAxis','X 軸','axes',true],['yAxis','Y 軸','axes',true],['xArrow','X 軸箭頭','arrows',true],['yArrow','Y 軸箭頭','arrows',true],['xTicks','X 軸刻度','ticks',true],['yTicks','Y 軸刻度','ticks',true],['xTickLabels','X 刻度數字','tickLabels',!next.compact],['yTickLabels','Y 刻度數字','tickLabels',!next.compact],['grid','背景格線','grid',true],['equalScale','等比例座標','equalScale',false],['originLabel','顯示原點','originLabel',false]])toggle(fields,l,next[k]??next[old]??def,v=>next[k]=v);const opacity=textField(fields,'格線透明度',next.gridOpacity??.13,v=>next.gridOpacity=Math.max(0,Math.min(1,v||0)),'number');opacity.min=0;opacity.max=1;opacity.step=.05;}
 }
 const gLabel=()=>next.labelMode??'legend';if(host){host.noteGraphSelected=()=>valid.curves[selected];host.noteGraphCommand=(key,value)=>{if(!next.curves[selected]||!['color','width'].includes(key))return;next.curves[selected][key]=value;apply();refreshList();};}draw();paint();
}
function shapeEditor(source,onSave,layer=false,initialType,panel){let shapes=structuredClone(source??[]);if(initialType&&noteShapeTypes.includes(initialType))shapes.push({type:initialType,points:[[2,2],[12,6]],color:'#c34c42'});const host=el('div'),list=el('div');let selected=0;host.append(list);function draw(){list.replaceChildren();if(panel&&shapes.length){selected=Math.max(0,Math.min(selected,shapes.length-1));const picker=el('select');picker.setAttribute('aria-label','選取圖形');shapes.forEach((s,i)=>{const o=el('option',(i+1)+' · '+(['線段','箭頭','矩形','橢圓','多邊形','點','註記','曲線','括號','多線段','波浪線','角度'][noteShapeTypes.indexOf(s.type)]??s.type));o.value=String(i);picker.append(o);});picker.value=String(selected);picker.onchange=()=>{selected=Number(picker.value);draw();};list.append(picker);}shapes.forEach((s,i)=>{if(panel&&i!==selected)return;const row=el('fieldset'),legend=el('legend','圖形 '+(i+1));row.append(legend);const select=el('select');for(const [j,t] of noteShapeTypes.entries()){const o=el('option',['線段','箭頭','矩形','橢圓','多邊形','點','註記','曲線','括號','多線段','波浪線','角度'][j]);o.value=t;select.append(o);}select.value=s.type;select.onchange=()=>{s.type=select.value;draw();};const [pl,pi]=input('座標（x,y；以空格分隔）',s.points.map(x=>x.join(',')).join(' '));pi.oninput=()=>{delete s.componentIds;delete s.anchor;delete s.belowComponents;s.points=pi.value.trim().split(/\s+/).map(v=>v.split(',').map(Number));};const cl=noteColorControl({value:s.color||lastNoteColor(layer?'mark':'geometry'),tool:layer?'mark':'geometry',label:'圖形顏色',onChange:value=>s.color=value});const [tl,ti]=input('文字',s.text??'');ti.oninput=()=>s.text=ti.value;const dl=el('label','線條樣式'),di=el('select');for(const [v,label] of [['solid','實線'],['dash','虛線'],['dot','點線']]){const o=el('option',label);o.value=v;di.append(o);}di.value=s.lineStyle??(s.dashed?'dash':'solid');di.onchange=()=>{s.lineStyle=di.value;delete s.dashed;};dl.append(di);const ends=el('label','端點樣式'),endSelect=el('select');for(const [v,label] of [['none','無箭頭'],['end','終點箭頭'],['start','起點箭頭'],['both','雙向箭頭']]){const o=el('option',label);o.value=v;endSelect.append(o);}const flags=noteLineEnds(s);endSelect.value=flags.start?(flags.end?'both':'start'):(flags.end?'end':'none');endSelect.onchange=()=>{s.startArrow=['start','both'].includes(endSelect.value);s.endArrow=['end','both'].includes(endSelect.value);};ends.append(endSelect);const [wl,wi]=input('線寬',s.width??1.4,'number');wi.min=.3;wi.max=8;wi.step=.1;wi.oninput=()=>s.width=Math.max(.3,Math.min(8,Number(wi.value)||1.4));const [fl,fi]=input('字級',s.fontSize??12,'number');fi.min=6;fi.max=36;fi.oninput=()=>s.fontSize=Math.max(6,Math.min(36,Number(fi.value)||12));row.append(select,pl,cl,tl,dl,...(['line','arrow'].includes(s.type)?[ends]:[]),wl,fl);if(['polygon','polyline'].includes(s.type)){const vertex=el('select');s.points.forEach((p,j)=>{const o=el('option','節點 '+(j+1));o.value=String(j);vertex.append(o);});row.append(vertex,btn('插入節點',()=>{shapes[i]=noteInsertVertex(s,Number(vertex.value));draw();}),btn('移除節點',()=>{shapes[i]=noteRemoveVertex(s,Number(vertex.value));draw();}));}row.append(btn('刪除圖形',()=>{shapes.splice(i,1);draw();}));list.append(row);});}host.prepend(el('p',layer?'座標以頁面網格為單位（左上角為 0,0）。':'座標範圍 0–100，可輸入多個點。'));host.append(btn('新增圖形',()=>{shapes.push({type:'arrow',points:layer?[[1,1],[10,5]]:[[10,10],[80,80]],color:'#c34c42'});selected=shapes.length-1;draw();}));draw();const save=()=>{shapes.forEach(validateNoteShape);onSave(shapes);};if(panel)mountDiagramForm(panel,host,save);else dialog(layer?'頁面標記':'幾何繪圖',host,save);}
function mountDiagramForm(panel,host,save){const error=el('p');error.setAttribute('role','status');const apply=btn('套用設定',()=>{try{save();error.textContent='已套用';}catch(e){error.textContent=e.message;}});apply.className='primary';panel.append(host,error,apply);}
const geometryNames=['線段','箭頭','矩形','橢圓','多邊形','點','文字','曲線','括號','多線段','波浪線','角度'];
function mountGeometry(component,host,{editable,onChange,editorPanel,toolPanel,geometrySession,selectedShape=-1,onShapeSelect,onShapeUpdate,onDeleteGroup,icon}){
 const geo=component.geometry??defaultGeometry(),height=Math.max(25,Math.min(200,Number(geo.height)||100)),view=svg('svg',{viewBox:'0 0 100 '+height,class:'note-diagram note-geometry-canvas',role:'img','aria-label':'幾何圖形'});
 host.append(view);
 let current=structuredClone(geo.shapes??[]),selected=new Set(selectedShape>=0?[selectedShape]:[]),tool='select',nodeIndex=-1,pending=[],drag=null,guide=null,defaults={color:lastNoteColor('geometry'),width:1.4,lineStyle:'solid'},settings={...geometrySnapDefaults},ratioLock=geo.ratioLock===true,scaleStyle=geo.scaleStyle!==false,rotation=0,aspectRatios={...geo.aspectRatios};
 if(geometrySession){tool=geometrySession.tool??tool;selected=new Set((geometrySession.selected??[...selected]).filter(i=>current[i]));nodeIndex=geometrySession.nodeIndex??-1;pending=structuredClone(geometrySession.pending??[]);defaults={...defaults,...geometrySession.defaults};settings={...settings,...geometrySession.settings};rotation=geometrySession.rotation??0;}
 const keepSession=()=>{if(geometrySession)Object.assign(geometrySession,{tool,selected:[...selected],nodeIndex,pending:structuredClone(pending),defaults:{...defaults},settings:{...settings},rotation});};
 const names=i=>geometryNames[noteShapeTypes.indexOf(current[i]?.type)]??'圖形';
 const ids=()=>[...(selected.size?selected:current.map((_,i)=>i))].filter(i=>current[i]&&!current[i].hidden&&!current[i].locked);
 const chosen=()=>ids().map(i=>current[i]);
 const selectionKey=()=>selected.size?chosen().map(s=>s.geometryId).sort().join('|'):'all';
 const ensureIds=()=>{for(const shape of current)if(!shape.geometryId)shape.geometryId=crypto.randomUUID();};
 const rememberRatio=box=>{if(!box?.w||!box.h)return;ensureIds();const key=selectionKey();if(!aspectRatios[key]){if(Object.keys(aspectRatios).length>=100)delete aspectRatios[Object.keys(aspectRatios)[0]];aspectRatios[key]=box.w/box.h;}};
 const scale=()=>{const m=view.getScreenCTM();return m?Math.hypot(m.a,m.b)||1:1;};
 const pointAt=e=>{const m=view.getScreenCTM();if(!m)return [0,0];const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());return [p.x,p.y];};
 const snap=(p,exclude=[],origin)=>{const result=geometrySnap(p,current.filter((_,i)=>!exclude.includes(i)),{settings,scale:scale(),origin});guide=result.kind?result.point:null;return result.point;};
 const bounds=()=>{const boxes=[];for(const i of ids()){const group=view.querySelector('[data-note-shape="'+i+'"]');const base=geometryBounds([current[i]]);if(!base)continue;
   try{const b=group?.firstElementChild?.getBBox();if(current[i].type==='text'&&b&&b.width>0){boxes.push({type:'rect',points:[[b.x,b.y],[b.x+b.width,b.y+b.height]]});continue;}}catch{}
   boxes.push({type:'rect',points:[[base.x,base.y],[base.x+base.w,base.y+base.h]]});
 }return geometryBounds(boxes);};
 const paint=()=>{
  view.replaceChildren();current.forEach((s,i)=>drawSelectableShape(view,s,i,1,!!onShapeSelect||editable&&!s.locked));
  if(!editable)return;
  const unit=scale(),g=svg('g',{class:'note-shape-controls'}),box=bounds();
  if(tool==='select'&&box){const pad=3/unit,x=box.x-pad,y=box.y-pad,w=Math.max(box.w,0)+2*pad,h=Math.max(box.h,0)+2*pad;
   g.append(svg('rect',{x,y,width:w,height:h,fill:'none',stroke:'#287cb5','stroke-width':1,'vector-effect':'non-scaling-stroke','pointer-events':'stroke','data-geometry-move':'true'}));
   for(const [key,px,py] of [['nw',x,y],['n',x+w/2,y],['ne',x+w,y],['e',x+w,y+h/2],['se',x+w,y+h],['s',x+w/2,y+h],['sw',x,y+h],['w',x,y+h/2]]){const r=5/unit;g.append(svg('rect',{x:px-r,y:py-r,width:r*2,height:r*2,fill:'white',stroke:'#287cb5','vector-effect':'non-scaling-stroke','data-geometry-resize':key,'aria-label':'縮放 '+key}));}
   const ry=y-18/unit;g.append(svg('line',{x1:x+w/2,y1:y,x2:x+w/2,y2:ry,stroke:'#287cb5','vector-effect':'non-scaling-stroke','pointer-events':'none'}),svg('circle',{cx:x+w/2,cy:ry,r:5/unit,fill:'white',stroke:'#287cb5','vector-effect':'non-scaling-stroke','data-geometry-rotate':'true','aria-label':'旋轉'}));
  }
  const s=selected.size===1?current[[...selected][0]]:null;
  if(tool==='node'&&s&&!s.locked&&!s.hidden){if(s.type==='curve')g.append(svg('polyline',{points:s.points.map(p=>p.join(',')).join(' '),fill:'none',stroke:'#287cb5','stroke-dasharray':'3 3','pointer-events':'none','vector-effect':'non-scaling-stroke'}));s.points.forEach(([x,y],i)=>g.append(svg('circle',{cx:x,cy:y,r:6/unit,fill:i===nodeIndex?'#287cb5':'white',stroke:'#287cb5','stroke-width':1.5,'vector-effect':'non-scaling-stroke','data-note-point':i,'aria-label':'節點 '+(i+1)})));}
  view.append(g);
  if(pending.length){const preview=svg('g',{'pointer-events':'none'});preview.append(svg('polyline',{points:pending.map(p=>p.join(',')).join(' '),fill:'none',stroke:defaults.color,'stroke-width':1,'stroke-dasharray':'2 2'}));pending.forEach(([x,y])=>preview.append(svg('circle',{cx:x,cy:y,r:2/unit,fill:defaults.color})));view.append(preview);}
  if(guide){const [x,y]=guide;view.append(svg('path',{d:'M'+(x-9/unit)+' '+y+'H'+(x+9/unit)+'M'+x+' '+(y-9/unit)+'V'+(y+9/unit),stroke:'#1688ff','stroke-width':2,'vector-effect':'non-scaling-stroke','pointer-events':'none'}));}
 };
 const save=()=>{ensureIds();current.forEach(validateNoteShape);onChange({geometry:{...geo,shapes:structuredClone(current),ratioLock,scaleStyle,aspectRatios}},false);};
 const refresh=()=>{keepSession();paint();drawPanel();drawTools();onShapeSelect?.(selected.size===1?[...selected][0]:-1);onShapeUpdate?.();};
 const mutate=fn=>{const original=structuredClone(current);try{fn();current.forEach(validateNoteShape);if(JSON.stringify(original)!==JSON.stringify(current))save();}catch{current=original;}refresh();};
 const choose=(i,multi=false)=>{nodeIndex=-1;if(!['select','node'].includes(tool)){tool='select';pending=[];guide=null;view.dataset.drawing='false';}if(i<0)selected.clear();else if(multi){if(selected.has(i))selected.delete(i);else selected.add(i);}else{const group=tool==='node'?null:current[i]?.group;selected=new Set(group?current.flatMap((s,j)=>s.group===group?[j]:[]):[i]);}refresh();};
 const add=s=>{validateNoteShape(s);current.push(s);tool='select';view.dataset.drawing='false';pending=[];guide=null;selected=new Set([current.length-1]);save();refresh();};
 const finishPoints=()=>{if(pending.length>=(tool==='polyline'?2:3))add({type:tool,points:pending.slice(),...defaults});};
 const panel=el('div');panel.className='note-geometry-layers';if(editorPanel)editorPanel.append(panel);
 const drawPanel=()=>{
  if(!editorPanel||!editable)return;
  const toolbar=el('div');
  toolbar.className='note-geometry-layer-tools';
  const all=btn('選取全部圖形',()=>choose(-1));
  all.disabled=!current.length;
  toolbar.append(all);
  const list=el('ul');
  list.className='note-geometry-layer-list';
  panel.replaceChildren(toolbar,list);
  current.forEach((shape,i)=>{
   const name=names(i);
   const row=el('li');
   row.className='note-geometry-layer-row';
   row.dataset.selected=String(selected.has(i));
   row.dataset.hidden=String(Boolean(shape.hidden));
   const pick=btn(name,()=>choose(i));
   pick.className='note-geometry-layer-name';
   pick.setAttribute('aria-pressed',String(selected.has(i)));
   const swatch=el('span');
   swatch.className='note-geometry-layer-swatch';
   swatch.style.backgroundColor=color(shape.color);
   swatch.setAttribute('aria-hidden','true');
   pick.prepend(swatch);

   const iconButton=(label,glyph,fallback,action)=>{
    const control=btn(icon?'':fallback,action);
    control.className='note-geometry-layer-icon';
    control.title=label;
    control.setAttribute('aria-label',label);
    icon?.(control,glyph);
    return control;
   };
   const multi=iconButton('多選：'+name,'checkbox','✓',()=>choose(i,true));
   multi.setAttribute('aria-pressed',String(selected.has(i)));
   const visibility=iconButton((shape.hidden?'顯示':'隱藏')+'：'+name,shape.hidden?'hide':'show',
    shape.hidden?'○':'●',()=>mutate(()=>{shape.hidden=!shape.hidden;}));
   const lock=iconButton((shape.locked?'解鎖':'鎖定')+'：'+name,shape.locked?'lock':'unlock',
    shape.locked?'▣':'□',()=>mutate(()=>{shape.locked=!shape.locked;}));
   const {menu,actions}=createActionMenu(name+'的圖層操作',{compact:true,icon});
   const action=(label,glyph,handler,disabled=false)=>{
    const control=btn(label,()=>{closeActionMenu(actions);handler();});
    control.disabled=disabled;
    icon?.(control,glyph);
    actions.append(control);
    return control;
   };
   const order=delta=>mutate(()=>{
    const j=i+delta;
    if(j<0||j>=current.length)return;
    [current[i],current[j]]=[current[j],current[i]];
    selected=new Set([...selected].map(k=>k===i?j:k===j?i:k));
   });
   action('移至上層','up',()=>order(1),shape.locked||i===current.length-1);
   action('移至下層','down',()=>order(-1),shape.locked||i===0);
   action('複製','copy',()=>mutate(()=>{
    const {group,geometryId,...copy}=structuredClone(shape);
    current.splice(i+1,0,geometryTransform(copy,{dx:2,dy:2}));
    selected=new Set([i+1]);
   }),shape.locked);
   action('刪除','delete',()=>mutate(()=>{
    current.splice(i,1);
    selected=new Set([...selected].filter(k=>k!==i).map(k=>k>i?k-1:k));
   }),shape.locked).dataset.danger='true';
   row.append(pick,multi,visibility,lock,menu);
   list.append(row);
  });
  if(onDeleteGroup){
   const remove=btn('刪除整組幾何圖形',onDeleteGroup);
   remove.className='note-geometry-group-delete';
   panel.append(remove);
  }
 };
 const drawTools=()=>{if(!toolPanel||!editable)return;toolPanel.replaceChildren();for(const [key,label] of [['select','選取／變換'],['node','編輯節點'],...noteShapeTypes.map((t,i)=>[t,geometryNames[i]])]){const b=btn(label,()=>host.noteGeometryCommand('tool',key));b.setAttribute('aria-pressed',String(tool===key));toolPanel.append(b);}};
 if(!editable){if(onShapeSelect)view.addEventListener('pointerdown',e=>{const hit=e.target.closest('[data-note-shape]');if(hit){e.preventDefault();e.stopPropagation();onShapeSelect(Number(hit.dataset.noteShape));}});paint();return;}
 view.dataset.shapeEditing='true';view.dataset.drawing=String(!['select','node'].includes(tool));
 host.noteGeometryState=()=>({tool,style:['select','node'].includes(tool)?chosen()[0]??defaults:defaults,count:ids().length,selection:selected.size===0?'group':selected.size>1?'multi':tool==='node'?'node':current[[...selected][0]]?.type,box:bounds(),settings:{...settings},ratioLock,scaleStyle,rotation,nodeIndex});
 const transformSelection=options=>{const set=new Set(ids());current=current.map((s,i)=>set.has(i)?geometryTransform(s,{...options,scaleStyle}):s);};
 host.noteGeometryDeleteSelection=()=>{if(!selected.size)return false;if(selected.size>1){const modal=el('dialog');modal.className='interface-dialog note-dialog';modal.append(el('h2','刪除選取的圖層？'),btn('取消',()=>modal.close()),btn('刪除',()=>{modal.close();mutate(()=>{const targets=new Set(ids());current=current.filter((_,i)=>!targets.has(i));selected.clear();});}));modal.onclose=()=>modal.remove();document.body.append(modal);modal.showModal();return true;}mutate(()=>{const targets=new Set(ids());current=current.filter((_,i)=>!targets.has(i));selected.clear();});return true;};
 host.noteGeometryCommand=(key,v)=>{
  if(key==='tool'){tool=v;pending=[];guide=null;nodeIndex=-1;view.dataset.drawing=String(!['select','node'].includes(tool));refresh();return;}
  if(key==='finish'){finishPoints();return;}
  if(key==='snap'){settings[v]=!settings[v];refresh();return;}
  if(key==='snapAll'){settings=Object.fromEntries(Object.keys(settings).map(k=>[k,v]));refresh();return;}
  if(key==='ratioLock'){ratioLock=!ratioLock;save();refresh();return;}
  if(key==='scaleStyle'){scaleStyle=!scaleStyle;save();refresh();return;}
  if(key==='resetRatio'){const b=bounds(),ratio=aspectRatios[selectionKey()];if(b&&ratio&&b.w&&b.h)mutate(()=>transformSelection({origin:[b.x,b.y],sy:b.w/ratio/b.h}));return;}
  if(['color','fill','width','lineStyle','fontSize','text','startArrow','endArrow'].includes(key)){const targets=ids();if(!['select','node'].includes(tool)||!targets.length){defaults[key]=v;refresh();return;}mutate(()=>{targets.forEach(i=>{if(key==='fill'&&!['rect','ellipse','polygon'].includes(current[i].type))return;current[i][key]=v;if(key==='lineStyle')delete current[i].dashed;});});return;}
  if(key==='coordinates'){const i=[...selected][0];if(selected.size===1&&!current[i]?.locked)mutate(()=>{const {outline,...s}=current[i];current[i]=validateNoteShape({...s,points:v});});return;}
  if(key==='vertex'){const i=[...selected][0];if(selected.size===1&&!current[i]?.locked)mutate(()=>{current[i]=(v==='insert'?noteInsertVertex:noteRemoveVertex)(current[i],Math.max(0,nodeIndex));});return;}
  if(key==='group'||key==='ungroup'){mutate(()=>{const group=crypto.randomUUID();for(const i of ids())if(key==='group')current[i].group=group;else delete current[i].group;});return;}
  if(key==='align'){mutate(()=>{const targets=ids();const next=geometryAlign(targets.map(i=>current[i]),v);targets.forEach((i,j)=>current[i]=next[j]);});return;}
  const b=bounds();if(!b||!Number.isFinite(v))return;
  if(key==='x'||key==='y')mutate(()=>transformSelection(key==='x'?{dx:v-b.x}:{dy:v-b.y}));
  if(key==='w'||key==='h'){const factor=v/b[key];if(factor>0&&Number.isFinite(factor)){rememberRatio(b);mutate(()=>transformSelection({origin:[b.x,b.y],sx:key==='w'||ratioLock?factor:1,sy:key==='h'||ratioLock?factor:1}));}}
  if(key==='rotation')mutate(()=>{transformSelection({origin:[b.x+b.w/2,b.y+b.h/2],angle:v-rotation});rotation=v;});
 };
 view.addEventListener('pointerdown',e=>{
  if(e.button!==0||!e.isPrimary||drag)return;
  const hit=e.target.closest('[data-note-shape]'),handle=e.target.closest('[data-note-point]'),resize=e.target.closest('[data-geometry-resize]'),rotate=e.target.closest('[data-geometry-rotate]');
  e.preventDefault();e.stopPropagation();const raw=pointAt(e);
  if(['select','node'].includes(tool)){
   if(handle&&selected.size===1){nodeIndex=Number(handle.dataset.notePoint);drag={kind:'node',index:nodeIndex,targets:ids()};}
   else if(resize||rotate){const box=bounds();if(!box)return;drag={kind:resize?'resize':'rotate',handle:resize?.dataset.geometryResize,box,targets:ids()};}
   else if(e.target.closest('[data-geometry-move]')){drag={kind:'move',targets:ids(),box:bounds()};}
   else if(hit){const i=Number(hit.dataset.noteShape);if(e.shiftKey){choose(i,true);return;}if(!selected.has(i))choose(i);if(current[i].locked||tool==='node')return;drag={kind:'move',targets:ids(),box:bounds()};}
   else{choose(-1);return;}
   if(!drag.targets.length){drag=null;return;}if(drag.kind==='resize')rememberRatio(drag.box);Object.assign(drag,{id:e.pointerId,start:raw,original:structuredClone(current)});view.setPointerCapture(e.pointerId);return;
  }
  const p=snap(raw,[],pending.at(-1));
  if(['polygon','polyline','angle'].includes(tool)){pending.push(p);keepSession();if(tool==='angle'&&pending.length===3)finishPoints();else paint();return;}
  if(tool==='point'||tool==='text'){const s=noteShapeFromDrag(tool,p,p,defaults);if(tool==='text')s.text='文字';add(s);return;}
  drag={kind:'draw',id:e.pointerId,start:p};view.setPointerCapture(e.pointerId);
 });
 const updateDrag=e=>{
  const d=drag,raw=pointAt(e);
  if(d.kind==='draw'){const p=snap(raw,[],d.start);paint();const g=svg('g',{'pointer-events':'none',opacity:.65});drawShape(g,noteShapeFromDrag(tool,d.start,p,defaults));view.append(g);return p;}
  current=d.original;const targets=new Set(d.targets);if(Math.hypot(raw[0]-d.start[0],raw[1]-d.start[1])*scale()<1){guide=null;paint();return;}
  if(d.kind==='node'){const i=d.targets[0],s=d.original[i],p=snap(raw,d.targets,s.points[d.index===0?1:0]);try{current=current.map((shape,j)=>i===j?geometryMoveNode(s,d.index,p):shape);}catch{current=d.original;}}
  else {let opts;const {box:b}=d;
   if(d.kind==='move'){const delta=raw.map((v,i)=>v-d.start[i]),anchors=[[b.x,b.y],[b.x+b.w/2,b.y+b.h/2],[b.x+b.w,b.y+b.h],...d.targets.flatMap(i=>d.original[i].points)];let best;for(const anchor of anchors){const target=anchor.map((v,i)=>v+delta[i]),result=geometrySnap(target,d.original.filter((_,i)=>!targets.has(i)),{settings,scale:scale()});if(result.kind&&(!best||result.distance<best.distance))best={...result,target};}guide=best?.point??null;opts={dx:delta[0]+(best?best.point[0]-best.target[0]:0),dy:delta[1]+(best?best.point[1]-best.target[1]:0)};}
   else if(d.kind==='resize'){const handle=d.handle,anchor=[handle.includes('w')?b.x:handle.includes('e')?b.x+b.w:b.x+b.w/2,handle.includes('n')?b.y:handle.includes('s')?b.y+b.h:b.y+b.h/2],target=anchor.map((v,i)=>v+raw[i]-d.start[i]);opts=geometryResize(b,handle,snap(target,d.targets),ratioLock?'locked':e.shiftKey);}
   else{const origin=[b.x+b.w/2,b.y+b.h/2],a=p=>Math.atan2(p[1]-origin[1],p[0]-origin[0]);let angle=(a(raw)-a(d.start))*180/Math.PI;if(settings.angle&&Math.abs(angle-Math.round(angle/45)*45)<5)angle=Math.round(angle/45)*45;opts={origin,angle};}
   try{current=current.map((s,i)=>targets.has(i)?geometryTransform(s,{...opts,scaleStyle}):s);}catch{current=d.original;}
  }
  paint();
 };
 view.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId){e.preventDefault();updateDrag(e);}});
 const end=(e,cancel=false)=>{if(drag?.id!==e.pointerId)return;const d=drag;let p;if(!cancel) p=updateDrag(e);drag=null;guide=null;if(view.hasPointerCapture(e.pointerId))view.releasePointerCapture(e.pointerId);if(d.kind==='draw'){if(!cancel&&Math.hypot(p[0]-d.start[0],p[1]-d.start[1])>=.5)add(noteShapeFromDrag(tool,d.start,p,defaults));else paint();return;}if(cancel)current=d.original;else if(JSON.stringify(current)!==JSON.stringify(d.original))save();refresh();};
 view.addEventListener('pointerup',e=>end(e));view.addEventListener('pointercancel',e=>end(e,true));view.addEventListener('lostpointercapture',e=>end(e,true));view.addEventListener('click',e=>e.stopPropagation());paint();drawPanel();drawTools();
 queueMicrotask(()=>{if(view.isConnected)paint();});
}
export function renderNoteDiagram(component,{editable,onChange,editorPanel,selectedCurve,onCurveSelect,onCurveUpdate,selectedShape,onShapeSelect,onShapeUpdate,toolPanel,geometrySession,onDeleteGroup,icon}){const host=el('section');host.className='character-component note-component';if(component.showTitle!==false&&component.title)host.append(el('h3',component.title));if(component.type==='note_graph'){const g=component.graph??defaultGraph(),canvas=el('div');canvas.className='note-graph-canvas';canvas.append(graphView(g,{onSelect:onCurveSelect}));host.append(canvas);if(editable&&editorPanel)mountGraphEditor(g,canvas,editorPanel,onChange,{host,selectedCurve,onCurveSelect,onCurveUpdate});}
 else mountGeometry(component,host,{editable,onChange,editorPanel,toolPanel,geometrySession,selectedShape,onShapeSelect,onShapeUpdate,onDeleteGroup,icon});return host;}
export function mountNoteAnnotations(grid,shapes=[],options={}){
 const layer=svg('svg',{class:'note-annotation-layer','aria-label':'頁面標記'});grid.append(layer);
 let current=structuredClone(shapes),handles,gesture=null,preview;
 const unit=()=>grid.characterGrid?.unit??grid.clientWidth/72;
 const position=event=>notePointOnGrid(event.clientX,event.clientY,layer.getBoundingClientRect(),grid.clientWidth/unit(),grid.clientHeight/unit());
 const paint=next=>{current=next;const u=unit();if(!u||!grid.clientHeight)return;layer.dataset.shapeUnit=String(u);layer.setAttribute('viewBox','0 0 '+grid.clientWidth+' '+grid.clientHeight);layer.replaceChildren();current.forEach((s,i)=>drawSelectableShape(layer,s,i,u,options.select));handles?.refresh();};
 // Only the legacy migration path inspects component/formula bounds.
 const draw=()=>{if(gesture)return;const u=unit();if(!u||!grid.clientHeight||!grid.characterGrid?.placed)return;
  if(current.some(s=>s.anchor||s.componentIds||s.belowComponents)){
   const formulaBoxes=new Map(),bounds=grid.getBoundingClientRect(),scale=bounds.width/(grid.characterGrid.width||grid.clientWidth)||1;
   for(const cell of grid.querySelectorAll(':scope > .character-grid-cell[data-component-id]'))formulaBoxes.set(cell.dataset.componentId,[...cell.querySelectorAll('.note-runs .note-math-atom')].map(atom=>{const r=atom.getBoundingClientRect();return {x:(r.left-bounds.left)/scale/u,y:(r.top-bounds.top)/scale/u,w:r.width/scale/u,h:r.height/scale/u};}));
   current=current.map(s=>independentNoteShape(s,grid.characterGrid.placed,formulaBoxes));options.onLegacyResolved?.(current);
  }
  paint(current);
 };
 if(options.select){layer.dataset.shapeEditing='true';handles=mountShapeHandles(layer,()=>current,paint,position,options.onChange??(()=>{}),{initial:options.selected,onSelect:options.onSelect});}
 const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(draw);observer?.observe(grid);grid.addEventListener('note-layout',draw);queueMicrotask(draw);
 if(options.tool&&options.tool!=='text'&&noteShapeTypes.includes(options.tool)){
  layer.dataset.drawing='true';
  const constrain=(event)=>{const p=position(event),q=noteConstrainPoint(gesture.start,p,options.tool,event.shiftKey||options.constrain===true);return [Math.max(0,Math.min(grid.clientWidth/unit(),q[0])),Math.max(0,Math.min(grid.clientHeight/unit(),q[1]))];};
  const paintPreview=point=>{preview?.remove();preview=svg('g',{opacity:.7});layer.append(preview);drawShape(preview,noteShapeFromDrag(options.tool,gesture.start,point,options.style),unit());};
  layer.addEventListener('pointerdown',event=>{if(event.button!==0||gesture)return;event.preventDefault();event.stopPropagation();gesture={start:position(event),id:event.pointerId};layer.setPointerCapture?.(event.pointerId);paintPreview(gesture.start);});
  layer.addEventListener('pointermove',event=>{if(gesture&&event.pointerId===gesture.id)paintPreview(constrain(event));});
  const finish=(event,cancel=false)=>{if(!gesture||event.pointerId!==gesture.id)return;const point=constrain(event),first=gesture.start;gesture=null;preview?.remove();preview=null;if(layer.hasPointerCapture(event.pointerId))layer.releasePointerCapture(event.pointerId);if(!cancel&&Math.hypot(point[0]-first[0],point[1]-first[1])>=.5)options.onChange?.([...current,noteShapeFromDrag(options.tool,first,point,options.style)]);};
  layer.addEventListener('pointerup',event=>finish(event));layer.addEventListener('pointercancel',event=>finish(event,true));layer.addEventListener('lostpointercapture',event=>finish(event,true));
 }
 return observer;
}
export function editNoteAnnotations(shapes,onSave,initialType,panel){shapeEditor(shapes,onSave,true,initialType,panel);}
