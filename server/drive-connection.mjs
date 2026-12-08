import {createCipheriv, createDecipheriv, randomBytes, randomUUID} from 'node:crypto';

export const scopes = ['drive.appdata','drive.file'].map(name=>'https://www.googleapis.com/auth/'+name);
export const existingClient = '160395590924-t1jgbslvon8mcqh6d1obbrhvu6f7ublv.apps.googleusercontent.com';
export const callbackPath = '/api/drive-connection';
export const settingsReturn = '/#settings/drive-return';

export class ConnectionError extends Error {
  constructor(code,status=409) { super(code); this.status=status; }
}

export function seal(key, value, context) {
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(Buffer.from(context));
  const data=Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
  return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64url');
}

export function open(key, value, context) {
  const bytes=Buffer.from(value,'base64url');
  const decipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(bytes.subarray(12,28));
  return Buffer.concat([decipher.update(bytes.subarray(28)),decipher.final()]).toString('utf8');
}

export function configuration(env) {
  const {FICTIO_DRIVE_CLIENT_ID:clientId,FICTIO_DRIVE_CLIENT_SECRET:clientSecret,
    FICTIO_DRIVE_REDIRECT_URI:redirectUri,FICTIO_DRIVE_TOKEN_KEY:encodedKey}=env;
  const key=Buffer.from(encodedKey??'','base64url');
  if(clientId!==existingClient || !clientSecret || key.length!==32 || !redirectUri)
    throw new ConnectionError('configuration',503);
  let url;
  try { url=new URL(redirectUri); } catch { throw new ConnectionError('configuration',503); }
  if(url.protocol!=='https:' || url.username || url.password || url.pathname!==callbackPath || url.search || url.hash)
    throw new ConnectionError('configuration',503);
  return {clientId,clientSecret,redirectUri,key};
}

const tokenContext=(owner,actor,kind)=>['fictio-drive',owner,actor,kind].join(':');
export const encryptToken=(cfg,owner,actor,kind,token)=>seal(cfg.key,token,tokenContext(owner,actor,kind));
function decryptToken(cfg,owner,row,kind) {
  try { return open(cfg.key,row[kind+'_cipher'],tokenContext(owner,row.drive_actor,kind)); }
  catch { throw new ConnectionError('configuration',503); }
}

export async function googleToken(cfg,grant,fetcher=fetch) {
  let response;
  try {
    response=await fetcher('https://oauth2.googleapis.com/token',{
      method:'POST',body:new URLSearchParams({client_id:cfg.clientId,client_secret:cfg.clientSecret,...grant}),
      signal:AbortSignal.timeout(8000),
    });
  } catch { throw new ConnectionError('network',503); }
  const result=await response.json().catch(()=>null);
  if(!response.ok){
    if(result?.error==='invalid_grant')
      throw new ConnectionError(grant.refresh_token?'reauthorize':'interrupted');
    if(['invalid_client','unauthorized_client','redirect_uri_mismatch','invalid_scope','unsupported_grant_type'].includes(result?.error))
      throw new ConnectionError('configuration',503);
    if(result?.error==='admin_policy_enforced')throw new ConnectionError('permission',403);
    throw new ConnectionError('network',503);
  }
  if(result?.scope && !scopes.every(scope=>result.scope.split(/\s+/).includes(scope)))
    throw new ConnectionError('permission',403);
  if(typeof result?.access_token!=='string' || !Number.isFinite(result.expires_in) || result.expires_in<=0)
    throw new ConnectionError('network',503);
  return result;
}

export const profileFor=row=>row?.profile??(row?{permissionId:row.drive_actor}:null);

export const expiresAt=result=>new Date(Date.now()+result.expires_in*1000).toISOString();

export async function getAccess({owner,row,cfg,rpc,rejectedToken,fetcher=fetch}) {
  if(!row?.refresh_cipher || row.needs_authorization)throw new ConnectionError('reauthorize');
  const previous=row.access_cipher?decryptToken(cfg,owner,row,'access'):null;
  if(previous && Date.parse(row.access_expires_at)>Date.now()+60_000 && previous!==rejectedToken)
    return {token:previous,expiresAt:Date.parse(row.access_expires_at)};
  const binding=row.binding_id;
  const lease=randomUUID();
  const claim=await rpc('claim',{binding,lease,invalid_access:previous && previous===rejectedToken?row.access_cipher:null});
  if(typeof claim==='string')throw new ConnectionError(claim,claim==='waiting'?503:409);
  if(!claim.claimed)return {token:decryptToken(cfg,owner,claim,'access'),expiresAt:Date.parse(claim.access_expires_at)};
  try {
    const refreshToken=decryptToken(cfg,owner,claim,'refresh');
    const result=await googleToken(cfg,{grant_type:'refresh_token',refresh_token:refreshToken},fetcher);
    const expires=expiresAt(result);
    const updated=await rpc('refresh',{binding,lease,expires,
      access:encryptToken(cfg,owner,claim.drive_actor,'access',result.access_token),
      ...(result.refresh_token?{refresh:encryptToken(cfg,owner,claim.drive_actor,'refresh',result.refresh_token)}:{})});
    if(updated!==true)throw new ConnectionError('binding_changed');
    return {token:result.access_token,expiresAt:Date.parse(expires)};
  } catch(error) {
    const action=error.message==='reauthorize'?'invalid':'release';
    if(action==='invalid'){
      const saved=await rpc(action,{binding,lease});
      if(saved!==true)throw new ConnectionError('binding_changed');
    } else await rpc(action,{binding,lease}).catch(()=>{});
    throw error;
  }
}

export async function finishBinding({owner,row,cfg,rpc,flow,code,createDrive,fetcher=fetch}) {
  const binding=row?.binding_id??null;
  if(flow.binding!==binding)throw new ConnectionError('binding_changed');
  const result=await googleToken(cfg,{grant_type:'authorization_code',code,redirect_uri:cfg.redirectUri,
    code_verifier:flow.verifier},fetcher);
  const expires=expiresAt(result);
  const drive=createDrive(result.access_token,result.expires_in);
  let profile;
  try { profile=await drive.identity(); }
  catch(error) { throw new ConnectionError(error.code==='permission'?'permission':'network',503); }
  if(!/^[A-Za-z0-9_-]{1,255}$/.test(profile?.permissionId??''))throw new ConnectionError('permission',403);
  const actor=profile.permissionId;
  if(flow.intent==='reauthorize' && row?.drive_actor!==actor)throw new ConnectionError('account_mismatch');
  if(flow.intent==='switch' && row?.drive_actor===actor)throw new ConnectionError('same_account');
  let refresh=result.refresh_token;
  if(!refresh && row?.drive_actor===actor && row.refresh_cipher && !row.needs_authorization){
    // Verify the existing grant can still refresh before relying on it.
    const saved=decryptToken(cfg,owner,row,'refresh');
    const checked=await googleToken(cfg,{grant_type:'refresh_token',refresh_token:saved},fetcher);
    refresh=checked.refresh_token??saved;
  }
  if(!refresh)throw new ConnectionError('offline_grant');

  const isNewDrive=row?.drive_actor!==actor;
  const lease=randomUUID();
  try {
    if(isNewDrive){
      const prepared=await rpc('prepare',{binding,lease,actor});
      if(prepared!==true)throw new ConnectionError(prepared);
      try {
        await drive.request('files',{params:{spaces:'appDataFolder',fields:'nextPageToken',pageSize:1}});
        const library=await drive.openImageLibrary({ownerId:owner,driveId:actor});
        if(library.state!=='ready')throw new ConnectionError('image_library');
      } catch(error) {
        if(['network','permission','configuration'].includes(error.code))throw new ConnectionError(error.code,503);
        throw new ConnectionError('image_library');
      }
    }
    const replaced=await rpc('replace',{binding,lease,actor,profile,expires,
      refresh:encryptToken(cfg,owner,actor,'refresh',refresh),
      access:encryptToken(cfg,owner,actor,'access',result.access_token)});
    if(replaced!==true)throw new ConnectionError(replaced);
  } finally {
    if(isNewDrive)await rpc('release_setup',{actor,lease}).catch(()=>{});
  }
}
