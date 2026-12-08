import {PGlite} from '@electric-sql/pglite';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {encryptToken,finishBinding,getAccess} from '../server/drive-connection.mjs';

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
