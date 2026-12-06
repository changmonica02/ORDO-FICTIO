import assert from 'node:assert/strict';
import test from 'node:test';
import {previewWriterHeaders,publication} from '../api/public-character-card.js';

function fixture({anonymous=true, preexisting=false,otherFolder=false,wrongProject=false,wardrobe=false}={}) {
  const slug='test-card-12345';
  const revision='12345678-1234-1234-1234-123456789abc';
  const item={id:slug,kind:'character',title:'角色',body:'正文',fields:[{label:'種族',value:'人類'}],assets:[{id:'file'}]};
  const events=[],mutations=[];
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
  const drive=async(path,{method,params,body}={})=>{
    events.push(method ?? path);
    if(path==='about') return {user:{permissionId:'actor'}};
    if(path==='files/card' && params.alt==='media') return {id:revision,item};
    if(method==='POST') {
      mutations.push({method,path,body});
      permission={id:'anyone',type:'anyone',role:'reader',allowFileDiscovery:false};
      return permission;
    }
    if(method==='DELETE') {mutations.push({method,path});permission=null;return;}
    if(path.endsWith('/permissions')) return {permissions:permission?[permission]:[]};
    const folder=(tag,parent)=>({mimeType:'application/vnd.google-apps.folder',parents:[parent],appProperties:{fictioFolder:tag},ownedByMe:true});
    if(path==='files'){
      const folderType='application/vnd.google-apps.folder';
      const children={
        project:[{id:'wardrobe',name:'衣櫃',mimeType:folderType,parents:['project'],appProperties:{fictioFolder:'work-'+slug+':wardrobe'}},
          {id:'uncurated',name:'未列入角色卡',mimeType:'image/png',parents:['project']}],
        wardrobe:[{id:'outfit',name:'旅裝',mimeType:folderType,parents:['wardrobe']}],
        outfit:[{id:'outfit-image',name:'全套',mimeType:'image/png',parents:['outfit']},
          {id:'shortcut',mimeType:'application/vnd.google-apps.shortcut',parents:['outfit']},
          {id:'moved',mimeType:'image/png',parents:['other']}],
      };
      const parent=/'([^']+)' in parents/.exec(params.q)?.[1];
      return {files:wardrobe?children[parent]??[]:[]};
    }
    if(path==='files/album') return folder(otherFolder?'work-other:illustrations':'work-'+slug+':illustrations','project');
    if(path==='files/project') return {...folder(wrongProject?'work-other':'work-'+slug,'characters'),capabilities:{canShare:true}};
    if(path==='files/characters') return folder('character-assets','fictio');
    if(path==='files/fictio') return folder('root','drive-root');
    return {mimeType:'image/png',name:'image.png',parents:['album'],capabilities:{canShare:true}};
  };
  const fetcher=async()=>new Response(null,{status:anonymous?206:403,headers:{'content-type':'image/png'}});
  return {events,mutations,snapshot:()=>snapshot,removeExternalPermission:()=>{permission=null;},run:(operation,generation=0,allowCreate=true)=>publication({
    operation,slug,rpc,drive,fetcher,body:{generation,revision,cardFile:'card',projectFolder:'project',allowCreate},
  })};
}

test('publishes only after an anonymous image check, then hides the card before removing its permission',async()=>{
  const app=fixture();
  assert.equal((await app.run('publish')).published,true);
  assert.ok(app.events.indexOf('confirm_image')<app.events.indexOf('write'));
  assert.deepEqual(app.mutations,[{method:'POST',path:'files/project/permissions',body:{
    type:'anyone',role:'reader',allowFileDiscovery:false,
  }}]);
  app.events.length=0;
  assert.equal((await app.run('revoke',1)).published,false);
  assert.ok(app.events.indexOf('write')<app.events.indexOf('DELETE'));
  assert.deepEqual(app.mutations.at(-1),{method:'DELETE',path:'files/project/permissions/anyone'});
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

test('the published wardrobe includes outfit images and excludes root images, shortcuts and moved images',async()=>{
 const app=fixture({wardrobe:true});
 await app.run('publish');
 const saved=app.snapshot();
 assert.deepEqual(saved.assets.map(image=>image.id),['file']);
 assert.equal(saved.wardrobe[0].name,'旅裝');
 assert.deepEqual(saved.wardrobe[0].images.map(image=>image.id),['outfit-image']);
 assert.equal(saved.selectedOutfitId,'outfit');
});

test('the server verifies the exact character folder before granting permission',async()=>{
 const app=fixture({wrongProject:true});
 await assert.rejects(app.run('publish'),/drive_invalid_folder/);
 assert.deepEqual(app.mutations,[]);
});

test('automatic updates never recreate a folder grant removed in Drive',async()=>{
 const app=fixture({wardrobe:true});
 await app.run('publish');
 app.removeExternalPermission();
 app.mutations.length=0;
 await assert.rejects(app.run('update',1,false),/drive_permission/);
 assert.deepEqual(app.mutations,[]);
});
