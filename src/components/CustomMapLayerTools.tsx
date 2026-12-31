import {bestCustomLocation,resolveCustomLayer} from '../features/worldMap/customMapLayers';
import {MapObjectList,MapColor,MapNotes} from './MapObjectSidebar';
import ModalDialog from './ModalDialog';
import {ChevronRight,Lock,LockOpen,LocateFixed} from 'lucide-react';
import {useState,useEffect} from 'react';
import type {CustomMapLayer,CustomLayerAction} from '../features/worldMap/customMapLayers';
import type {HumanGeography} from '../features/worldMap/humanGeography';

export default function CustomMapLayerTools({layers,human,disabled,onEdit,onLayer,onBrush,selected,selectedEntry,creating,onDismiss,configuring,onLocate,neighbors}:{neighbors:readonly (readonly number[])[];configuring:boolean;onLocate:(cell:number)=>void;creating:boolean;onDismiss:()=>void;selected:string;selectedEntry:number;layers:CustomMapLayer[];human:HumanGeography;disabled:boolean;onEdit:(action:CustomLayerAction)=>void;onLayer:(id:string)=>void;onBrush:(id:number,mode:'paint'|'erase'|'view')=>void}){
 const [name,setName]=useState('');
 const [distribution,setDistribution]=useState<CustomMapLayer['distribution']>('exclusive');
 const [mode,setMode]=useState<CustomMapLayer['mode']>('free');
 const [reference,setReference]=useState<'states'|'provinces'>('states');
 const layer=layers.find(l=>l.id===selected);const resolved=layer?resolveCustomLayer(layer,human,neighbors.length):undefined;useEffect(()=>{if(configuring&&layer){setName(layer.name);setDistribution(layer.distribution);setMode(layer.mode);setReference(layer.reference??'states');}else if(creating){setName('');setDistribution('exclusive');setMode('free');setReference('states');}},[creating,configuring,layer?.id]);
 return <section className="flex min-h-0 flex-col gap-2" aria-label="自訂圖層">
 {!layer&&<><h3 className="text-xs opacity-60">自訂圖層</h3>{layers.map(l=><button key={l.id} className="flex min-h-11 items-center gap-2 text-left" onClick={()=>onLayer(l.id)}><span className="flex-1">{l.name}（{l.entries.length}）</span><ChevronRight size={16}/></button>)}</>}{(creating||configuring)&&<ModalDialog aria-label="新增圖層" onDismiss={onDismiss} className="w-[min(94vw,24rem)] rounded-xl bg-[var(--color-bg)] p-4"><h3>{configuring?'圖層設定':'新增圖層'}</h3>
 <fieldset disabled={disabled} className="flex min-h-0 flex-col gap-2">
 <input aria-label="新圖層名稱" maxLength={100} value={name} onChange={e=>setName(e.target.value)}/>
 <select aria-label="分布方式" value={distribution} onChange={e=>setDistribution(e.target.value as CustomMapLayer['distribution'])}><option value="exclusive">互斥</option><option value="overlap">重疊</option></select>
 <select aria-label="編輯模式" value={mode} onChange={e=>setMode(e.target.value as CustomMapLayer['mode'])}><option value="free">自由</option><option value="restricted">限制</option><option value="linked">連動</option></select>
 {mode!=='free'&&<select aria-label="參照圖層" value={reference} onChange={e=>setReference(e.target.value as 'states'|'provinces')}><option value="states">國家</option><option value="provinces">省份</option></select>}
 <button disabled={!name.trim()} onClick={()=>{if(configuring&&layer){const ref=mode==='free'?null:reference;if((layer.mode!==mode||layer.distribution!==distribution||layer.reference!==ref)&&layer.entries.some(e=>e.cells.length||e.referenceIds?.length)&&!confirm('變更分布設定將清除既有分布，確定繼續？'))return;onEdit({type:'configureLayer',layerId:layer.id,settings:{name:name.trim(),distribution,mode,reference:ref}});onDismiss();return;}const id=crypto.randomUUID();onEdit({type:'createLayer',layer:{id,name:name.trim(),distribution,mode,reference:mode==='free'?null:reference,entries:[]}});onLayer(id);setName('');onDismiss();}}>{configuring?'儲存設定':'新增圖層'}</button>
 <button onClick={onDismiss}>取消</button></fieldset></ModalDialog>}{layer&&<fieldset disabled={disabled} className="flex min-h-0 flex-col gap-2"> <MapObjectList items={layer.entries} selected={selectedEntry} onSelect={id=>onBrush(id,'view')} disabled={disabled} label="自訂項目"/>{layer.entries.filter(entry=>entry.id===selectedEntry).map(entry=><div key={entry.id} className="grid gap-2 border-t border-current/10 pt-2"><div className="flex items-center justify-between"><strong className="flex-1">{entry.name}</strong><button aria-label="定位項目" disabled={!resolved?.entries.find(e=>e.id===entry.id)?.cells.length} onClick={()=>{const cell=bestCustomLocation(resolved?.entries.find(e=>e.id===entry.id)?.cells??[],neighbors);if(cell!==undefined)onLocate(cell);}}><LocateFixed size={17}/></button><button aria-label="切換鎖定" onClick={()=>onEdit({type:'patchEntry',layerId:layer.id,entryId:entry.id,patch:{locked:!entry.locked}})}>{entry.locked?<Lock size={17}/>:<LockOpen size={17}/>}</button></div>
 <input aria-label="項目名稱" disabled={entry.locked} defaultValue={entry.name} maxLength={100} onBlur={e=>{if(e.target.value.trim()&&e.target.value!==entry.name)onEdit({type:'patchEntry',layerId:layer.id,entryId:entry.id,patch:{name:e.target.value.trim()}});}}/>
 <MapColor disabled={entry.locked} value={entry.color} onChange={color=>onEdit({type:'patchEntry',layerId:layer.id,entryId:entry.id,patch:{color}})}/>
 <MapNotes disabled={entry.locked} value={entry.notes??''} onChange={notes=>onEdit({type:'patchEntry',layerId:layer.id,entryId:entry.id,patch:{notes}})}/>
 {layer.reference&&<select multiple aria-label="參照對象" disabled={entry.locked} value={(entry.referenceIds??[]).map(String)} onChange={e=>onEdit({type:'patchEntry',layerId:layer.id,entryId:entry.id,patch:{referenceIds:Array.from(e.target.selectedOptions,o=>Number(o.value))}})}>{human[layer.reference].map(entity=><option key={entity.id} value={entity.id}>{entity.name}</option>)}</select>}
 </div>)}</fieldset>}</section>;
}
