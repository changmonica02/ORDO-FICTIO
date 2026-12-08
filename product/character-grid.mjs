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
  if (!entries.length || typeof ResizeObserver === 'undefined') return;
  const state = {sync:()=>sync()};
  const sync = () => {
    if (!grid.isConnected) {observer.disconnect();return;}
    const width = grid.clientWidth;
    const device = matchMedia('(min-width: 960px)').matches ? 'desktop' : matchMedia('(min-width: 650px)').matches ? 'tablet' : 'phone';
    const nested=grid.dataset.containerLayout;
    const columns=nested==='stack'||(nested&&device==='phone')?1:nested==='grid'
      ? Math.max(1,Number(grid.style.getPropertyValue('--container-columns'))||2)
      : device==='desktop'?12:device==='tablet'?6:4;
    const entriesWithSizes = entries.map(({component, body}) => {
      const position = layouts?.[component.id]?.[device];
      const legacySpan = component.size?.span ?? 4;
      const span = device === 'phone' ? columns : Math.max(1, Math.round(legacySpan * columns / 12));
      body.style.height = position?.height ? position.height + 'px' : '';
      body.classList.toggle('character-grid-fixed-height', Boolean(position?.height));
      return {id:component.id, position, span, height:Math.max(body.offsetHeight, position?.height??0) + 8};
    });
    const placed = placeCharacterComponents(entriesWithSizes, columns);
    grid.style.setProperty('--character-columns', columns);
    for (const {component, card} of entries) {
      const {x, y, w, h} = placed.get(component.id);
      card.style.gridColumn = (x + 1) + ' / span ' + w;
      card.style.gridRow = (y + 1) + ' / span ' + h;
    }
    Object.assign(state, {columns, device, placed, width});
  };
  const observer = new ResizeObserver(sync);
  observer.observe(grid);
  for (const {body} of entries) observer.observe(body);
  grid.characterGrid = state;
  return observer;
}

export function characterGridDrag(handle, grid, componentId, kind, update) {
  const move = (dx, dy) => {
    const state = grid.characterGrid;
    if(!state?.placed)state?.sync();
    const box = state?.placed?.get(componentId);
    if (!box) return;
    const {columns, device} = state;
    const x = Math.max(0, Math.min(columns - box.w, box.x + dx));
    const y = Math.max(0, Math.min(4096, box.y + dy));
    const w = Math.max(1, Math.min(columns - box.x, box.w + dx));
    const height = Math.max(80, Math.min(1600, (box.h - 1 + dy) * rowHeight));
    const patch=kind==='resize'?{x:box.x,y:box.y,w,height}
      :kind==='resize-width'?{x:box.x,y:box.y,w}
      :kind==='resize-height'?{x:box.x,y:box.y,height}
      :{x,y,w:box.w};
    update(device,patch);
  };
  handle.onkeydown = event => {
    const delta = {ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if (!delta) return;
    event.preventDefault();
    move(...delta);
  };
  let start;
  const card=handle.closest('.character-grid-cell');
  handle.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    handle.setPointerCapture(event.pointerId);
    start = {x:event.clientX,y:event.clientY};
  };
  handle.onpointermove = event => {
    if(!start||!card)return;
    const dx=event.clientX-start.x,dy=event.clientY-start.y;
    card.style.zIndex='2';
    if(kind==='resize')card.firstElementChild.style.outlineOffset=Math.max(0,Math.min(18,Math.max(dx,dy)))+'px';
    else card.style.transform='translate('+dx+'px,'+dy+'px)';
  };
  const clear=()=>{
    start=undefined;
    if(card){card.style.transform='';card.style.zIndex='';card.firstElementChild.style.outlineOffset='';}
  };
  handle.onpointerup = event => {
    if (!start) return;
    const state = grid.characterGrid;
    if (state?.width) {
      const dx = Math.round((event.clientX - start.x) / (state.width / state.columns));
      const dy = Math.round((event.clientY - start.y) / rowHeight);
      if (dx || dy) move(dx,dy);
    }
    clear();
  };
  handle.onpointercancel = clear;
  handle.onlostpointercapture = clear;
}
