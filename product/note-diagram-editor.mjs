import {createActionMenu,closeActionMenu} from './action-menu.mjs';
import {geometrySnapDefaults,geometryBounds,geometryTransform,geometryResize,geometrySnap,geometryAlign,geometryMoveEditableVertex,geometryChangeVertex,geometrySetVertexCount,geometryVertexCount,geometryRegularShape,geometryLineStyle,geometryWavePath,geometryEditableVertices,isGeometryLine,isGeometryClosed} from './note-geometry.mjs';
import {noteColorControl,lastNoteColor} from './note-colors.mjs';
import {defaultGraph,defaultGeometry,graphSegments,validateNoteShape,noteShapeTypes,noteGraphTicks,noteCurveLabelPoint,noteShapeFromDrag,notePointOnGrid,noteAnnotationPoints,noteBracePath,independentNoteShape,moveNoteShapePoint,noteLineEnds,noteConstrainPoint,noteInsertVertex,noteRemoveVertex,noteGraphFrame,noteGraphProject,noteGraphUnproject,validateNoteGraph} from './note-diagrams.mjs';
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
 else if(s.type==='polyline'||s.type==='wave'){
  const points=s.type==='wave'?geometryWavePath(p,Math.max(.7,scale*.15)):p;
  n=svg('polyline',{...attrs,points:points.map(point=>point.join(',')).join(' ')});
 }
 else if(s.type==='angle'){const u=Math.atan2(a[1]-b[1],a[0]-b[0]),v=Math.atan2(c[1]-b[1],c[0]-b[0]),delta=((v-u+3*Math.PI)%(2*Math.PI))-Math.PI,r=Math.min(Math.hypot(a[0]-b[0],a[1]-b[1]),Math.hypot(c[0]-b[0],c[1]-b[1]))*.3;n=svg('path',{...attrs,d:'M'+[b[0]+r*Math.cos(u),b[1]+r*Math.sin(u)].join(' ')+' A'+r+' '+r+' 0 0 '+(delta>0?1:0)+' '+[b[0]+r*Math.cos(u+delta),b[1]+r*Math.sin(u+delta)].join(' ')});}
 else if(s.type==='polygon')n=svg('polygon',{...attrs,points:p.map(x=>x.join(',')).join(' ')});
 else if(s.type==='curve'||s.type==='brace')n=svg('path',{...attrs,d:s.type==='curve'?'M'+a.join(' ')+' Q'+b.join(' ')+' '+c.join(' '):noteBracePath(a,b)});
 else n=svg('line',{...attrs,x1:a[0],y1:a[1],x2:b[0],y2:b[1]});
 if(isGeometryLine(s.type)&&p.length>=2){
  const ends=noteLineEnds(s);
  const head=(from,to)=>{
   const angle=Math.atan2(to[1]-from[1],to[0]-from[0]),size=(s.arrowSize??4)*(scale===1?1:scale*.55/4);
   const arm=offset=>[to[0]-size*Math.cos(angle+offset),to[1]-size*Math.sin(angle+offset)].join(' ');
   root.append(svg('path',{...attrs,'stroke-dasharray':'none',d:'M'+arm(-.5)+' L'+to.join(' ')+' L'+arm(.5)}));
  };
  if(ends.start)head(b,a);
  if(ends.end)head(p.at(-2),p.at(-1));
 }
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
 const errors=[],labels=[];for(const [i,curve] of (g.curves??[]).entries()){if(curve.visible===false)continue;try{const parts=graphSegments(curve.expression,g);for(const part of parts){const points=part.map(([a,b])=>x(a)+','+y(b)).join(' '),width=Number(curve.width)||1.6,style=curve.lineStyle??(curve.dashed?'dash':'solid');body.append(svg('polyline',{points,stroke:color(curve.color),'stroke-width':width+(i===selected?.8:0),fill:'none',...(style==='dash'?{'stroke-dasharray':'5 4'}:style==='dot'?{'stroke-dasharray':'1 4','stroke-linecap':'round'}:{})}));if(onSelect){const hit=svg('polyline',{points,stroke:'transparent','stroke-width':18,'vector-effect':'non-scaling-stroke',fill:'none','pointer-events':'stroke','data-curve-index':i});hit.onpointerdown=event=>{if(!event.isPrimary||event.button!==0||event.shiftKey)return;event.preventDefault();event.stopPropagation();onSelect(i);};body.append(hit);}}
 if((curve.labelMode??g.labelMode)==='end'&&curve.label&&curve.labelVisible!==false){const pt=Array.isArray(curve.labelPoint)?curve.labelPoint:noteCurveLabelPoint(parts,g,curve.labelSide);if(pt){const manual=Array.isArray(curve.labelPosition),p=manual?noteGraphProject(g,curve.labelPosition):[x(pt[0])+Number(curve.labelDx??-3),y(pt[1])+Number(curve.labelDy??-5)],label=svg('text',{x:Math.max(12,Math.min(307,p[0])),y:Math.max(11,Math.min(214,p[1])),'font-size':curve.labelSize??11,'text-anchor':curve.labelSide==='left'?'start':'end',fill:color(curve.color),'data-curve-label':i});label.textContent=curve.label;labels.push(label);if(onLabelMove){let drag=null;label.onpointerdown=event=>{event.preventDefault();event.stopPropagation();drag={id:event.pointerId,x:event.clientX,y:event.clientY};label.setPointerCapture(event.pointerId);};const pos=event=>{const pt=new DOMPoint(event.clientX,event.clientY).matrixTransform(root.getScreenCTM().inverse());return [Math.max(12,Math.min(307,pt.x)),Math.max(11,Math.min(214,pt.y))];};label.onpointermove=event=>{if(drag?.id!==event.pointerId)return;const [a,b]=pos(event);label.setAttribute('x',a);label.setAttribute('y',b);};label.onpointerup=event=>{if(drag?.id!==event.pointerId)return;const moved=Math.hypot(event.clientX-drag.x,event.clientY-drag.y)>3;drag=null;if(moved)onLabelMove(i,noteGraphUnproject(g,pos(event)));else onSelect?.(i);};label.onpointercancel=()=>{drag=null;onSelect?.(i);};}}}
 }catch(e){errors.push(curve.expression+'：'+e.message);}}
 root.append(...labels);const host=el('div');host.append(root);for(const [i,c] of (g.curves??[]).entries()){if((c.labelMode??g.labelMode??'legend')!=='legend'||c.visible===false||c.labelVisible===false)continue;const l=el('span',c.label||c.expression);l.style.color=color(c.color);l.className='note-curve-label';if(onSelect)l.onclick=()=>onSelect(i);host.append(l);}for(const err of errors)host.append(el('p',err));return host;
}
function mountGraphEditor(initial,canvas,panel,onChange,{host,selectedCurve=-1,onCurveSelect,onCurveUpdate,icon}){
 let graph=structuredClone(initial);
 let selected=graph.curves[selectedCurve]?selectedCurve:graph.curves.length===1?0:-1;
 const list=el('div');
 list.className='note-graph-curve-list';
 const error=el('p');
 error.className='note-graph-error';
 error.setAttribute('role','status');
 const add=btn('＋ 新增函數',()=>{
  if(!change(draft=>draft.curves.push({expression:'x',label:'',color:'#c34c42'})))return;
  choose(graph.curves.length-1);
  list.querySelector('.note-graph-formula input')?.focus({preventScroll:true});
 });
 add.className='note-graph-add';
 panel.append(add,error,list);

 const paint=(preview=graph)=>{
  canvas.replaceChildren(graphView(preview,{
   selected,onSelect:choose,
   onLabelMove:(i,point)=>{
    change(draft=>{draft.curves[i].labelPosition=point;});
    choose(i);
   },
  }));
  canvas.firstElementChild?.addEventListener('pointerdown',event=>{
   if(!event.isPrimary||event.button!==0||event.shiftKey||event.target.closest('[data-curve-index],[data-curve-label]'))return;
   if(event.target.closest('svg'))choose(-1);
  });
 };
 function change(update,persist=true){
  const draft=structuredClone(graph);
  update(draft);
  try{validateNoteGraph(draft);}catch(e){
   error.textContent=e.message;
   paint();
   return;
  }
  error.textContent='';
  if(persist){
   graph=draft;
   onChange({graph:structuredClone(graph)},false);
   onCurveUpdate?.();
  }
  paint(draft);
  return true;
 }
 function choose(index){
  for(const field of list.querySelectorAll('input[data-graph-draft]'))field.commitGraphEdit();
  selected=index;
  error.textContent='';
  renderCurves();
  paint();
  onCurveSelect?.(index);
 }
 const details=(label)=>{
  const group=el('details');
  group.append(el('summary',label));
  return group;
 };
 const textField=(parent,label,value,update,{type='text',min,step,subtitle=label,onCommit}={})=>{
  const [field,control]=input(label,value,type);
  control.setAttribute('aria-label',subtitle);
  if(type==='number')control.step=step??'any';
  if(min!=null)control.min=min;
  const apply=persist=>{
   const value=type==='number'?control.valueAsNumber:control.value;
   if(change(draft=>update(draft,value),persist)&&persist)onCommit?.();
  };
  control.oninput=()=>{
   control.dataset.graphDraft='';
   apply(false);
  };
  control.commitGraphEdit=()=>{
   if(!Object.hasOwn(control.dataset,'graphDraft'))return;
   delete control.dataset.graphDraft;
   apply(true);
  };
  control.onchange=control.commitGraphEdit;
  control.onkeydown=event=>{if(event.key==='Enter')control.blur();};
  parent.append(field);
  return field;
 };
 const toggle=(parent,label,active,update)=>{
  const caption=el('label',label),control=el('input');
  control.type='checkbox';
  control.checked=active;
  control.onchange=()=>change(draft=>update(draft,control.checked));
  caption.append(control);
  parent.append(caption);
 };
 function renderCurves(){
  list.replaceChildren();
  add.disabled=graph.curves.length>=50;
  graph.curves.forEach((curve,i)=>{
   const row=el('div'),tools=el('div');
   row.className='note-graph-curve';
   tools.className='note-graph-curve-row';
   const title=()=>String(graph.curves[i].expression??'');
   const select=btn(title(),()=>choose(i));
   select.className='note-graph-curve-choice';
   select.setAttribute('aria-pressed',String(i===selected));
   select.style.setProperty('--curve-color',color(curve.color));
   const visibility=btn('',()=>{
    change(draft=>{draft.curves[i].visible=draft.curves[i].visible===false;});
    syncVisibility();
   });
   visibility.className='note-graph-curve-icon';
   const syncVisibility=()=>{
    const hidden=graph.curves[i].visible===false;
    const label=(hidden?'顯示':'隱藏')+'曲線';
    visibility.title=label;
    visibility.setAttribute('aria-label',label+' '+title());
    visibility.textContent=icon?'':hidden?'○':'●';
    icon?.(visibility,hidden?'hide':'show');
    row.dataset.hidden=String(hidden);
   };
   syncVisibility();
   const {menu,trigger,actions}=createActionMenu(title()+' 的曲線操作',{compact:true,icon});
   const copy=btn('複製曲線',()=>{
    closeActionMenu(actions);
    if(change(draft=>draft.curves.splice(i+1,0,structuredClone(draft.curves[i]))))choose(i+1);
   });
   copy.disabled=graph.curves.length>=50;
   const remove=btn('移除曲線',()=>{
    closeActionMenu(actions);
    if(change(draft=>draft.curves.splice(i,1))){
     choose(selected===i?Math.min(i,graph.curves.length-1):selected>i?selected-1:selected);
    }
   });
   remove.dataset.danger='true';
   icon?.(copy,'copy');
   icon?.(remove,'delete');
   actions.append(copy,remove);
   tools.append(select,visibility,menu);
   row.append(tools);
   list.append(row);
   if(i!==selected)return;
   const formula=textField(row,'y =',title().replace(/^\s*y\s*=\s*/,''),(draft,value)=>{
    draft.curves[i].expression=value.trim().replace(/^y\s*=\s*/,'');
   },{subtitle:'函數式',onCommit:()=>{
    select.textContent=title();
    trigger.setAttribute('aria-label',title()+' 的曲線操作');
    actions.setAttribute('aria-label',title()+' 的曲線操作');
    syncVisibility();
   }});
   formula.className='note-graph-formula';
   const label=details('標籤');
   const form=el('div');
   form.className='note-graph-fields';
   textField(form,'標籤文字',curve.label??'',(draft,value)=>{draft.curves[i].label=value;});
   const placement=el('label','顯示位置'),choice=el('select');
   for(const [value,name] of [['end','曲線旁'],['legend','下方圖例'],['none','隱藏']]){
    const option=el('option',name);option.value=value;choice.append(option);
   }
   choice.value=curve.labelVisible===false?'none':curve.labelMode??graph.labelMode??'legend';
   choice.onchange=()=>change(draft=>{
    draft.curves[i].labelVisible=choice.value!=='none';
    if(choice.value!=='none')draft.curves[i].labelMode=choice.value;
   });
   placement.append(choice);
   form.append(placement,btn('重設標籤位置',()=>change(draft=>{
    for(const key of ['labelPosition','labelPoint','labelDx','labelDy'])delete draft.curves[i][key];
   })));
   label.append(form);
   row.append(label);
  });
 }

 const bounds=details('座標範圍'),boundsFields=el('div');
 boundsFields.className='note-graph-fields note-graph-number-grid';
 for(const [key,label] of [['xmin','X 最小值'],['xmax','X 最大值'],['ymin','Y 最小值'],['ymax','Y 最大值'],
  ['xTickStep','X 刻度間隔'],['yTickStep','Y 刻度間隔']]){
  textField(boundsFields,label,graph[key]??graph.tickStep??1,(draft,value)=>{draft[key]=value;},{type:'number'});
 }
 bounds.append(boundsFields);
 const display=details('座標顯示'),displayFields=el('div');
 displayFields.className='note-graph-fields';
 for(const [key,label,legacy,fallback] of [
  ['xAxis','X 軸','axes',true],['yAxis','Y 軸','axes',true],['xArrow','X 軸箭頭','arrows',true],
  ['yArrow','Y 軸箭頭','arrows',true],['xTicks','X 軸刻度','ticks',true],['yTicks','Y 軸刻度','ticks',true],
  ['xTickLabels','X 刻度數字','tickLabels',!graph.compact],['yTickLabels','Y 刻度數字','tickLabels',!graph.compact],
  ['grid','背景格線','grid',true],['equalScale','等比例座標','equalScale',false],['originLabel','顯示原點','originLabel',false],
 ]){
  toggle(displayFields,label,graph[key]??graph[legacy]??fallback,(draft,value)=>{draft[key]=value;});
 }
 textField(displayFields,'格線透明度',graph.gridOpacity??.13,(draft,value)=>{
  draft.gridOpacity=Math.max(0,Math.min(1,value));
 },{type:'number',min:0,step:.05});
 display.append(displayFields);
 panel.append(bounds,display);

 host.noteGraphSelected=()=>graph.curves[selected];
 host.noteGraphCommand=(key,value)=>{
  if(!graph.curves[selected]||!['color','width','lineStyle'].includes(key))return;
  change(draft=>{
   const curve=draft.curves[selected];
   curve[key]=value;
   if(key==='lineStyle')delete curve.dashed;
  });
  list.querySelector('.note-graph-curve-choice[aria-pressed=true]')?.style.setProperty('--curve-color',color(graph.curves[selected].color));
 };
 renderCurves();
 paint();
}
function shapeEditor(source,onSave,layer=false,initialType,panel){let shapes=structuredClone(source??[]);if(initialType&&noteShapeTypes.includes(initialType))shapes.push({type:initialType,points:[[2,2],[12,6]],color:'#c34c42'});const host=el('div'),list=el('div');let selected=0;host.append(list);function draw(){list.replaceChildren();if(panel&&shapes.length){selected=Math.max(0,Math.min(selected,shapes.length-1));const picker=el('select');picker.setAttribute('aria-label','選取圖形');shapes.forEach((s,i)=>{const o=el('option',(i+1)+' · '+(['線段','箭頭','矩形','橢圓','多邊形','點','註記','曲線','括號','多線段','波浪線','角度'][noteShapeTypes.indexOf(s.type)]??s.type));o.value=String(i);picker.append(o);});picker.value=String(selected);picker.onchange=()=>{selected=Number(picker.value);draw();};list.append(picker);}shapes.forEach((s,i)=>{if(panel&&i!==selected)return;const row=el('fieldset'),legend=el('legend','圖形 '+(i+1));row.append(legend);const select=el('select');for(const [j,t] of noteShapeTypes.entries()){const o=el('option',['線段','箭頭','矩形','橢圓','多邊形','點','註記','曲線','括號','多線段','波浪線','角度'][j]);o.value=t;select.append(o);}select.value=s.type;select.onchange=()=>{s.type=select.value;draw();};const [pl,pi]=input('座標（x,y；以空格分隔）',s.points.map(x=>x.join(',')).join(' '));pi.oninput=()=>{delete s.componentIds;delete s.anchor;delete s.belowComponents;s.points=pi.value.trim().split(/\s+/).map(v=>v.split(',').map(Number));};const cl=noteColorControl({value:s.color||lastNoteColor(layer?'mark':'geometry'),tool:layer?'mark':'geometry',label:'圖形顏色',onChange:value=>s.color=value});const [tl,ti]=input('文字',s.text??'');ti.oninput=()=>s.text=ti.value;const dl=el('label','線條樣式'),di=el('select');for(const [v,label] of [['solid','實線'],['dash','虛線'],['dot','點線']]){const o=el('option',label);o.value=v;di.append(o);}di.value=s.lineStyle??(s.dashed?'dash':'solid');di.onchange=()=>{s.lineStyle=di.value;delete s.dashed;};dl.append(di);const ends=el('label','端點樣式'),endSelect=el('select');for(const [v,label] of [['none','無箭頭'],['end','終點箭頭'],['start','起點箭頭'],['both','雙向箭頭']]){const o=el('option',label);o.value=v;endSelect.append(o);}const flags=noteLineEnds(s);endSelect.value=flags.start?(flags.end?'both':'start'):(flags.end?'end':'none');endSelect.onchange=()=>{s.startArrow=['start','both'].includes(endSelect.value);s.endArrow=['end','both'].includes(endSelect.value);};ends.append(endSelect);const [wl,wi]=input('線寬',s.width??1.4,'number');wi.min=.3;wi.max=8;wi.step=.1;wi.oninput=()=>s.width=Math.max(.3,Math.min(8,Number(wi.value)||1.4));const [fl,fi]=input('字級',s.fontSize??12,'number');fi.min=6;fi.max=36;fi.oninput=()=>s.fontSize=Math.max(6,Math.min(36,Number(fi.value)||12));row.append(select,pl,cl,tl,dl,...(['line','arrow'].includes(s.type)?[ends]:[]),wl,fl);if(['polygon','polyline'].includes(s.type)){const vertex=el('select');s.points.forEach((p,j)=>{const o=el('option','節點 '+(j+1));o.value=String(j);vertex.append(o);});row.append(vertex,btn('插入節點',()=>{shapes[i]=noteInsertVertex(s,Number(vertex.value));draw();}),btn('移除節點',()=>{shapes[i]=noteRemoveVertex(s,Number(vertex.value));draw();}));}row.append(btn('刪除圖形',()=>{shapes.splice(i,1);draw();}));list.append(row);});}host.prepend(el('p',layer?'座標以頁面網格為單位（左上角為 0,0）。':'座標範圍 0–100，可輸入多個點。'));host.append(btn('新增圖形',()=>{shapes.push({type:'arrow',points:layer?[[1,1],[10,5]]:[[10,10],[80,80]],color:'#c34c42'});selected=shapes.length-1;draw();}));draw();const save=()=>{shapes.forEach(validateNoteShape);onSave(shapes);};if(panel)mountDiagramForm(panel,host,save);else dialog(layer?'頁面標記':'幾何繪圖',host,save);}
function mountDiagramForm(panel,host,save){const error=el('p');error.setAttribute('role','status');const apply=btn('套用設定',()=>{try{save();error.textContent='已套用';}catch(e){error.textContent=e.message;}});apply.className='primary';panel.append(host,error,apply);}
const geometryNames=['線段','箭頭','矩形','橢圓','多邊形','點','文字','曲線','括號','多線段','波浪線','角度'];
function mountGeometry(component,host,{editable,onChange,editorPanel,toolPanel,geometrySession,onGeometryActivate,onShapeUpdate,onDeleteGroup,icon}){
 const geo=component.geometry??defaultGeometry(),height=Math.max(25,Math.min(200,Number(geo.height)||100)),view=svg('svg',{viewBox:'0 0 100 '+height,class:'note-diagram note-geometry-canvas',role:'img','aria-label':'幾何圖形'});
 host.append(view);
 let current=structuredClone(geo.shapes??[]),selected=new Set(),tool='select',nodeIndex=-1,pending=[],drag=null,guide=null,defaults={color:lastNoteColor('geometry'),width:1.4,lineStyle:'solid'},settings={...geometrySnapDefaults},ratioLock=geo.ratioLock===true,scaleStyle=geo.scaleStyle!==false,aspectRatios={...geo.aspectRatios};
 if(geometrySession){tool=geometrySession.tool??tool;selected=new Set((geometrySession.selected??[...selected]).filter(i=>current[i]));nodeIndex=geometrySession.nodeIndex??-1;pending=structuredClone(geometrySession.pending??[]);defaults={...defaults,...geometrySession.defaults};settings={...settings,...geometrySession.settings};}
 const layerKeys=geometrySession?.layerKeys??[];
 const expanded=new Set(geometrySession?.expandedLayers??[]);
 if(editable)for(const [i,shape] of current.entries())shape.geometryId??=layerKeys[i]??crypto.randomUUID();
 const keepSession=()=>{
  if(geometrySession)Object.assign(geometrySession,{tool,selected:[...selected],nodeIndex,pending:structuredClone(pending),
   defaults:{...defaults},settings:{...settings},layerKeys:current.map(s=>s.geometryId),expandedLayers:[...expanded]});
 };
 const names=i=>{
  const type=current[i].type;
  if(isGeometryLine(type))return '直線';
  if(isGeometryClosed(type))return '圖形';
  return geometryNames[noteShapeTypes.indexOf(type)]??'圖形';
 };
 const ids=()=>[...(selected.size?selected:current.map((_,i)=>i))].filter(i=>current[i]&&!current[i].hidden&&!current[i].locked);
 const chosen=()=>ids().map(i=>current[i]);
 const selectionKey=()=>selected.size?chosen().map(s=>s.geometryId).sort().join('|'):'all';
 const ensureIds=()=>{for(const shape of current)if(!shape.geometryId)shape.geometryId=crypto.randomUUID();};
 const rememberRatio=(box,key=selectionKey())=>{if(!box?.w||!box.h)return;ensureIds();if(!aspectRatios[key]){if(Object.keys(aspectRatios).length>=100)delete aspectRatios[Object.keys(aspectRatios)[0]];aspectRatios[key]=box.w/box.h;}};
 const scale=()=>{const m=view.getScreenCTM();return m?Math.hypot(m.a,m.b)||1:1;};
 const pointAt=e=>{const m=view.getScreenCTM();if(!m)return [0,0];const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse());return [p.x,p.y];};
 const snap=(p,exclude=[],origin)=>{const result=geometrySnap(p,current.filter((_,i)=>!exclude.includes(i)),{settings,scale:scale(),origin});guide=result.kind?result.point:null;return result.point;};
 const shapeBounds=i=>{
  const shape=current[i],base=geometryBounds([{...shape,hidden:false}]);
  if(shape.type!=='text'||shape.hidden)return base;
  try{
   const box=view.querySelector('[data-note-shape="'+i+'"]')?.firstElementChild?.getBBox();
   if(box?.width>0)return {x:box.x,y:box.y,w:box.width,h:box.height};
  }catch{}
  return base;
 };
 const bounds=()=>geometryBounds(ids().flatMap(i=>{
  const box=shapeBounds(i);
  return box?[{type:'rect',points:[[box.x,box.y],[box.x+box.w,box.y+box.h]]}]:[];
 }));
 const paint=()=>{
  view.replaceChildren();current.forEach((s,i)=>drawSelectableShape(view,s,i,1,editable||!!onGeometryActivate));
  if(!editable)return;
  const unit=scale(),g=svg('g',{class:'note-shape-controls'}),box=bounds();
  const controlPoint=(x,y,attrs,{radius=2.75,hitRadius=5,active=false}={})=>{
   const handle=svg('g',attrs),hit=hitRadius/unit;
   handle.append(
    svg('rect',{x:x-hit,y:y-hit,width:hit*2,height:hit*2,fill:'transparent','pointer-events':'all'}),
    svg('circle',{cx:x,cy:y,r:radius/unit,class:'note-geometry-control-marker',
     fill:active?'#287cb5':'white',stroke:'#287cb5','stroke-width':1.15,'vector-effect':'non-scaling-stroke'}),
   );
   g.append(handle);
  };
  if(tool==='select'&&box){
   const pad=3/unit,x=box.x-pad,y=box.y-pad,w=Math.max(box.w,0)+2*pad,h=Math.max(box.h,0)+2*pad;
   g.append(svg('rect',{x,y,width:w,height:h,fill:'none',stroke:'#287cb5','stroke-width':1,'vector-effect':'non-scaling-stroke','pointer-events':'stroke','data-geometry-move':'true'}));
   for(const [key,px,py] of [['nw',x,y],['n',x+w/2,y],['ne',x+w,y],['e',x+w,y+h/2],['se',x+w,y+h],['s',x+w/2,y+h],['sw',x,y+h],['w',x,y+h/2]]){
    controlPoint(px,py,{'data-geometry-resize':key,'aria-label':'縮放 '+key});
   }
   const ry=y-18/unit;
   g.append(svg('line',{x1:x+w/2,y1:y,x2:x+w/2,y2:ry,stroke:'#287cb5','vector-effect':'non-scaling-stroke','pointer-events':'none'}));
   controlPoint(x+w/2,ry,{'data-geometry-rotate':'true','aria-label':'旋轉'},{radius:3.25});
  }
  const s=selected.size===1?current[[...selected][0]]:null;
  if(tool==='node'&&s&&!s.locked&&!s.hidden&&s.type!=='ellipse'){
   if(s.type==='curve')g.append(svg('polyline',{points:s.points.map(p=>p.join(',')).join(' '),fill:'none',stroke:'#287cb5','stroke-dasharray':'3 3','pointer-events':'none','vector-effect':'non-scaling-stroke'}));
   geometryEditableVertices(s).forEach(([x,y],i)=>controlPoint(x,y,{'data-note-point':i,'aria-label':'節點 '+(i+1)},
    {radius:3,hitRadius:6,active:i===nodeIndex}));
  }
  view.append(g);
  if(pending.length){const preview=svg('g',{'pointer-events':'none'});preview.append(svg('polyline',{points:pending.map(p=>p.join(',')).join(' '),fill:'none',stroke:defaults.color,'stroke-width':1,'stroke-dasharray':'2 2'}));pending.forEach(([x,y])=>preview.append(svg('circle',{cx:x,cy:y,r:2/unit,fill:defaults.color})));view.append(preview);}
  if(guide){const [x,y]=guide;view.append(svg('path',{d:'M'+(x-9/unit)+' '+y+'H'+(x+9/unit)+'M'+x+' '+(y-9/unit)+'V'+(y+9/unit),stroke:'#1688ff','stroke-width':2,'vector-effect':'non-scaling-stroke','pointer-events':'none'}));}
 };
 const save=()=>{ensureIds();current.forEach(validateNoteShape);onChange({geometry:{...geo,shapes:structuredClone(current),ratioLock,scaleStyle,aspectRatios}},false);};
 const refresh=()=>{keepSession();paint();drawPanel();drawTools();onShapeUpdate?.();};
 const mutate=fn=>{const original=structuredClone(current);try{fn();current.forEach(validateNoteShape);if(JSON.stringify(original)!==JSON.stringify(current))save();}catch{current=original;}refresh();};
 const choose=(i,multi=false)=>{nodeIndex=-1;if(!['select','node'].includes(tool)){tool='select';pending=[];guide=null;view.dataset.drawing='false';}if(i<0)selected.clear();else if(multi){if(selected.has(i))selected.delete(i);else selected.add(i);}else{const group=tool==='node'?null:current[i]?.group;selected=new Set(group?current.flatMap((s,j)=>s.group===group?[j]:[]):[i]);}refresh();};
 const add=s=>{validateNoteShape(s);current.push(s);tool='select';view.dataset.drawing='false';pending=[];guide=null;selected=new Set([current.length-1]);save();refresh();};
 const shapeStyle=()=>{
  const {wave,vertexCount,...style}=defaults;
  return style;
 };
 const dragShape=(start,end)=>{
  if(tool==='ellipse'){
   const size=Math.max(Math.abs(end[0]-start[0]),Math.abs(end[1]-start[1]));
   const corner=start.map((v,i)=>v+size*(end[i]<v?-1:1));
   const circle=noteShapeFromDrag('ellipse',start,corner,shapeStyle());
   return defaults.vertexCount?geometrySetVertexCount(circle,defaults.vertexCount):circle;
  }
  const shape=noteShapeFromDrag(tool,start,end,shapeStyle());
  return tool==='line'&&defaults.wave?geometryLineStyle(shape,true):shape;
 };
 const finishPoints=()=>{if(pending.length>=(tool==='polyline'?2:3))add({type:tool,points:pending.slice(),...shapeStyle()});};
 const panel=el('div');panel.className='note-geometry-layers';if(editorPanel)editorPanel.append(panel);
 const layerList=el('ul');
 layerList.className='note-geometry-layer-list';
 const layerTools=el('div');
 layerTools.className='note-geometry-layer-tools';
 const all=btn('選取全部圖形',()=>choose(-1));
 layerTools.append(all);
 panel.append(layerTools,layerList);
 if(onDeleteGroup){
  const remove=btn('刪除整組幾何圖形',onDeleteGroup);
  remove.className='note-geometry-group-delete';
  panel.append(remove);
 }
 let layerRows=[];
 const shapeRotation=shape=>shape.type==='text'?(shape.rotation??0):(shape.geometryRotation??0);
 const lockRatio=shape=>shape?.ratioLock??ratioLock;
 const syncStyle=shape=>shape?.scaleStyle??scaleStyle;
 const shapeField=(parent,label,set,min)=>{
  const [field,control]=input(label,'','number');
  field.className='note-geometry-number';
  control.step='any';
  if(min!=null)control.min=min;
  let value='';
  control.onchange=()=>{
   if(control.validity.valid&&Number.isFinite(control.valueAsNumber))set(control.valueAsNumber);
   control.value=value;
  };
  control.onkeydown=event=>{if(event.key==='Enter')control.blur();};
  parent.append(field);
  return (next,disabled)=>{
   const formatted=Number.isFinite(next)?String(Number(next.toFixed(3))):'';
   if(value!==formatted)control.value=formatted;
   value=formatted;
   control.disabled=disabled;
  };
 };
 const editLayer=(i,update)=>{
  if(!current[i]?.locked)mutate(()=>{current[i]=update(current[i]);});
 };
 const layerTransform=(i,key,value)=>{
  const box=shapeBounds(i);
  if(!box)return;
  editLayer(i,shape=>{
   let options;
   if(key==='x'||key==='y')options=key==='x'?{dx:value-box.x}:{dy:value-box.y};
   else if(key==='rotation')options={origin:[box.x+box.w/2,box.y+box.h/2],angle:value-shapeRotation(shape)};
   else{
    const factor=value/box[key];
    if(!Number.isFinite(factor)||factor<=0)return shape;
    const locked=lockRatio(shape);
    options={origin:[box.x,box.y],sx:key==='w'||locked?factor:1,sy:key==='h'||locked?factor:1};
    rememberRatio(box,shape.geometryId);
   }
   return geometryTransform(shape,{...options,scaleStyle:syncStyle(shape)});
  });
 };
 const layerDetails=(body,i)=>{
  const fields=el('div');
  fields.className='note-geometry-box-fields';
  const boxInputs=[['x','X'],['y','Y'],['w','寬度'],['h','高度']].map(([key,label])=>
   [key,shapeField(fields,label,value=>layerTransform(i,key,value),key==='w'||key==='h'?0:undefined)]);
  const turn=shapeField(fields,'旋轉角度',value=>layerTransform(i,'rotation',value));
  const options=el('div');
  options.className='note-geometry-transform-options';
  const keep=btn('鎖定比例',()=>editLayer(i,shape=>({...shape,ratioLock:!lockRatio(shape)})));
  const scale=btn('同步縮放樣式',()=>editLayer(i,shape=>({...shape,scaleStyle:!syncStyle(shape)})));
  const reset=btn('重設比例',()=>editLayer(i,shape=>{
   const box=shapeBounds(i),ratio=aspectRatios[shape.geometryId];
   return box?.w&&box.h&&ratio?geometryTransform(shape,{
    origin:[box.x,box.y],sy:box.w/ratio/box.h,scaleStyle:syncStyle(shape),
   }):shape;
  }));
  options.append(keep,scale,reset);
  const pointTitle=el('h4','節點座標');
  const points=el('div');
  points.className='note-geometry-point-list';
  body.append(el('h4','尺寸與位置'),fields,options,pointTitle,points);
  let pointInputs=[];
  return ()=>{
   const shape=current[i],box=shapeBounds(i),vertices=geometryEditableVertices(shape);
   for(const [key,update] of boxInputs)update(box?.[key],shape.locked||!box||(['w','h'].includes(key)&&!box[key]));
   turn(shapeRotation(shape),shape.locked||!box);
   keep.disabled=scale.disabled=Boolean(shape.locked);
   keep.setAttribute('aria-pressed',String(lockRatio(shape)));
   scale.setAttribute('aria-pressed',String(syncStyle(shape)));
   reset.disabled=Boolean(shape.locked||!box?.w||!box.h||!aspectRatios[shape.geometryId]);
   pointTitle.hidden=points.hidden=!vertices.length;
   if(pointInputs.length!==vertices.length){
    points.replaceChildren();
    pointInputs=vertices.map((_,index)=>{
     const row=el('div');
     row.className='note-geometry-point-row';
     row.setAttribute('role','group');
     row.setAttribute('aria-label','節點 '+(index+1));
     row.append(el('span',String(index+1)));
     points.append(row);
     return ['X','Y'].map((axis,k)=>shapeField(row,axis,value=>editLayer(i,shape=>{
      const point=geometryEditableVertices(shape)[index].slice();
      point[k]=value;
      return geometryMoveEditableVertex(shape,index,point);
     })));
    });
   }
   vertices.forEach((point,index)=>pointInputs[index].forEach((update,k)=>update(point[k],shape.locked)));
  };
 };
 const createLayerRow=(id,i)=>{
   const item=el('li');
   const row=el('div');
   row.className='note-geometry-layer-row';
   const details=el('div');
   details.className='note-geometry-layer-details';
   details.id='note-geometry-details-'+id;
   let updateDetails;
   const disclosure=btn('',()=>{setExpanded(!expanded.has(id));keepSession();});
   disclosure.className='note-geometry-layer-icon note-geometry-disclosure';
   disclosure.setAttribute('aria-controls',details.id);
   const chevron=el('span','›');
   chevron.setAttribute('aria-hidden','true');
   disclosure.append(chevron);
   const setExpanded=open=>{
    if(open)expanded.add(id);
    else expanded.delete(id);
    details.hidden=!open;
    disclosure.setAttribute('aria-expanded',String(open));
    disclosure.setAttribute('aria-label',(open?'收合':'展開')+'尺寸與位置：'+names(i));
    if(open){
     updateDetails??=layerDetails(details,i);
     updateDetails();
    }
   };
   disclosure.onkeydown=event=>{
    if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;
    event.preventDefault();
    event.stopPropagation();
    setExpanded(event.key==='ArrowRight');
    keepSession();
   };

   const pick=btn('',()=>choose(i));
   pick.className='note-geometry-layer-name';
   const swatch=el('span');
   swatch.className='note-geometry-layer-swatch';
   swatch.setAttribute('aria-hidden','true');
   const caption=el('span');
   pick.append(swatch,caption);
   const iconButton=action=>{
    const control=btn('',action);
    control.className='note-geometry-layer-icon';
    return control;
   };
   const setIcon=(control,label,glyph,fallback)=>{
    if(control.dataset.glyph!==glyph){
     control.textContent=icon?'':fallback;
     icon?.(control,glyph);
     control.dataset.glyph=glyph;
    }
    control.title=label;
    control.setAttribute('aria-label',label);
   };
   const multi=iconButton(()=>choose(i,true));
   const visibility=iconButton(()=>mutate(()=>{current[i].hidden=!current[i].hidden;}));
   const lock=iconButton(()=>mutate(()=>{current[i].locked=!current[i].locked;}));
   const {menu,trigger,actions}=createActionMenu('',{compact:true,icon});
   const action=(label,glyph,handler)=>{
    const control=btn(label,()=>{closeActionMenu(actions);handler();});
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
   const up=action('移至上層','up',()=>order(1));
   const down=action('移至下層','down',()=>order(-1));
   const copyButton=action('複製','copy',()=>mutate(()=>{
    const {group,geometryId,...copy}=structuredClone(current[i]);
    current.splice(i+1,0,geometryTransform(copy,{dx:2,dy:2}));
    selected=new Set([i+1]);
   }));
   const deleteButton=action('刪除','delete',()=>mutate(()=>{
    expanded.delete(id);
    current.splice(i,1);
    selected=new Set([...selected].filter(k=>k!==i).map(k=>k>i?k-1:k));
   }));
   deleteButton.dataset.danger='true';
   row.append(disclosure,pick,multi,visibility,lock,menu);
   item.append(row,details);
   setExpanded(expanded.has(id));
   return {id,item,update:()=>{
    const shape=current[i],name=names(i),pressed=String(selected.has(i));
    row.dataset.selected=pressed;
    row.dataset.hidden=String(Boolean(shape.hidden));
    pick.setAttribute('aria-pressed',pressed);
    multi.setAttribute('aria-pressed',pressed);
    caption.textContent=name;
    swatch.style.backgroundColor=color(shape.color);
    disclosure.setAttribute('aria-label',(expanded.has(id)?'收合':'展開')+'尺寸與位置：'+name);
    trigger.setAttribute('aria-label',name+'的圖層操作');
    actions.setAttribute('aria-label',name+'的圖層操作');
    setIcon(multi,'多選：'+name,'checkbox','✓');
    setIcon(visibility,(shape.hidden?'顯示':'隱藏')+'：'+name,shape.hidden?'hide':'show',shape.hidden?'○':'●');
    setIcon(lock,(shape.locked?'解鎖':'鎖定')+'：'+name,shape.locked?'lock':'unlock',shape.locked?'▣':'□');
    up.disabled=Boolean(shape.locked)||i===current.length-1;
    down.disabled=Boolean(shape.locked)||i===0;
    copyButton.disabled=deleteButton.disabled=Boolean(shape.locked);
    if(expanded.has(id))updateDetails?.();
   }};
 };
 const drawPanel=()=>{
  if(!editorPanel||!editable)return;
  all.disabled=!current.length;
  const keys=current.map(shape=>shape.geometryId);
  if(keys.length!==layerRows.length||keys.some((key,i)=>key!==layerRows[i].id)){
   for(const id of expanded)if(!keys.includes(id))expanded.delete(id);
   layerRows=keys.map((id,i)=>createLayerRow(id,i));
   layerList.replaceChildren(...layerRows.map(r=>r.item));
  }
  for(const row of layerRows)row.update();
 };
 const toolButtons=toolPanel&&editable?[
  ['line','直線'],['ellipse','圖形'],['point','點'],['text','文字'],['curve','曲線'],['brace','括號'],['angle','角度'],
 ].map(([key,label])=>{
  const control=btn(label,()=>host.noteGeometryCommand('tool',key));
  toolPanel.append(control);
  return [key,control];
 }):[];
 const drawTools=()=>{for(const [key,control] of toolButtons)control.setAttribute('aria-pressed',String(tool===key));};
 if(!editable){
  if(onGeometryActivate){
   view.dataset.geometryEntry='';
   view.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.button!==0||event.shiftKey)return;
    event.preventDefault();
    event.stopPropagation();
    onGeometryActivate(event);
   });
  }
  paint();
  return;
 }
 view.dataset.shapeEditing='true';view.dataset.drawing=String(!['select','node'].includes(tool));
 const drawing=()=>!['select','node'].includes(tool);
 const single=()=>{
  const shape=selected.size===1?current[[...selected][0]]:null;
  return shape&&!shape.hidden&&!shape.locked?shape:null;
 };
 host.noteGeometryState=()=>{
  const shapes=chosen(),creating=drawing();
  const style=creating?defaults:shapes[0]??defaults;
  const shape=single();
  const lineShape=creating?(isGeometryLine(tool)?{...defaults,type:tool}:null):shapes.find(s=>isGeometryLine(s.type));
  const closedShape=creating?(isGeometryClosed(tool)?defaults:null):shapes.find(s=>isGeometryClosed(s.type));
  return {
   tool,style,count:shapes.length,box:bounds(),settings:{...settings},ratioLock,scaleStyle,
   line:Boolean(lineShape),closed:Boolean(closedShape),fill:closedShape?.fill,
   type:creating?tool:shape?.type,arrows:lineShape?noteLineEnds(lineShape):{},
   wave:creating?Boolean(defaults.wave):lineShape?.type==='wave',
   vertexCount:creating&&tool==='ellipse'?(defaults.vertexCount??0):shape?geometryVertexCount(shape):null,
  };
 };
 const transformSelection=options=>{
  const set=new Set(ids()),singleShape=single();
  current=current.map((s,i)=>set.has(i)?geometryTransform(s,{...options,scaleStyle:syncStyle(singleShape)}):s);
 };
 host.noteGeometryDeleteSelection=()=>{if(!selected.size)return false;if(selected.size>1){const modal=el('dialog');modal.className='interface-dialog note-dialog';modal.append(el('h2','刪除選取的圖層？'),btn('取消',()=>modal.close()),btn('刪除',()=>{modal.close();mutate(()=>{const targets=new Set(ids());current=current.filter((_,i)=>!targets.has(i));selected.clear();});}));modal.onclose=()=>modal.remove();document.body.append(modal);modal.showModal();return true;}mutate(()=>{const targets=new Set(ids());current=current.filter((_,i)=>!targets.has(i));selected.clear();});return true;};
 host.noteGeometryCommand=(key,v)=>{
  if(key==='tool'){tool=v;pending=[];guide=null;nodeIndex=-1;view.dataset.drawing=String(!['select','node'].includes(tool));refresh();return;}
  if(key==='finish'){finishPoints();return;}
  if(key==='snap'){settings[v]=!settings[v];refresh();return;}
  if(key==='snapAll'){settings=Object.fromEntries(Object.keys(settings).map(k=>[k,v]));refresh();return;}
  if(key==='ratioLock'){ratioLock=!ratioLock;save();refresh();return;}
  if(key==='scaleStyle'){scaleStyle=!scaleStyle;save();refresh();return;}
  if(key==='resetRatio'){const b=bounds(),ratio=aspectRatios[selectionKey()];if(b&&ratio&&b.w&&b.h)mutate(()=>transformSelection({origin:[b.x,b.y],sy:b.w/ratio/b.h}));return;}
  if(['color','fill','width','lineStyle','fontSize','text','startArrow','endArrow','wave'].includes(key)){
   const targets=ids();
   if(drawing()||!targets.length){defaults[key]=v;refresh();return;}
   mutate(()=>{
    for(const i of targets){
     const shape=current[i];
     if(key==='fill'&&!isGeometryClosed(shape.type))continue;
     if(['startArrow','endArrow','wave'].includes(key)&&!isGeometryLine(shape.type))continue;
     if(key==='wave'){current[i]=geometryLineStyle(shape,v);continue;}
     shape[key]=v;
     if(key==='lineStyle')delete shape.dashed;
    }
   });
   return;
  }
  if(key==='vertexCount'&&tool==='ellipse'){
   if(Number.isInteger(v)&&(v===0||v>=3&&v<=100)){defaults.vertexCount=v;refresh();}
   return;
  }
  if(['vertex','vertexCount','regular'].includes(key)){
   const shape=single();
   if(!shape||drawing())return;
   const closed=isGeometryClosed(shape.type),line=isGeometryLine(shape.type);
   if(key==='vertex'?!closed&&!line:!closed)return;
   const i=ids()[0];
   if(key==='regular'||key==='vertexCount'){
    editLayer(i,current=>{
     const next=key==='regular'?geometryRegularShape(current):geometrySetVertexCount(current,v);
     if(nodeIndex>=geometryVertexCount(next))nodeIndex=-1;
     return next;
    });
    return;
   }
   mutate(()=>{
    const count=geometryVertexCount(shape);
    const index=Math.min(Math.max(0,nodeIndex),line&&v==='insert'?count-2:Math.max(0,count-1));
    const next=geometryChangeVertex(shape,v==='insert',index);
    if(next===shape)return;
    current[i]=next;
    const nextCount=geometryVertexCount(next);
    tool=nextCount?'node':'select';
    nodeIndex=nextCount?(count===0?0:Math.min(index+(v==='insert'?1:0),nextCount-1)):-1;
   });
   return;
  }
  if(key==='group'||key==='ungroup'){mutate(()=>{const group=crypto.randomUUID();for(const i of ids())if(key==='group')current[i].group=group;else delete current[i].group;});return;}
  if(key==='align')mutate(()=>{const targets=ids();const next=geometryAlign(targets.map(i=>current[i]),v);targets.forEach((i,j)=>current[i]=next[j]);});
 };
 const startDrag=(event,gesture)=>{
  if(!gesture.targets.length)return;
  view.setPointerCapture(event.pointerId);
  drag={...gesture,id:event.pointerId,start:pointAt(event),screenStart:[event.clientX,event.clientY],
   original:structuredClone(current)};
 };
 const moveSelection=(event,hit)=>{
  const whole=selected.size===0;
  const targets=whole?current.map((_,i)=>i):ids();
  const box=bounds()??geometryBounds(current);
  if(box&&targets.length)startDrag(event,{kind:'move',targets,box,hit});
  else if(hit!=null)choose(hit);
 };
 // The initial pointer is handed to the new SVG after the component selection renders.
 host.beginGeometryMove=event=>moveSelection(event);
 view.addEventListener('pointerdown',e=>{
  if(e.button!==0||!e.isPrimary||drag)return;
  const hit=e.target.closest('[data-note-shape]'),handle=e.target.closest('[data-note-point]');
  const resize=e.target.closest('[data-geometry-resize]'),rotate=e.target.closest('[data-geometry-rotate]');
  e.preventDefault();e.stopPropagation();
  if(['select','node'].includes(tool)){
   if(handle&&single()){
    nodeIndex=Number(handle.dataset.notePoint);
    startDrag(e,{kind:'node',index:nodeIndex,targets:ids()});
   }else if(resize||rotate){
    const box=bounds();
    if(!box)return;
    if(resize)rememberRatio(box);
    startDrag(e,{kind:resize?'resize':'rotate',handle:resize?.dataset.geometryResize,box,targets:ids()});
   }else if(hit){
    const index=Number(hit.dataset.noteShape);
    if(e.shiftKey||tool==='node')choose(index,e.shiftKey);
    else moveSelection(e,index);
   }else if(e.target.closest('[data-geometry-move]'))moveSelection(e);
   else choose(-1);
   return;
  }
  const raw=pointAt(e);
  const p=snap(raw,[],pending.at(-1));
  if(['polygon','polyline','angle'].includes(tool)){pending.push(p);keepSession();if(tool==='angle'&&pending.length===3)finishPoints();else paint();return;}
  if(tool==='point'||tool==='text'){const s=noteShapeFromDrag(tool,p,p,shapeStyle());if(tool==='text')s.text='文字';add(s);return;}
  drag={kind:'draw',id:e.pointerId,start:p};view.setPointerCapture(e.pointerId);
 });
 const updateDrag=e=>{
  const d=drag,raw=pointAt(e);
  if(d.kind==='draw'){const p=snap(raw,[],d.start);paint();const g=svg('g',{'pointer-events':'none',opacity:.65});drawShape(g,dragShape(d.start,p));view.append(g);return p;}
  current=d.original;
  const targets=new Set(d.targets);
  const movement=Math.hypot(e.clientX-d.screenStart[0],e.clientY-d.screenStart[1]);
  d.moved||=movement>=4;
  if(!d.moved||movement<1){guide=null;paint();return;}
  if(d.kind==='node'){const i=d.targets[0],s=d.original[i],p=snap(raw,d.targets,geometryEditableVertices(s)[d.index===0?1:0]);try{current=current.map((shape,j)=>i===j?geometryMoveEditableVertex(s,d.index,p):shape);}catch{current=d.original;}}
  else {let opts;const {box:b}=d;
   if(d.kind==='move'){const delta=raw.map((v,i)=>v-d.start[i]),anchors=[[b.x,b.y],[b.x+b.w/2,b.y+b.h/2],[b.x+b.w,b.y+b.h],...d.targets.flatMap(i=>d.original[i].points)];let best;for(const anchor of anchors){const target=anchor.map((v,i)=>v+delta[i]),result=geometrySnap(target,d.original.filter((_,i)=>!targets.has(i)),{settings,scale:scale()});if(result.kind&&(!best||result.distance<best.distance))best={...result,target};}guide=best?.point??null;opts={dx:delta[0]+(best?best.point[0]-best.target[0]:0),dy:delta[1]+(best?best.point[1]-best.target[1]:0)};}
   else if(d.kind==='resize'){const handle=d.handle,anchor=[handle.includes('w')?b.x:handle.includes('e')?b.x+b.w:b.x+b.w/2,handle.includes('n')?b.y:handle.includes('s')?b.y+b.h:b.y+b.h/2],target=anchor.map((v,i)=>v+raw[i]-d.start[i]);opts=geometryResize(b,handle,snap(target,d.targets),lockRatio(single())?'locked':e.shiftKey);}
   else{const origin=[b.x+b.w/2,b.y+b.h/2],a=p=>Math.atan2(p[1]-origin[1],p[0]-origin[0]);let angle=(a(raw)-a(d.start))*180/Math.PI;if(settings.angle&&Math.abs(angle-Math.round(angle/45)*45)<5)angle=Math.round(angle/45)*45;opts={origin,angle};}
   try{current=current.map((s,i)=>targets.has(i)?geometryTransform(s,{...opts,scaleStyle:syncStyle(single())}):s);}catch{current=d.original;}
  }
  paint();
 };
 view.addEventListener('pointermove',e=>{if(drag?.id===e.pointerId){e.preventDefault();updateDrag(e);}});
 const end=(event,cancel=false)=>{
  if(drag?.id!==event.pointerId)return;
  const d=drag,point=cancel?null:updateDrag(event);
  drag=null;guide=null;
  if(view.hasPointerCapture(event.pointerId))view.releasePointerCapture(event.pointerId);
  if(d.kind==='draw'){
   if(point&&Math.hypot(point[0]-d.start[0],point[1]-d.start[1])>=.5)add(dragShape(d.start,point));
   else paint();
   return;
  }
  if(cancel)current=d.original;
  else if(d.kind==='move'&&!d.moved&&d.hit!=null){choose(d.hit);return;}
  else if(JSON.stringify(current)!==JSON.stringify(d.original))save();
  refresh();
 };
 view.addEventListener('pointerup',e=>end(e));view.addEventListener('pointercancel',e=>end(e,true));view.addEventListener('lostpointercapture',e=>end(e,true));view.addEventListener('click',e=>e.stopPropagation());paint();drawPanel();drawTools();keepSession();
 queueMicrotask(()=>{if(view.isConnected)paint();});
}
export function renderNoteDiagram(component,{editable,onChange,editorPanel,selectedCurve,onCurveSelect,
 onCurveUpdate,onGeometryActivate,onShapeUpdate,toolPanel,geometrySession,onDeleteGroup,icon}){
 const host=el('section');
 host.className='character-component note-component';
 if(component.showTitle!==false&&component.title)host.append(el('h3',component.title));
 if(component.type==='note_graph'){
  const graph=component.graph??defaultGraph(),canvas=el('div');
  canvas.className='note-graph-canvas';
  host.append(canvas);
  if(editable&&editorPanel)mountGraphEditor(graph,canvas,editorPanel,onChange,{host,selectedCurve,onCurveSelect,onCurveUpdate,icon});
  else canvas.append(graphView(graph,{onSelect:onCurveSelect}));
 }else mountGeometry(component,host,{editable,onChange,editorPanel,toolPanel,geometrySession,onGeometryActivate,onShapeUpdate,onDeleteGroup,icon});
 return host;
}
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
