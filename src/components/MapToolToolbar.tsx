import {useRef,useState,useEffect,type ReactNode} from 'react';
import {MousePointer2,Plus,Brush,Eraser,Move,Trash2} from 'lucide-react';
export type MapTool='select'|'add'|'brush'|'erase'|'move'|'delete';
const icons={select:MousePointer2,add:Plus,brush:Brush,erase:Eraser,move:Move,delete:Trash2};
const labels={select:'選取',add:'新增',brush:'筆刷',erase:'橡皮擦',move:'移動',delete:'刪除'};
export function MapIconButton({label,children,onClick,disabled,active}:{label:string;children:ReactNode;onClick:()=>void;disabled?:boolean;active?:boolean}){
 return <button type="button" title={label} aria-label={label} aria-pressed={active} disabled={disabled} onClick={onClick} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md hover:bg-current/10 disabled:opacity-35" style={{border:0,boxShadow:'none',background:active?'color-mix(in srgb,currentColor 12%,transparent)':'transparent'}}>{children}</button>;
}
export function MapCycleButton({label,onClick,disabled}:{label:string;onClick:()=>void;disabled?:boolean}){
 return <button type="button" disabled={disabled} onClick={onClick} className="min-h-11 whitespace-nowrap px-2 text-xs disabled:opacity-35" style={{border:0,boxShadow:'none',background:'transparent'}}>{label}</button>;
}
export function MapParameterSlider({label,value,min,max,step=1,unit,onChange,disabled}:{label:string;value:number;min:number;max:number;step?:number;unit:string;onChange:(v:number)=>void;disabled?:boolean}){
 return <label className="flex min-w-40 flex-1 items-center gap-2 whitespace-nowrap text-xs"><span>{label}</span><input className="min-w-16 flex-1" type="range" min={min} max={max} step={step} value={value} disabled={disabled} onChange={e=>onChange(e.target.valueAsNumber)}/><output className="tabular-nums">{Number(value.toFixed(2))}{unit}</output></label>;
}
export function MapToolToolbar({tools,active,extra,children}:{tools:{id:MapTool;disabled?:boolean;onClick:()=>void}[];active?:MapTool;extra?:ReactNode;children?:ReactNode}){
 return <DraggableMapToolbar><div className="flex items-center gap-1 overflow-x-auto">{tools.map(t=>{const Icon=icons[t.id];return <MapIconButton key={t.id} label={labels[t.id]} active={active===t.id} disabled={t.disabled} onClick={t.onClick}><Icon size={18}/></MapIconButton>;})}{extra}</div>{children&&<div className="border-t border-current/10 py-1">{children}</div>}</DraggableMapToolbar>;
}
export function DraggableMapToolbar({children,position='top'}:{children:ReactNode;position?:'top'|'bottom'}){
 const outer=useRef<HTMLDivElement>(null),bar=useRef<HTMLDivElement>(null),drag=useRef<{id:number;x:number;y:number;left:number;top:number;moving:boolean;target:Element}|null>(null),suppress=useRef(false);
 const [offset,setOffset]=useState({x:0,y:0});
 const clamp=(x:number,y:number)=>{const b=bar.current?.getBoundingClientRect(),p=outer.current?.parentElement?.getBoundingClientRect();if(!b||!p)return {x,y};const left=b.left-offset.x,top=b.top-offset.y;return {x:Math.max(p.left+2-left,Math.min(p.right-2-b.width-left,x)),y:Math.max(p.top+2-top,Math.min(p.bottom-2-b.height-top,y))};};
 useEffect(()=>{const el=outer.current?.parentElement;if(!el)return;const observer=new ResizeObserver(()=>setOffset(v=>v.x||v.y?{x:0,y:0}:v));observer.observe(el);return ()=>observer.disconnect();},[]);
 return <div ref={outer} className={`pointer-events-none absolute inset-x-2 ${position==='bottom'?'bottom-4':'top-2'} z-20 flex justify-center`}><div ref={bar} style={{transform:`translate(${offset.x}px,${offset.y}px)`,touchAction:'none',WebkitTouchCallout:'none'}} onPointerDown={e=>{if(e.button!==0||(e.target as Element).closest('input,textarea,select'))return;suppress.current=false;drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,left:offset.x,top:offset.y,moving:false,target:e.target as Element};}} onPointerMove={e=>{const d=drag.current;if(!d||d.id!==e.pointerId)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(!d.moving&&Math.hypot(dx,dy)<6)return;if(!d.moving){d.moving=true;e.currentTarget.setPointerCapture(e.pointerId);}suppress.current=true;e.preventDefault();setOffset(clamp(d.left+dx,d.top+dy));}} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}} onLostPointerCapture={()=>{drag.current=null;}} onClickCapture={e=>{if(suppress.current){e.stopPropagation();e.preventDefault();suppress.current=false;}}} onDragStart={e=>e.preventDefault()} className="pointer-events-auto select-none max-w-full rounded-lg border border-current/10 bg-[var(--color-bg)]/95 px-2 shadow-sm">{children}</div></div>;
}
