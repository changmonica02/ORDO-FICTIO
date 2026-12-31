import type {GlobalMapDrawing} from './globalMapGeometry';
export type MapDisplayMode='outline'|'terrain'|'heightmap'|'contours'|'temperature'|'precipitation'|'ecosystems'|'koppen'|'political'|'sst'|'seabedEcosystems';
export type MapStyle='terrain'|'antique'|'modern'|'nautical'|'blueprint'|'night';
export type MapOverlay='contours'|'depthContours'|'borders'|'currents'|'rivers'|'lakes'|'plates'|'provinces'|'names'|'stateNames'|'provinceNames'|'townNames'|'riverNames'|'lakeNames'|'roadNames'|'towns'|'roads'|'geology'|'pack';
export type GlobalMapDisplay={customOverlays?:Record<string,{areas:boolean;names:boolean}>;mode:MapDisplayMode;classification?:'main'|'sub';classifications?:Partial<Record<MapDisplayMode,'main'|'sub'>>;style:MapStyle;month:number;overlays:Record<MapOverlay,boolean>};
export const mapClassification=(display?:GlobalMapDisplay)=>display?.classifications?.[display.mode]??display?.classification??'main';
export const newMapDisplay=():GlobalMapDisplay=>({mode:'outline',classification:'main',style:'terrain',month:0,overlays:{contours:false,depthContours:false,borders:false,currents:false,rivers:true,lakes:true,plates:false,provinces:false,names:false,stateNames:false,provinceNames:false,townNames:false,riverNames:false,lakeNames:false,roadNames:false,towns:false,roads:false,geology:false,pack:false}});
export function normalizeMapDisplay(input?:unknown):GlobalMapDisplay{
 const defaults=newMapDisplay();
 const raw=(input&&typeof input==='object'?input:{}) as Partial<GlobalMapDisplay>&Record<string,unknown>;
 const source={...raw,...raw.overlays} as Record<string,unknown>;
 const overlays={...defaults.overlays};
 for(const key of Object.keys(overlays) as MapOverlay[])if(typeof source[key]==='boolean')overlays[key]=source[key] as boolean;
 for(const key of ['stateNames','provinceNames','townNames','riverNames','lakeNames','roadNames'] as const)if(typeof source[key]!=='boolean')overlays[key]=source.names===true;
 overlays.contours=source.contours===true||source.depthContours===true;
 overlays.depthContours=false;overlays.names=false;
 const {detailMode: _legacyDetailMode,...settings}=raw;
 return {...defaults,...settings,overlays};
}
export const displayModes:[MapDisplayMode,string,string][]=[['outline','輪廓圖','Outline'],['terrain','地形圖','Terrain'],['heightmap','高度圖','Elevation'],['contours','等高線圖','Contours'],['temperature','溫度圖','Temperature'],['precipitation','降雨圖','Precipitation'],['ecosystems','生態圖','Ecosystems'],['koppen','氣候圖','Climate'],['political','政治圖','Political']];
export const mapStyles:[MapStyle,string,string][]=[['terrain','地形','Terrain'],['antique','古典','Antique'],['modern','現代','Modern'],['nautical','航海','Nautical'],['blueprint','藍圖','Blueprint'],['night','夜間','Night']];
export const mapOverlays:[MapOverlay,string,string][]=[["borders","國家","Countries"],["stateNames","國名","Country names"],["provinces","省份","Provinces"],["provinceNames","省名","Province names"],["towns","城鎮","Towns"],["townNames","城鎮名","Town names"],["rivers","河流","Rivers"],["riverNames","河名","River names"],["lakes","湖泊","Lakes"],["lakeNames","湖名","Lake names"],["roads","道路","Roads"],["roadNames","路名","Road names"],["plates","板塊","Plates"],["currents","洋流","Currents"],["contours","等高線","Contours"],["geology","海洋地質","Marine geology"],["pack","Pack","Pack"]];
export function modeAvailable(mode:MapDisplayMode,drawing:GlobalMapDrawing){
 if(mode==='political')return true;
 if(mode==='terrain'||mode==='outline')return true;
 if(mode==='heightmap')return !!drawing.scalarMesh?.heights;
 if(mode==='contours')return !!drawing.contours;
 if(mode==='ecosystems'||mode==='seabedEcosystems')return !!drawing.natural;
 return !!drawing.climate;
}
export function overlayAvailable(overlay:MapOverlay,drawing:GlobalMapDrawing){
 if(overlay==='contours'||overlay==='depthContours')return !!drawing.contours;
 if(overlay==='stateNames')return !!drawing.human?.states.length;
 if(overlay==='provinceNames')return !!drawing.human?.provinces.length;
 if(overlay==='townNames')return !!drawing.human?.landmarks?.some(e=>e.kind==='town'&&e.center!==null);
 if(overlay==='roadNames')return !!drawing.human?.roads.length;
 if(overlay==='riverNames')return !!drawing.natural?.rivers.length;
 if(overlay==='lakeNames')return !!drawing.natural?.lakes.length;
 if(overlay==='borders')return !!drawing.human?.states.length;
 if(overlay==='provinces')return !!drawing.human?.provinces.length;
 if(overlay==='roads')return !!drawing.human?.roads.length;
 if(overlay==='towns')return !!drawing.human?.landmarks?.some(e=>e.kind==='town'&&e.center!==null);
 if(overlay==='names')return !!(drawing.human?.states.length||drawing.human?.customLayers?.some(layer=>layer.entries.length>0)||drawing.human?.landmarks?.length);
 if(overlay==='currents')return !!drawing.climate;
 if(overlay==='plates')return !!drawing.plates;
 if(overlay==='geology')return !!drawing.geology;
 return !!drawing.natural;
}
// Style palettes change terrain/cartography only; scientific layer legends keep their colors.
export const mapPalettes:Record<MapStyle,{ocean:string;land:string;line:string;ink:string;relief?:string[]}>={
 terrain:{ocean:'#b1d3df',land:'#a2ba81',line:'#547457',ink:'#193d49'},
 antique:{ocean:'#bcc8b7',land:'#e2cf9f',line:'#756145',ink:'#4f3825',relief:['#7f9d99','#91aaa0','#a1b6a6','#b1c2ae','#c0cbb4','#ced3bc','#dfd0a7','#d7bd8d','#c5a275','#ad865f','#947057','#ece1c8']},
 modern:{ocean:'#b9dce9',land:'#e6eedc',line:'#71877b',ink:'#314a57',relief:['#568da8','#72a5bb','#8cb9cb','#a6cfdd','#bddfe7','#d1e9ed','#dce8cb','#d0dabb','#cbd0b7','#c8c4b8','#bcb8b1','#f6f5f0']},
 nautical:{ocean:'#a6cfe2',land:'#f2e2ae',line:'#5f756e',ink:'#264f64',relief:['#679cbb','#7dabc5','#94bdcf','#acd0db','#c5e0e5','#e0eef0','#f2e2ae','#efdfac','#e8d7a6','#dfcea0','#d7c396','#f6eccc']},
 blueprint:{ocean:'#102f53',land:'#315c83',line:'#d3e9ff',ink:'#eff7ff',relief:['#102f53','#14385e','#194168','#204b73','#275580','#2e608b','#345f87','#3d6c94','#497ba3','#5b8fb5','#79a4c5','#c4ddf0']},
 night:{ocean:'#101c2e',land:'#344030',line:'#779789',ink:'#c0d4dc',relief:['#0c1524','#101c2e','#16263a','#1c3044','#233b4f','#29495b','#344030','#3e4b37','#4c5840','#62654f','#7e7f6e','#bec6c2']},
};

// Grid heights are in hundreds of meters. Dedicated elevation colors remain
// independent of the cartographic style selected for the terrain layer.
export const elevationLevels=[.7,1.5,2.5,4,6,8,11,15,20,26,33,42,52];
export const elevationColors=['#61aa96','#72b69a','#85c29b','#9acd9e','#b4d89f','#cde3a6','#e4e9ac','#f1e8a3','#f9d688','#f5b572','#e89060','#d76a52','#ae474c','#77334d'];
export const depthLevels=[-52,-36,-22,-12,-5,-1.8];
export const depthColors=['#223e5f','#304f70','#3d6483','#50809a','#669aab','#82b1bb','#a8cace'];

export type LegendEntry={key:string;zh:string;en:string;color:string};
const entry=(key:string,zh:string,en:string,color:string):LegendEntry=>({key,zh,en,color});
const water=entry('water','水域','Water','#90b9cc');
const climateMain=[entry('A','熱帶氣候','Tropical','#398b55'),entry('B','乾燥氣候','Arid','#d5ac63'),entry('C','溫帶氣候','Temperate','#85bcb0'),entry('D','冷帶氣候','Continental','#7987be'),entry('E','極地氣候','Polar','#b9c5ce')];
const climateSub=[entry('Af','熱帶雨林氣候','Rainforest','#146a3e'),entry('Am','熱帶季風氣候','Monsoon','#43934d'),entry('Aw','熱帶莽原氣候','Savanna','#9fbc59'),entry('BW','沙漠氣候','Desert','#dca64e'),entry('BS','半乾燥氣候','Semi-arid','#e1c985'),entry('Cs','夏乾型溫帶氣候','Temperate dry summer','#a6c77b'),entry('Cw','冬乾型溫帶氣候','Temperate dry winter','#72b7a5'),entry('Cf','全年濕潤型溫帶氣候','Temperate humid','#428d80'),entry('Ds','夏乾型冷帶氣候','Continental dry summer','#ae83b0'),entry('Dw','冬乾型冷帶氣候','Continental dry winter','#8285c1'),entry('Df','全年濕潤型冷帶氣候','Continental humid','#5386b8'),entry('ET','苔原氣候','Tundra','#aebdb4'),entry('EF','冰原氣候','Ice cap','#e0e7eb')];
export function climateLegend(sub:boolean){return [...(sub?climateSub:climateMain),water];}
export function climateClass(code:string,sub:boolean){const key=code==='Ocean'?'water':sub?(code==='As'?'Aw':code.slice(0,2)):code[0];return climateLegend(sub).find(e=>e.key===key)??water;}
const ecoGroups=[
 ['熱帶森林','Tropical forest','#246b40','rainforest seasonal-forest'],
 ['亞熱帶森林','Subtropical forest','#56874c','montane-forest'],
 ['溫帶森林','Temperate forest','#839c61','temperate-rainforest deciduous evergreen'],
 ['寒帶森林','Boreal forest','#365e57','boreal'],
 ['草原','Grassland','#b4bf70','woodland savanna steppe grassland'],
 ['灌叢','Shrubland','#a7a06a','dry-shrub seasonal-shrub'],
 ['荒漠','Desert','#d8c38c','hot-desert cold-desert semi-desert'],
 ['苔原','Tundra','#aab9a7','tundra alpine'],
 ['濕地','Wetland','#689f92','wetland'],
 ['冰雪','Ice and snow','#e2e8e8','snow-ice'],
 ['淡水水域','Freshwater','#4e9ec3','lake F1 F2'],
 ['海洋大陸棚','Marine shelf','#76bac8','shelf M1'],
 ['遠洋水域','Open ocean','#376e9d','ocean M2'],
 ['深海海床','Deep sea floor','#264964','deep-floor M3'],
 ['地下生態','Subterranean','#8d7a8b','S1']
];
export function ecosystemClass(c:readonly string[],sub:boolean){const group=ecoGroups.find(g=>g[3].split(' ').includes(c[0]));if(!group||sub)return entry(c[0],c[2],c[1],c[3]);return sub?entry(c[0],c[2],c[1],c[3]):entry(group[0],group[0],group[1],group[2]);}
export function ecosystemLegend(catalog:readonly (readonly string[])[],sub:boolean){return [...new Map(catalog.map(c=>{const e=ecosystemClass(c,sub);return [e.key,e] as const;})).values()];}
