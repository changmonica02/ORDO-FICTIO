// Editing chrome belongs to an absolute sibling layer, never a measured content box.
// Work in the grid's logical coordinates so zoom and native pan stay independent.
export function floatingCharacterOverlay(anchor,host,content){
 const layer=anchor.ownerDocument.createElement('div');
 layer.className='character-floating-overlay';layer.append(content);
 let observer,removalObserver,frame=0,controller,container;
 const sync=()=>{
  if(!anchor.isConnected||!container?.isConnected){dispose();return;}
  const a=anchor.getBoundingClientRect(),b=container.getBoundingClientRect(),scale=container.offsetWidth?b.width/container.offsetWidth:1;
  if(!scale)return;
  Object.assign(layer.style,{left:(a.left-b.left)/scale+'px',top:(a.top-b.top)/scale+'px',width:a.width/scale+'px',height:a.height/scale+'px'});
  layer.dispatchEvent(new Event('overlay-layout'));
 };
 const schedule=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;sync();});};
 function dispose(){if(frame)cancelAnimationFrame(frame);frame=0;observer?.disconnect();removalObserver?.disconnect();controller?.abort();layer.remove();}
 queueMicrotask(()=>{
  if(!anchor.isConnected)return;
  container=host??anchor.closest('.character-placement-grid')??anchor.parentElement;
  if(!container)return;container.append(layer);
  controller=new AbortController();const opts={capture:true,passive:true,signal:controller.signal};
  anchor.ownerDocument.addEventListener('scroll',schedule,opts);
  window.addEventListener('resize',schedule,opts);
  if(typeof ResizeObserver!=='undefined'){observer=new ResizeObserver(schedule);observer.observe(anchor);observer.observe(container);}
  // Sync after layout even when only the absolute position changed.
  if(typeof MutationObserver!=='undefined'){removalObserver=new MutationObserver(()=>{if(!anchor.isConnected)dispose();});removalObserver.observe(anchor.ownerDocument.body,{childList:true,subtree:true});}
  container.addEventListener('character-grid-layout',schedule,{signal:controller.signal});
  sync();
 });
 return {layer,sync:schedule,disconnect:dispose};
}
