import {MapObjectList,MapObjectFooter,MapLockButton} from "./MapObjectSidebar";
import { OutlinedField } from "./OutlinedField";
import type {NaturalGeography,NaturalFeaturePatch} from '../features/worldMap/globalMapProject';
export default function GlobalRiverTools({rivers,selectedId,onSelect,disabled,onPatch,creating,pointCount,onLocate}:{
 rivers:NaturalGeography['rivers'];selectedId:string;onSelect:(id:string)=>void;onMode:(mode:'data'|'vectors')=>void;disabled:boolean;onPatch:(patch:NaturalFeaturePatch)=>void;onDelete:(id:string)=>void;creating:boolean;pointCount:number;onCreate:()=>void;onFinishCreate:()=>void;onCancelCreate:()=>void;onRemovePoint:()=>void;onLocate:()=>void;
}){
 const river=rivers.find(r=>r.id===selectedId);

 return <fieldset disabled={disabled} className="grid min-w-0 gap-3 text-sm [&_button]:min-h-11 [&_button:disabled]:opacity-40">
 <div className="flex items-center justify-between"><span className="text-xs opacity-70">{rivers.length} 條河流</span></div>
 <MapObjectList items={rivers} selected={selectedId} disabled={creating} label="河流" onLocate={id=>{onSelect(id);onLocate();}} onSelect={onSelect}/>
 {creating?<>{river&&<><OutlinedField label="名稱"><input maxLength={160} value={river.name} onChange={e=>onPatch({id:river.id,name:e.target.value})}/></OutlinedField><OutlinedField label="備註"><textarea maxLength={10000} value={river.notes} onChange={e=>onPatch({id:river.id,notes:e.target.value})}/></OutlinedField></>}<p role="status">依上游至下游點選地圖，已加入 {pointCount} 點。</p></>:river&&<><div className="flex justify-end"><MapLockButton value={river.lock} onChange={lock=>onPatch({id:river.id,lock})}/></div><OutlinedField label="名稱"><input disabled={river.lock==='full'} aria-label="河流名稱" className="min-h-11 w-full bg-transparent px-2" maxLength={160} value={river.name} onChange={e=>onPatch({id:river.id,name:e.target.value})}/></OutlinedField><OutlinedField label="備註"><textarea disabled={river.lock==='full'} aria-label="河流備註" className="min-h-20 w-full bg-transparent p-2" maxLength={10000} value={river.notes} onChange={e=>onPatch({id:river.id,notes:e.target.value})}/></OutlinedField></>}
 <MapObjectFooter><button disabled={!river||creating} onClick={onLocate}>定位河流</button></MapObjectFooter>
 </fieldset>;
}
