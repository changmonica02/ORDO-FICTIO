import type {ReactNode} from 'react';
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
 return <div className="pointer-events-none absolute inset-x-2 top-2 z-20 flex justify-center"><div className="pointer-events-auto max-w-full rounded-lg border border-current/10 bg-[var(--color-bg)]/95 px-2 shadow-sm"><div className="flex items-center gap-1 overflow-x-auto">{tools.map(t=>{const Icon=icons[t.id];return <MapIconButton key={t.id} label={labels[t.id]} active={active===t.id} disabled={t.disabled} onClick={t.onClick}><Icon size={18}/></MapIconButton>;})}{extra}</div>{children&&<div className="border-t border-current/10 py-1">{children}</div>}</div></div>;
}
