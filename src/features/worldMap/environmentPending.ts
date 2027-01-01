import {verifyEnvironmentBlob} from './environmentAttachment.mjs';
import type {EnvironmentReference} from './globalMapProject';
import {readEnvironment,writeEnvironment,deleteEnvironment} from './environmentCache';
// Only freshly generated attachments are held here; saved attachments are read
// through the authenticated repository. The bounded memory cache covers undo.
const pending=new Map<string,Blob>();
// Never silently evict an unsaved attachment. Bound memory by refusing additional candidates.
export function rememberEnvironment(ref:EnvironmentReference,blob:Blob){
 const bytes=[...pending.entries()].reduce((n,[key,value])=>n+(key===ref.sha256?0:value.size),0);
 if(bytes+blob.size>64*1024*1024)throw Error('Unsaved environment attachment memory limit; save or discard pending maps before retrying');
 pending.set(ref.sha256,blob);

}
export function releasePendingEnvironment(ref:EnvironmentReference){pending.delete(ref.sha256);}
export function pendingEnvironment(ref:EnvironmentReference){return pending.get(ref.sha256);}
export async function storeDraftEnvironment(scope:string,ref:EnvironmentReference,blob:Blob){
 await writeEnvironment(scope+':'+ref.sha256,blob);
}
export async function readDraftEnvironment(scope:string,ref:EnvironmentReference){
 const blob=await readEnvironment<Blob>(scope+':'+ref.sha256);
 if(blob)try{await verifyEnvironmentBlob(ref,blob);return blob;}catch{}
}
export async function releaseDraftEnvironment(scope:string,ref:EnvironmentReference){
 pending.delete(ref.sha256);
 await deleteEnvironment(scope+':'+ref.sha256).catch(()=>{});
}
