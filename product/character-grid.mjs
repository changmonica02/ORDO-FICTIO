const rowHeight = 8;

export function placeCharacterComponents(items, columns) {
  const occupied = [];
  const places = new Map();
  const intersects = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w &&
    a.y < b.y + b.h && b.y < a.y + a.h;
  const ordered = items.filter(item => item.position?.fixed)
    .concat(items.filter(item => !item.position?.fixed));
  for (const {id, span, height, position} of ordered) {
    const w = Math.min(columns, Math.max(1, position?.w ?? span));
    const h = Math.max(1, Math.ceil(height / rowHeight));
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
  const sync = () => {
    if (!grid.isConnected) {observer.disconnect();return;}
    const width = grid.getBoundingClientRect().width;
    const device = matchMedia('(min-width: 960px)').matches ? 'desktop' : matchMedia('(min-width: 650px)').matches ? 'tablet' : 'phone';
    const nested=grid.dataset.containerLayout;
    const columns=nested==='stack'||(nested&&device==='phone')?1:nested==='grid'
      ? Math.max(1,Number(grid.style.getPropertyValue('--container-columns'))||2)
      : device==='desktop'?12:device==='tablet'?6:4;
    grid.style.setProperty('--character-columns', columns);
    const gap=Number.parseFloat(getComputedStyle(grid).columnGap)||0;
    const columnPitch=(width+gap)/columns;
    grid.style.setProperty('--character-column-pitch',columnPitch+'px');
    grid.style.setProperty('--character-column-gap',gap+'px');
    grid.style.setProperty('--character-row-pitch',rowHeight+'px');
    const entriesWithSizes = entries.map(({component, body}) => {
      const position = layouts?.[component.id]?.[device];
      const legacySpan = component.size?.span ?? 4;
      const span = device === 'phone' ? columns : Math.max(1, Math.round(legacySpan * columns / 12));
      body.style.height = position?.height ? position.height + 'px' : '';
      body.classList.toggle('character-grid-fixed-height', Boolean(position?.height));
      return {id:component.id, position, span, height:Math.max(body.offsetHeight, position?.height??0) + 8};
    });
    const placed = placeCharacterComponents(entriesWithSizes, columns);
    for (const {component, card} of entries) {
      const {x, y, w, h} = placed.get(component.id);
      card.style.gridColumn = (x + 1) + ' / span ' + w;
      card.style.gridRow = (y + 1) + ' / span ' + h;
    }
    Object.assign(state, {columns, device, placed, width, columnPitch});
  };
  const observer = new ResizeObserver(sync);
  observer.observe(grid);
  for (const {body} of entries) observer.observe(body);
  grid.characterGrid = state;
  return observer;
}

// The resize origin is always the existing top-left grid coordinate.
export function characterGridPatch(box,columns,kind,dx,dy) {
  const w=Math.max(1,Math.min(columns-box.x,box.w+dx));
  const height=Math.max(80,Math.min(1600,(box.h-1+dy)*rowHeight));
  if(kind==='resize-width')return dx&&w!==box.w?{x:box.x,y:box.y,w}:null;
  if(kind==='resize-height')return dy?{x:box.x,y:box.y,height}:null;
  if(kind==='resize'){
    const patch={x:box.x,y:box.y};
    if(dx&&w!==box.w)patch.w=w;
    if(dy)patch.height=height;
    return 'w' in patch||'height' in patch?patch:null;
  }
  const x=Math.max(0,Math.min(columns-box.w,box.x+dx));
  const y=Math.max(0,Math.min(4096,box.y+dy));
  return x!==box.x||y!==box.y?{x,y,w:box.w}:null;
}

export function characterGridDrag(handle, grid, componentId, kind, update, {direct=false}={}) {
  const snapshot=()=>{
    const state=grid.characterGrid;
    if(!state?.placed)state?.sync();
    const box=state?.placed?.get(componentId);
    return box?{box:{...box},columns:state.columns,device:state.device,
      pitch:state.columnPitch||state.width/state.columns}:null;
  };
  handle.onkeydown=event=>{
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if(!delta||(direct&&event.target!==handle))return;
    event.preventDefault();
    const state=snapshot();
    if(!state)return;
    const patch=characterGridPatch(state.box,state.columns,kind,...delta);
    if(patch)update(state.device,patch);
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
    Math.round((event.clientY-start.y)/rowHeight),
  ];
  handle.onpointerdown=event=>{
    if(!event.isPrimary||event.button!==0||!card)return;
    if(direct&&(event.pointerType==='touch'||event.target.closest('.character-grid-cell')!==card||event.target.closest('button,input,textarea,select,a,summary,[contenteditable],.work-actions-menu,.character-image-actions')))return;
    suppressClick=false;
    const state=snapshot();
    if(!state||!state.pitch)return;
    const body=card.firstElementChild;
    if(!body)return;
    if(!direct)handle.setPointerCapture(event.pointerId);
    start={...state,x:event.clientX,y:event.clientY,pointerId:event.pointerId,
      width:body.offsetWidth,height:body.offsetHeight,left:body.offsetLeft,top:body.offsetTop,active:!direct};
  };
  handle.onpointermove=event=>{
    if(!start||event.pointerId!==start.pointerId)return;
    if(direct&&!start.active){
      if(Math.hypot(event.clientX-start.x,event.clientY-start.y)<5)return;
      start.active=true;handle.setPointerCapture(event.pointerId);card.dataset.directDragging='true';
    }
    card.style.zIndex='2';
    if(kind==='move'){
      const patch=characterGridPatch(start.box,start.columns,kind,...deltaFor(event));
      card.style.transform=patch?'translate('+((patch.x-start.box.x)*start.pitch)+'px,'+((patch.y-start.box.y)*rowHeight)+'px)':'';
      return;
    }
    const patch=characterGridPatch(start.box,start.columns,kind,...deltaFor(event));
    if(!patch){preview?.remove();preview=undefined;return;}
    if(!preview){
      preview=document.createElement('div');
      preview.className='character-resize-preview';
      preview.setAttribute('aria-hidden','true');
      card.append(preview);
    }
    Object.assign(preview.style,{left:start.left+'px',top:start.top+'px',
      width:(start.width+((patch.w??start.box.w)-start.box.w)*start.pitch)+'px',
      height:(patch.height??start.height)+'px'});
  };
  handle.onpointerup=event=>{
    if(!start||event.pointerId!==start.pointerId)return;
    const {box,columns,device,active}=start;
    if(direct&&!active){clear();return;}
    if(direct)suppressClick=true;
    const patch=characterGridPatch(box,columns,kind,...deltaFor(event));
    clear();
    if(patch)update(device,patch);
  };
  if(direct){
    handle.onpointerleave=()=>{if(start&&!start.active)clear();};
    let touch;
    const stopTouch=()=>{touch=undefined;clear();};
    handle.addEventListener('touchstart',event=>{
      if(event.touches.length!==1||event.target.closest('.character-grid-cell')!==card||event.target.closest('button,input,textarea,select,a,summary,[contenteditable],.work-actions-menu,.character-image-actions'))return;
      const t=event.changedTouches[0],state=snapshot();if(!state?.pitch)return;
      suppressClick=false;
      touch={...state,id:t.identifier,x:t.clientX,y:t.clientY,time:performance.now(),active:false};
    },{passive:true});
    handle.addEventListener('touchmove',event=>{
      if(!touch)return;
      if(event.touches.length!==1){stopTouch();return;}
      const t=[...event.changedTouches].find(t=>t.identifier===touch.id);if(!t)return;
      const dx=t.clientX-touch.x,dy=t.clientY-touch.y;
      if(!touch.active){
        if(performance.now()-touch.time<280){if(Math.hypot(dx,dy)>8)stopTouch();return;}
        if(Math.hypot(dx,dy)<5)return;
        touch.active=true;card.dataset.directDragging='true';
      }
      if(!event.cancelable){stopTouch();return;}
      event.preventDefault();event.stopPropagation();card.style.zIndex='2';
      const patch=characterGridPatch(touch.box,touch.columns,'move',Math.round(dx/touch.pitch),Math.round(dy/rowHeight));
      card.style.transform=patch?'translate('+((patch.x-touch.box.x)*touch.pitch)+'px,'+((patch.y-touch.box.y)*rowHeight)+'px)':'';
    },{passive:false});
    handle.addEventListener('touchend',event=>{
      if(!touch)return;
      const t=[...event.changedTouches].find(t=>t.identifier===touch.id);if(!t)return;
      const {box,columns,device,pitch,x,y,active}=touch;stopTouch();
      if(!active)return;
      if(event.cancelable)event.preventDefault();event.stopPropagation();suppressClick=true;
      const patch=characterGridPatch(box,columns,'move',Math.round((t.clientX-x)/pitch),Math.round((t.clientY-y)/rowHeight));if(patch)update(device,patch);
    },{passive:false});
    handle.addEventListener('touchcancel',stopTouch);
  }
  handle.onpointercancel=clear;
  handle.onlostpointercapture=clear;
}
