import {validEnvironmentReference} from './environmentAttachment.mjs';
import {validateHuman,type HumanGeography} from './humanGeography';
import {heightFieldChecksum,isTerrainHeight} from './core/terrainField.mjs';
import {validateNaturalGeography} from './natural/planet/natural-geography.mjs';
/** Pure-data contract. Validation never regenerates terrain from the seed. */
export const GLOBAL_MAP_ENGINE = 'nexus-global' as const;
export const GLOBAL_MAP_VERSION = '1';
export const GLOBAL_MAP_CELLS = 36002;
export type GlobalMapSettings = {seed:number;landPercent:25|32|45;continentCores:number;gridCells:36002};
export type IslandGenesis={version:1;cells:number[];chains:{id:string;kind:'volcanic-arc'|'hotspot';plateId:number;cells:number[];agesMa:number[]}[]};
export type NaturalGeography={version:1;rivers:{id:string;lock?:'none'|'generation'|'full';name:string;notes:string;geometry:number[][];parentId:string|null;sourceLakeId:string|null;mouthLakeId:string|null}[];
 lakes:{id:string;name:string;notes:string;waterLevelM:number;rim:{position:number[];heightM:number}[];bed:{position:number[];floorM:number;areaKm2:number;ring:number[][]}[];inletIds:string[];outletId:string|null}[];overlays:{id:string;name:string;description:string;geometry:number[][]}[]};
export type NaturalFeaturePatch={id:string;lock?:'none'|'generation'|'full';name?:string;notes?:string;geometry?:number[][];waterLevelM?:number;bed?:number[][]};
export type EnvironmentReference={version:1;sha256:string;bytes:number};
export type GlobalMapProject = {
 environmentAttachment?:EnvironmentReference;
 newRiverDraft?:{id:string;name:string;notes:string;points:number[][];attach:number};
 draftSession?:{version:1;kind:'height'|'river'|'human';wasDirty:boolean;base:Omit<GlobalMapProject,'draftSession'>};
 riverEdit?:{version:1;geometryChanged:boolean;wasDirty:boolean;base:NaturalGeography};
 humanGeography?:HumanGeography;
 format:'nexus-global-map';version:1;naturalAlgorithmVersion?:string;settings:GlobalMapSettings;geologyVersion?:4;islandGenesis?:IslandGenesis;climateVersion?:2|3;climateSolver?:'steady-picard';packSettings?:{version:1;detail:1|2};naturalGeography?:NaturalGeography;
 environmentTerrain?:GlobalMapProject['terrain'];
 environmentGeography?:NaturalGeography;
 terrain:{format:'nexus-spherical-grid-prototype';version:2;frequency:60;cells:36002;
 heightScaleMetres:100;seaLevel:0;oceanSeed:number;revision:number;heights:number[];checksum:string};
};
export function heightChecksum(heights:readonly number[]) {return heightFieldChecksum(heights);}
export function validateGlobalSettings(value:unknown):asserts value is GlobalMapSettings {
 const s=value as GlobalMapSettings;
 if(!s||!Number.isInteger(s.seed)||s.seed<0||s.seed>0xffffffff||![25,32,45].includes(s.landPercent)||
 !Number.isInteger(s.continentCores)||s.continentCores<6||s.continentCores>10||s.gridCells!==36002)throw Error('Invalid global map settings');
}
export function validateGlobalMapProject(value:unknown):asserts value is GlobalMapProject {
 const p=value as GlobalMapProject;
 if(!p||p.format!=='nexus-global-map'||p.version!==1||(p.geologyVersion!==undefined&&p.geologyVersion!==4))throw Error('Unsupported global map version');
 if(p.environmentAttachment!==undefined&&!validEnvironmentReference(p.environmentAttachment))throw Error('Invalid environment attachment reference');
 if(p.newRiverDraft!==undefined){const d=p.newRiverDraft;if(!d||typeof d.id!=='string'||!d.id||d.id.length>160||typeof d.name!=='string'||d.name.length>160||typeof d.notes!=='string'||d.notes.length>10000||!Number.isFinite(d.attach)||d.attach<0||!Array.isArray(d.points)||d.points.length>1000||d.points.some(q=>!Array.isArray(q)||q.length!==2||!q.every(Number.isFinite)||Math.abs(q[0])>180||Math.abs(q[1])>90))throw Error('Invalid new river draft');}
 if(p.draftSession!==undefined){const d=p.draftSession;if(!d||d.version!==1||!['height','river','human'].includes(d.kind)||typeof d.wasDirty!=='boolean'||!d.base||'draftSession' in d.base)throw Error('Invalid map draft session');validateGlobalMapProject(d.base);}
 if(p.naturalAlgorithmVersion!==undefined&&(typeof p.naturalAlgorithmVersion!=='string'||!/^\d+(\.\d+){6}$/.test(p.naturalAlgorithmVersion)))throw Error('Invalid natural algorithm version');
 if(p.climateSolver!==undefined&&(p.climateSolver!=='steady-picard'||p.climateVersion!==3))throw Error('Unsupported climate solver');
 if(p.climateVersion!==undefined&&p.climateVersion!==2&&p.climateVersion!==3)throw Error('Unsupported climate version');
 if(p.packSettings!==undefined&&(!p.packSettings||p.packSettings.version!==1||![1,2].includes(p.packSettings.detail)))throw Error('Unsupported Pack version');
 if(p.naturalGeography!==undefined){if(!p.packSettings||p.climateVersion!==2&&p.climateVersion!==3)throw Error('Natural geography requires Pack and climate');validateNaturalGeography(p.naturalGeography);}
 if(p.environmentGeography!==undefined){if(!p.naturalGeography)throw Error('Missing current natural geography');validateNaturalGeography(p.environmentGeography);}
 if(p.riverEdit!==undefined){if(!p.riverEdit||p.riverEdit.version!==1||typeof p.riverEdit.geometryChanged!=='boolean'||typeof p.riverEdit.wasDirty!=='boolean'||!p.naturalGeography)throw Error('Invalid river edit session');validateNaturalGeography(p.riverEdit.base);}
 if(p.humanGeography!==undefined)validateHuman(p.humanGeography,36002);
 validateGlobalSettings(p.settings);
 const g=p.islandGenesis;
 if(g!==undefined){
  const validCell=(i:number)=>Number.isInteger(i)&&i>=0&&i<36002;
  if(p.geologyVersion!==4||!g||g.version!==1||!Array.isArray(g.cells)||!g.cells.length||g.cells.length>64||!g.cells.every(validCell)||new Set(g.cells).size!==g.cells.length||
   !Array.isArray(g.chains)||!g.chains.length||g.chains.length>4||!g.chains.every(c=>c&&typeof c.id==='string'&&c.id.length<100&&['volcanic-arc','hotspot'].includes(c.kind)&&Number.isInteger(c.plateId)&&c.plateId>=0&&c.plateId<12&&Array.isArray(c.cells)&&c.cells.length>=2&&c.cells.length<=5&&c.cells.every(i=>g.cells.includes(i))&&Array.isArray(c.agesMa)&&c.agesMa.length===c.cells.length&&c.agesMa.every(a=>Number.isFinite(a)&&a>=0&&a<=24)))throw Error('Invalid island genesis');
 }

 const t=p.terrain;
 if(!t||t.format!=='nexus-spherical-grid-prototype'||t.version!==2||t.frequency!==60||t.cells!==36002||t.heightScaleMetres!==100||t.seaLevel!==0||
 !Array.isArray(t.heights)||t.heights.length!==36002||!t.heights.every(isTerrainHeight)||
 !Number.isInteger(t.oceanSeed)||t.oceanSeed<0||t.oceanSeed>=36002||t.heights[t.oceanSeed]>=0||
 !Number.isSafeInteger(t.revision)||t.revision<0||t.checksum!==heightChecksum(t.heights))throw Error('Invalid global map terrain snapshot');
 if(p.environmentTerrain!==undefined){validateGlobalMapProject({format:p.format,version:p.version,settings:p.settings,terrain:p.environmentTerrain});if(p.climateVersion!==2&&p.climateVersion!==3)throw Error('Environment baseline requires climate');}
 if(t.revision===0&&g&&g.cells.some(i=>t.heights[i]<0))throw Error('Generated island is submerged');
}
export async function readGlobalMapProject(blob:Blob):Promise<GlobalMapProject> {
 if(blob.size>2_000_000)throw Error('Global map file is too large');
 const value:unknown=JSON.parse(await blob.text());validateGlobalMapProject(value);return value;
}
export function globalMapBlob(project:GlobalMapProject) {
 validateGlobalMapProject(project);
 const blob=new Blob([JSON.stringify(project)],{type:'application/json'});if(blob.size>2_000_000)throw Error('Global map file is too large');return blob;
}
