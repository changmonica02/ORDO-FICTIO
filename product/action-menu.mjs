// Based on NEXUS useAnchoredMenu. The native popover supplies top-layer rendering and light dismissal.
export function bindActionMenu(anchor,panel){
  const lifetime=new AbortController();
  let listeners;
  const position=()=>{
    const bounds=anchor.getBoundingClientRect();
    const width=panel.getBoundingClientRect().width;
    const naturalHeight=panel.scrollHeight+2;
    const edge=8,gap=6;
    const below=innerHeight-bounds.bottom-gap-edge;
    const above=bounds.top-gap-edge;
    const openBelow=below>=naturalHeight||below>=above;
    panel.style.maxHeight=Math.max(1,openBelow?below:above)+'px';
    panel.style.left=Math.max(edge,Math.min(bounds.right-width,innerWidth-width-edge))+'px';
    panel.style.top=(openBelow?Math.max(edge,bounds.bottom+gap):
      Math.max(edge,bounds.top-panel.offsetHeight-gap))+'px';
  };
  panel.addEventListener('beforetoggle',event=>{
    const open=event.newState==='open';
    anchor.setAttribute('aria-expanded',String(open));
    listeners?.abort();
    if(!open)return;
    panel.style.maxHeight='';
    queueMicrotask(()=>{
      if(lifetime.signal.aborted||!panel.matches(':popover-open'))return;
      position();
      panel.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
      listeners=new AbortController();
      const options={signal:listeners.signal,passive:true};
      window.addEventListener('resize',position,options);
      window.addEventListener('scroll',event=>{
        if(!event.composedPath().includes(panel)&&panel.matches(':popover-open'))panel.hidePopover();
      },{...options,capture:true});
    });
  },{signal:lifetime.signal});
  panel.addEventListener('keydown',event=>{
    if(event.target.closest('input,select,textarea,[contenteditable=true]'))return;
    const items=[...panel.querySelectorAll('button:not(:disabled)')];
    const current=items.indexOf(panel.getRootNode().activeElement);
    const next={ArrowDown:(current+1)%items.length,ArrowUp:(current-1+items.length)%items.length,
      Home:0,End:items.length-1}[event.key];
    if(next!==undefined&&items[next]){
      event.preventDefault();
      items[next].focus();
    }
  },{signal:lifetime.signal});
  return ()=>{listeners?.abort();lifetime.abort();};
}

export function closeActionMenu(panel){
  if(!panel?.matches(':popover-open'))return;
  const focused=panel.contains(panel.getRootNode().activeElement);
  panel.hidePopover();
  if(focused)panel.previousElementSibling?.focus();
}
