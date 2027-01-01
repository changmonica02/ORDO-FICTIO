import {rememberEnvironment,pendingEnvironment} from './environmentPending';
import type {EnvironmentReference} from './globalMapProject';
import {isGenerationProgress,type GenerationProgress} from './globalMapProgress';
import type {GlobalMapProject,GlobalMapSettings,NaturalFeaturePatch} from './globalMapProject';
import type {GlobalMapDrawing} from './globalMapGeometry';
export type HeightBrush={longitude:number;latitude:number;radius:number;strength:number;tool:'raise'|'lower'|'raiseGradient'|'lowerGradient'|'smooth'|'noise'|'line';end?:[number,number];mode:'preserve'|'free';target:'land'|'ocean'};
export type HeightStroke={brush:Omit<HeightBrush,'longitude'|'latitude'>;points:[number,number][]};
export type GlobalMapResult={project:GlobalMapProject;drawing:GlobalMapDrawing};
export class GlobalMapClient {
 private sequence=0;
 private pending=new Map<number,{resolve:(v:GlobalMapResult)=>void;reject:(e:Error)=>void;timer?:ReturnType<typeof setTimeout>;generate:boolean;onProgress?:(progress:GenerationProgress)=>void;onPreview?:(drawing:GlobalMapDrawing)=>void}>();
 private closed=false;
 private epoch=0;
 private loadedEnvironment?:string;
 constructor(private worker:Worker,private loadEnvironment?:(ref:EnvironmentReference)=>Promise<Blob|null|undefined>,private workerFactory?:()=>Worker){this.bindWorker(worker);}
 private bindWorker(worker:Worker){
  worker.onmessage=event=>{const result=event.data,p=this.pending.get(result.id);if(!p)return;if('previewDrawing' in result){p.onPreview?.(result.previewDrawing);return;}if('progress' in result){if(isGenerationProgress(result.progress))p.onProgress?.(result.progress);return;}clearTimeout(p.timer);this.pending.delete(result.id);if(result.error)p.reject(Error(result.error));else if(p.generate&&!(result.project?.terrain?.version===2&&result.project?.geologyVersion===4&&result.project?.climateVersion===2&&result.project?.packSettings?.version===1&&result.project?.naturalGeography?.version===1&&result.project?.environmentAttachment?.version===1&&result.environmentBlob&&result.drawing?.relief&&result.drawing?.climate&&result.drawing?.natural))p.reject(Error('Global map generator version mismatch'));else {try{if(result.environmentBlob&&result.project?.environmentAttachment)rememberEnvironment(result.project.environmentAttachment,result.environmentBlob);}catch(error){p.reject(error instanceof Error?error:Error(String(error)));return;}this.loadedEnvironment=result.drawing?.climate?result.project?.environmentAttachment?.sha256:undefined;p.resolve({project:result.project,drawing:result.drawing});}};
  worker.onerror=event=>this.resetWorker(Error(event.message||'Global map worker failed'));
  worker.onmessageerror=()=>this.resetWorker(Error('Global map worker response could not be decoded'));
 }
 private resetWorker(error:Error){this.epoch++;this.worker.onmessage=null;this.worker.onerror=null;this.worker.onmessageerror=null;this.worker.terminate();this.loadedEnvironment=undefined;this.fail(error);if(this.workerFactory&&!this.closed){try{this.worker=this.workerFactory();this.bindWorker(this.worker);}catch{this.closed=true;}}else this.closed=true;}
 cancel(){if(!this.closed)this.resetWorker(Error('Global map operation cancelled'));}
 private fail(error:Error){for(const p of this.pending.values()){clearTimeout(p.timer);p.reject(error);}this.pending.clear();}
 async request(action:'preview'|'generate'|'load'|'editRivers'|'editNatural'|'rebuildPack'|'initializeNatural'|'regenerateRivers'|'editHeight'|'recalculateNature',value:GlobalMapSettings|GlobalMapProject,options:{patch?:NaturalFeaturePatch;brush?:HeightBrush;stroke?:HeightStroke;language?:string;onProgress?:(progress:GenerationProgress)=>void;onPreview?:(drawing:GlobalMapDrawing)=>void}={}):Promise<GlobalMapResult>{
  if(this.closed)return Promise.reject(Error('Global map editor closed'));
  const epoch=this.epoch;
  const {onProgress,onPreview,...payload}=options;
  const ref=(value as GlobalMapProject).environmentAttachment;
  const environmentBlob=ref&&ref.sha256!==this.loadedEnvironment&&['load','editRivers','editHeight'].includes(action)?pendingEnvironment(ref)??await this.loadEnvironment?.(ref).catch(()=>null):undefined;
  if(this.closed)throw Error('Global map editor closed');
  if(epoch!==this.epoch)throw Error('Global map operation cancelled');
  return new Promise((resolve,reject)=>{const id=++this.sequence;
  // Physical solvers can run for minutes without yielding. Do not impose a wall-clock deadline on generation.
  const longRunning=['generate','recalculateNature','regenerateRivers','initializeNatural','rebuildPack'].includes(action);
  const timer=longRunning?undefined:setTimeout(()=>this.resetWorker(Error('Global map operation timed out')),120000);this.pending.set(id,{resolve,reject,timer,generate:action==='generate',onProgress,onPreview});try{this.worker.postMessage({id,action,environmentBlob,...payload,...(onPreview?{previewFirst:true}:{}),...(action==='generate'||action==='preview'?{settings:value}:{project:value})});}catch(error){clearTimeout(timer);this.pending.delete(id);reject(error);}});
 }
 close(){this.closed=true;this.worker.terminate();this.fail(Error('Global map editor closed'));}
}
// A function boundary is deliberate: Next follows local URL aliases and would
// otherwise turn this into a shared fragment bootstrap even with a URL variable.
function createClassicWorker(assetUrl:URL){return new Worker(assetUrl);}
export function createGlobalMapClient(loadEnvironment?:(ref:EnvironmentReference)=>Promise<Blob|null|undefined>){
 const factory=()=>createClassicWorker(new URL('/global-map-worker.js',import.meta.url));
 return new GlobalMapClient(factory(),loadEnvironment,factory);
}
