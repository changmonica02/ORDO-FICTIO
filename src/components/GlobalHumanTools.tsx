import {useState} from 'react';
import {OutlinedField} from './OutlinedField';
import {changeHumanGeography,humanLayerLabels} from '../../product/map-human.mjs';
import {isAnnotationLayer,type AnnotationLayer,type HumanGeography,type HumanLayer} from '../features/worldMap/humanGeography';

type Props={
 value:HumanGeography;layer:HumanLayer;onLayer:(value:HumanLayer)=>void;
 mode:string;onMode:(value:string)=>void;
 selected:number;onSelect:(id:number)=>void;
 onEdit:(action:Parameters<typeof changeHumanGeography>[3])=>void;
 radius:number;onRadius:(value:number)=>void;onLocate:(cell:number)=>void;disabled:boolean;error:string;
};

export default function GlobalHumanTools({value,layer,onLayer,mode,onMode,selected,onSelect,onEdit,radius,onRadius,onLocate,disabled,error}:Props){
 const [count,setCount]=useState(12);
 const [categoryOpen,setCategoryOpen]=useState(false);
 const route=layer==='roads';
 const layers=Object.keys(humanLayerLabels) as HumanLayer[];
 return <fieldset disabled={disabled} className="space-y-3 text-sm [&_button]:min-h-11 [&_button]:rounded [&_button]:border [&_button]:px-2 [&_input]:min-h-11 [&_select]:min-h-11">
  {categoryOpen?<>
   <button onClick={()=>{setCategoryOpen(false);onMode('view');}}>返回 · {humanLayerLabels[layer]}</button>
   {isAnnotationLayer(layer)?<>
    <button onClick={()=>{
     const name=prompt('名稱')?.trim();
     if(name)onEdit({type:'create',name});
    }}>新增{layer==='religions'?'宗教':'地點'}</button>
    {layer==='landmarks'&&<button onClick={()=>{
     const name=prompt('城鎮名稱')?.trim();
     if(name)onEdit({type:'create',name,kind:'town'});
    }}>新增城鎮</button>}
    {(value[layer]??[]).map(entry=><section key={entry.id} className="space-y-1">
     <button aria-pressed={selected===entry.id} onClick={()=>{onSelect(entry.id);onMode('view');}}>
      {entry.name}{'center' in entry&&entry.center===null?' · 未配置':''}
     </button>
     {selected===entry.id&&<>
      <label className="block">名稱<input className="w-full bg-transparent" maxLength={100} value={entry.name}
        onChange={event=>onEdit({type:'patch',id:entry.id,patch:{name:event.target.value}})}/></label>
      <label className="block">別名<input className="w-full bg-transparent" defaultValue={entry.aliases.join('、')}
        onBlur={event=>onEdit({type:'patch',id:entry.id,patch:{aliases:event.target.value.split('、').map(alias=>alias.trim()).filter(Boolean)}})}/></label>
      <label className="block">摘要<textarea className="w-full bg-transparent" maxLength={1000} value={entry.summary}
        onChange={event=>onEdit({type:'patch',id:entry.id,patch:{summary:event.target.value}})}/></label>
      <label className="block">正文<textarea className="w-full bg-transparent" maxLength={16000} value={entry.body}
        onChange={event=>onEdit({type:'patch',id:entry.id,patch:{body:event.target.value}})}/></label>
      <label className="block">顏色<input type="color" value={entry.color}
        onChange={event=>onEdit({type:'patch',id:entry.id,patch:{color:event.target.value}})}/></label>
      {'cells' in entry?<>
       <label><input type="checkbox" checked={entry.visible}
         onChange={event=>onEdit({type:'patch',id:entry.id,patch:{visible:event.target.checked}})}/>顯示分布</label>
       <div className="flex flex-wrap gap-1">
        <button aria-pressed={mode==='paint'} onClick={()=>onMode(mode==='paint'?'view':'paint')}>繪製分布</button>
        <button aria-pressed={mode==='erase'} onClick={()=>onMode(mode==='erase'?'view':'erase')}>擦除分布</button>
       </div>
       <label className="block">筆刷半徑 {radius}°
        <input type="range" min="0.5" max="10" step="0.5" value={radius} className="w-full"
          onChange={event=>onRadius(Number(event.target.value))}/>
       </label>
      </>:<>
       <label><input type="checkbox" checked={entry.locked}
         onChange={event=>{onMode('view');onEdit({type:'patch',id:entry.id,patch:{locked:event.target.checked}});}}/>鎖定位置</label>
       <div className="flex flex-wrap gap-1">
        <button disabled={entry.locked} aria-pressed={mode==='add'}
          onClick={()=>onMode(mode==='add'?'view':'add')}>{entry.center===null?'在地圖配置':'移動位置'}</button>
        <button disabled={entry.locked||entry.center===null}
          onClick={()=>{onMode('view');onEdit({type:'unplace',id:entry.id});}}>解除配置</button>
       </div>
      </>}
      {'center' in entry&&entry.center!==null&&<button onClick={()=>{if(entry.center!==null)onLocate(entry.center);}}>在地圖定位</button>}
      {'cells' in entry&&entry.cells.length>0&&<button onClick={()=>onLocate(entry.cells[0])}>在地圖定位</button>}
      <label className="block">關聯條目
       <select aria-label="關聯條目" className="w-full bg-transparent" value="" onChange={event=>{
        const [layerName,id]=event.target.value.split(':');
        if(isAnnotationLayer(layerName as HumanLayer))onEdit({type:'link',id:entry.id,target:{layer:layerName,id:Number(id)}});
       }}>
        <option value="">新增關聯</option>
        {(['religions','landmarks'] as AnnotationLayer[]).flatMap(group=>(value[group]??[])
         .filter(other=>(group!==layer||other.id!==entry.id)&&!entry.references?.some(ref=>ref.layer===group&&ref.id===other.id))
         .map(other=><option key={group+':'+other.id} value={group+':'+other.id}>{humanLayerLabels[group]} · {other.name}</option>))}
       </select>
      </label>
      {entry.references?.map(ref=>{
       const linked=value[ref.layer]?.find(other=>other.id===ref.id);
       return linked&&<div key={ref.layer+':'+ref.id} className="flex gap-1">
        <button onClick={()=>{onLayer(ref.layer);onSelect(ref.id);}}>{linked.name}</button>
        <button onClick={()=>onEdit({type:'unlink',id:entry.id,target:ref})}>解除關聯</button>
       </div>;
      })}
      <button disabled={'locked' in entry&&entry.locked} onClick={()=>{
       if(confirm('要刪除「'+entry.name+'」及其配置與正文嗎？')){onMode('view');onEdit({type:'remove',id:entry.id});}
      }}>刪除條目</button>
     </>}
    </section>)}
   </>:<>
  <select aria-label="人文操作" value={mode} onChange={event=>onMode(event.target.value)} className="w-full bg-transparent">
   <option value="view">瀏覽地圖</option>
   <option value="add">{route?'繪製道路（依序點選起終點）':'新增中心（點選陸地）'}</option>
   {!route&&<><option value="paint">繪製分布</option><option value="erase">擦除分布</option></>}
  </select>
  {!route&&<label className="block">筆刷半徑 {radius}°
   <input type="range" min="0.5" max="10" step="0.5" value={radius} className="w-full" onChange={event=>onRadius(Number(event.target.value))}/>
  </label>}
  {!route&&<>
   <OutlinedField className="flex items-center gap-2" label="生成數量">
    <input aria-label="生成數量" type="number" min={1} max={128} value={count} className="w-20 bg-transparent"
      onChange={event=>setCount(Math.max(1,Math.min(128,Number(event.target.value)||1)))}/>
   </OutlinedField>
   <button onClick={()=>{if(confirm('要取代目前圖層的項目與分布嗎？'))onEdit({type:'generate',count});}}>生成並取代本層</button>
   <button onClick={()=>{if(confirm('要以現有中心重新推演此圖層的分布嗎？'))onEdit({type:'expand',id:selected});}}>重新推演分布</button>
  </>}
  <div className="space-y-2">
   {value[layer].map(entry=><div key={entry.id} className="space-y-1 rounded border p-2">
    <button aria-pressed={selected===entry.id} onClick={()=>onSelect(entry.id)}>{entry.name}</button>
    <input aria-label="名稱" maxLength={100} className="w-full bg-transparent" value={entry.name}
      onChange={event=>onEdit({type:'rename',id:entry.id,value:event.target.value})}/>
    {'color' in entry&&<input aria-label="顏色" type="color" value={entry.color}
      onChange={event=>onEdit({type:'color',id:entry.id,value:event.target.value})}/>}
    <button onClick={()=>{if(confirm('要刪除「'+entry.name+'」及其地圖配置嗎？'))onEdit({type:'remove',id:entry.id});}}>刪除</button>
   </div>)}
  </div>
   </>}
  </>:<div className="grid grid-cols-6 gap-2">
   {layers.map((key,index)=><button key={key} className={index<2?'col-span-3':'col-span-2'} onClick={()=>{
    onLayer(key);setCategoryOpen(true);
   }}>{humanLayerLabels[key]}</button>)}
  </div>}
  {error&&<p role="alert" className="text-red-600">{error}</p>}
 </fieldset>;
}
