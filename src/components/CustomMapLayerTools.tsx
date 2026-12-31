import {bestCustomLocation,resolveCustomLayer} from '../features/worldMap/customMapLayers';
import {MapObjectList,MapColor,MapNotes,MapCategoryRow} from './MapObjectSidebar';
import {OutlinedField} from './OutlinedField';
import ModalDialog from './ModalDialog';
import {Layers,Lock,LockOpen,LocateFixed,X} from 'lucide-react';
import {useState,useEffect,useId,type FormEvent} from 'react';
import type {CustomMapLayer,CustomLayerAction} from '../features/worldMap/customMapLayers';
import type {HumanGeography} from '../features/worldMap/humanGeography';

const distributions=[
 {value:'exclusive',label:'互斥分布',description:'同一地點只能屬於一個項目。'},
 {value:'overlap',label:'重疊分布',description:'同一地點可以屬於多個項目。'}
] as const;
const modes=[
 {value:'free',label:'自由繪製',description:'使用筆刷自由編輯分布範圍。'},
 {value:'restricted',label:'限制疆域',description:'僅能在指定國家或省份內繪製。'},
 {value:'linked',label:'疆域連動',description:'引用國家或省份的分布，自動同步。'}
] as const;
const references=[{value:'states',label:'國家'},{value:'provinces',label:'省份'}] as const;

function LayerOptions<T extends string>({label,options,value,onChange,columns=false,disabled=false}:{label:string;options:readonly {value:T;label:string;description?:string}[];value:T;onChange:(value:T)=>void;columns?:boolean;disabled?:boolean}){
 const id=useId();
 return <fieldset disabled={disabled} className="min-w-0 space-y-1">
  <legend className="text-sm font-medium">{label}</legend>
  <div className={columns?'grid grid-cols-2 gap-1':'grid gap-1'}>
   {options.map(option=><label key={option.value} className={`flex min-h-10 cursor-pointer items-start gap-2 rounded-md border px-2 py-1.5 text-sm ${value===option.value?'border-current/55 bg-current/5':'border-current/15'} ${disabled?'opacity-60':''}`}>
    <input type="radio" name={id} value={option.value} checked={value===option.value} onChange={()=>onChange(option.value)} className="!m-0 !mt-1 !h-4 !w-4 !min-h-0 !p-0 shrink-0 accent-current"/>
    <span className="min-w-0"><span className="block font-medium">{option.label}</span>{option.description&&<span className="block text-xs leading-snug opacity-75">{option.description}</span>}</span>
   </label>)}
  </div>
 </fieldset>;
}

function ReferencePicker({entities,value,onChange,disabled,unavailable}:{entities:readonly {id:number;name:string}[];value:number[];onChange:(ids:number[])=>void;disabled:boolean;unavailable:Set<number>}){
 const [query,setQuery]=useState('');
 const filtered=entities.filter(e=>e.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
 return <fieldset disabled={disabled} className="min-w-0 space-y-1 border-t border-current/10 pt-2">
  <legend className="text-xs font-medium">參照對象（{value.length}）</legend>
  <input type="search" aria-label="搜尋參照對象" placeholder="搜尋參照對象" value={query} onChange={event=>setQuery(event.target.value)} className="!min-h-9 w-full rounded border bg-transparent px-2 text-sm"/>
  <div className="max-h-40 overflow-y-auto overscroll-contain rounded border border-current/15" role="group" aria-label="參照對象">
   {filtered.map(entity=>{const checked=value.includes(entity.id),occupied=unavailable.has(entity.id)&&!checked;return <label key={entity.id} className={`flex min-h-9 items-center gap-2 border-b border-current/10 px-2 py-1 text-sm last:border-b-0 ${occupied?'opacity-50':'cursor-pointer'}`}>
    <input type="checkbox" aria-label={entity.name} disabled={occupied} checked={checked} onChange={event=>onChange(event.target.checked?[...value,entity.id]:value.filter(id=>id!==entity.id))} className="!m-0 !h-4 !w-4 !min-h-0 !p-0 shrink-0 accent-current"/>
    <span className="min-w-0 flex-1 break-words">{entity.name}</span>{occupied&&<span className="shrink-0 text-xs">已引用</span>}
   </label>;})}
   {!filtered.length&&<p className="px-2 py-2 text-xs opacity-60">{entities.length?'找不到符合的對象':'尚無參照對象'}</p>}
  </div>
 </fieldset>;
}

type Props={
 neighbors:readonly (readonly number[])[];configuring:boolean;onLocate:(cell:number)=>void;creating:boolean;onDismiss:()=>void;
 selected:string;selectedEntry:number;layers:CustomMapLayer[];human:HumanGeography;disabled:boolean;error:string;
 onEdit:(action:CustomLayerAction)=>boolean;onLayer:(id:string)=>void;onBrush:(id:number,mode:'paint'|'erase'|'view')=>void;
};
export default function CustomMapLayerTools({layers,human,disabled,error,onEdit,onLayer,onBrush,selected,selectedEntry,creating,onDismiss,configuring,onLocate,neighbors}:Props){
 const [name,setName]=useState('');
 const [distribution,setDistribution]=useState<CustomMapLayer['distribution']>('exclusive');
 const [mode,setMode]=useState<CustomMapLayer['mode']>('free');
 const [reference,setReference]=useState<'states'|'provinces'>('states');
 const layer=layers.find(l=>l.id===selected);
 const resolved=layer?resolveCustomLayer(layer,human,neighbors.length):undefined;
 const modalOpen=creating||configuring;
 const title=configuring?'圖層設定':'新增自訂圖層';
 const ref=mode==='free'?null:reference;
 const distributionChanged=!!(configuring&&layer&&(layer.mode!==mode||layer.distribution!==distribution||layer.reference!==ref));
 const hasDistribution=!!layer?.entries.some(e=>e.cells.length||e.referenceIds?.length);
 const lockedChange=distributionChanged&&!!layer?.entries.some(e=>e.locked);
 useEffect(()=>{if(configuring&&layer){setName(layer.name);setDistribution(layer.distribution);setMode(layer.mode);setReference(layer.reference??'states');}else if(creating){setName('');setDistribution('exclusive');setMode('free');setReference('states');}},[creating,configuring,layer?.id]);
 const submit=(event:FormEvent<HTMLFormElement>)=>{
  event.preventDefault();if(disabled||!name.trim()||lockedChange)return;
  if(configuring){
   if(!layer)return;
   if(distributionChanged&&hasDistribution&&!window.confirm('變更分布設定將清除既有分布，確定繼續？'))return;
   if(onEdit({type:'configureLayer',layerId:layer.id,settings:{name:name.trim(),distribution,mode,reference:ref}}))onDismiss();
   return;
  }
  const id=crypto.randomUUID();
  if(onEdit({type:'createLayer',layer:{id,name:name.trim(),distribution,mode,reference:ref,entries:[]}})){onLayer(id);onDismiss();}
 };
 return <section className="flex min-h-0 flex-col gap-1 text-sm" aria-label="自訂圖層">
  {!layer&&<div className="grid gap-0.5 border-t border-current/10 pt-1">
   <h3 className="px-2 text-xs opacity-60">自訂圖層</h3>
   {layers.map(l=><MapCategoryRow key={l.id} icon={<Layers size={16}/>} label={l.name} count={l.entries.length} disabled={disabled} onClick={()=>onLayer(l.id)}/>)}
  </div>}
  {modalOpen&&<ModalDialog aria-label={title} onDismiss={onDismiss} dismissOnBackdrop className="max-h-[85dvh] w-[min(94vw,28rem)] overflow-y-auto rounded-xl bg-[var(--color-bg)] !p-0 text-[var(--color-text)] backdrop:bg-black/40">
   <form onSubmit={submit} className="flex min-w-0 flex-col">
    <header className="sticky top-0 z-10 flex shrink-0 items-center justify-between gap-2 border-b border-current/10 bg-[var(--color-bg)] px-3 py-1.5">
     <h3 className="font-semibold">{title}</h3>
     <button type="button" aria-label="取消並關閉" onClick={onDismiss} className="grid !min-h-9 !min-w-9 place-items-center !border-0 !shadow-none"><X size={18}/></button>
    </header>
    <fieldset disabled={disabled} className="grid min-w-0 gap-3 px-3 py-3">
     <OutlinedField label="圖層名稱"><input type="text" required maxLength={100} value={name} onChange={e=>setName(e.target.value)} placeholder="輸入圖層名稱" className="!min-h-9 w-full bg-transparent px-2 text-sm"/></OutlinedField>
     <LayerOptions<CustomMapLayer['distribution']> label="分布方式" options={distributions} value={distribution} onChange={setDistribution}/>
     <LayerOptions<CustomMapLayer['mode']> label="編輯模式" options={modes} value={mode} onChange={setMode}/>
     {mode!=='free'&&<LayerOptions<'states'|'provinces'> label="參照圖層" options={references} value={reference} onChange={setReference} columns/>}
     {lockedChange?<p role="alert" className="rounded-md bg-amber-500/10 px-2 py-1.5 text-xs">請先解除項目鎖定，才能變更分布設定。</p>:distributionChanged&&hasDistribution?<p className="rounded-md bg-amber-500/10 px-2 py-1.5 text-xs">變更分布方式、編輯模式或參照圖層會清除原有分布。</p>:null}
     {error&&<p role="alert" className="text-sm text-red-600 dark:text-red-300">{error}</p>}
    </fieldset>
    <footer className="sticky bottom-0 grid shrink-0 grid-cols-2 gap-2 border-t border-current/10 bg-[var(--color-bg)] px-3 py-2">
     <button type="button" onClick={onDismiss} className="!min-h-10 rounded-md border px-2">取消</button>
     <button type="submit" disabled={disabled||!name.trim()||lockedChange||(configuring&&!layer)} className="!min-h-10 rounded-md border bg-current/10 px-2 font-medium disabled:opacity-40">{configuring?'儲存設定':'新增圖層'}</button>
    </footer>
   </form>
  </ModalDialog>}
  {layer&&<fieldset disabled={disabled} className="flex min-h-0 min-w-0 flex-col gap-1">
   <MapObjectList key={layer.id} items={layer.entries.map(entry=>({...entry,lock:entry.locked?'full' as const:'none' as const}))} selected={selectedEntry} onSelect={id=>onBrush(id,'view')} disabled={disabled} label="自訂項目"/>
   {layer.entries.filter(entry=>entry.id===selectedEntry).map(entry=>{
    const cells=resolved?.entries.find(e=>e.id===entry.id)?.cells??[];
    const unavailable=new Set(layer.mode==='linked'&&layer.distribution==='exclusive'?layer.entries.filter(e=>e.id!==entry.id).flatMap(e=>e.referenceIds??[]):[]);
    return <section key={layer.id+':'+entry.id} className="grid min-w-0 gap-2 border-t border-current/10 pt-1">
     <div className="flex items-center gap-1">
      <h3 className="min-w-0 flex-1 truncate font-medium" title={entry.name}>{entry.name}</h3>
      <button type="button" aria-label="定位項目" title="定位項目" className="grid !min-h-9 !min-w-9 place-items-center !border-0 !shadow-none" disabled={!cells.length} onClick={()=>{const cell=bestCustomLocation(cells,neighbors);if(cell!==undefined)onLocate(cell);}}><LocateFixed size={16}/></button>
      <button type="button" aria-label={entry.locked?'解除鎖定':'鎖定項目'} aria-pressed={!!entry.locked} className="grid !min-h-9 !min-w-9 place-items-center !border-0 !shadow-none" onClick={()=>onEdit({type:'patchEntry',layerId:layer.id,entryId:entry.id,patch:{locked:!entry.locked}})}>{entry.locked?<Lock size={16}/>:<LockOpen size={16}/>}</button>
     </div>
     <OutlinedField label="名稱"><input key={entry.name} aria-label="項目名稱" disabled={entry.locked} defaultValue={entry.name} maxLength={100} className="!min-h-9 w-full bg-transparent px-2" onBlur={e=>{const value=e.target.value.trim();if(!value||value===entry.name){e.target.value=entry.name;return;}if(!onEdit({type:'patchEntry',layerId:layer.id,entryId:entry.id,patch:{name:value}}))e.target.value=entry.name;}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}}}/></OutlinedField>
     <MapColor disabled={entry.locked} value={entry.color} onChange={color=>onEdit({type:'patchEntry',layerId:layer.id,entryId:entry.id,patch:{color}})}/>
     <MapNotes disabled={entry.locked} value={entry.notes??''} onChange={notes=>onEdit({type:'patchEntry',layerId:layer.id,entryId:entry.id,patch:{notes}})}/>
     {layer.reference&&<ReferencePicker key={layer.reference} entities={human[layer.reference]} value={entry.referenceIds??[]} disabled={!!entry.locked} unavailable={unavailable} onChange={referenceIds=>onEdit({type:'patchEntry',layerId:layer.id,entryId:entry.id,patch:{referenceIds}})}/>}
    </section>;
   })}
  </fieldset>}
  {!modalOpen&&error&&<p role="alert" className="text-sm text-red-600 dark:text-red-300">{error}</p>}
 </section>;
}
