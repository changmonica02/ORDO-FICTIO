import {heightBrushChanges,heightStrokeChanges,sampleHeightStroke} from './core/heightBrush.mjs';
import {applyGlobalHeightEdits} from './natural/planet/terrain-edits.mjs';
import {largestOceanSeed} from './natural/planet/natural-land.mjs';
import {exportGlobalTerrainSnapshot,type importGlobalTerrainSnapshot} from './natural/planet/snapshot.mjs';
import type {GlobalMapProject} from './globalMapProject';
import type {HeightBrush,HeightStroke} from './globalMapClient';
import {unwrapRing,type NaturalMapDrawing} from './globalMapGeometry';
export function authoredDrawing(project:GlobalMapProject):NaturalMapDrawing|undefined{
 const g=project.naturalGeography;if(!g)return;
 return {pack:{cells:0,gridParents:new Uint32Array(),rings:[],detail:0},ecosystems:{surface:new Uint8Array(),seabed:new Uint8Array(),evidence:new Uint8Array(),catalog:[],scheme:'',level:0,subterraneanInferred:false},
 rivers:g.rivers.map(r=>({id:r.id,name:r.name,parentId:r.parentId,lines:r.geometry.slice(1).map((b,i)=>unwrapRing([r.geometry[i],b])),monthly:[],catchmentAreaKm2:0,lengthKm:0,basinId:'',pending:true})),
 lakes:g.lakes.map(l=>({id:l.id,name:l.name,rings:l.bed.filter(b=>b.floorM<l.waterLevelM).map(b=>unwrapRing(b.ring,b.position[1]>0?90:-90)),waterLevelM:l.waterLevelM,spillM:l.waterLevelM,areaKm2:0,months:[]}))};
}

export function editHeight(project:GlobalMapProject,state:ReturnType<typeof importGlobalTerrainSnapshot>,data:{brush?:HeightBrush;stroke?:HeightStroke}){
   const brushGrid={...state.grid,oceanMask:state.geography.ocean};
   const changes:{id:number;height:number}[]=data.stroke?heightStrokeChanges(brushGrid,sampleHeightStroke(data.stroke.brush,data.stroke.points)):heightBrushChanges(brushGrid,data.brush);
   if(changes.length&&project.climateVersion!==undefined)project.environmentTerrain??=project.terrain;
   // A newly enclosed inland depression cannot become the global ocean.
   if(changes.some(({id,height})=>(state.grid.heights[id]<0)!==(height<0))){
    const heights=state.grid.heights.slice();
    for(const {id,height} of changes)heights[id]=height;
    state.oceanSeed=largestOceanSeed({...state.grid,heights});
   }
   applyGlobalHeightEdits(state,changes);
   project.terrain=exportGlobalTerrainSnapshot(state) as GlobalMapProject['terrain'];
}
