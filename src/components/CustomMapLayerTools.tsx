import {MapObjectList,MapColor,MapNotes} from './MapObjectSidebar';
import {useState} from 'react';
import type {CustomMapLayer,CustomLayerAction} from '../features/worldMap/customMapLayers';
import type {HumanGeography} from '../features/worldMap/humanGeography';

export default function CustomMapLayerTools({layers,human,disabled,onEdit,onLayer,onBrush,selected,selectedEntry}:{selected:string;selectedEntry:number;layers:CustomMapLayer[];human:HumanGeography;disabled:boolean;onEdit:(action:CustomLayerAction)=>void;onLayer:(id:string)=>void;onBrush:(id:number,mode:'paint'|'erase'|'view')=>void}){
 const [name,setName]=useState('');
 const [distribution,setDistribution]=useState<CustomMapLayer['distribution']>('exclusive');
 const [mode,setMode]=useState<CustomMapLayer['mode']>('free');
 const [reference,setReference]=useState<'states'|'provinces'>('states');
 const layer=layers.find(l=>l.id===selected);
 return <section className="flex min-h-0 flex-col gap-2 border-t p-2" aria-label="自訂圖層">
 <h3>自訂圖層</h3>
 <fieldset disabled={disabled} className="flex min-h-0 flex-col gap-2">
 <input aria-label="新圖層名稱" maxLength={100} value={name} onChange={e=>setName(e.target.value)}/>
 <select aria-label="分布方式" value={distribution} onChange={e=>setDistribution(e.target.value as CustomMapLayer['distribution'])}><option value="exclusive">互斥</option><option value="overlap">重疊</option></select>
 <select aria-label="編輯模式" value={mode} onChange={e=>setMode(e.target.value as CustomMapLayer['mode'])}><option value="free">自由</option><option value="restricted">限制</option><option value="linked">連動</option></select>
 {mode!=='free'&&<select aria-label="參照圖層" value={reference} onChange={e=>setReference(e.target.value as 'states'|'provinces')}><option value="states">國家</option><option value="provinces">省份</option></select>}
 <button disabled={!name.trim()} onClick={()=>{const id=crypto.randomUUID();onEdit({type:'createLayer',layer:{id,name:name.trim(),distribution,mode,reference:mode==='free'?null:reference,entries:[]}});onLayer(id);setName('');}}>新增圖層</button>
 <select aria-label="選擇自訂圖層" value={selected} onChange={e=>{onLayer(e.target.value);}}><option value="">選擇圖層</option>{layers.map(l=><option key={l.id} value={l.id}>{l.name}</option>)}</select>
 {layer&&<><input aria-label="圖層名稱" key={layer.id} defaultValue={layer.name} maxLength={100} onBlur={e=>{if(e.target.value.trim()&&e.target.value.trim()!==layer.name)onEdit({type:'renameLayer',layerId:layer.id,name:e.target.value});}}/>
 <button onClick={()=>{if(confirm('刪除此自訂圖層及其分布？'))onEdit({type:'removeLayer',layerId:layer.id});}}>刪除圖層</button>
 <button onClick={()=>{const id=Math.max(0,...layer.entries.map(e=>e.id))+1;onEdit({type:'createEntry',layerId:layer.id,entry:{id,name:'項目 '+id,color:'#6688aa',cells:[],referenceIds:[]}});}}>新增項目</button>
 <MapObjectList items={layer.entries} selected={selectedEntry} onSelect={id=>onBrush(id,'view')} disabled={disabled} label="自訂項目"/>{layer.entries.filter(entry=>entry.id===selectedEntry).map(entry=><div key={entry.id} className={`grid gap-1 border p-2 ${selectedEntry===entry.id?'ring-2 ring-current':''}`}><button aria-pressed={selectedEntry===entry.id} onClick={()=>onBrush(entry.id,'view')}>選取 {entry.name}</button>
 <input aria-label="項目名稱" disabled={entry.locked} defaultValue={entry.name} maxLength={100} onBlur={e=>{if(e.target.value.trim()&&e.target.value!==entry.name)onEdit({type:'patchEntry',layerId:layer.id,entryId:entry.id,patch:{name:e.target.value.trim()}});}}/>
 <MapColor disabled={entry.locked} value={entry.color} onChange={color=>onEdit({type:'patchEntry',layerId:layer.id,entryId:entry.id,patch:{color}})}/>
 <MapNotes disabled={entry.locked} value={entry.notes??''} onChange={notes=>onEdit({type:'patchEntry',layerId:layer.id,entryId:entry.id,patch:{notes}})}/>
 <label><input type="checkbox" checked={!!entry.locked} onChange={e=>onEdit({type:'patchEntry',layerId:layer.id,entryId:entry.id,patch:{locked:e.target.checked}})}/>鎖定</label>
 {layer.reference&&<select multiple aria-label="參照對象" disabled={entry.locked} value={(entry.referenceIds??[]).map(String)} onChange={e=>onEdit({type:'patchEntry',layerId:layer.id,entryId:entry.id,patch:{referenceIds:Array.from(e.target.selectedOptions,o=>Number(o.value))}})}>{human[layer.reference].map(entity=><option key={entity.id} value={entity.id}>{entity.name}</option>)}</select>}
 <span>{entry.cells.length} 地格</span>{layer.mode!=='linked'&&<div><button disabled={entry.locked} onClick={()=>onBrush(entry.id,'paint')}>繪製</button><button disabled={entry.locked} onClick={()=>onBrush(entry.id,'erase')}>擦除</button><button onClick={()=>onBrush(entry.id,'view')}>停止筆刷</button></div>}<button disabled={entry.locked} onClick={()=>{if(confirm('刪除此項目？'))onEdit({type:'removeEntry',layerId:layer.id,entryId:entry.id});}}>刪除項目</button>
 </div>)}</>}
 </fieldset></section>;
}
