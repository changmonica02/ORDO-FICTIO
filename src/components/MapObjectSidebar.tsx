import {createContext,useContext,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
const FooterContext=createContext<HTMLElement|null>(null);
import {Lock,LockOpen,ShieldCheck,Undo2,Redo2,X,Check} from 'lucide-react';
export type MapObjectLock='none'|'generation'|'full';
export function MapLockButton({value='none',onChange}:{value?:MapObjectLock;onChange:(v:MapObjectLock)=>void}){
 const Icon=value==='full'?Lock:value==='generation'?ShieldCheck:LockOpen;
 const label=value==='full'?'完整鎖定':value==='generation'?'生成鎖定':'未鎖定';
 return <button type="button" title={label} aria-label={label+'，點擊切換'} className="grid min-h-11 min-w-11 place-items-center !border-0" onClick={()=>onChange(value==='none'?'generation':value==='generation'?'full':'none')}><Icon size={17}/></button>;
}
export function MapObjectList<T extends {id:string|number;name:string;lock?:MapObjectLock}>({items,selected,onSelect,onLocate,disabled=false,label}:{items:T[];selected:string|number;onSelect:(id:T['id'])=>void;onLocate?:(id:T['id'])=>void;disabled?:boolean;label:string}){
 const [query,setQuery]=useState('');
 return <><input aria-label={'搜尋'+label} placeholder={'搜尋'+label} value={query} onChange={e=>setQuery(e.target.value)} className="min-h-11 w-full rounded border bg-transparent px-2"/><div className="min-h-0 max-h-[min(12rem,25dvh)] overflow-y-auto overscroll-contain" aria-label={label+'清單'}>{items.filter(x=>x.name.toLowerCase().includes(query.toLowerCase())).map(x=><button type="button" key={x.id} disabled={disabled} aria-pressed={selected===x.id} className="flex min-h-11 w-full items-center gap-2 rounded px-2 text-left text-xs !border-0 !shadow-none aria-pressed:bg-current/10" onClick={()=>onSelect(x.id)} onDoubleClick={()=>onLocate?.(x.id)}><span className="min-w-0 flex-1 truncate">{x.name||'未命名'}</span>{x.lock==='full'?<Lock size={14}/>:x.lock==='generation'?<ShieldCheck size={14}/>:null}</button>)}</div></>;
}
export function MapObjectFooter({children}:{children:ReactNode}){const target=useContext(FooterContext);const content=<div className="flex shrink-0 justify-between gap-2 border-t border-current/10 bg-[var(--color-bg)] p-2">{children}</div>;return target?createPortal(content,target):content;}
export function MapConfirmButton({children,message,onConfirm,disabled=false}:{children:ReactNode;message:string;onConfirm:()=>void;disabled?:boolean}){
 const [open,setOpen]=useState(false);
 return <><button type="button" disabled={disabled} onClick={()=>setOpen(true)}>{children}</button>{open&&<div className="fixed inset-0 z-[100] grid place-items-center bg-black/40 p-4" onClick={()=>setOpen(false)}><section role="alertdialog" aria-modal="true" aria-label="確認操作" className="w-full max-w-sm rounded-xl bg-[var(--color-bg)] p-4 shadow-xl" onClick={e=>e.stopPropagation()}><p>{message}</p><div className="mt-4 flex justify-end gap-3"><button type="button" autoFocus onClick={()=>setOpen(false)}>取消</button><button type="button" onClick={()=>{setOpen(false);onConfirm();}}>確認</button></div></section></div>}</>;
}

export function MapSidebar({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
 const [footer,setFooter]=useState<HTMLDivElement|null>(null);
 return <aside id="global-map-side-panel" aria-label={title} className="absolute left-16 top-2 z-20 flex max-h-[calc(100%_-_4.5rem)] w-[min(18rem,calc(100%_-_4.5rem))] flex-col overflow-hidden rounded-xl bg-[var(--color-bg)] shadow-lg ring-1 ring-black/10 sm:left-[4.25rem] sm:top-3 sm:w-[min(19rem,calc(100%_-_5rem))]"><header className="flex shrink-0 items-center justify-between border-b border-current/10 pl-3 pr-1"><h2 className="font-semibold">{title}</h2><button type="button" aria-label="關閉面板" className="min-h-11 min-w-11 !border-0 !shadow-none" onClick={onClose}><X size={18} className="mx-auto"/></button></header><div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3"><FooterContext.Provider value={footer}>{children}</FooterContext.Provider></div><div ref={setFooter} className="shrink-0"/></aside>;
}
export function MapEditToolbar({busy,canUndo,canRedo,onUndo,onRedo,onCancel,onFinish,canCancel=true}:{busy:boolean;canUndo:boolean;canRedo:boolean;onUndo:()=>void;onRedo:()=>void;onCancel:()=>void;onFinish:()=>void;canCancel?:boolean}){
 return <div role="toolbar" aria-label="地圖編輯" className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 gap-1 rounded-lg border bg-[var(--color-bg)] p-2 text-sm">{([{label:'復原',Icon:Undo2,disabled:busy||!canUndo,action:onUndo},{label:'重做',Icon:Redo2,disabled:busy||!canRedo,action:onRedo},{label:'取消編輯',Icon:X,disabled:busy||!canCancel,action:onCancel},{label:'完成編輯',Icon:Check,disabled:busy,action:onFinish}]).map(({label,Icon,disabled,action})=><button key={label} type="button" title={label} aria-label={label} disabled={disabled} onClick={action} className="grid min-h-11 min-w-11 place-items-center rounded !border-0 !shadow-none disabled:opacity-40"><Icon size={18}/></button>)}</div>;
}

export function MapNameButton({children,onConfirm}:{children:ReactNode;onConfirm:(name:string)=>void}){
 const [open,setOpen]=useState(false),[name,setName]=useState('');
 return <><button type="button" onClick={()=>{setName('');setOpen(true);}}>{children}</button>{open&&<div className="fixed inset-0 z-[100] grid place-items-center bg-black/40 p-4"><form role="alertdialog" aria-modal="true" aria-label="新增地圖條目" className="w-full max-w-sm rounded-xl bg-[var(--color-bg)] p-4 shadow-xl" onSubmit={e=>{e.preventDefault();if(name.trim()){onConfirm(name.trim());setOpen(false);}}} onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setOpen(false);}}}><label className="block">名稱<input autoFocus required maxLength={100} value={name} onChange={e=>setName(e.target.value)} className="w-full border bg-transparent px-2"/></label><div className="mt-4 flex justify-end gap-2"><button type="button" onClick={()=>setOpen(false)}>取消</button><button type="submit" disabled={!name.trim()}>新增</button></div></form></div>}</>;
}
