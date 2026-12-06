// The editing operations use the original NEXUS geography engine.
import {assignment,emptyHuman,expandHuman,generateHuman,nearestCell,paintHuman,roadPath,validateHuman} from '../src/features/worldMap/humanGeography.ts';

export {emptyHuman};
export const humanLayerLabels={states:'國家',provinces:'省份',cultures:'文化',roads:'道路'};

function preserveProvinces(current,next){
  if(next.provinces.length||!current.provinces.length)return next;
  const parentByProvince=new Map(current.provinces.map(province=>[province.id,province.parent]));
  const changesProvince=current.provinces.some(province=>next.state[province.center]!==province.parent)
    ||current.province.some((id,index)=>id&&next.state[index]!==parentByProvince.get(id));
  if(changesProvince)throw new Error('此國界調整會影響既有省份，請先處理受影響的省界。');
  return {...next,provinces:current.provinces,province:current.province};
}

export function changeHumanGeography(value,drawing,layer,action){
  if(!Object.hasOwn(humanLayerLabels,layer))throw new Error('人文圖層無效');
  const mesh=drawing?.scalarMesh;
  if(!mesh?.heights||!mesh.neighbors)throw new Error('地格資料尚未準備完成');
  let next=value;
  let selected=action.id??0;
  if(action.type==='expand'||action.type==='generate'){
    if(layer==='roads')throw new Error('道路須點選起終點');
    next=action.type==='expand'?expandHuman(value,drawing,layer):generateHuman(value,drawing,layer,action.count);
  }else if(action.type==='paint'){
    if(layer==='roads')throw new Error('道路須點選起終點');
    next=paintHuman(value,drawing,layer,selected,action.points,action.radius);
  }else if(action.type==='rename'||action.type==='color'||action.type==='remove'){
    if(!value[layer].some(entity=>entity.id===selected))throw new Error('找不到人文項目');
    const items=action.type==='remove'?value[layer].filter(entity=>entity.id!==selected)
      :value[layer].map(entity=>entity.id===selected?{...entity,[action.type==='rename'?'name':'color']:action.value}:entity);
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
    const name=humanLayerLabels[layer]+' '+selected;
    if(layer==='roads'){
      if(action.start===cell)throw new Error('請選擇不同的終點');
      next={...value,roads:[...value.roads,{id:selected,name,cells:roadPath(drawing,action.start,cell)}]};
    }else{
      const parent=layer==='provinces'?value.state[cell]??0:0;
      if(layer==='provinces'&&!parent)throw new Error('請在已有國境內建立省份');
      if(value[layer].some(entity=>entity.center===cell))throw new Error('此地格已有中心');
      const color='#'+((selected*2654435761)>>>0).toString(16).padStart(6,'0').slice(-6);
      next=expandHuman({...value,[layer]:[...value[layer],{id:selected,name,color,center:cell,parent}]},drawing,layer);
    }
  }
  if(layer==='states')next=preserveProvinces(value,next);
  validateHuman(next,mesh.heights.length);
  return {value:next,selected};
}
