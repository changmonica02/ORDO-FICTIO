import {createCipheriv, createDecipheriv, randomBytes, randomUUID} from 'node:crypto';

export const scopes = ['drive.appdata','drive.file'].map(name=>'https://www.googleapis.com/auth/'+name);
export const existingClient = '160395590924-t1jgbslvon8mcqh6d1obbrhvu6f7ublv.apps.googleusercontent.com';
export const callbackPath = '/api/drive-connection';
export const settingsReturn = '/#settings/drive-return';

export class ConnectionError extends Error {
  constructor(code,status=409,diagnostic) { super(code); this.status=status; this.diagnostic=diagnostic; }
}

const settingError=(reason)=>new ConnectionError('configuration',503,{stage:'configuration',reason});

const googleErrors={
  invalid_client:['oauth_client',503],
  unauthorized_client:['oauth_client',503],
  deleted_client:['oauth_client',503],
  redirect_uri_mismatch:['configuration',503],
  invalid_scope:['permission',403],
  admin_policy_enforced:['permission',403],
  org_internal:['permission',403],
  access_denied:['cancelled',409],
  temporarily_unavailable:['network',503],
  server_error:['network',503],
};

export function googleError(stage,value,status){
  const reason=typeof value==='string' && (Object.hasOwn(googleErrors,value) || value==='invalid_grant') ? value : 'unrecognized_error';
  const [code,httpStatus]=googleErrors[reason]??['oauth_authorization',409];
  return new ConnectionError(code,httpStatus,{stage,reason,...(status===undefined?{}:{status})});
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
  if(!clientId)throw settingError('missing_client_id');
  if(clientId!==existingClient)throw settingError('unexpected_client_id');
  if(!clientSecret?.trim())throw settingError('missing_client_secret');
  if(clientSecret!==clientSecret.trim())throw settingError('invalid_client_secret_whitespace');
  if(!encodedKey)throw settingError('missing_token_key');
  if(key.length!==32)throw settingError('invalid_token_key');
  if(!redirectUri)throw settingError('missing_redirect_uri');
  let url;
  try { url=new URL(redirectUri); } catch { throw settingError('invalid_redirect_uri'); }
  if(url.protocol!=='https:' || url.username || url.password || url.pathname!==callbackPath || url.href!==redirectUri || url.search || url.hash)
    throw settingError('invalid_redirect_uri');
  return {clientId,clientSecret,redirectUri,key};
}

const tokenContext=(owner,actor,kind)=>['fictio-drive',owner,actor,kind].join(':');
export const encryptToken=(cfg,owner,actor,kind,token)=>seal(cfg.key,token,tokenContext(owner,actor,kind));
function decryptToken(cfg,owner,row,kind) {
  try { return open(cfg.key,row[kind+'_cipher'],tokenContext(owner,row.drive_actor,kind)); }
  catch { throw new ConnectionError('configuration',503,{stage:'token_storage',reason:'decryption_failed',kind}); }
}

export async function googleToken(cfg,grant,fetcher=fetch) {
  const refreshing=grant.grant_type==='refresh_token';
  const stage=refreshing?'google_refresh':'google_exchange';
  let response;
  try {
    response=await fetcher('https://oauth2.googleapis.com/token',{
      method:'POST',body:new URLSearchParams({client_id:cfg.clientId,client_secret:cfg.clientSecret,...grant}),
      signal:AbortSignal.timeout(8000),
    });
  } catch { throw new ConnectionError('network',503,{stage,reason:'request_failed'}); }
  const result=await response.json().catch(()=>null);
  if(!response.ok){
    const failure=googleError(stage,result?.error,response.status);
    if(result?.error==='invalid_grant')
      throw new ConnectionError(refreshing?'reauthorize':'interrupted',409,failure.diagnostic);
    if(response.status>=500 || response.status===429 || !result?.error)
      throw new ConnectionError('network',503,{stage,reason:'upstream_unavailable',status:response.status});
    throw failure;
  }
  if(result?.scope!==undefined && (typeof result.scope!=='string' || !scopes.every(scope=>result.scope.split(/\s+/).includes(scope))))
    throw new ConnectionError('permission',403,{stage,reason:'insufficient_scope'});
  if(typeof result?.access_token!=='string' || !result.access_token || !Number.isFinite(result.expires_in) || result.expires_in<=0 ||
    (result.refresh_token!==undefined && typeof result.refresh_token!=='string'))
    throw new ConnectionError('network',503,{stage,reason:'invalid_response'});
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
  catch(error) {
    const reason=error.code==='permission'?'permission':'request_failed';
    throw new ConnectionError(reason==='permission'?'permission':'network',reason==='permission'?403:503,{stage:'drive_identity',reason});
  }
  if(!/^[A-Za-z0-9_-]{1,255}$/.test(profile?.permissionId??''))
    throw new ConnectionError('permission',403,{stage:'drive_identity',reason:'invalid_identity'});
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
  if(!refresh)throw new ConnectionError('offline_grant',409,{stage:'google_exchange',reason:'no_refresh_token'});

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
