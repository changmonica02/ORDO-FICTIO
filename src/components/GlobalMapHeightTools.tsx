"use client";
import { OutlinedField } from "./OutlinedField";
import {useState} from 'react';
import type {HeightBrush} from '../features/worldMap/globalMapClient';
export type HeightBrushSettings=Omit<HeightBrush,'longitude'|'latitude'>;
export default function GlobalMapHeightTools({brush,onChange,disabled,onApply,zh}:{brush:HeightBrushSettings;onChange:(brush:HeightBrushSettings)=>void;painting:boolean;onPainting:()=>void;disabled:boolean;lineStarted:boolean;onApply:(lon:number,lat:number)=>void;zh:boolean}){
 const line=brush.tool==='line',signedStrength=line?Math.abs(brush.strength):brush.strength;
 const valid=Number.isFinite(brush.radius)&&brush.radius>=1&&brush.radius<=30&&Number.isFinite(brush.strength)&&signedStrength>=.01&&signedStrength<=100;
 const smoothing=brush.tool==='smooth',strengthScale=smoothing?1:100;
 const [longitude,setLongitude]=useState(0),[latitude,setLatitude]=useState(0);
 return <fieldset disabled={disabled} className="grid min-w-0 gap-3 [&_input]:min-h-11 [&_input]:w-full [&_input]:rounded [&_input]:border [&_input]:bg-transparent [&_input]:px-2 [&_select]:min-h-11 [&_select]:w-full [&_select]:rounded [&_select]:border [&_select]:bg-[var(--color-bg)] [&_button]:min-h-11 [&_button]:rounded-lg [&_button]:border [&_button]:px-2 [&_button:disabled]:opacity-40">
  <legend className="mb-2 font-semibold">{zh?'高度':'Height'}</legend>
  <details><summary className="flex min-h-11 cursor-pointer items-center">{zh?'以座標套用':'Apply at coordinates'}</summary><form className="grid gap-2" onSubmit={e=>{e.preventDefault();if(valid)onApply(longitude,latitude);}}><OutlinedField label={zh?'經度':'Longitude'}><input type="number" min={-180} max={180} step="any" required value={Number.isNaN(longitude)?'':longitude} onChange={e=>setLongitude(e.target.valueAsNumber)}/></OutlinedField><OutlinedField label={zh?'緯度':'Latitude'}><input type="number" min={-90} max={90} step="any" required value={Number.isNaN(latitude)?'':latitude} onChange={e=>setLatitude(e.target.valueAsNumber)}/></OutlinedField><button disabled={!valid} type="submit">{zh?'套用至座標':'Apply at coordinates'}</button></form></details>
 </fieldset>;
}
