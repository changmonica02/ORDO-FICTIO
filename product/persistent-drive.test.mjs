import {PGlite} from '@electric-sql/pglite';
import {generateKeyPairSync,randomBytes,randomUUID,sign} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import handler from '../api/drive-connection.js';
import {encryptToken,existingClient,finishBinding,getAccess,open} from '../server/drive-connection.mjs';

const cfg={key:randomBytes(32),redirectUri:'https://fictio.example/api/drive-connection'};
const owner=randomUUID();
const binding=randomUUID();
const actor='drive-actor';
const row={binding_id:binding,drive_actor:actor,refresh_cipher:encryptToken(cfg,owner,actor,'refresh','stored-refresh')};

test('refresh 保留未輪替的權杖，使用資料庫鎖定後的憑證並原子更新',async()=>{
  const calls=[];
  const rpc=async(action,args)=>{
    calls.push({action,args});
    if(action==='claim')return {...row,claimed:true,refresh_cipher:encryptToken(cfg,owner,actor,'refresh','latest-refresh')};
    return true;
  };
  const access=await getAccess({owner,row,cfg,rpc,fetcher:async(_url,options)=>{
    assert.equal(options.body.get('refresh_token'),'latest-refresh');
    return Response.json({access_token:'new-access',expires_in:3600});
  }});
  assert.equal(access.token,'new-access');
  assert.deepEqual(calls.map(({action})=>action),['claim','refresh']);
  assert.equal(calls[1].args.refresh,undefined);
  assert.equal(calls[1].args.lease,calls[0].args.lease);
});

test('每個併發呼叫只有租約持有者更新，暫時錯誤不清除原綁定',async()=>{
  const calls=[];
  let finish;
  const gate=new Promise(resolve=>{finish=resolve;});
  const rpc=async(action)=>{
    calls.push(action);
    if(action==='claim')return calls.length===1?{...row,claimed:true}:'waiting';
    return true;
  };
  const fetcher=async()=>{await gate;return Response.json({}, {status:503});};
  const first=getAccess({owner,row,cfg,rpc,fetcher});
  await assert.rejects(getAccess({owner,row,cfg,rpc,fetcher}),/waiting/);
  finish();
  await assert.rejects(first,/network/);
  assert.deepEqual(calls,['claim','claim','release']);
  calls.length=0;
  await assert.rejects(getAccess({owner,row,cfg,rpc,fetcher:async()=>Response.json({error:'invalid_grant'},{status:400})}),/reauthorize/);
  assert.deepEqual(calls,['claim','invalid']);
});

test('重新授權拒絕不同 Google 帳號，換綁初始化失敗時維持目前綁定',async()=>{
  const calls=[];
  const rpc=async action=>{calls.push(action);return true;};
  const createDrive=()=>({identity:async()=>({permissionId:'another-drive'}),request:async()=>{},
    openImageLibrary:async()=>({state:'missing'})});
  const context={owner,row,cfg,rpc,code:'code',createDrive,
    fetcher:async()=>Response.json({access_token:'new-access',refresh_token:'new-refresh',expires_in:3600})};
  await assert.rejects(finishBinding({...context,flow:{binding,intent:'reauthorize'}}),/account_mismatch/);
  assert.deepEqual(calls,[]);
  await assert.rejects(finishBinding({...context,flow:{binding,intent:'switch'}}),/image_library/);
  assert.deepEqual(calls,['prepare','release_setup']);
});

test('OAuth API 區分設定、Google 與 RPC 錯誤，原帳號重新授權只在成功時保存憑證',async t=>{
  const origin='https://fictio.example';
  const issuer='https://ekwljqtenrmrijlmscnv.supabase.co/auth/v1';
  const clientSecret='fixture-client-secret';
  const storeSecret='sb_secret_fixture';
  const googleCode='fixture-google-code';
  const accessToken='fixture-drive-access';
  const refreshToken='fixture-drive-refresh';
  const runtime={
    VERCEL_ENV:'preview',FICTIO_ORDO_SUPABASE_PUBLISHABLE_KEY:'fixture-ordo-key',
    FICTIO_SUPABASE_SECRET_KEY:storeSecret,FICTIO_DRIVE_CLIENT_ID:existingClient,
    FICTIO_DRIVE_CLIENT_SECRET:clientSecret,FICTIO_DRIVE_TOKEN_KEY:cfg.key.toString('base64url'),
    FICTIO_DRIVE_REDIRECT_URI:cfg.redirectUri,
  };
  const before=Object.fromEntries(Object.keys(runtime).map(key=>[key,process.env[key]]));
  Object.assign(process.env,runtime);
  t.after(()=>{for(const [key,value] of Object.entries(before)){
    if(value===undefined)delete process.env[key];
    else process.env[key]=value;
  }});

  const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'P-256'});
  const jwk={...publicKey.export({format:'jwk'}),alg:'ES256',kid:'fixture'};
  const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const signed=encode({alg:jwk.alg,kid:jwk.kid})+'.'+encode({
    iss:issuer,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+60,sub:owner,
  });
  const jwt=signed+'.'+sign('sha256',Buffer.from(signed),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
  const warnings=t.mock.method(console,'warn',()=>{});
  const info=t.mock.method(console,'info',()=>{});
  let oauthError='invalid_client', databaseError=false, stored;
  t.mock.method(globalThis,'fetch',async(input,{body}={})=>{
    const url=String(input);
    if(url===issuer+'/.well-known/jwks.json')return Response.json({keys:[jwk]});
    if(url===issuer+'/user')return Response.json({id:owner});
    if(url.endsWith('/rpc/manage_fictio_drive')){
      const {action,args}=JSON.parse(body);
      if(databaseError)return Response.json({code:'PGRST202',message:storeSecret},{status:404});
      if(action==='read')return Response.json({...row,refresh_cipher:null});
      assert.equal(action,'replace');
      stored=args;
      return Response.json(true);
    }
    if(url==='https://oauth2.googleapis.com/token'){
      assert.equal(body.get('client_secret'),clientSecret);
      assert.equal(body.get('code'),googleCode);
      assert.equal(body.get('redirect_uri'),cfg.redirectUri);
      assert.ok(body.get('code_verifier'));
      if(oauthError)return Response.json({error:oauthError,error_description:clientSecret},{status:oauthError==='invalid_client'?401:400});
      return Response.json({access_token:accessToken,refresh_token:refreshToken,expires_in:3600});
    }
    assert.equal(new URL(url).pathname,'/drive/v3/about');
    return Response.json({user:{permissionId:actor}});
  });

  async function request(operation,{cookies='',callback}={}){
    const headers={};
    const reply={headers,setHeader:(name,value)=>{headers[name]=value;},
      status(code){ this.code=code; return this; },json(body){ this.body=body; },end(){}};
    await handler({
      method:callback?'GET':'POST',url:callback,body:{operation,intent:'reauthorize'},
      headers:{authorization:'Bearer '+jwt,origin,cookie:cookies},
    },reply);
    return reply;
  }
  async function authorize({denied}={}){
    const start=await request('begin');
    assert.equal(start.code,200);
    const state=new URL(start.body.url).searchParams.get('state');
    const flow=start.headers['Set-Cookie'][0].split(';')[0];
    const params=new URLSearchParams({state,...(denied?{error:denied}:{code:googleCode})});
    const returned=await request(undefined,{cookies:flow,callback:'/api/drive-connection?'+params});
    assert.equal(returned.code,303);
    assert.equal(returned.headers.Location,'/#settings/drive-return');
    return request('finish',{cookies:flow+'; '+returned.headers['Set-Cookie'].split(';')[0]});
  }

  const rejected=await authorize();
  assert.equal(rejected.body.error,'oauth_client');
  assert.equal(rejected.body.binding.id,binding);
  assert.equal(stored,undefined);
  oauthError='invalid_grant';
  assert.equal((await authorize()).body.error,'interrupted');
  assert.equal((await authorize({denied:googleCode})).body.error,'oauth_authorization');
  assert.equal(stored,undefined);
  databaseError=true;
  assert.equal((await request('session')).body.error,'database');
  databaseError=false;
  delete process.env.FICTIO_DRIVE_CLIENT_SECRET;
  const missing=await request('begin');
  assert.equal(missing.body.error,'configuration');
  assert.equal(missing.body.binding.id,binding);
  process.env.FICTIO_DRIVE_CLIENT_SECRET=clientSecret;
  process.env.VERCEL_ENV='production';
  assert.equal((await request('status')).body.error,'configuration');
  process.env.VERCEL_ENV='preview';

  oauthError=null;
  assert.deepEqual((await authorize()).body,{ok:true});
  assert.equal(stored.binding,binding);
  assert.equal(stored.actor,actor);
  assert.equal(open(cfg.key,stored.refresh,['fictio-drive',owner,actor,'refresh'].join(':')),refreshToken);
  const diagnostics=[...warnings.mock.calls,...info.mock.calls].map(({arguments:[label,event]})=>{
    assert.equal(label,'fictio_drive_oauth');
    return JSON.parse(event);
  });
  assert.deepEqual(diagnostics.map(({stage,reason})=>[stage,reason]),[
    ['google_exchange','invalid_client'],['google_exchange','invalid_grant'],['google_callback','unrecognized_error'],
    ['supabase_rpc','rpc_failed'],['configuration','missing_client_secret'],['configuration','unexpected_vercel_env'],
    ['supabase_rpc','binding_saved'],
  ]);
  const logs=JSON.stringify(diagnostics);
  for(const value of [owner,actor,binding,jwt,clientSecret,storeSecret,googleCode,accessToken,refreshToken,runtime.FICTIO_DRIVE_TOKEN_KEY])
    assert.ok(!logs.includes(value));
});

test('持久綁定 RPC 隔離憑證，保護既有公開卡並拒絕過期的換綁與刷新',async()=>{
  const db=new PGlite();
  const migration='20261208143942_fictio_persistent_drive.sql';
  const guard='20261208144834_protect_fictio_drive_binding.sql';
  const call=async(action,args={})=>(await db.query('select public.manage_fictio_drive($1,$2,$3) as v',[action,owner,args])).rows[0].v;
  const publish=async(action,args={},lease=owner)=>(await db.query('select public.manage_public_character_card($1,$2,$3,$4) as v',[action,owner,lease,args])).rows[0].v;
  const lease=randomUUID(), refreshLease=randomUUID();
  const replacement={actor,lease,profile:{permissionId:actor},refresh:'encrypted',access:'encrypted-access',
    expires:new Date(Date.now()-1000).toISOString()};
  try{
    await db.exec('create role anon; create role authenticated; create role service_role');
    await db.exec(readFileSync('supabase/migrations/20261205060934_public_character_cards.sql','utf8'));
    await db.exec('set role service_role');
    await publish('acquire');
    await publish('bind_drive',{driveActor:actor});
    await publish('release');
    await db.exec('reset role');
    await db.exec(readFileSync('supabase/migrations/'+migration,'utf8'));
    await db.exec(readFileSync('supabase/migrations/'+guard,'utf8'));
    await db.exec('set role service_role');
    const legacy=await call('read');
    assert.equal(legacy.drive_actor,actor);
    assert.equal(legacy.refresh_cipher,null);
    assert.equal(await call('replace',{...replacement,binding:legacy.binding_id}),true);
    const stored=await call('read'), active={binding:stored.binding_id};
    await publish('acquire');
    await assert.rejects(publish('unbind_drive',{driveActor:actor}),/Use the current FICTIO/);
    await publish('release');
    assert.equal((await call('claim',{...active,lease:refreshLease})).claimed,true);
    assert.equal(await call('claim',{...active,lease:randomUUID()}),'waiting');
    assert.equal(await call('refresh',{...active,lease:refreshLease,access:'new',expires:replacement.expires}),true);
    assert.equal((await call('read')).refresh_cipher,'encrypted');
    await publish('acquire');
    assert.equal((await call('read')).drive_actor,actor);
    assert.equal(await call('remove',active),'publication_busy');
    const slug='test-persistent-card-123';
    await publish('write',{slug,generation:0,snapshot:{title:'A'}});
    await publish('release');
    assert.equal(await call('prepare',{...active,actor:'another-drive',lease}),'publication_pending');
    await publish('acquire');
    await publish('write',{slug,generation:1,snapshot:null});
    await publish('release');
    assert.equal(await call('prepare',{...active,actor:'another-drive',lease}),true);
    assert.equal(await call('replace',{...replacement,...active,actor:'another-drive'}),true);
    const switched=await call('read');
    assert.equal(switched.drive_actor,'another-drive');
    assert.equal(await call('invalid',{...active,lease:refreshLease}),'binding_changed');
    assert.equal(await call('remove',{binding:switched.binding_id}),true);
    const removed=await call('read');
    assert.equal(removed.drive_actor,null);
    assert.equal(removed.refresh_cipher,null);
    assert.equal(await call('prepare',{actor:'another-drive',lease}),'binding_changed');

    await db.exec('set role authenticated');
    await assert.rejects(call('read'),/permission denied/);
    await assert.rejects(db.query('select * from public.fictio_drive_connections'),/permission denied/);
    await db.exec('reset role');
    await db.exec(readFileSync('supabase/rollback/'+guard,'utf8'));
    await db.exec(readFileSync('supabase/rollback/'+migration,'utf8'));
  }finally{await db.close();}
});
