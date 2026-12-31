import {manageCustomLayers,paintReferencedCustomLayer,resolveCustomLayer} from '../src/features/worldMap/customMapLayers.ts';
// The editing operations use the original NEXUS geography engine.
import {assignment,assignNewCountryColors,defaultCountryColor,emptyHuman,expandHuman,generateHuman,isAnnotationLayer,landBrushCells,nearestCell,paintHuman,roadPath,validateHuman} from '../src/features/worldMap/humanGeography.ts';

export {emptyHuman};
export const humanLayerLabels={states:'國家',provinces:'省份',roads:'路線',landmarks:'地標'};

function preserveProvinces(current,next){
  if(next.provinces.length||!current.provinces.length)return next;
  const parentByProvince=new Map(current.provinces.map(province=>[province.id,province.parent]));
  const changesProvince=current.provinces.some(province=>next.state[province.center]!==province.parent)
    ||current.province.some((id,index)=>id&&next.state[index]!==parentByProvince.get(id));
  if(changesProvince)throw new Error('此國界調整會影響既有省份，請先處理受影響的省界。');
  return {...next,provinces:current.provinces,province:current.province};
}

function changeAnnotations(value,drawing,layer,action,cellCount){
  const list=value[layer]??[];
  let id=action.id??0;
  let updated;
  if(action.type==='create'){
    id=Math.max(0,...list.map(entry=>entry.id))+1;
    const name=String(action.name??'').trim();
    if(!name)throw new Error('請輸入地圖條目名稱');
    if(list.some(entry=>entry.name===name))throw new Error('這個名稱已存在');
    const entry={id,name,color:'#'+((id*2654435761)>>>8).toString(16).padStart(6,'0').slice(-6),
      aliases:[],summary:'',body:''};
    updated=[...list,
      {...entry,center:null,kind:action.kind==='town'?'town':'site',locked:false}];
  }else{
    const original=list.find(entry=>entry.id===id);
    if(!original)throw new Error('請先選取地圖條目');
    let patch;
    switch(action.type){
      case 'link':
      case 'unlink':{
        const target=action.target;
        if(target?.layer!=='landmarks'||target.layer===layer&&target.id===id)throw new Error('請選擇其他地圖條目');
        if(!value[target.layer]?.some(entry=>entry.id===target.id))throw new Error('找不到關聯條目');
        const updateReference=(current,entryLayer,entryId,ref)=>{
          const matches=value=>value.layer===ref.layer&&value.id===ref.id;
          return {...current,[entryLayer]:current[entryLayer].map(entry=>{
            if(entry.id!==entryId)return entry;
            const references=(entry.references??[]).filter(value=>!matches(value));
            return {...entry,references:action.type==='link'?[...references,ref]:references};
          })};
        };
        const oneWay=updateReference(value,layer,id,{layer:target.layer,id:target.id});
        const next=updateReference(oneWay,target.layer,target.id,{layer,id});
        validateHuman(next,cellCount);
        return {value:next,selected:id};
      }
      case 'patch':
        patch=Object.fromEntries(Object.entries(action.patch??{}).filter(([key])=>
          ['name','summary','body','aliases','color','locked'].includes(key)));
        break;
      case 'place':{
        if(layer!=='landmarks'||original.locked)throw new Error('請先解除地標位置鎖定');
        const center=nearestCell(drawing,...action.point);
        if(center<0||drawing.scalarMesh.heights[center]<0)throw new Error('請選擇陸地');
        patch={center};
        break;
      }
      case 'unplace':
        if(layer!=='landmarks'||original.locked)throw new Error('請先解除地標位置鎖定');
        patch={center:null};
        break;
      case 'remove':
        if(original.locked)throw new Error('請先解除地標位置鎖定');
        updated=list.filter(entry=>entry.id!==id);
        id=0;
        break;
      default: throw new Error('地圖條目操作無效');
    }
    if(patch)updated=list.map(entry=>entry.id===id?{...entry,...patch}:entry);
  }
  const next={...value,[layer]:updated};
  if(action.type==='remove'){
    for(const key of ['landmarks']){
      if(next[key])next[key]=next[key].map(entry=>entry.references?{...entry,
        references:entry.references.filter(ref=>ref.layer!==layer||ref.id!==action.id)}:entry);
    }
  }
  validateHuman(next,cellCount);
  return {value:next,selected:id};
}

export function changeHumanGeography(value,drawing,layer,action){
  if(!Object.hasOwn(humanLayerLabels,layer))throw new Error('人文圖層無效');
  const mesh=drawing?.scalarMesh;
  if(!mesh?.heights||!mesh.neighbors)throw new Error('地格資料尚未準備完成');
  if(isAnnotationLayer(layer))return changeAnnotations(value,drawing,layer,action,mesh.heights.length);
  let next=value;
  let selected=action.id??0;
  if(action.type==='lock'){
    if(!['none','generation','full'].includes(action.value))throw new Error('鎖定狀態無效');
    next={...value,[layer]:value[layer].map(e=>e.id===selected?{...e,lock:action.value}:e)};
    return {value:next,selected};
  }
  if(['rename','color','notes','remove','paint','moveCenter'].includes(action.type)&&value[layer].some(e=>e.id===selected&&e.lock==='full'))throw new Error('請先解除完整鎖定');
  if(layer==='roads'&&(action.type==='createRoad'||action.type==='roadGeometry')){
    const geometry=action.geometry;
    if(!Array.isArray(geometry)||geometry.length<2||geometry.length>1000||geometry.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||Math.abs(p[0])>180||Math.abs(p[1])>90))throw Error('路線至少需要兩個有效控制點');
    if(action.type==='createRoad'){
      selected=Math.max(0,...value.roads.map(r=>r.id))+1;
      next={...value,roads:[...value.roads,{id:selected,name:'路線 '+selected,geometry,notes:'',lock:'none'}]};
    }else{
      const road=value.roads.find(r=>r.id===selected);if(!road||road.lock==='full')throw Error('請先選取未鎖定路線');
      next={...value,roads:value.roads.map(r=>r.id===selected?{...r,geometry}:r)};
    }
    validateHuman(next,mesh.heights.length);return {value:next,selected};
  }
  if(action.type==='expand'||action.type==='generate'){
    if(layer==='roads')throw new Error('道路須點選起終點');
    next=action.type==='expand'?expandHuman(value,drawing,layer):generateHuman(value,drawing,layer,action.count,action.append===true);
  }else if(action.type==='paint'){
    if(layer==='roads')throw new Error('道路須點選起終點');
    if(!selected)throw new Error('請先選擇項目');
    next=paintHuman(value,drawing,layer,selected,action.points,action.radius,action.erase===true,action.free===true);
  }else if(action.type==='moveCenter'){
    if(layer==='roads')throw new Error('道路沒有中心');
    const entity=value[layer].find(e=>e.id===selected),cell=nearestCell(drawing,...action.point),key=assignment[layer];
    if(!entity||cell<0||mesh.heights[cell]<0)throw new Error('請選擇有效陸地');
    if(value[key][cell]&&value[key][cell]!==selected||value[layer].some(e=>e.id!==selected&&e.center===cell))throw new Error('不得移入其他物件領土或中心');
    if(layer==='provinces'&&value.state[cell]!==entity.parent)throw new Error('中心必須位於所屬國家');
    const owners=value[key].length?value[key].slice():Array(mesh.heights.length).fill(0);owners[cell]=selected;
    next={...value,[key]:owners,[layer]:value[layer].map(e=>e.id===selected?{...e,center:cell}:e)};
  }else if(action.type==='rename'||action.type==='color'||action.type==='notes'||action.type==='remove'){
    if(layer==='provinces'&&action.type==='color')throw new Error('省份色彩由系統自動分配');
    if(!value[layer].some(entity=>entity.id===selected))throw new Error('找不到人文項目');
    const items=action.type==='remove'?value[layer].filter(entity=>entity.id!==selected)
      :value[layer].map(entity=>entity.id===selected?{...entity,[action.type==='rename'?'name':action.type==='notes'?'notes':'color']:action.value}:entity);
    next={...value,[layer]:items};
    if(action.type==='remove'&&layer!=='roads'){
      const key=assignment[layer];
      next[key]=value[key].map(id=>id===selected?0:id);
      if(layer==='states')next={...next,provinces:[],province:[]};
    }
    if(action.type==='remove')selected=0;
  }else if(action.type==='add'){
    const cell=nearestCell(drawing,...action.point);
    if(cell<0||mesh.heights[cell]<0)throw new Error('請選擇陸地');
    if(layer==='roads'&&action.start===undefined)return {value,selected,roadStart:cell};
    if(value[layer].length>=512)throw new Error('已達數量上限');
    selected=Math.max(0,...value[layer].map(entity=>entity.id))+1;
    const name=(layer==='roads'?'道路':humanLayerLabels[layer])+' '+selected;
    if(layer==='roads'){
      if(action.start===cell)throw new Error('請選擇不同的終點');
      next={...value,roads:[...value.roads,{id:selected,name,geometry:roadPath(drawing,action.start,cell).map(i=>{const p=mesh.points[i];return [Math.atan2(p[1],p[0])*180/Math.PI,Math.asin(p[2])*180/Math.PI];})}]};
    }else{
      const parent=layer==='provinces'?value.state[cell]??0:0;
      if(layer==='provinces'&&!parent)throw new Error('請在已有國境內建立省份');
      if(value[layer].some(entity=>entity.center===cell))throw new Error('此地格已有中心');
      const color=defaultCountryColor(selected);
      const key=assignment[layer],owners=value[key].length?value[key].slice():Array(mesh.heights.length).fill(0);
      if(owners[cell]&&(layer!=='states'||value.province[cell]||value.states.some(e=>e.id===owners[cell]&&e.lock&&e.lock!=='none')))throw new Error('請在未受保護的陸地建立中心');
      owners[cell]=selected;next={...value,[key]:owners,[layer]:[...value[layer],{id:selected,name,color,center:cell,parent}]};if(layer==='states')next=assignNewCountryColors(expandHuman(next,drawing,layer),drawing,[selected]);
    }
  }
  if(layer==='states')next=preserveProvinces(value,next);
  if(next.customLayers&&(layer==='states'||layer==='provinces')){
    next={...next,customLayers:next.customLayers.map(l=>{
      if(!l.reference||l.mode==='free')return l;
      const valid=new Set(next[l.reference].map(e=>e.id));
      const cleaned={...l,entries:l.entries.map(e=>({...e,referenceIds:(e.referenceIds??[]).filter(id=>valid.has(id))}))};
      return resolveCustomLayer(cleaned,next,mesh.heights.length);
    })};
  }
  validateHuman(next,mesh.heights.length);
  return {value:next,selected};
}

/** Custom layer edits use the same immutable geography snapshot as other map edits. */
export function changeCustomGeography(value,drawing,action){
  const mesh=drawing?.scalarMesh;
  if(!mesh?.heights)throw Error('地格資料尚未準備完成');
  const count=mesh.heights.length;
  const layers=value.customLayers??[];
  let next;
  if(action.type==='paint'){
    const layer=layers.find(l=>l.id===action.layerId);
    if(!layer)throw Error('找不到自訂圖層');
    const cells=landBrushCells(drawing,action.points,action.radius);
    next=layers.map(l=>l===layer?paintReferencedCustomLayer(l,value,action.entryId,cells,count,action.erase===true):l);
  }else next=manageCustomLayers(layers,action,count);
  next=next.map(l=>resolveCustomLayer(l,value,count));
  const result={...value,customLayers:next};
  validateHuman(result,count);
  return result;
}
