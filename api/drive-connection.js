import {probeImageIndexEtag} from '../server/image-index-probe.mjs';
import {createHash, randomBytes} from 'node:crypto';
import {verifiedOwner} from '../server/ordo-account.mjs';
import {ConnectionError, callbackPath, configuration, finishBinding, getAccess, googleError, open, profileFor,
  scopes, seal, settingsReturn} from '../server/drive-connection.mjs';
import {Drive} from '../product/drive.mjs';

const writer='https://nfhhrrszncltxiuwyxty.supabase.co/rest/v1/rpc/manage_fictio_drive';
const flowCookie='__Secure-fictio-drive-flow';
const returnCookie='__Secure-fictio-drive-return';
const flowContext='fictio-drive-oauth';
const returnContext='fictio-drive-callback';
const operations=['status','session','token','begin','finish','remove','image_index_probe'];
const storeOutcomes=['binding_changed','publication_busy','publication_pending','account_in_use','setup_busy','waiting','reauthorize'];
const databaseCodes=['42501','23505','23514','22P02','42P01','42883','PGRST202','PGRST203','PGRST301','PGRST302'];
const cookie=(name,value,maxAge=600)=>name+'='+value+'; Max-Age='+maxAge+
  '; Path='+callbackPath+'; Secure; HttpOnly; SameSite=Lax';

function logFailure(operation,error){
  const diagnostic=error instanceof ConnectionError?error.diagnostic:{stage:'handler',reason:'unexpected_failure'};
  if(diagnostic)console.warn('fictio_drive_oauth',JSON.stringify({operation,...diagnostic}));
}

function cookieValue(req,name){
  return (req.headers.cookie??'').split(/;\s*/).find(value=>value.startsWith(name+'='))?.slice(name.length+1);
}

function readCookie(req,cfg,name,context,stage) {
  try { return JSON.parse(open(cfg.key,cookieValue(req,name),context)); }
  catch { throw new ConnectionError('interrupted',409,{stage,reason:name===flowCookie?'invalid_flow_cookie':'invalid_return_cookie'}); }
}

function recordReturn(req,res){
  try{
    const cfg=configuration(process.env);
    const url=new URL(req.url,cfg.redirectUri);
    const state=cookieValue(req,flowCookie);
    const flow=readCookie(req,cfg,flowCookie,flowContext,'callback');
    const code=url.searchParams.get('code');
    if(!state || url.searchParams.get('state')!==state || flow.expires<Date.now())
      throw new ConnectionError('interrupted',409,{stage:'callback',reason:'invalid_state'});
    const denied=url.searchParams.get('error');
    const failure=denied?googleError('google_callback',denied):null;
    if(failure)logFailure('callback',failure);
    const result=denied
      ? {error:failure.message}
      : code && code.length<=2048?{code}:{error:'interrupted'};
    if(!denied && !result.code)logFailure('callback',new ConnectionError('interrupted',409,{stage:'callback',reason:'missing_or_invalid_code'}));
    res.setHeader('Set-Cookie',cookie(returnCookie,seal(cfg.key,JSON.stringify({stateId:flow.verifier,...result}),returnContext)));
  }catch(error){
    if(cookieValue(req,flowCookie))logFailure('callback',error);
    res.setHeader('Set-Cookie',cookie(returnCookie,'',0));
  }
  res.setHeader('Location',settingsReturn);
  return res.status(303).end();
}

function createStore(owner,env){
  const secret=env.FICTIO_SUPABASE_SECRET_KEY;
  if(env.VERCEL_ENV!=='preview')
    throw new ConnectionError('configuration',503,{stage:'configuration',reason:env.VERCEL_ENV?'unexpected_vercel_env':'missing_vercel_env'});
  if(!secret?.startsWith('sb_secret_'))
    throw new ConnectionError('configuration',503,{stage:'configuration',reason:secret?'invalid_supabase_key_format':'missing_supabase_key'});
  return async (action,args={})=>{
    const failure=(reason,details={})=>new ConnectionError('database',503,{stage:'supabase_rpc',action,reason,...details});
    let result;
    try {
      result=await fetch(writer,{method:'POST',headers:{apikey:secret,'Content-Type':'application/json'},
        body:JSON.stringify({action,central_owner:owner,args}),signal:AbortSignal.timeout(5000)});
    } catch { throw failure('request_failed'); }
    const value=await result.json().catch(()=>undefined);
    if(!result.ok){
      const databaseCode=databaseCodes.includes(value?.code)?value.code:undefined;
      throw failure(result.status===401||result.status===403?'access_rejected':'rpc_failed',{
        status:result.status,...(databaseCode?{databaseCode}:{}),
      });
    }
    const isRow=value!==null && typeof value==='object' && !Array.isArray(value);
    if(action==='read' ? value===null||isRow
      : storeOutcomes.includes(value)||(action==='claim'?isRow:typeof value==='boolean'))return value;
    throw failure('invalid_response',{status:result.status});
  };
}

function begin(req,res,cfg,owner,row,intent){
  if(row?.drive_actor ? !['reauthorize','switch'].includes(intent) : intent!=='bind')
    throw new ConnectionError('binding_changed');
  if(intent==='reauthorize' && row.refresh_cipher && !row.needs_authorization)
    throw new ConnectionError('binding_changed');
  if(req.headers.origin!==new URL(cfg.redirectUri).origin)
    throw new ConnectionError('configuration',503,{stage:'configuration',reason:'origin_mismatch'});
  const verifier=randomBytes(32).toString('base64url');
  const state=seal(cfg.key,JSON.stringify({owner,binding:row?.binding_id??null,intent,
    verifier,expires:Date.now()+600_000}),flowContext);
  const google=new URL('https://accounts.google.com/o/oauth2/v2/auth');
  google.search=new URLSearchParams({
    client_id:cfg.clientId,redirect_uri:cfg.redirectUri,response_type:'code',access_type:'offline',
    scope:scopes.join(' '),prompt:intent==='reauthorize'&&row.profile?.emailAddress?'consent':'consent select_account',
    state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256',
    ...(intent==='reauthorize'&&row.profile?.emailAddress?{login_hint:row.profile.emailAddress}:{}),
  });
  res.setHeader('Set-Cookie',[cookie(flowCookie,state),cookie(returnCookie,'',0)]);
  return {url:google.href};
}

export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  if(req.method==='GET')return recordReturn(req,res);
  if(req.method!=='POST'){
    res.setHeader('Allow','GET, POST');
    return res.status(405).json({error:'method'});
  }
  let binding, operation;
  try{
    const token=/^Bearer ([^\s]+)$/.exec(req.headers.authorization??'')?.[1];
    if(!token)throw new ConnectionError('session',401);
    if(!process.env.FICTIO_ORDO_SUPABASE_PUBLISHABLE_KEY)
      throw new ConnectionError('configuration',503,{stage:'configuration',reason:'missing_ordo_key'});
    const owner=await verifiedOwner(token,process.env.FICTIO_ORDO_SUPABASE_PUBLISHABLE_KEY).catch(()=>{
      throw new ConnectionError('network',503,{stage:'ordo_auth',reason:'verification_unavailable'});
    });
    if(!owner)throw new ConnectionError('session',401);
    const {operation:requestedOperation,intent,bindingId,rejectedToken}=req.body??{};
    if(!operations.includes(requestedOperation)
       || (rejectedToken!==undefined && !/^[A-Za-z0-9._~-]{1,4096}$/.test(rejectedToken)))
      throw new ConnectionError('input',400);
    operation=requestedOperation;
    const rpc=createStore(owner,process.env);
    const row=await rpc('read');
    binding=row?.drive_actor?{id:row.binding_id,profile:profileFor(row)}:null;
    if(operation==='status')return res.status(200).json({binding});
    if(operation==='token' || operation==='remove' || operation==='image_index_probe'){
      if(!binding || bindingId!==binding.id)throw new ConnectionError('binding_changed');
    }
    if(operation==='remove'){
      const result=await rpc('remove',{binding:bindingId});
      if(result!==true)throw new ConnectionError(result);
      return res.status(200).json({binding:null});
    }
    if(operation==='session' && !binding){
      configuration(process.env);
      return res.status(200).json({binding:null,owner});
    }
    const cfg=configuration(process.env);
    if(operation==='begin')return res.status(200).json(begin(req,res,cfg,owner,row,intent));
    if(operation==='finish'){
      res.setHeader('Set-Cookie',[cookie(flowCookie,'',0),cookie(returnCookie,'',0)]);
      const flow=readCookie(req,cfg,flowCookie,flowContext,'finish');
      const result=readCookie(req,cfg,returnCookie,returnContext,'finish');
      if(flow.owner!==owner || result.stateId!==flow.verifier || flow.expires<Date.now())
        throw new ConnectionError('interrupted',409,{stage:'finish',reason:'invalid_state'});
      if(result.error)throw new ConnectionError(result.error);
      await finishBinding({owner,row,cfg,rpc,flow,code:result.code,createDrive:(token,seconds)=>new Drive(token,seconds)});
      console.info('fictio_drive_oauth',JSON.stringify({operation,stage:'supabase_rpc',action:'replace',reason:'binding_saved'}));
      return res.status(200).json({ok:true});
    }
    const access=await getAccess({owner,row,cfg,rpc,rejectedToken});
    if(operation==='image_index_probe'){
      const current=await rpc('read');
      if(current?.binding_id!==bindingId||current?.drive_actor!==row.drive_actor)throw new ConnectionError('binding_changed');
      return res.status(200).json(await probeImageIndexEtag(access.token));
    }
    return res.status(200).json({binding,access,...(operation==='session'?{owner}:{})});
  }catch(error){
    logFailure(operation??'request',error);
    return res.status(error instanceof ConnectionError?error.status:503).json({
      error:error instanceof ConnectionError?error.message:'network',
      ...(binding===undefined?{}:{binding}),
    });
  }
}
