export type MapDetailLevel=0|1|2|3|4;
export type MapDetailMode='auto'|'full';
export type MapDetailFeature='country'|'province'|'town'|'landmark'|'river'|'tributary'|'lake'|'road'|'custom'|'grid';
export const detailThresholds=[1,2,4,8,16] as const;
export function mapDetailLevel(zoom:number):MapDetailLevel{
 return zoom>=16?4:zoom>=8?3:zoom>=4?2:zoom>=2?1:0;
}
// Natural overlays use the same five levels, with a bounded viewport-size
// correction for flat maps. The atlas already supplies a quantized zoom.
export function naturalOverlayDetailLevel(zoom:number,width:number,atlas=false):MapDetailLevel{
 return mapDetailLevel(zoom*(atlas?1:Math.max(.65,Math.min(1.5,width/800))));
}
const minimum:Record<MapDetailFeature,MapDetailLevel>={country:0,province:2,town:2,landmark:3,river:0,tributary:1,lake:1,road:2,custom:3,grid:4};
export function detailVisible(feature:MapDetailFeature,level:MapDetailLevel,_mode:MapDetailMode='auto',editing=false):boolean{
 return editing||level>=minimum[feature];
}
export function detailTextureSize(level:MapDetailLevel,maxTextureSize=4096):number{
 return Math.min(maxTextureSize,level>=3?4096:level>=1?2048:1024);
}

export function featureVisible(feature:MapDetailFeature,level:MapDetailLevel,mode:MapDetailMode,editing:boolean,pixels?:number):boolean{
 if(editing)return true;
 if(pixels!==undefined&&Number.isFinite(pixels)){
  if(pixels<2)return false;
  if(feature!=='grid'&&feature!=='town'&&feature!=='landmark')return pixels>=({country:8,province:10,river:12,tributary:12,lake:5,road:12,custom:10}[feature]);
 }
 return detailVisible(feature,level,mode);
}
export function pathHitDistance(point:readonly number[],a:readonly number[],b:readonly number[]):number{
 const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((point[0]-a[0])*dx+(point[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
 return Math.hypot(point[0]-a[0]-t*dx,point[1]-a[1]-t*dy);
}

// Point annotations have no physical footprint; use semantic marker size, not invented population or area.
export function landmarkMarkerSize(kind:string,level:MapDetailLevel,selected=false):number{
 if(selected)return 12;
 return (kind==='town'?6:5)+level;
}
