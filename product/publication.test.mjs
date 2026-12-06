import assert from 'node:assert/strict';
import test from 'node:test';
import {previewWriterHeaders,publication} from '../api/public-character-card.js';

function fixture({anonymous=true, preexisting=false,otherFolder=false}={}) {
  const slug='test-card-12345';
  const revision='12345678-1234-1234-1234-123456789abc';
  const item={id:slug,kind:'character',title:'角色',body:'正文',fields:[{label:'種族',value:'人類'}],assets:[{id:'file'}]};
  const events=[];
  let generation=0, snapshot=null, record=null;
  let permission=preexisting ? {id:'anyone',type:'anyone',role:'reader',allowFileDiscovery:false} : null;
  const rpc=async(action,args)=>{
    events.push(action);
    switch(action){
      case 'status': return {generation,published:snapshot!==null,cleanupPending:!snapshot && Boolean(record && record.origin!=='external')};
      case 'verify_drive': case 'acquire': case 'release': return true;
      case 'revoke_notice': return record?.origin==='external';
      case 'permission': return record;
      case 'start_image': record={file_id:args.file,origin:args.origin};return true;
      case 'confirm_image': Object.assign(record,{origin:args.origin,permission_id:args.permissionId});return true;
      case 'cleanup': return snapshot || !record || record.origin==='external' ? [] : [record];
      case 'forget_image': record=null;return true;
      case 'write': snapshot=args.snapshot;generation++;return true;
      default: throw new Error(action);
    }
  };
  const drive=async(path,{method,params}={})=>{
    events.push(method ?? path);
    if(path==='about') return {user:{permissionId:'actor'}};
    if(path==='files/card' && params.alt==='media') return {id:revision,item};
    if(method==='POST') {
      permission={id:'anyone',type:'anyone',role:'reader',allowFileDiscovery:false};
      return permission;
    }
    if(method==='DELETE') {permission=null;return;}
    if(path.endsWith('/permissions')) return {permissions:permission?[permission]:[]};
    const folder=(tag,parent)=>({mimeType:'application/vnd.google-apps.folder',parents:[parent],appProperties:{fictioFolder:tag}});
    if(path==='files/album') return folder('work-'+slug+':illustrations','project');
    if(path==='files/project') return folder(otherFolder?'work-other':'work-'+slug,'characters');
    if(path==='files/characters') return folder('character-assets','fictio');
    if(path==='files/fictio') return folder('root','drive-root');
    return {mimeType:'image/png',name:'image.png',parents:['album'],capabilities:{canShare:true}};
  };
  const fetcher=async()=>new Response(null,{status:anonymous?206:403,headers:{'content-type':'image/png'}});
  return {events,run:(operation,generation=0)=>publication({
    operation,slug,rpc,drive,fetcher,body:{generation,revision,cardFile:'card',allowCreate:true},
  })};
}

test('publishes only after an anonymous image check, then hides the card before removing its permission',async()=>{
  const app=fixture();
  assert.equal((await app.run('publish')).published,true);
  assert.ok(app.events.indexOf('confirm_image')<app.events.indexOf('write'));
  app.events.length=0;
  assert.equal((await app.run('revoke',1)).published,false);
  assert.ok(app.events.indexOf('write')<app.events.indexOf('DELETE'));
  assert.equal((await app.run('status')).cleanupPending,false);
});

test('compensates a new grant if anonymous reading fails',async()=>{
  const app=fixture({anonymous:false});
  await assert.rejects(app.run('publish'),/drive_anonymous_read/);
  assert.ok(app.events.includes('DELETE'));
  assert.ok(!app.events.includes('write'));
  assert.equal((await app.run('status')).cleanupPending,false);
});

test('preserves an existing external public permission',async()=>{
  const app=fixture({preexisting:true});
  await app.run('publish');
  assert.equal((await app.run('revoke',1)).retainedImages,true);
  assert.ok(!app.events.includes('POST'));
  assert.ok(!app.events.includes('DELETE'));
});

test('rejects stale publication generations before mutating permissions',async()=>{
  const app=fixture();
  await assert.rejects(app.run('publish',1),/card_state/);
  assert.ok(!app.events.includes('POST'));
  assert.ok(app.events.includes('release'));
});

test('新版金鑰僅供 Preview 伺服器的 apikey 標頭使用',()=>{
  const env={VERCEL_ENV:'preview',FICTIO_SUPABASE_SECRET_KEY:'sb_secret_fixture',FICTIO_SUPABASE_SERVICE_ROLE_KEY:'legacy-fixture'};
  assert.deepEqual(previewWriterHeaders(env),{apikey:'sb_secret_fixture','Content-Type':'application/json'});
  for (const scope of ['production','development',undefined]) {
    assert.equal(previewWriterHeaders({...env,VERCEL_ENV:scope}),null);
  }
  assert.equal(previewWriterHeaders({...env,FICTIO_SUPABASE_SECRET_KEY:'sb_publishable_fixture'}),null);
});

test('取消公開後，即使更新請求取得最新世代，也須重新明確發布',async()=>{
  const app=fixture();
  await app.run('publish');
  await app.run('revoke',1);
  app.events.length=0;
  await assert.rejects(app.run('update',2),/card_state/);
  assert.ok(!app.events.includes('write'));
  assert.ok(!app.events.includes('POST'));
  assert.equal((await app.run('status')).published,false);
});

test('structured public cards retain the reading layout and exclude unreferenced assets and private metadata',async()=>{
 const {publicSnapshot}=await import('../api/public-character-card.js');
 const card={id:'structured-card',kind:'character',title:'角色',body:'Private legacy content',fields:[],
  templateBinding:{baseline:{private:true}},assets:[{id:'avatar'},{id:'gallery'},{id:'unused'}],
  character_data:{blocks_version:3,basicBlock:{id:'basic',enabled:true},basic:{name:'角色',avatarAssetId:'avatar'},
   fieldDefinitions:{visible:{id:'visible',type:'text',label:'公開'},hidden:{id:'hidden',type:'text',label:'私人'}},
   fieldValues:{visible:'讀得到',hidden:'只有擁有者'},
   sections:[{id:'section',type:'group',title:'資料',contents:[
    {id:'field',type:'key_value',title:'欄位',keyValues:[{id:'row',fieldId:'visible'}]},
    {id:'album',type:'gallery',title:'相冊',galleryAssetIds:['gallery','unowned']},
   ]}],tabs:[]}};
 const snapshot=publicSnapshot(card);
 assert.deepEqual(snapshot.assets.map(file=>file.id),['avatar','gallery']);
 assert.equal(snapshot.character_data.fieldValues.visible,'讀得到');
 assert.equal(snapshot.character_data.fieldValues.hidden,undefined);
 assert.equal(snapshot.character_data.basic.avatarAssetId,'avatar');
 assert.deepEqual(snapshot.character_data.sections[0].contents[1].galleryAssetIds,['gallery']);
 assert.equal(snapshot.templateBinding,undefined);
 assert.equal(snapshot.body,'');
});

test('rejects a Drive image outside the character folder before changing permissions',async()=>{
 const app=fixture({otherFolder:true});
 await assert.rejects(app.run('publish'),/drive_invalid_image/);
 assert.ok(!app.events.includes('POST'));
 assert.ok(!app.events.includes('write'));
});
