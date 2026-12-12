const records=[];const listeners=new Set();
export function imageDiagnostic(stage,state,detail={}){
 const row={time:new Date().toISOString().slice(11,23),stage,state};
 for(const key of ['count','indexed','candidates','status','bytes'])if(Number.isFinite(detail[key]))row[key]=detail[key];
 if(typeof detail.etag==='boolean')row.etag=detail.etag;
 if(['permission','network','binding_changed','index_etag_missing','revision_conflict','image_scope','image_trashed','index_conflict','AbortError','TypeError','Error'].includes(detail.code))row.code=detail.code;
 records.push(row);if(records.length>100)records.shift();
 for(const listener of listeners){try{listener();}catch{}}
}
export function imageDiagnosticError(stage,error){imageDiagnostic(stage,'失敗',{status:error?.status,code:error?.code??error?.name});}
export function imageDiagnosticText(){return records.map(row=>Object.entries(row).map(([key,value])=>key+': '+value).join(' | ')).join('\n');}
export function subscribeImageDiagnostics(listener){listeners.add(listener);return ()=>listeners.delete(listener);}
export function clearImageDiagnostics(){records.length=0;for(const listener of listeners){try{listener();}catch{}}}
