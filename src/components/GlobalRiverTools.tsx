import {useState} from "react";
import { OutlinedField } from "./OutlinedField";
import type {NaturalGeography,NaturalFeaturePatch} from '../features/worldMap/globalMapProject';
export default function GlobalRiverTools({rivers,selectedId,onSelect,onMode,disabled,onPatch,onDelete,creating,pointCount,onCreate,onFinishCreate,onCancelCreate,onRemovePoint,onLocate}:{
 rivers:NaturalGeography['rivers'];selectedId:string;onSelect:(id:string)=>void;mode:'data'|'vectors';onMode:(mode:'data'|'vectors')=>void;disabled:boolean;onPatch:(patch:NaturalFeaturePatch)=>void;onDelete:(id:string)=>void;creating:boolean;pointCount:number;onCreate:()=>void;onFinishCreate:()=>void;onCancelCreate:()=>void;onRemovePoint:()=>void;parentId:string;onParent:(id:string)=>void;dirty:boolean;onSave:()=>void;onCancel:()=>void;onRegenerate:()=>void;onLocate:()=>void;
}){
 const river=rivers.find(r=>r.id===selectedId);
 const [query,setQuery]=useState('');
 return <fieldset disabled={disabled} className="grid min-w-0 gap-3 text-sm [&_button]:min-h-11 [&_button:disabled]:opacity-40">
 <div className="flex items-center justify-between"><span className="text-xs opacity-70">{rivers.length} 條河流</span><button disabled={creating} onClick={()=>{onMode('vectors');onCreate();}}>新增河流</button></div>
 <input aria-label="搜尋河流" placeholder="搜尋河流" value={query} onChange={e=>setQuery(e.target.value)} className="min-h-11 w-full rounded border bg-transparent px-2"/>
 <div className="max-h-48 overflow-y-auto" aria-label="河流清單">{rivers.filter(r=>r.name.toLowerCase().includes(query.toLowerCase())||r.id.toLowerCase().includes(query.toLowerCase())).map(r=><button type="button" key={r.id} disabled={creating} aria-pressed={r.id===selectedId} className="block w-full truncate text-left aria-pressed:bg-current/10" onClick={()=>{onMode('vectors');onSelect(r.id);}}>{r.name||'未命名河流'}</button>)}</div>
 {creating?<><p role="status">依上游至下游點選地圖，已加入 {pointCount} 點。</p><button disabled={pointCount<2} onClick={onFinishCreate}>完成繪製</button><button disabled={!pointCount} onClick={onRemovePoint}>移除最後一點</button><button onClick={onCancelCreate}>取消新增</button></>:river&&<><OutlinedField label="名稱"><input aria-label="河流名稱" className="min-h-11 w-full bg-transparent px-2" maxLength={160} value={river.name} onChange={e=>onPatch({id:river.id,name:e.target.value})}/></OutlinedField><OutlinedField label="備註"><textarea aria-label="河流備註" className="min-h-20 w-full bg-transparent p-2" maxLength={10000} value={river.notes} onChange={e=>onPatch({id:river.id,notes:e.target.value})}/></OutlinedField></>}
 <div className="sticky bottom-0 grid grid-cols-2 gap-2 border-t bg-[var(--color-bg)] pt-2"><button disabled={!river||creating} onClick={onLocate}>定位河流</button><button disabled={!river||creating} onClick={()=>{if(river&&window.confirm('刪除這條河流？相關連結將解除，其他河道保留。'))onDelete(river.id);}}>刪除河流</button></div>
 </fieldset>;
}
