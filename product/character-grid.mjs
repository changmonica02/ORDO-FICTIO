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
  const ordered = items.filter(item => item.position?.fixed)
    .concat(items.filter(item => !item.position?.fixed));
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

export function mountCharacterGrid(grid, entries, layouts) {
  if (typeof ResizeObserver === 'undefined') return;
  const state = {sync:()=>sync()};
  let syncing=false;
  const sync = () => {
    if (!grid.isConnected||syncing) return;
    syncing=true;
    try {
    const rect=grid.getBoundingClientRect(),style=getComputedStyle(grid);
    const width=rect.width-['borderLeftWidth','borderRightWidth','paddingLeft','paddingRight'].reduce((sum,key)=>sum+(parseFloat(style[key])||0),0);
    const device = matchMedia('(min-width: 960px)').matches ? 'desktop' : matchMedia('(min-width: 650px)').matches ? 'tablet' : 'phone';
    const nested=grid.dataset.containerLayout;
    const square=grid.dataset.pageGrid==='true'||Boolean(nested);
    const columns=square?CHARACTER_GRID_COLUMNS:nested==='stack'||(nested&&device==='phone')?1:nested==='grid'
      ? Math.max(1,Number(grid.style.getPropertyValue('--container-columns'))||2)
      : device==='desktop'?12:device==='tablet'?6:4;
    if(width<=0)return;
    grid.style.setProperty('--character-columns', columns);
    const gap=square?0:Number.parseFloat(getComputedStyle(grid).columnGap)||0;
    const columnPitch=(width+gap)/columns;
    const unit=square?columnPitch:rowHeight;
    if(square){
      // One explicit track pitch for layout and paint; avoid repeated fractional bitmap tiles.
      grid.style.gridTemplateColumns=`repeat(${columns}, minmax(0,1fr))`;
      grid.style.fontSize=unit+'px';
      const step=String(unit);
      const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${unit}" viewBox="0 0 ${width} ${unit}"><path d="${Array.from({length:columns+1},(_,i)=>`M${i*unit} 0V${step}`).join(' ')} M0 0H${width}" fill="none" stroke="%23958b7e" stroke-opacity=".18" stroke-width="1"/></svg>`;
      grid.style.setProperty('--character-grid-paint',`url("data:image/svg+xml,${encodeURIComponent(svg.replace('%23','#'))}")`);
    }
    grid.style.setProperty('--character-column-pitch',columnPitch+'px');
    grid.style.setProperty('--character-column-gap',gap+'px');
    grid.style.setProperty('--character-row-pitch',unit+'px');
    // Assign width before measuring intrinsic height, even on first render.
    const entriesWithSizes = entries.map(({component, card, body}) => {
      const position = square ? layouts?.[component.id] : undefined;
      const legacySpan = component.size?.span ?? 4;
      const span = nested==='stack'?columns:nested==='grid'?Math.max(1,Math.floor(columns/Math.max(1,Number(grid.style.getPropertyValue('--container-columns'))||2))):!square && device === 'phone' ? columns : Math.max(1, Math.round(legacySpan * columns / 12));
      const w=Math.min(columns,Math.max(1,position?.w??span));
      if(square){card.style.height='auto';body.style.height='auto';card.style.width='';}
      if(square){card.style.position='absolute';card.style.width=w*unit+'px';card.style.left='0px';card.style.top='0px';}
      const image=component.type==='image'&&component.galleryAssetIds?.length?body.querySelector('img.gallery-image'):null;
      const ratio=image?.naturalWidth&&image?.naturalHeight?image.naturalWidth/image.naturalHeight:0;
      if(image&&!ratio&&!image.dataset.gridLoadBound){image.dataset.gridLoadBound='true';image.addEventListener('load',sync,{once:true});}
      const naturalImageHeight=ratio?(w*columnPitch-gap)/ratio:0;
      const fixed=Boolean(naturalImageHeight)||(square?position?.h!=null||position?.height!=null:Boolean(position?.height));
      const requested=(square&&position?.h!=null?position.h*unit:position?.height)??(naturalImageHeight||undefined);
      body.style.height=fixed?requested+'px':'';
      body.classList.toggle('character-grid-fixed-height',fixed);
      const height=fixed?requested:body.getBoundingClientRect().height;
      return {id:component.id, position, span, imageHeight:naturalImageHeight,height:square?Math.max(unit,height):Math.max(body.offsetHeight,requested??0)+8};
    });
    const placed = placeCharacterComponents(entriesWithSizes, columns,unit);
    for (const {component, card,body} of entries) {
      const {x, y, w, h} = placed.get(component.id);
      card.style.gridColumn = (x + 1) + ' / span ' + w;
      card.style.gridRow = (y + 1) + ' / span ' + h;
      if(square){card.style.left=x*unit+'px';card.style.top=y*unit+'px';card.style.width=w*unit+'px';card.style.height=h*unit+'px';body.style.height='100%';}
    }
    if(square){const height=Math.max(nested?1:0,...Array.from(placed.values(),b=>b.y+b.h))*unit+'px';grid.style.minHeight=nested?height:'max(100%, '+height+')';}
    Object.assign(state, {columns, device, placed, width, columnPitch,unit,square});
    } finally {syncing=false;}
  };
  const observer = new ResizeObserver(sync);
  observer.observe(grid);
  for (const {body} of entries) observer.observe(body);
  grid.characterGrid = state;
  sync();
  return observer;
}

// The resize origin is always the existing top-left grid coordinate.
export function characterGridPatch(box,columns,kind,dx,dy,unit=rowHeight,square=false) {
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

export function characterGridDrag(handle, grid, componentId, kind, update, {direct=false}={}) {
  const snapshot=()=>{
    const state=grid.characterGrid;
    if(!state?.placed)state?.sync();
    const box=state?.placed?.get(componentId);
    return box?{box:{...box},columns:state.columns,
      pitch:state.columnPitch||state.width/state.columns,unit:state.unit??rowHeight,square:state.square??false}:null;
  };
  handle.onkeydown=event=>{
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if(!delta||(direct&&event.target!==handle))return;
    event.preventDefault();
    const state=snapshot();
    if(!state)return;
    const patch=characterGridPatch(state.box,state.columns,kind,...delta,state.unit,state.square);
    if(patch&&validPatch(state.box,patch,grid.characterGrid?.placed,componentId,kind,state.unit))update(patch);
  };
  let start,preview,suppressClick=false;
  if(direct)handle.addEventListener('click',event=>{
    if(!suppressClick)return;
    suppressClick=false;event.preventDefault();event.stopImmediatePropagation();
  },true);
  const card=handle.closest('.character-grid-cell');
  const clear=()=>{
    start=undefined;
    preview?.remove();preview=undefined;
    if(card){card.style.transform='';card.style.zIndex='';delete card.dataset.directDragging;}
  };
  const deltaFor=event=>[
    Math.round((event.clientX-start.x)/start.pitch),
    Math.round((event.clientY-start.y)/start.unit),
  ];
  handle.onpointerdown=event=>{
    if(!event.isPrimary||event.button!==0||!card)return;
    if(direct&&(event.target.closest('.character-grid-cell')!==card||event.target.closest('input,textarea,select,a,summary,[contenteditable],.work-actions-menu,.character-image-actions,.character-alignment-handle')||(event.target.closest('button')&&!event.target.closest('.character-component-title,[data-field-label],[data-field-display],[data-content-field]'))))return;
    suppressClick=false;
    const state=snapshot();
    if(!state||!state.pitch)return;
    const body=card.firstElementChild;
    if(!body)return;
    if(!direct||!event.target.closest('button'))handle.setPointerCapture(event.pointerId);
    start={...state,x:event.clientX,y:event.clientY,pointerId:event.pointerId,
      width:state.square?state.box.w*state.pitch:body.getBoundingClientRect().width,height:state.square?state.box.h*state.unit:body.getBoundingClientRect().height,left:state.square?0:body.offsetLeft,top:state.square?0:body.offsetTop,active:!direct};
  };
  handle.onpointermove=event=>{
    if(!start||event.pointerId!==start.pointerId)return;
    if(direct&&!start.active){
      if(Math.hypot(event.clientX-start.x,event.clientY-start.y)<5)return;
      start.active=true;handle.setPointerCapture(event.pointerId);card.dataset.directDragging='true';
    }
    card.style.zIndex='2';
    if(kind==='move'){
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
    Object.assign(preview.style,{left:start.left+'px',top:start.top+'px',
      width:(start.width+((patch.w??start.box.w)-start.box.w)*start.pitch)+'px',
      height:(kind==='resize-image'?start.height*(start.width+((patch.w??start.box.w)-start.box.w)*start.pitch)/start.width:patch.h!=null?patch.h*start.unit:patch.height??start.height)+'px'});
  };
  handle.onpointerup=event=>{
    if(!start||event.pointerId!==start.pointerId)return;
    const {box,columns,active}=start;
    if(direct&&!active){clear();return;}
    if(direct)suppressClick=true;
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
