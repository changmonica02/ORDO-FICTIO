import {useState} from 'react';
import {ArrowLeft,X} from 'lucide-react';
import {MapObjectList,MapObjectFooter,MapConfirmButton,MapLockButton} from './MapObjectSidebar';
import {OutlinedField} from './OutlinedField';
import {changeHumanGeography,humanLayerLabels} from '../../product/map-human.mjs';
import {isAnnotationLayer,type AnnotationLayer,type HumanGeography,type HumanLayer} from '../features/worldMap/humanGeography';

type Props={
 categoryOpen:boolean;onBack:()=>void;
 value:HumanGeography;layer:HumanLayer;onLayer:(value:HumanLayer)=>void;
 mode:string;onMode:(value:string)=>void;
 selected:number;onSelect:(id:number)=>void;
 onEdit:(action:Parameters<typeof changeHumanGeography>[3])=>void;
 radius:number;onRadius:(value:number)=>void;onLocate:(cell:number)=>void;disabled:boolean;error:string;
};

export default function GlobalHumanTools({categoryOpen,onBack,value,layer,onLayer,onMode,selected,onSelect,onEdit,onLocate,disabled,error}:Props){
 const [count,setCount]=useState(12),[generationOpen,setGenerationOpen]=useState(false);


 const route=layer==='roads';
 const layers=Object.keys(humanLayerLabels) as HumanLayer[];
 return <fieldset disabled={disabled} className="space-y-3 text-sm [&_button]:min-h-11 [&_button]:rounded [&_button]:px-2 [&_button]:hover:bg-current/5 [&_input]:min-h-11 [&_select]:min-h-11">
  {categoryOpen?<>
   <div className="flex items-center gap-2"><button type="button" aria-label="返回人文" className="min-w-11 !border-0 !shadow-none" onClick={onBack}><ArrowLeft size={18}/></button><span>{humanLayerLabels[layer]}</span></div>
   {isAnnotationLayer(layer)?<>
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
       
      </>:<>
       <label><input type="checkbox" checked={entry.locked}
         onChange={event=>{onMode('view');onEdit({type:'patch',id:entry.id,patch:{locked:event.target.checked}});}}/>鎖定位置</label>
       <div className="flex flex-wrap gap-1">
        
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
      
     </>}
    </section>)}
   </>:<>
  
  {!route&&<><button type="button" className="w-full text-left !border-0 !shadow-none" onClick={()=>setGenerationOpen(true)}>生成與分布設定</button>{generationOpen&&<div className="fixed inset-0 z-[100] grid place-items-center bg-black/40 p-4"><section role="alertdialog" aria-modal="true" aria-label="生成與分布設定" className="grid w-full max-w-sm gap-3 rounded-xl bg-[var(--color-bg)] p-4 shadow-xl"><header className="flex items-center justify-between"><h3>生成與分布設定</h3><button type="button" aria-label="關閉" onClick={()=>setGenerationOpen(false)}><X size={18}/></button></header>
   <OutlinedField className="flex items-center gap-2" label="生成數量">
    <input aria-label="生成數量" type="number" min={1} max={128} value={count} className="w-20 bg-transparent"
      onChange={event=>setCount(Math.max(1,Math.min(128,Number(event.target.value)||1)))}/>
   </OutlinedField>
   <p className="text-xs opacity-70">既有項目：{value[layer].length}；鎖定：{value[layer].filter(e=>'lock' in e&&e.lock&&e.lock!=='none').length}</p><MapConfirmButton message="保留既有項目及領土，只在未歸屬陸地追加生成。" onConfirm={()=>{setGenerationOpen(false);onEdit({type:'generate',count,append:true});}}>追加生成</MapConfirmButton><MapConfirmButton message="取代未鎖定項目及分布，保留鎖定項目。先顯示預覽。" onConfirm={()=>{setGenerationOpen(false);onEdit({type:'generate',count});}}>生成並取代未鎖定項目</MapConfirmButton>
   <MapConfirmButton message="要以現有中心重新推演此圖層的分布嗎？" onConfirm={()=>{setGenerationOpen(false);onEdit({type:'expand',id:selected});}}>重新推演分布</MapConfirmButton></section></div>}
  </>}
  <MapObjectList<(typeof value)[typeof layer][number]> items={value[layer]} selected={selected} label={humanLayerLabels[layer]} onLocate={id=>{const entry=value[layer].find(e=>e.id===id);if(entry&&'center' in entry&&typeof entry.center==='number')onLocate(entry.center);}} onSelect={id=>{onSelect(id);onMode('view');}}/>
  {value[layer].filter(entry=>entry.id===selected).map(entry=><section key={entry.id} className="space-y-2 border-t border-current/10 pt-2">
   <div className="flex items-center justify-between"><h3 className="text-xs opacity-70">物件詳情</h3>{'center' in entry&&<MapLockButton value={entry.lock} onChange={lock=>{onMode('view');onEdit({type:'lock',id:entry.id,value:lock});}}/>}</div>
   <OutlinedField label="名稱"><input disabled={'lock' in entry&&entry.lock==='full'} aria-label="名稱" maxLength={100} className="w-full bg-transparent px-2" value={entry.name} onChange={event=>onEdit({type:'rename',id:entry.id,value:event.target.value})}/></OutlinedField>
   {'color' in entry&&<label className="flex items-center justify-between">色彩<input disabled={'lock' in entry&&entry.lock==='full'} aria-label="色彩" type="color" value={entry.color} onChange={event=>onEdit({type:'color',id:entry.id,value:event.target.value})}/></label>}
   {'center' in entry&&<OutlinedField label="備註"><textarea aria-label="備註" disabled={entry.lock==='full'} maxLength={10000} className="min-h-20 w-full bg-transparent p-2" value={entry.notes??''} onChange={event=>onEdit({type:'notes',id:entry.id,value:event.target.value})}/></OutlinedField>}
   <MapObjectFooter>{'center' in entry&&typeof entry.center==='number'&&<button onClick={()=>onLocate(entry.center as number)}>定位</button>}</MapObjectFooter>
  </section>)}

   </>}
  </>:<div className="grid gap-1">
   {layers.map((key)=><button key={key} className="text-left" onClick={()=>{
    onLayer(key);
   }}>{humanLayerLabels[key]}</button>)}
  </div>}
  {error&&<p role="alert" className="text-red-600">{error}</p>}
 </fieldset>;
}
