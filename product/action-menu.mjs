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
    anchor.setAttribute('aria-expanded',String(event.newState==='open'));
    if(event.newState!=='open'){
      listeners?.abort();
      delete panel.dataset.positioned;
    }
  },{signal:lifetime.signal});
  panel.addEventListener('toggle',event=>{
    if(event.newState!=='open'||!panel.matches(':popover-open'))return;
    listeners?.abort();
    listeners=new AbortController();
    panel.style.maxHeight='';
    position();
    panel.dataset.positioned='true';
    panel.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
    const options={signal:listeners.signal,passive:true};
    window.addEventListener('resize',position,options);
    window.addEventListener('scroll',event=>{
      if(!event.composedPath().includes(panel)&&panel.matches(':popover-open'))panel.hidePopover();
    },{...options,capture:true});
    const observer=new ResizeObserver(()=>{
      if(!anchor.isConnected){listeners?.abort();return;}
      if(panel.matches(':popover-open'))position();
    });
    observer.observe(anchor);
    listeners.signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
  },{signal:lifetime.signal});
  const dismissOnEscape=event=>{
    if(event.key!=='Escape'||!panel.matches(':popover-open'))return false;
    event.preventDefault();
    event.stopPropagation();
    closeActionMenu(panel);
    return true;
  };
  anchor.addEventListener('keydown',dismissOnEscape,{signal:lifetime.signal});
  panel.addEventListener('keydown',event=>{
    if(dismissOnEscape(event))return;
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

let nextActionMenuId=0;
export function createActionMenu(label,{compact=false,className='',icon}={}){
  const menu=document.createElement('div');
  menu.className='work-actions '+className;
  const trigger=document.createElement('button');
  trigger.type='button';
  trigger.className='work-actions-trigger';
  trigger.textContent=compact?(icon?'':'⋯'):'更多操作';
  trigger.setAttribute('aria-label',label);
  if(compact)icon?.(trigger,'more');
  const actions=document.createElement('div');
  actions.id='work-actions-'+(++nextActionMenuId);
  actions.className='work-actions-menu';
  actions.setAttribute('popover','auto');
  actions.setAttribute('role','group');
  actions.setAttribute('aria-label',label);
  trigger.setAttribute('popovertarget',actions.id);
  trigger.setAttribute('aria-controls',actions.id);
  trigger.setAttribute('aria-expanded','false');
  bindActionMenu(trigger,actions);
  menu.append(trigger,actions);
  return {menu,trigger,actions};
}
