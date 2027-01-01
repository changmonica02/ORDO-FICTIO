import {verifyEnvironmentBlob} from './environmentAttachment.mjs';
import type {EnvironmentReference} from './globalMapProject';
import {readEnvironment,writeEnvironment,deleteEnvironment} from './environmentCache';
// Only freshly generated attachments are held here; saved attachments are read
// through the authenticated repository. The bounded memory cache covers undo.
const pending=new Map<string,Blob>();
// Unsaved attachments must not be evicted: the repository may not have them yet.
// Release only after persistence; avoid silently losing undo/draft data.
export function rememberEnvironment(ref:EnvironmentReference,blob:Blob){
 pending.set(ref.sha256,blob);

}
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
