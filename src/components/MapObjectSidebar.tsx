import {useState,type ReactNode} from 'react';
import {Lock,LockOpen,ShieldCheck} from 'lucide-react';
export type MapObjectLock='none'|'generation'|'full';
export function MapLockButton({value='none',onChange}:{value?:MapObjectLock;onChange:(v:MapObjectLock)=>void}){
 const Icon=value==='full'?Lock:value==='generation'?ShieldCheck:LockOpen;
 const label=value==='full'?'完整鎖定':value==='generation'?'生成鎖定':'未鎖定';
 return <button type="button" title={label} aria-label={label+'，點擊切換'} className="grid min-h-11 min-w-11 place-items-center !border-0" onClick={()=>onChange(value==='none'?'generation':value==='generation'?'full':'none')}><Icon size={17}/></button>;
}
export function MapObjectList<T extends {id:string|number;name:string;lock?:MapObjectLock}>({items,selected,onSelect,disabled=false,label}:{items:T[];selected:string|number;onSelect:(id:T['id'])=>void;disabled?:boolean;label:string}){
 const [query,setQuery]=useState('');
 return <><input aria-label={'搜尋'+label} placeholder={'搜尋'+label} value={query} onChange={e=>setQuery(e.target.value)} className="min-h-11 w-full rounded border bg-transparent px-2"/><div className="min-h-0 max-h-48 overflow-y-auto" aria-label={label+'清單'}>{items.filter(x=>x.name.toLowerCase().includes(query.toLowerCase())).map(x=><button type="button" key={x.id} disabled={disabled} aria-pressed={selected===x.id} className="flex w-full items-center gap-2 text-left aria-pressed:bg-current/10" onClick={()=>onSelect(x.id)}><span className="min-w-0 flex-1 truncate">{x.name||'未命名'}</span>{x.lock==='full'?<Lock size={14}/>:x.lock==='generation'?<ShieldCheck size={14}/>:null}</button>)}</div></>;
}
export function MapObjectFooter({children}:{children:ReactNode}){return <div className="sticky bottom-0 z-10 flex shrink-0 justify-between gap-2 border-t border-current/10 bg-[var(--color-bg)] pt-2">{children}</div>;}
export function MapConfirmButton({children,message,onConfirm,disabled=false}:{children:ReactNode;message:string;onConfirm:()=>void;disabled?:boolean}){
 const [open,setOpen]=useState(false);
 return <><button type="button" disabled={disabled} onClick={()=>setOpen(true)}>{children}</button>{open&&<div className="fixed inset-0 z-[100] grid place-items-center bg-black/40 p-4" onClick={()=>setOpen(false)}><section role="alertdialog" aria-modal="true" aria-label="確認操作" className="w-full max-w-sm rounded-xl bg-[var(--color-bg)] p-4 shadow-xl" onClick={e=>e.stopPropagation()}><p>{message}</p><div className="mt-4 flex justify-end gap-3"><button type="button" autoFocus onClick={()=>setOpen(false)}>取消</button><button type="button" onClick={()=>{setOpen(false);onConfirm();}}>確認</button></div></section></div>}</>;
}
