const rowHeight = 8;
export const CHARACTER_GRID_COLUMNS=36;
export const CHARACTER_BASE_FONT_SIZE=16;
export const CHARACTER_GRID_STYLE_KEY='fictio-character-grid-style';
export function readCharacterGridStyle(){try{return localStorage.getItem(CHARACTER_GRID_STYLE_KEY)==='dot'?'dot':'square';}catch{return 'square';}}
export function writeCharacterGridStyle(style){const value=style==='dot'?'dot':'square';try{localStorage.setItem(CHARACTER_GRID_STYLE_KEY,value);}catch{}return value;}

export function placeCharacterComponents(items, columns, unit=rowHeight) {
  const occupied = [];
  const places = new Map();
  const intersects = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w &&
    a.y < b.y + b.h && b.y < a.y + a.h;
  const ordered = items.filter(item => item.position?.locked)
    .concat(items.filter(item => !item.position?.locked && item.position?.fixed),items.filter(item => !item.position?.locked && !item.position?.fixed));
  for (const {id, span, height, position} of ordered) {
    const w = Math.min(columns, Math.max(1, position?.w ?? span));
    const h = Math.max(1, Math.ceil(height / unit - 1e-8));
    const preferredX = Math.max(0, Math.min(columns - w, position?.x ?? 0));
    const rect = {x: preferredX, y: Math.max(0, position?.y ?? 0), w, h};
    if (position) {
      while (occupied.some(other => intersects(rect, other))) rect.y++;
    } else {
      while (true) {
        let found = false;
        for (rect.x = 0; rect.x <= columns - w; rect.x++) {
          if (occupied.some(other => intersects(rect, other))) continue;
          found = true;
          break;
        }
        if (found) break;
        rect.y++;
      }
    }
    occupied.push(rect);
    places.set(id, rect);
  }
  return places;
}

// CSS layout pixels are independent of viewport transforms and pinch zoom.
export function characterLayoutSize(style, axis) {
  const keys=axis==='width'?['Left','Right']:['Top','Bottom'];
  const inset=keys.reduce((sum,key)=>sum+(parseFloat(style['border'+key+'Width'])||0)+(parseFloat(style['padding'+key])||0),0);
  const size=parseFloat(style[axis]);
  return {content:style.boxSizing==='border-box'?Math.max(0,size-inset):size,border:style.boxSizing==='border-box'?size:size+inset};
}
export function characterPointerDelta(delta, pitch, scale=1) {
  return Math.round(delta/(pitch*(scale>0?scale:1)));
}
// Explicit paths avoid repeated background tile rounding on fractional grid pitches.
export function characterGridPaths(columns, rows, unit) {
  const width=columns*unit,height=rows*unit;
  const lines=[],dots=[];
  for(let x=0;x<=columns;x++)lines.push('M'+x*unit+' 0V'+height);
  for(let y=0;y<=rows;y++){
    lines.push('M0 '+y*unit+'H'+width);
    for(let x=0;x<=columns;x++)dots.push('M'+x*unit+' '+y*unit+'h0');
  }
  return {lines:lines.join(' '),dots:dots.join(' ')};
}
function mountGridPaint(grid){
  const ns='http://www.w3.org/2000/svg';
  const svg=grid.ownerDocument.createElementNS(ns,'svg');
  svg.setAttribute('class','character-grid-paint');
  svg.setAttribute('aria-hidden','true');
  svg.setAttribute('focusable','false');
  const lines=grid.ownerDocument.createElementNS(ns,'path');
  const dots=grid.ownerDocument.createElementNS(ns,'path');
  lines.setAttribute('class','character-grid-lines');
  dots.setAttribute('class','character-grid-dots');
  svg.append(lines,dots);grid.prepend(svg);
  let previous='';
  return (columns,rows,unit)=>{
    const key=[columns,rows,unit].join(':');
    if(key===previous)return;
    previous=key;
    const {lines:linePath,dots:dotPath}=characterGridPaths(columns,rows,unit);
    lines.setAttribute('d',linePath);dots.setAttribute('d',dotPath);
  };
}
export function mountCharacterGrid(grid, entries, layouts) {
  if (typeof ResizeObserver === 'undefined') return;
  const state = {sync:()=>sync()};
  let syncing=false,observedHost;
  const paint=grid.dataset.pageGrid==='true'&&!grid.dataset.containerLayout?mountGridPaint(grid):null;
  const sync = () => {
    if (!grid.isConnected||syncing) return;
    syncing=true;
    try {
    const style=getComputedStyle(grid);
    const width=characterLayoutSize(style,'width').content;
    const nested=grid.dataset.containerLayout;
    const scrollHost=grid.closest('.character-content-scroll');
    if(!nested&&scrollHost&&observedHost!==scrollHost){if(observedHost)observer.unobserve(observedHost);observer.observe(scrollHost);observedHost=scrollHost;}
    const parentGrid=grid.parentElement?.closest?.('.character-placement-grid[data-page-grid]');
    const inherited=parentGrid?.characterGrid?.unit;
    const unit=nested&&inherited>0?inherited:width/CHARACTER_GRID_COLUMNS;
    if(!Number.isFinite(width)||!Number.isFinite(unit)||width<=0||unit<=0)return;
    const columns=nested?Math.max(1,Math.min(CHARACTER_GRID_COLUMNS,Math.floor(width/unit+1e-6))):CHARACTER_GRID_COLUMNS;
    const square=true, gap=0, columnPitch=unit;
    grid.style.setProperty('--character-columns',columns);
    grid.style.fontSize=unit+'px';
    grid.style.setProperty('--character-column-pitch',unit+'px');
    grid.style.setProperty('--character-column-gap','0px');
    grid.style.setProperty('--character-row-pitch',unit+'px');
    if(!nested)grid.closest('.character-editor-content')?.style.setProperty('--character-page-unit',unit+'px');
    Object.assign(state,{columns,unit,columnPitch,width,square});
    // Assign width before measuring intrinsic height, even on first render.
    const entriesWithSizes = entries.map(({component, card, body}) => {
      const position = layouts?.[component.id];
      const defaultWidth = component.type==='group'||component.type==='columns'?columns:Math.min(columns,12);
      const span = position?.w??defaultWidth;
      const w=Math.min(columns,Math.max(1,position?.w??span));
      if(square){card.style.height='auto';body.style.height='auto';card.style.width='';}
      if(square){card.style.position='absolute';card.style.width=w*unit+'px';card.style.left='0px';card.style.top='0px';}
      const image=component.type==='image'&&component.galleryAssetIds?.length?body.querySelector('img.gallery-image'):null;
      const ratio=image?.naturalWidth&&image?.naturalHeight?image.naturalWidth/image.naturalHeight:0;
      if(image&&!ratio&&!image.dataset.gridLoadBound){image.dataset.gridLoadBound='true';image.addEventListener('load',sync,{once:true});}
      const naturalImageHeight=ratio?(w*columnPitch-gap)/ratio:0;
      const fixed=Boolean(naturalImageHeight)||position?.h!=null;
      const requested=(position?.h!=null?position.h*unit:undefined)??(naturalImageHeight||undefined);
      body.style.height=fixed?requested+'px':'';
      body.classList.toggle('character-grid-fixed-height',fixed);
      const height=fixed?requested:characterLayoutSize(getComputedStyle(body),'height').border;
      return {id:component.id, position, span, imageHeight:naturalImageHeight,height:Math.max(unit,height)};
    });
    const placed = placeCharacterComponents(entriesWithSizes, columns,unit);
    for (const {component, card,body} of entries) {
      const {x, y, w, h} = placed.get(component.id);
      if(square){card.style.left=x*unit+'px';card.style.top=y*unit+'px';card.style.width=w*unit+'px';card.style.height=h*unit+'px';body.style.height='100%';}
    }
    if(square){
      // An explicit pixel minimum avoids cyclic percentage resolution in the flex content host.
      // Keep the page grid at least as tall as its absolute-positioned cells and the visible scrollport.
      const rows=characterGridRows(placed,nested);
      const host=grid.closest('.character-content-scroll');
      const reading=grid.closest('.character-workspace[data-mode="read"]');
      const visibleRows=nested||reading?0:Math.ceil((host?.clientHeight??0)/unit);
      const height=Math.max(rows,visibleRows)*unit;
      grid.style.minHeight=height+'px';
      grid.style.height=height+'px';
      paint?.(columns,Math.max(rows,visibleRows),unit);
    }
    Object.assign(state, {columns, placed, width, columnPitch,unit,square});
    } finally {syncing=false;}
  };
  const observer = new ResizeObserver(sync);
  observer.observe(grid);
  for (const {body} of entries) observer.observe(body);
  grid.characterGrid = state;
  sync();
  return observer;
}

// Directional handles anchor the opposite edge/corner; legacy resize callers anchor top-left.
export function characterGridPatch(box,columns,kind,dx,dy,unit=rowHeight,square=false) {
  const direction=kind.match(/^resize-(n|ne|e|se|s|sw|w|nw)$/)?.[1];
  if(direction){
    const west=direction.includes('w'),east=direction.includes('e'),north=direction.includes('n'),south=direction.includes('s');
    const horizontal=west||east,vertical=north||south;
    const maxW=west?box.x+box.w:columns-box.x;
    const maxH=north?box.y+box.h:4096;
    let w=box.w,h=box.h;
    const dw=west?-dx:dx,dh=north?-dy:dy;
    if(horizontal&&vertical){
      if(!dx&&!dy)return null;
      const change=Math.abs(dw/box.w)>=Math.abs(dh/box.h)?dw/box.w:dh/box.h;
      const factor=Math.max(Math.max(1/box.w,1/box.h),Math.min(maxW/box.w,maxH/box.h,1+change));
      w=Math.max(1,Math.min(maxW,Math.round(box.w*factor)));
      h=Math.max(1,Math.min(maxH,Math.round(box.h*factor)));
    }else if(horizontal)w=Math.max(1,Math.min(maxW,box.w+dw));
    else if(vertical)h=Math.max(1,Math.min(maxH,box.h+dh));
    if(w===box.w&&h===box.h)return null;
    const patch={x:west?box.x+box.w-w:box.x,y:north?box.y+box.h-h:box.y};
    if(w!==box.w)patch.w=w;
    if(h!==box.h)Object.assign(patch,square?{h,height:null}:{height:h*unit});
    return patch;
  }
  const w=Math.max(1,Math.min(columns-box.x,box.w+dx));
  const height=Math.max(80,Math.min(1600,(box.h-1+dy)*unit));
  const heightPatch=square?{h:Math.max(1,Math.min(4096,box.h+dy)),height:null}:{height};
  if(kind==='resize-image'){const change=dx||Math.round(dy*box.w/Math.max(1,box.h));const width=Math.max(1,Math.min(columns-box.x,box.w+change));return width!==box.w?{x:box.x,y:box.y,w:width,h:null,height:null}:null;}
  if(kind==='resize-width')return dx&&w!==box.w?{x:box.x,y:box.y,w}:null;
  if(kind==='resize-height')return dy?{x:box.x,y:box.y,...heightPatch}:null;
  if(kind==='resize-proportional'){
    if(!dx&&!dy)return null;
    const change=Math.abs(dx/box.w)>=Math.abs(dy/box.h)?dx/box.w:dy/box.h;
    const factor=Math.max(1/box.w,Math.min((columns-box.x)/box.w,1+change));
    const width=Math.max(1,Math.min(columns-box.x,Math.round(box.w*factor)));
    const h=Math.max(1,Math.min(4096,Math.round(box.h*factor)));
    return {x:box.x,y:box.y,w:width,...(square?{h,height:null}:{height:h*unit})};
  }
  if(kind==='resize'){
    const patch={x:box.x,y:box.y};
    if(dx&&w!==box.w)patch.w=w;
    if(dy)Object.assign(patch,heightPatch);
    return 'w' in patch||'h' in patch||'height' in patch?patch:null;
  }
  const x=Math.max(0,Math.min(columns-box.w,box.x+dx));
  const y=Math.max(0,Math.min(4096,box.y+dy));
  return x!==box.x||y!==box.y?{x,y,w:box.w}:null;
}

// Translate the selected siblings as one rigid group; reject any overlap or invalid edge.
export function characterGroupMove(placed,ids,columns,dx,dy){
 const selected=new Set(ids),boxes=[...selected].map(id=>placed.get(id));
 if(!boxes.length||boxes.some(box=>!box)||!Number.isInteger(dx)||!Number.isInteger(dy))return null;
 dx=Math.max(-Math.min(...boxes.map(box=>box.x)),Math.min(columns-Math.max(...boxes.map(box=>box.x+box.w)),dx));
 dy=Math.max(-Math.min(...boxes.map(box=>box.y)),Math.min(4096-Math.max(...boxes.map(box=>box.y)),dy));
 if(!dx&&!dy)return null;
 const patches=new Map([...selected].map(id=>{const box=placed.get(id);return [id,{...box,x:box.x+dx,y:box.y+dy}];}));
 for(const a of patches.values())for(const [id,b] of placed)if(!selected.has(id)&&a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h)return null;
 return patches;
}
function validPatch(box,patch,placed,id,kind,unit){
  if(!kind.startsWith('resize')||!placed)return true;
  const a={...box,...patch,h:patch.h??(patch.height!=null?Math.ceil(patch.height/unit):box.h)};
  return ![...placed].some(([other,b])=>other!==id&&a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h);
}

export function fitCharacterImageBox(box, state, componentId, ratio, insetX=0, insetY=0){
  if(!box||!Number.isFinite(ratio)||ratio<=0||!state?.unit||!state.columnPitch)return null;
  const maxW=state.columns-box.x, maxH=Math.min(4096,Math.max(box.h*2,Math.ceil(maxW*state.columnPitch/ratio/state.unit)+Math.ceil(insetY/state.unit)+2));
  let best=null;
  for(let w=1;w<=maxW;w++)for(let h=1;h<=maxH;h++){
    const width=w*state.columnPitch-insetX,height=h*state.unit-insetY;
    if(width<=0||height<=0||!validPatch(box,{w,h},state.placed,componentId,'resize',state.unit))continue;
    const error=Math.abs(Math.log(width/height/ratio));
    const distance=Math.hypot((w-box.w)/box.w,(h-box.h)/box.h);
    if(!best||error<best.error-1e-9||Math.abs(error-best.error)<1e-9&&distance<best.distance)best={w,h,error,distance};
  }
  return best?{x:box.x,y:box.y,w:best.w,h:best.h,height:null}:null;
}

export function characterGridDrag(handle, grid, componentId, kind, update, {direct=false,moveIds,updateGroup}={}) {
  const snapshot=()=>{
    const state=grid.characterGrid;
    if(!state?.placed)state?.sync();
    const box=state?.placed?.get(componentId);
    return box?{box:{...box},columns:state.columns,
      pitch:state.columnPitch||state.width/state.columns,unit:state.unit??rowHeight,square:state.square??false,scale:grid.getBoundingClientRect().width/characterLayoutSize(getComputedStyle(grid),'width').border}:null;
  };
  handle.onkeydown=event=>{
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if(!delta||(direct&&event.target!==handle))return;
    event.preventDefault();
    const state=snapshot();
    if(!state)return;
    if(kind==='move'&&moveIds&&updateGroup){const patches=characterGroupMove(grid.characterGrid.placed,moveIds(),state.columns,...delta);if(patches)updateGroup(patches);return;}
    const patch=characterGridPatch(state.box,state.columns,kind,...delta,state.unit,state.square);
    if(patch&&validPatch(state.box,patch,grid.characterGrid?.placed,componentId,kind,state.unit))update(patch);
  };
  let start,preview,suppressClick=false;
  const translated=new Set();
  const clearTranslations=()=>{for(const element of translated){element.style.transform='';element.style.zIndex='';}translated.clear();};
  // Set before the gesture starts: touch-action changes during pointerdown are too late.
  handle.style.touchAction='none';
  if(direct)handle.addEventListener('click',event=>{
    if(!suppressClick)return;
    suppressClick=false;event.preventDefault();event.stopImmediatePropagation();
  },true);
  const card=handle.closest('.character-grid-cell');
  const clear=()=>{
    start=undefined;
    clearTranslations();
    preview?.remove();preview=undefined;
    if(card){card.style.transform='';card.style.zIndex='';delete card.dataset.directDragging;}
  };
  const deltaFor=event=>[
    characterPointerDelta(event.clientX-start.x,start.pitch,start.scale),
    characterPointerDelta(event.clientY-start.y,start.unit,start.scale),
  ];
  handle.onpointerdown=event=>{
    if(!event.isPrimary||event.button!==0||!card||event.shiftKey)return;
    if(direct&&(event.target.closest('.character-grid-cell')!==card||event.target.closest('input,textarea,select,a,summary,[contenteditable],.work-actions-menu,.character-image-actions,.character-alignment-handle')||(event.target.closest('button')&&!event.target.closest('.character-component-title,[data-field-label],[data-field-display],[data-content-field]'))))return;
    suppressClick=false;
    const state=snapshot();
    if(!state||!state.pitch)return;
    const body=card.firstElementChild;
    if(!body)return;
    // Preserve the original click target for interactive tendency rows; capture only once a drag starts.
    if(!direct||!event.target.closest('button,[role="button"],[data-field-label],[data-field-display],[data-content-field],.tendency[data-field-selected]'))handle.setPointerCapture(event.pointerId);
    start={...state,moveSelection:kind==='move'&&moveIds&&updateGroup?moveIds():null,x:event.clientX,y:event.clientY,pointerId:event.pointerId,
      width:state.square?state.box.w*state.pitch:body.getBoundingClientRect().width,height:state.square?state.box.h*state.unit:body.getBoundingClientRect().height,left:state.square?0:body.offsetLeft,top:state.square?0:body.offsetTop,active:!direct};
  };
  handle.onpointermove=event=>{
    if(!start||event.pointerId!==start.pointerId)return;
    if(direct&&!start.active){
      if(Math.hypot(event.clientX-start.x,event.clientY-start.y)<5)return;
      start.active=true;handle.setPointerCapture(event.pointerId);card.dataset.directDragging='true';
    }
    if(event.cancelable)event.preventDefault();
    card.style.zIndex='2';
    if(kind==='move'){
      if(start.moveSelection){clearTranslations();const patches=characterGroupMove(grid.characterGrid.placed,start.moveSelection,start.columns,...deltaFor(event));if(patches)for(const [id,patch] of patches){const element=Array.from(grid.children).find(child=>child.dataset.componentId===id);const box=grid.characterGrid.placed.get(id);if(element&&box){element.style.transform='translate('+((patch.x-box.x)*start.pitch)+'px,'+((patch.y-box.y)*start.unit)+'px)';element.style.zIndex='2';translated.add(element);}}return;}
      const patch=characterGridPatch(start.box,start.columns,kind,...deltaFor(event),start.unit,start.square);
      card.style.transform=patch?'translate('+((patch.x-start.box.x)*start.pitch)+'px,'+((patch.y-start.box.y)*start.unit)+'px)':'';
      return;
    }
    const patch=characterGridPatch(start.box,start.columns,kind,...deltaFor(event),start.unit,start.square);
    if(!patch||!validPatch(start.box,patch,grid.characterGrid?.placed,componentId,kind,start.unit)){preview?.remove();preview=undefined;return;}
    if(!preview){
      preview=document.createElement('div');
      preview.className='character-resize-preview';
      preview.setAttribute('aria-hidden','true');
      card.append(preview);
    }
    Object.assign(preview.style,{left:(start.left+((patch.x??start.box.x)-start.box.x)*start.pitch)+'px',top:(start.top+((patch.y??start.box.y)-start.box.y)*start.unit)+'px',
      width:(start.width+((patch.w??start.box.w)-start.box.w)*start.pitch)+'px',
      height:(kind==='resize-image'?start.height*(start.width+((patch.w??start.box.w)-start.box.w)*start.pitch)/start.width:patch.h!=null?patch.h*start.unit:patch.height??start.height)+'px'});
  };
  handle.onpointerup=event=>{
    if(!start||event.pointerId!==start.pointerId)return;
    const {box,columns,active}=start;
    if(direct&&!active){clear();return;}
    if(direct)suppressClick=true;
    if(start.moveSelection){const patches=characterGroupMove(grid.characterGrid.placed,start.moveSelection,columns,...deltaFor(event));clear();if(patches)updateGroup(patches);return;}
    const patch=characterGridPatch(box,columns,kind,...deltaFor(event),start.unit,start.square);
    clear();
    if(patch&&validPatch(box,patch,grid.characterGrid?.placed,componentId,kind,grid.characterGrid?.unit??rowHeight))update(patch);
  };
  if(direct){
    handle.onpointerleave=()=>{if(start&&!start.active&&!handle.hasPointerCapture?.(start.pointerId))clear();};
  }
  handle.onpointercancel=clear;
  handle.onlostpointercapture=event=>{if(event.target===handle&&event.pointerId===start?.pointerId)clear();};
}

export function characterGridRows(placed,nested=false){return Math.max(nested?1:0,...Array.from(placed.values(),b=>b.y+b.h))+(nested?0:2);}
