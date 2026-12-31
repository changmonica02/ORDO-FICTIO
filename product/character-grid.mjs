export function noteAutoSpan(pixels,unit,columns,x=0){return Math.max(1,Math.min(Math.max(1,columns-Math.max(0,x)),Math.ceil((Math.max(0,pixels)+.5)/unit)));}
// Intrinsic note content is measured in layout pixels, independent of canvas zoom.
// Fixed widths remain preferred widths; an indivisible formula may enlarge its box.
export function noteMeasuredSpan({natural,minimum,preferred,unit,columns,x=0,auto=false}){const limit=Math.max(1,columns-Math.max(0,x));const wanted=noteAutoSpan(auto?natural:minimum,unit,columns,x);return Math.min(limit,Math.max(auto?1:preferred,wanted));}
export function noteFormulaFit(intrinsic,available){return intrinsic>available?Math.max(.8,available/intrinsic*.99):1;}
export function noteAvailableColumns(position,positions,columns,height=1){if(!position)return columns;const x=position.x??0,y=position.y??0;let limit=columns-x;for(const other of positions){if(other===position||other.x<=x||other.y>=y+height||other.y+(other.h??1)<=y)continue;limit=Math.min(limit,other.x-x);}return Math.max(1,limit);}
function measureNoteWidth(view,mode){const old=view.style.cssText;view.style.width=mode;view.style.minWidth='0';view.style.maxWidth='none';view.style.flex='none';view.style.alignSelf='flex-start';const px=Math.max(view.scrollWidth,characterLayoutSize(getComputedStyle(view),'width').border||0);view.style.cssText=old;return px;}
export function noteResolvedWidth({natural,preferred,unit,columns,x=0,auto=false,inset=0}){const limit=Math.max(1,columns-x);return Math.min(limit,auto?Math.max(1,Math.ceil((natural+inset+1)/unit)):Math.max(1,preferred));}
const rowHeight = 8;
export const CHARACTER_GRID_COLUMNS=36; // initial extent, not the character canvas limit
export const CHARACTER_GRID_LIMIT=4096; // same finite safety guard as vertical coordinates
export function characterGridColumns(items,minimum=CHARACTER_GRID_COLUMNS){
 return Math.min(CHARACTER_GRID_LIMIT,Math.max(minimum,...items.map(({position,span})=>(position?.x??0)+(position?.w??span??1)+2)));
}
export const NOTE_GRID_COLUMNS=72;
export const CHARACTER_BASE_FONT_SIZE=16;
// Explicit saved dimensions remain authoritative unless a table is intentionally auto-sized.
// Auto-size only a root placement; nested/locked tables retain their allocation and scroll.
export function characterTableSpan(position,natural,unit,columns,auto){
  const preferred=position?.w??12;
  if(!auto||position?.locked||!Number.isFinite(natural)||natural<=0)return Math.min(columns,preferred);
  return Math.max(1,Math.min(columns-(position?.x??0),Math.ceil(natural/unit)));
}
export const CHARACTER_GRID_STYLE_KEY='fictio-character-grid-style';
export function readCharacterGridStyle(){try{return localStorage.getItem(CHARACTER_GRID_STYLE_KEY)==='dot'?'dot':'square';}catch{return 'square';}}
export function writeCharacterGridStyle(style){const value=style==='dot'?'dot':'square';try{localStorage.setItem(CHARACTER_GRID_STYLE_KEY,value);}catch{}return value;}

export const noteComponentLayer=type=>['image','gallery','note_graph','note_geometry','map'].includes(type)?'graphic':'text';
export function sameGridLayer(layers,a,b){return !layers||layers.get(a)===layers.get(b);}
export function placeCharacterComponents(items, columns, unit=rowHeight,{free=false}={}) {
  const occupied = [];
  const places = new Map();
  const intersects = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w &&
    a.y < b.y + b.h && b.y < a.y + a.h;
  const ordered = items.filter(item => item.position?.locked)
    .concat(items.filter(item => !item.position?.locked && item.position?.fixed),items.filter(item => !item.position?.locked && !item.position?.fixed));
  for (const {id, span, height, position,layer} of ordered) {
    const w = Math.min(columns, Math.max(1, position?.w ?? span));
    const h = Math.max(1, Math.ceil(height / unit - 1e-8));
    const preferredX = Math.max(0, Math.min(columns - w, position?.x ?? 0));
    const rect = {x: preferredX, y: Math.max(0, position?.y ?? 0), w, h};
    if (position) {
      while (!free&&occupied.some(other => other.layer===layer&&intersects(rect, other))) rect.y++;
    } else {
      while (true) {
        let found = false;
        for (rect.x = 0; rect.x <= columns - w; rect.x++) {
          if (occupied.some(other => other.layer===layer&&intersects(rect, other))) continue;
          found = true;
          break;
        }
        if (found) break;
        rect.y++;
      }
    }
    occupied.push({...rect,layer});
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
export function mountCharacterGrid(grid, entries, layouts,{layered=false}={}) {
  if (typeof ResizeObserver === 'undefined') return;
  const state = {free:layered,sync:()=>sync(),layers:layered?new Map(entries.map(({component})=>[component.id,noteComponentLayer(component.type)])):undefined};
  let syncing=false,observedHost;
  const elastic=!layered&&grid.dataset.pageGrid==="true"&&!grid.dataset.containerLayout;
  if(elastic)grid.dataset.elasticGrid="true";
  const paint=!elastic&&grid.dataset.pageGrid==='true'&&!grid.dataset.containerLayout?mountGridPaint(grid):null;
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
    const pageColumns=layered?NOTE_GRID_COLUMNS:CHARACTER_GRID_COLUMNS;
    const unit=elastic?CHARACTER_BASE_FONT_SIZE:nested&&inherited>0?inherited:width/pageColumns;
    // An elastic root already knows its pitch; an initially collapsed stage must not prevent its first layout.
    if(!Number.isFinite(unit)||unit<=0||(!elastic&&(!Number.isFinite(width)||width<=0)))return;
    let columns=elastic?characterGridColumns(entries.map(({component})=>({position:layouts?.[component.id],span:12})),Math.max(CHARACTER_GRID_COLUMNS,state.dragColumns??0)):nested?Math.max(1,Math.min(layered?pageColumns:CHARACTER_GRID_LIMIT,Math.floor(width/unit+1e-6))):pageColumns;
    if(elastic)grid.style.width=columns*unit+'px';
    const square=true, gap=0, columnPitch=unit;
    grid.style.setProperty('--character-columns',columns);
    grid.style.fontSize=(layered?unit*2:unit)+'px';
    grid.style.setProperty('--note-visual-unit',(layered?unit*2:unit)+'px');
    grid.style.setProperty('--character-column-pitch',unit+'px');
    grid.style.setProperty('--character-column-gap','0px');
    grid.style.setProperty('--character-row-pitch',unit+'px');
    if(!nested)grid.closest('.character-editor-content')?.style.setProperty('--character-page-unit',(layered?unit*2:unit)+'px');
    Object.assign(state,{columns,unit,columnPitch,width:elastic?columns*unit:width,square,elastic,limit:elastic?CHARACTER_GRID_LIMIT:columns});
    // Assign width before measuring intrinsic height, even on first render.
    const entriesWithSizes = entries.map(({component, card, body}) => {
      let position = layouts?.[component.id];
      const defaultWidth = component.type==='group'||component.type==='columns'?(elastic?CHARACTER_GRID_COLUMNS:columns):Math.min(columns,layered?24:12);
      const autoTable=elastic&&component.type==='character_table'&&body.querySelector('.character-unified-table[data-size-mode="auto"]');
      const natural=autoTable&&!position?.locked?Number(autoTable.dataset.naturalWidth)+ (component.appearance?.padding===false?8:32):0;
      const span = autoTable&&natural>0?characterTableSpan(position,natural,unit,CHARACTER_GRID_LIMIT,true):position?.w??defaultWidth;
      // A fixed height is still a fixed outer box, even when columns auto-size.
      if(autoTable&&natural&&position&&!position.locked)position={...position,w:span};
      if(elastic&&((position?.x??0)+span+2)>columns){columns=Math.min(CHARACTER_GRID_LIMIT,(position?.x??0)+span+2);grid.style.width=columns*unit+'px';}
      let w=Math.min(columns,Math.max(1,position?.w??span));
      if(square){card.style.height='auto';body.style.height='auto';card.style.width='';}
      if(square){card.style.position='absolute';card.style.width=w*unit+'px';card.style.left='0px';card.style.top='0px';}
      const noteRoot=layered&&component.type==='note_text'?body.querySelector('.note-component'):null;
      if(noteRoot){
        const view=noteRoot.querySelector('.note-runs');
        if(noteRoot.dataset.noteEditing==='true'){w=state.placed?.get(component.id)?.w??w;}
        else if(view){
          // Clear the previous fit before measuring; otherwise a shrunken formula cannot recover.
          for(const atom of view.querySelectorAll('.note-math-atom')){atom.style.removeProperty('--note-math-fit');atom.removeAttribute('data-note-overflow');}
          if(!position?.locked&&noteRoot.dataset.noteAutoWidth==='true'){
            const natural=measureNoteWidth(view,'max-content');
            const inset=Math.max(0,card.clientWidth-view.clientWidth);
            w=noteResolvedWidth({natural,preferred:w,unit,columns,x:position?.x??0,auto:true,inset});
          }
        }
        card.style.width=w*unit+'px';
        if(position)position={...position,w};
        if(view&&noteRoot.dataset.noteEditing!=='true'){
          // At the page boundary, fit only indivisible formulas wider than the available box.
          const available=Math.max(1,view.clientWidth-1);
          for(const atom of view.querySelectorAll('.note-math-atom')){
            const intrinsic=Math.max(atom.scrollWidth,atom.offsetWidth);
            if(intrinsic>available){const fit=noteFormulaFit(intrinsic,available);atom.style.setProperty('--note-math-fit',String(fit));if(intrinsic*fit>available)atom.dataset.noteOverflow='true';}
          }
        }
      }
      const image=component.type==='image'&&component.galleryAssetIds?.length?body.querySelector('img.gallery-image'):null;
      const ratio=image?.naturalWidth&&image?.naturalHeight?image.naturalWidth/image.naturalHeight:0;
      if(image&&!ratio&&!image.dataset.gridLoadBound){image.dataset.gridLoadBound='true';image.addEventListener('load',sync,{once:true});}
      const naturalImageHeight=ratio?(w*columnPitch-gap)/ratio:0;
      const fixed=Boolean(naturalImageHeight)||position?.h!=null;
      const requested=(position?.h!=null?position.h*unit:undefined)??(naturalImageHeight||undefined);
      body.style.height=fixed&&!noteRoot?requested+'px':'auto';
      body.classList.toggle('character-grid-fixed-height',fixed);
      const naturalHeight=Math.max(characterLayoutSize(getComputedStyle(body),'height').border,elastic&&!fixed?body.scrollHeight:0);
      const height=noteRoot?Math.max(requested??0,naturalHeight,body.scrollHeight):fixed?requested:naturalHeight;
      return {id:component.id, position, span:w,layer:state.layers?.get(component.id), imageHeight:naturalImageHeight,height:Math.max(unit,height)};
    });
    const placed = placeCharacterComponents(entriesWithSizes, columns,unit,{free:layered});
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
      const visibleRows=nested||(reading&&!layered)?0:Math.ceil((host?.clientHeight??0)/(unit*(elastic?(host?.characterCanvasScale??1):1)));
      const height=Math.max(rows,visibleRows,state.dragRows??0)*unit;
      grid.style.minHeight=height+'px';
      grid.style.height=height+'px';
      const paintRows=Math.max(rows,visibleRows,state.dragRows??0);
      const paintStep=layered?2.5:1;
      paint?.(Math.ceil(columns/paintStep),Math.ceil(paintRows/paintStep),unit*paintStep);
    }
    Object.assign(state, {columns, placed, width:elastic?columns*unit:width, columnPitch,unit,square,limit:elastic?CHARACTER_GRID_LIMIT:columns});
    if(elastic){grid.style.setProperty('--character-columns',columns);grid.closest('.character-content-scroll')?.updateCanvasZoom?.();}
    if(layered)grid.dispatchEvent(new Event('note-layout'));
    grid.dispatchEvent(new Event('character-grid-layout'));
    } finally {syncing=false;}
  };
  // ResizeObserver callbacks must not synchronously resize their own targets.
  let framePending=false;
  const observer = new ResizeObserver(()=>{
    if(framePending)return;framePending=true;
    (globalThis.requestAnimationFrame??queueMicrotask)(()=>{framePending=false;sync();});
  });
  observer.observe(grid);
  for (const {body} of entries) observer.observe(body);
  if(layered&&grid.ownerDocument.fonts?.ready)grid.ownerDocument.fonts.ready.then(()=>{if(grid.isConnected)sync();});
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
export function characterGroupMove(placed,ids,columns,dx,dy,{preview=false,layers,free=false}={}){
 const selected=new Set(ids),boxes=[...selected].map(id=>placed.get(id));
 if(!boxes.length||boxes.some(box=>!box)||!Number.isInteger(dx)||!Number.isInteger(dy))return null;
 dx=Math.max(-Math.min(...boxes.map(box=>box.x)),Math.min(columns-Math.max(...boxes.map(box=>box.x+box.w)),dx));
 dy=Math.max(-Math.min(...boxes.map(box=>box.y)),Math.min(4096-Math.max(...boxes.map(box=>box.y)),dy));
 if(!dx&&!dy)return null;
 const patches=new Map([...selected].map(id=>{const box=placed.get(id);return [id,{...box,x:box.x+dx,y:box.y+dy}];}));
 if(!preview&&!validGroupDestination(patches,placed,layers,free))return null;
 return patches;
}
export function validGroupDestination(patches,placed,layers,free=false){
 if(free)return true;
 const ids=new Set(patches.keys());for(const [moving,a] of patches)for(const [id,b] of placed)if(!ids.has(id)&&sameGridLayer(layers,moving,id)&&a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h)return false;return true;
}
export function validPatch(box,patch,placed,id,kind,unit,layers,free=false){
  if(free||!placed)return true;
  const a={...box,...patch,h:patch.h??(patch.height!=null?Math.ceil(patch.height/unit):box.h)};
  return ![...placed].some(([other,b])=>other!==id&&sameGridLayer(layers,id,other)&&a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h);
}

export function fitCharacterImageBox(box, state, componentId, ratio, insetX=0, insetY=0){
  if(!box||!Number.isFinite(ratio)||ratio<=0||!state?.unit||!state.columnPitch)return null;
  const maxW=state.elastic?Math.min(state.columns-box.x,Math.max(36,box.w*2)):state.columns-box.x, maxH=Math.min(4096,Math.max(box.h*2,Math.ceil(maxW*state.columnPitch/ratio/state.unit)+Math.ceil(insetY/state.unit)+2));
  let best=null;
  for(let w=1;w<=maxW;w++)for(const h of (state.elastic?new Set([Math.max(1,Math.min(maxH,Math.floor((w*state.columnPitch-insetX)/ratio/state.unit+insetY/state.unit))),Math.max(1,Math.min(maxH,Math.ceil((w*state.columnPitch-insetX)/ratio/state.unit+insetY/state.unit)))]):Array.from({length:maxH},(_,i)=>i+1))){
    const width=w*state.columnPitch-insetX,height=h*state.unit-insetY;
    if(width<=0||height<=0||!validPatch(box,{w,h},state.placed,componentId,'resize',state.unit,state.layers,state.free))continue;
    const error=Math.abs(Math.log(width/height/ratio));
    const distance=Math.hypot((w-box.w)/box.w,(h-box.h)/box.h);
    if(!best||error<best.error-1e-9||Math.abs(error-best.error)<1e-9&&distance<best.distance)best={w,h,error,distance};
  }
  return best?{x:box.x,y:box.y,w:best.w,h:best.h,height:null}:null;
}

export function characterGridDrag(handle, grid, componentId, kind, update, {direct=false,moveIds,updateGroup,card:targetCard}={}) {
  const snapshot=()=>{
    const state=grid.characterGrid;
    if(!state?.placed)state?.sync();
    const box=state?.placed?.get(componentId);
    return box?{box:{...box},columns:state.limit??state.columns,
      pitch:state.columnPitch||state.width/state.columns,unit:state.unit??rowHeight,square:state.square??false,scale:grid.getBoundingClientRect().width/characterLayoutSize(getComputedStyle(grid),'width').border}:null;
  };
  handle.onkeydown=event=>{
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if(!delta||(direct&&event.target!==handle))return;
    event.preventDefault();
    const state=snapshot();
    if(!state)return;
    if(kind==='move'&&moveIds&&updateGroup){const patches=characterGroupMove(grid.characterGrid.placed,moveIds(),state.columns,...delta,{layers:grid.characterGrid.layers,free:grid.characterGrid.free});if(patches)updateGroup(patches);return;}
    const patch=characterGridPatch(state.box,state.columns,kind,...delta,state.unit,state.square);
    if(patch&&validPatch(state.box,patch,grid.characterGrid?.placed,componentId,kind,state.unit,grid.characterGrid.layers,grid.characterGrid.free))update(patch);
  };
  let start,preview,suppressClick=false,frame=0,lastPointer;
  const scrollHost=grid.closest('.character-content-scroll');
  const translated=new Set();
  const clearTranslations=()=>{for(const element of translated){element.style.transform='';element.style.zIndex='';delete element.dataset.invalidDrop;}translated.clear();};
  // Set before the gesture starts: touch-action changes during pointerdown are too late.
  handle.style.touchAction=direct?'pan-x pan-y':'none';
  if(direct)handle.addEventListener('click',event=>{
    if(!suppressClick)return;
    suppressClick=false;event.preventDefault();event.stopImmediatePropagation();
  },true);
  const card=targetCard??handle.closest('.character-grid-cell');
  const clear=()=>{
    start=undefined;lastPointer=undefined;if(frame)cancelAnimationFrame(frame);frame=0;
    if(grid.characterGrid){delete grid.characterGrid.dragRows;delete grid.characterGrid.dragColumns;queueMicrotask(()=>grid.characterGrid.sync());}
    clearTranslations();
    preview?.remove();preview=undefined;
    if(card){card.style.transform='';card.style.zIndex='';delete card.dataset.directDragging;delete card.dataset.invalidDrop;}
  };
  const deltaFor=event=>[
    characterPointerDelta(event.clientX-start.x+((scrollHost?.scrollLeft??0)-start.scrollX),start.pitch,start.scale),
    characterPointerDelta(event.clientY-start.y+((scrollHost?.scrollTop??0)-start.scrollY),start.unit,start.scale),
  ];
  handle.onpointerdown=event=>{
    if(!event.isPrimary||event.button!==0||!card||event.shiftKey||(direct&&event.pointerType!=='mouse'))return;
    if(direct&&(event.target.closest('.character-grid-cell')!==card||event.target.closest('input,textarea,select,a,summary,[contenteditable],.work-actions-menu,.character-image-actions,.character-alignment-handle,.character-unified-table,.note-geometry-canvas[data-shape-editing=true],.note-annotation-layer[data-drawing=true]')||(event.target.closest('button')&&!event.target.closest('.character-component-title,[data-field-label],[data-field-display],[data-content-field]'))))return;
    suppressClick=false;
    const state=snapshot();
    if(!state||!state.pitch)return;
    const body=card.firstElementChild;
    if(!body)return;
    // Preserve the original click target for interactive tendency rows; capture only once a drag starts.
    if(!direct){event.preventDefault();handle.setPointerCapture(event.pointerId);}
    start={...state,moveSelection:kind==='move'&&moveIds&&updateGroup?moveIds():null,x:event.clientX,y:event.clientY,scrollX:scrollHost?.scrollLeft??0,scrollY:scrollHost?.scrollTop??0,pointerId:event.pointerId,
      width:state.square?state.box.w*state.pitch:body.getBoundingClientRect().width,height:state.square?state.box.h*state.unit:body.getBoundingClientRect().height,left:state.square?0:body.offsetLeft,top:state.square?0:body.offsetTop,active:!direct};
  };
  const movePreview=event=>{
    if(!start||event.pointerId!==start.pointerId)return;
    if(direct&&!start.active){
      if(Math.hypot(event.clientX-start.x,event.clientY-start.y)<5)return;
      start.active=true;handle.setPointerCapture(event.pointerId);card.dataset.directDragging='true';
    }
    if(event.cancelable)event.preventDefault();
    if(grid.characterGrid.elastic){const [dx,dy]=deltaFor(event),state=grid.characterGrid;const right=start.box.x+start.box.w+Math.max(0,dx)+4,bottom=start.box.y+start.box.h+Math.max(0,dy)+4;
      if(right>state.columns||bottom>grid.clientHeight/state.unit){state.dragColumns=Math.min(CHARACTER_GRID_LIMIT,Math.max(state.dragColumns??0,right));state.dragRows=Math.min(4098,Math.max(state.dragRows??0,bottom));state.sync();}}
    card.style.zIndex='20';
    if(kind==='move'){
      if(start.moveSelection){clearTranslations();const patches=characterGroupMove(grid.characterGrid.placed,start.moveSelection,start.columns,...deltaFor(event),{preview:true,layers:grid.characterGrid.layers,free:grid.characterGrid.free});const valid=patches&&validGroupDestination(patches,grid.characterGrid.placed,grid.characterGrid.layers,grid.characterGrid.free);if(patches)for(const [id,patch] of patches){const element=Array.from(grid.children).find(child=>child.dataset.componentId===id);const box=grid.characterGrid.placed.get(id);if(element&&box){element.style.transform='translate('+((patch.x-box.x)*start.pitch)+'px,'+((patch.y-box.y)*start.unit)+'px)';element.style.zIndex='20';element.dataset.invalidDrop=String(!valid);translated.add(element);}}return;}
      const patch=characterGridPatch(start.box,start.columns,kind,...deltaFor(event),start.unit,start.square);
      card.style.transform=patch?'translate('+((patch.x-start.box.x)*start.pitch)+'px,'+((patch.y-start.box.y)*start.unit)+'px)':'';
      card.dataset.invalidDrop=String(Boolean(patch&&!validPatch(start.box,patch,grid.characterGrid.placed,componentId,kind,start.unit,grid.characterGrid.layers,grid.characterGrid.free)));
      return;
    }
    const patch=characterGridPatch(start.box,start.columns,kind,...deltaFor(event),start.unit,start.square);
    if(!patch||!validPatch(start.box,patch,grid.characterGrid?.placed,componentId,kind,start.unit,grid.characterGrid.layers,grid.characterGrid.free)){preview?.remove();preview=undefined;return;}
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
  const autoScroll=()=>{frame=0;if(!start?.active||!lastPointer||!scrollHost)return;const rect=scrollHost.getBoundingClientRect(),edge=48;
    const speed=(v,lo,hi)=>v>hi-edge?Math.min(25,Math.max(0,(v-hi+edge)/2)):v<lo+edge?-Math.min(25,Math.max(0,(lo+edge-v)/2)):0;
    const state=grid.characterGrid,dx=state.elastic?speed(lastPointer.clientX,rect.left,rect.right):0,dy=speed(lastPointer.clientY,rect.top,rect.bottom);
    if(dx||dy){if(dx>0&&scrollHost.scrollLeft+scrollHost.clientWidth>=scrollHost.scrollWidth-100)state.dragColumns=Math.min(CHARACTER_GRID_LIMIT,Math.max(state.dragColumns??0,state.columns+4));if(dy>0&&scrollHost.scrollTop+scrollHost.clientHeight>=scrollHost.scrollHeight-100)state.dragRows=Math.min(4098,Math.max(state.dragRows??0,Math.ceil(grid.clientHeight/state.unit)+4));state.sync();scrollHost.scrollLeft+=dx;scrollHost.scrollTop+=dy;movePreview(lastPointer);}frame=requestAnimationFrame(autoScroll);};
  handle.onpointermove=event=>{movePreview(event);if(start?.active&&(kind==='move'||grid.characterGrid.elastic)){lastPointer=event;if(!frame)frame=requestAnimationFrame(autoScroll);}};
  handle.onpointerup=event=>{
    if(!start||event.pointerId!==start.pointerId)return;
    const {box,columns,active}=start;
    if(direct&&!active){clear();return;}
    if(direct)suppressClick=true;
    if(start.moveSelection){const patches=characterGroupMove(grid.characterGrid.placed,start.moveSelection,columns,...deltaFor(event),{layers:grid.characterGrid.layers,free:grid.characterGrid.free});clear();if(patches)updateGroup(patches);return;}
    const patch=characterGridPatch(box,columns,kind,...deltaFor(event),start.unit,start.square);
    clear();
    if(patch&&validPatch(box,patch,grid.characterGrid?.placed,componentId,kind,grid.characterGrid?.unit??rowHeight,grid.characterGrid?.layers,grid.characterGrid?.free))update(patch);
  };
  if(direct){
    handle.onpointerleave=()=>{if(start&&!start.active&&!handle.hasPointerCapture?.(start.pointerId))clear();};
  }
  handle.onpointercancel=clear;
  handle.onlostpointercapture=event=>{if(event.target===handle&&event.pointerId===start?.pointerId)clear();};
}

export function characterGridRows(placed,nested=false){return Math.max(nested?1:0,...Array.from(placed.values(),b=>b.y+b.h))+(nested?0:2);}
