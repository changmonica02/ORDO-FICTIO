import assert from 'node:assert/strict';
import test from 'node:test';
import {previewWriterHeaders,publication,publicSnapshot} from '../api/public-character-card.js';

const owner='12345678-1234-1234-1234-123456789abc';
const slug='test-card-12345';
const revision='abcdefab-1234-1234-1234-123456789abc';
const folderType='application/vnd.google-apps.folder';

function fixture({anonymous=true,outsideImage=false,wrongRoot=false,wardrobe=false,deepImage=false}={}){
  const assets=[
    {id:'avatar-asset',fileId:'source-avatar',name:'avatar.png',mimeType:'image/png'},
    {id:'gallery-asset',fileId:'source-gallery',name:'gallery.png',mimeType:'image/png'},
    {id:'unused-asset',fileId:'source-unused',name:'unused.png',mimeType:'image/png'},
  ];
  const item={id:slug,kind:'character',title:'角色',body:'private body',fields:[],
    assets,character_data:{blocks_version:3,basicBlock:{id:'basic',enabled:true},
      basic:{name:'角色',avatarAssetId:'avatar-asset'},fieldDefinitions:{},fieldValues:{},
      sections:[{id:'section',type:'group',title:'內容',contents:[
        {id:'gallery',type:'gallery',title:'相冊',galleryAssetIds:['gallery-asset']},
      ]}],tabs:[],
      ...(wardrobe?{wardrobe:{order:['outfit-one'],selectedOutfitId:'outfit-one',outfits:[
        {id:'outfit-one',name:'旅裝',assetIds:['unused-asset'],coverAssetId:'unused-asset',notes:'備註'},
      ]}}:{})}};
  const records=new Map(),permissions=new Map(),fileParents=new Map(),mutations=[],events=[];
  let generation=0,snapshot=null,refs=new Set(),next=0;
  const propsForFolder=(folderId)=>folderId==='image-root'
    ?{fictioImageLibraryRoot:wrongRoot?'0':'1',fictioOwner:owner,fictioDrive:'drive-actor'}
    :folderId==='set-folder'?{}:folderId==='publication-root'
      ?{fictioPublicationRoot:'1',fictioOwner:owner,fictioDrive:'drive-actor'}
      :folderId==='publication-card'?{fictioPublicationCard:slug,fictioOwner:owner,fictioDrive:'drive-actor'}:{};
  const rpc=async(action,args={})=>{
    events.push(action);
    if(action==='status')return {generation,published:snapshot!==null,cleanupPending:[...records.values()].some(r=>!refs.has(r.file_id))};
    if(['verify_drive','acquire','release'].includes(action))return true;
    if(action==='revoke_notice')return false;
    if(action==='permission')return records.get(args.file)??null;
    if(action==='start_image'){
      records.set(args.file,{file_id:args.file,resource_key:args.resourceKey,origin:args.origin});
      return true;
    }
    if(action==='confirm_image'){
      Object.assign(records.get(args.file),{origin:args.origin,permission_id:args.permissionId});
      return true;
    }
    if(action==='cleanup')return [...records.values()].filter(r=>!refs.has(r.file_id));
    if(action==='forget_image'){records.delete(args.file);return true;}
    if(action==='write'){
      snapshot=args.snapshot;
      generation++;
      refs=new Set(args.files??[]);
      return true;
    }
    throw new Error(action);
  };
  const drive=async(path,{method,params={},body,file,resourceKey}={})=>{
    events.push(method??path);
    if(path==='about')return {user:{permissionId:'drive-actor'}};
    if(path==='files/card'&&params.alt==='media')return {id:revision,item};
    if(path==='files'&&params.spaces==='appDataFolder')return {files:[{id:'index-file'}]};
    if(path==='files/index-file'&&params.alt==='media')return {schema:1,ownerId:owner,driveId:'drive-actor',
      rootFolderId:'image-root',revision:1,assets:assets.filter(a=>a.id!=='unused-asset'||wardrobe)
        .map(a=>({assetId:a.id,fileId:a.fileId,state:'active'}))};
    if(path==='files'&&method==='POST'){
      next++;
      const id=body.appProperties.fictioPublicationRoot?'publication-root':'publication-card';
      const result={id,name:body.name,mimeType:folderType,parents:body.parents,appProperties:body.appProperties,ownedByMe:true};
      return result;
    }
    if(path==='files'&&params.q)return {files:[]};
    if(path.endsWith('/permissions')){
      const id=path.split('/')[1];
      if(method==='POST'){
        mutations.push({method,path,body});
        const grant={id:'grant-'+id,type:'anyone',role:'reader',allowFileDiscovery:false};
        permissions.set(id,[grant]);return grant;
      }
      return {permissions:permissions.get(id)??[]};
    }
    if(path.includes('/permissions/')){
      if(method==='DELETE'){
        mutations.push({method,path});
        const id=path.split('/')[1];permissions.set(id,[]);
        return null;
      }
    }
    if(path.endsWith('/copy')){
      const sourceId=path.split('/')[1];
      const id='copy-'+sourceId;
      const result={id,name:body.name,mimeType:'image/png',parents:body.parents,
        appProperties:body.appProperties,ownedByMe:true,capabilities:{canShare:true}};
      fileParents.set(id,result);
      mutations.push({method,path,body});
      return result;
    }
    if(method==='DELETE'&&path.startsWith('files/')){
      mutations.push({method,path});
      return null;
    }
    if(path==='files/image-root')return {id:'image-root',mimeType:folderType,trashed:false,
      parents:['root'],appProperties:propsForFolder('image-root'),ownedByMe:true};
    if(path==='files/in-set')return {id:'in-set',mimeType:folderType,trashed:false,
      parents:['image-root'],appProperties:{},ownedByMe:true};
    if(path.startsWith('files/deep-')){const depth=Number(path.split('-').at(-1));return {id:'deep-'+depth,mimeType:folderType,trashed:false,
      parents:[depth===0?'image-root':'deep-'+(depth-1)],appProperties:{},ownedByMe:true};}
    if(path==='files/outside')return {id:'outside',mimeType:folderType,trashed:false,
      parents:['drive-root'],appProperties:{},ownedByMe:true};
    if(path==='files/drive-root')return {id:'drive-root',mimeType:folderType,trashed:false,parents:[],appProperties:{},ownedByMe:true};
    if(/^files\/source-/.test(path))return {id:path.split('/')[1],name:path.split('/')[1]+'.png',mimeType:'image/png',
      trashed:false,parents:[outsideImage?'outside':deepImage?'deep-19':'in-set'],resourceKey:'source-key'};
    if(fileParents.has(path.split('/')[1]))return fileParents.get(path.split('/')[1]);
    if(path==='files/publication-card')return {id:'publication-card',mimeType:folderType,parents:['publication-root'],
      appProperties:propsForFolder('publication-card'),ownedByMe:true,trashed:false};
    if(path==='files/publication-root')return {id:'publication-root',mimeType:folderType,parents:['root'],
      appProperties:propsForFolder('publication-root'),ownedByMe:true,trashed:false};
    if(path==='files/root')return {id:'root',mimeType:folderType,parents:[],appProperties:{},ownedByMe:true,trashed:false};
    return {id:path.split('/')[1],mimeType:'image/png',parents:['publication-card'],
      appProperties:{fictioPublicationCopy:'1',fictioOwner:owner,fictioDrive:'drive-actor',
        fictioCard:slug,fictioAsset:'gallery-asset'},ownedByMe:true,resourceKey:'copy-key'};
  };
  const fetcher=async()=>new Response(null,{status:anonymous?206:403,headers:{'content-type':'image/png'}});
  const run=(operation,expectedGeneration=generation)=>publication({operation,slug,rpc,drive,fetcher,ownerId:owner,
    body:{generation:expectedGeneration,revision,cardFile:'card',ownerId:owner,
      imageSetRootFolderId:'image-root',allowCreate:true}});
  return {run,rpc,events,mutations,snapshot:()=>snapshot,records};
}

test('publication exposes only referenced image copies and never changes the private originals',async()=>{
  const app=fixture();
  assert.equal((await app.run('publish')).published,true);
  const saved=app.snapshot();
  assert.deepEqual(saved.assets.map(image=>image.id),['avatar-asset','gallery-asset']);
  assert.deepEqual(saved.assets.map(image=>image.fileId),['copy-source-avatar','copy-source-gallery']);
  assert.ok(saved.assets.every(image=>image.url.includes('copy-source-')));
  const grants=app.mutations.filter(m=>m.path.includes('/permissions'));
  assert.ok(grants.every(m=>m.path.includes('copy-source-')));
  assert.ok(!grants.some(m=>m.path.startsWith('files/source-avatar/permissions')));
  assert.ok(!grants.some(m=>m.path.startsWith('files/source-gallery/permissions')));
  assert.ok(app.mutations.some(m=>m.path==='files/source-avatar/copy'));
  assert.ok(app.mutations.some(m=>m.path==='files/source-gallery/copy'));
});

test('revocation hides the card, removes only FICTIO grants and deletes only marked copies',async()=>{
  const app=fixture();
  await app.run('publish');
  app.mutations.length=0;
  assert.equal((await app.run('revoke')).published,false);
  assert.ok(app.events.indexOf('write')<app.events.indexOf('DELETE'));
  assert.ok(app.mutations.filter(m=>m.method==='DELETE').every(m=>m.path.includes('copy-source-')));
  assert.equal((await app.run('status')).cleanupPending,false);
});

test('failed anonymous access compensates by revoking and removing the copy',async()=>{
  const app=fixture({anonymous:false});
  await assert.rejects(app.run('publish'),/drive_anonymous_read/);
  assert.ok(app.mutations.some(m=>m.method==='DELETE'&&m.path.includes('copy-source-')));
  assert.equal(app.snapshot(),null);
});

test('rejects images outside the pinned image-set root and rejects an unmarked root',async()=>{
  const moved=fixture({outsideImage:true});
  await assert.rejects(moved.run('publish'),/drive_invalid_image/);
  const wrong=fixture({wrongRoot:true});
  await assert.rejects(wrong.run('publish'),/drive_invalid_folder/);
  assert.deepEqual(wrong.mutations,[]);
});

test('publications accept authorized images in deeply nested image-set folders',async()=>{
  const app=fixture({deepImage:true});
  await app.run('publish');
  assert.deepEqual(app.snapshot().assets.map(image=>image.id),['avatar-asset','gallery-asset']);
});

test('logical wardrobe publishes only outfit references from character data',async()=>{
  const app=fixture({wardrobe:true});
  await app.run('publish');
  const saved=app.snapshot();
  assert.deepEqual(saved.assets.map(image=>image.id),['avatar-asset','gallery-asset','unused-asset']);
  assert.equal(saved.character_data.wardrobe.outfits[0].name,'旅裝');
  assert.deepEqual(saved.character_data.wardrobe.outfits[0].assetIds,['unused-asset']);
  assert.equal(saved.character_data.wardrobe.outfits[0].coverAssetId,'unused-asset');
});

test('structured snapshots preserve visible fields and filter unreferenced images',()=>{
  const snapshot=publicSnapshot({id:'card',kind:'character',title:'角色',body:'private',fields:[],
    assets:[{id:'shown',fileId:'source-shown'},{id:'unused',fileId:'source-unused'}],
    character_data:{blocks_version:3,basicBlock:{id:'basic',enabled:true},basic:{name:'角色',avatarAssetId:'shown'},
      fieldDefinitions:{visible:{id:'visible',type:'text',label:'公開'},hidden:{id:'hidden',type:'text',label:'私人'}},
      fieldValues:{visible:'讀得到',hidden:'只有擁有者'},
      sections:[{id:'section',type:'group',title:'資料',contents:[
        {id:'field',type:'key_value',title:'欄位',keyValues:[{id:'row',fieldId:'visible'}]},
        {id:'album',type:'gallery',title:'相冊',galleryAssetIds:['unused','unowned']},
      ]}],tabs:[]}});
  assert.deepEqual(snapshot.assets.map(file=>file.id),['shown','unused']);
  assert.equal(snapshot.character_data.fieldValues.visible,'讀得到');
  assert.equal(snapshot.character_data.fieldValues.hidden,undefined);
  assert.equal(snapshot.character_data.sections[0].contents[1].galleryAssetIds[0],'unused');
});

test('update and generation checks preserve explicit publication transitions',async()=>{
  const app=fixture();
  await assert.rejects(app.run('publish',3),/card_state/);
  assert.deepEqual(app.mutations,[]);
  await app.run('publish');
  await app.run('revoke');
  await assert.rejects(app.run('update'),/card_state/);
});

test('Preview writer credentials are isolated from production',()=>{
  const env={VERCEL_ENV:'preview',FICTIO_SUPABASE_SECRET_KEY:'sb_secret_fixture',FICTIO_SUPABASE_SERVICE_ROLE_KEY:'legacy-fixture'};
  assert.deepEqual(previewWriterHeaders(env),{apikey:'sb_secret_fixture','Content-Type':'application/json'});
  for(const scope of ['production','development',undefined])assert.equal(previewWriterHeaders({...env,VERCEL_ENV:scope}),null);
  assert.equal(previewWriterHeaders({...env,FICTIO_SUPABASE_SECRET_KEY:'sb_publishable_fixture'}),null);
});

 test('側幅圖片與一般圖片共用公開清單，僅收錄本卡有效引用',()=>{
  const card={id:'card',kind:'character',title:'角色',body:'',fields:[],assets:[{id:'left',fileId:'source-left'},{id:'right',fileId:'source-right'},{id:'unused',fileId:'source-unused'}],character_data:{blocks_version:3,basic:{name:'角色'},basicBlock:{id:'basic',enabled:false},sections:[],tabs:[],sideAppearance:{leftAssetId:'left',rightAssetId:'right',fit:'contain'}}};
  const published=publicSnapshot(card);assert.deepEqual(published.assets.map(asset=>asset.id),['left','right']);assert.deepEqual(published.character_data.sideAppearance,{fit:'contain',leftAssetId:'left',rightAssetId:'right'});
  card.character_data.sideAppearance={leftAssetId:'right',rightAssetId:'not-owned',fit:'invalid'};
  const updated=publicSnapshot(card);assert.deepEqual(updated.assets.map(asset=>asset.id),['right']);assert.deepEqual(updated.character_data.sideAppearance,{fit:'cover',leftAssetId:'right'});
 });

test('公開角色卡保留版面文字與副標題及多欄位密度，不帶入未引用欄位',()=>{
 const card={id:'layout-card',kind:'character',title:'角色',body:'',fields:[],assets:[],
  character_data:{blocks_version:3,basic:{name:'角色'},basicBlock:{id:'basic',enabled:false},sections:[{id:'root',type:'group',title:'',showTitle:false,pageRoot:true,contents:[
   {id:'text',type:'plain_text',title:'',showTitle:false,plainText:'FICTIO / CHARACTER',appearance:{textAlign:'right'}},
   {id:'heading',type:'heading',title:'基本資料',subtitle:'PROFILE',appearance:{subtitlePosition:'right'}},
   {id:'fields',type:'key_value',title:'資料',keyValues:[],appearance:{fieldDensity:'compact'}},
  ]}],tabs:[],fieldDefinitions:{private:{id:'private',label:'未引用',type:'text'}},fieldValues:{private:'PRIVATE'}}};
 const snapshot=publicSnapshot(card);assert.ok(snapshot);
 const [text,heading,fields]=snapshot.character_data.sections[0].contents;
 assert.equal(text.plainText,'FICTIO / CHARACTER');assert.equal(text.appearance.textAlign,'right');
 assert.equal(heading.subtitle,'PROFILE');assert.equal(fields.appearance.fieldDensity,'compact');
 assert.equal(snapshot.character_data.fieldValues.private,undefined);
});
