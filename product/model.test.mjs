import test from 'node:test';
import assert from 'node:assert/strict';
import {createItem,heads,revision,validRevision,cloneSubtree} from './model.mjs';
import {Drive} from './drive.mjs';

test('複製作品會建立新識別並重對內部子項與引用',()=>{
  const root={...createItem('novel'),title:'作品'};
  const chapter={...createItem('chapter',root.id),title:'章節'};
  const external=createItem('character');
  root.novel_settings={chapterOrder:[external.id,chapter.id]};
  chapter.migrationSourceId=root.id;
  root.links=[chapter.id,external.id];
  chapter.links=[root.id];
  const copies=cloneSubtree([external,chapter,root],root.id);
  const copyRoot=copies[0], copyChapter=copies[1];
  assert.notEqual(copyRoot.id,root.id);
  assert.notEqual(copyChapter.id,chapter.id);
  assert.equal(copyRoot.title,'作品 副本');
  assert.equal(copyChapter.parent,copyRoot.id);
  assert.deepEqual(copyRoot.novel_settings.chapterOrder,[copyChapter.id]);
  assert.equal(copyChapter.migrationSourceId,copyRoot.id);
  assert.deepEqual(copyRoot.links,[copyChapter.id,external.id]);
  assert.deepEqual(copyChapter.links,[copyRoot.id]);
  assert.equal(copyRoot.deleted,false);
  assert.equal(copyChapter.deleted,false);
});
test('兩台裝置從同一版修改，明確合併後才清除衝突',()=>{
  const item=createItem('character');
  const root=revision(item,[]);
  const a=revision({...item,title:'裝置甲'},[root.id]);
  const b=revision({...item,title:'裝置乙'},[root.id]);
  assert.deepEqual(new Set(heads([root,a,b,a]).map(row=>row.id)),new Set([a.id,b.id]));
  const resolved=revision(a.item,[a.id,b.id]);
  assert.deepEqual(heads([root,a,b,resolved]),[resolved]);
});
test('刪除後仍可還原，並保留素材與角色識別',()=>{
  const item={...createItem('character'),assets:[{id:'pic',name:'圖片'}]};
  const base=revision(item,[]);
  const deleted=revision({...item,deleted:true},[base.id]);
  const restored=revision(item,[deleted.id]);
  assert.deepEqual(heads([base,deleted,restored]).map(row=>row.item),[item]);
  assert.equal(validRevision(restored),true);
  assert.equal(validRevision({...restored,schema:2}),false);
});
test('私人版本寫入 appDataFolder，重試時沿用識別',async()=>{
  const client=new Drive('test');
  const item=createItem('novel');
  let created;
  client.list=async (q,space)=>{
    assert.equal(space,'appDataFolder');
    assert.match(q,/fictioRevision/);
    return created ? [{id:'created-file'}] : [];
  };
  client.create=async (meta,content)=>{
    assert.deepEqual(meta.parents,['appDataFolder']);
    created=JSON.parse(await content.text());
    assert.equal(meta.appProperties.fictioRevision,created.id);
    return {id:'created-file'};
  };
  const row=await client.save(item,[]);
  assert.deepEqual(row,{...created,storageFileId:'created-file'});
  const snapshot=created;
  await client.save(item,[],row);
  assert.equal(created,snapshot);
  assert.equal((await client.save(item,[],row)).storageFileId,'created-file');
});
test('外部圖片不能被 FICTIO 改名或移動',()=>{
  const client=new Drive('test');
  assert.throws(()=>client.move({id:'external'},'trash'),/外部資料夾/);
});


test('Drive 回應遺失時可查回同一個保留的檔案識別碼',async()=>{
  const client=new Drive('test');
  const item=createItem('world');
  const pending=revision(item,[]);
  client.list=async()=>[];
  client.create=async meta=>{
    assert.equal(meta.id,'reserved-file');
    throw Object.assign(new Error('Conflict'),{status:409});
  };
  client.request=async path=>{
    assert.equal(path,'files/reserved-file');
    return {id:'reserved-file',appProperties:{fictioRevision:pending.id,fictioItem:item.id}};
  };
  const saved=await client.save(item,[],pending,'reserved-file');
  assert.deepEqual(saved,{...pending,storageFileId:'reserved-file'});
});

test('只移動有作品標記且位於已知素材根目錄的資料夾',async()=>{
  const client=new Drive('test');
  const item=createItem('character');
  const space={assets:{id:'root'},characterAssets:{id:'characters'},worldAssets:{id:'worlds'},legacyAssets:{id:'legacy'},trash:{id:'trash'}};
  let parents=['characters'];
  client.list=async query=>{
    assert.match(query,new RegExp('work-'+item.id));
    return [{id:'project-folder',parents}];
  };
  let moves=0;
  client.request=async (path,{params})=>{
    assert.equal(path,'files/project-folder');
    assert.deepEqual([params.removeParents,params.addParents],['characters','trash']);
    parents=['trash'];
    moves++;
  };
  await client.relocateProjectFolder(item,space,true);
  await client.relocateProjectFolder(item,space,true);
  assert.equal(moves,1);
  parents=['external'];
  await assert.rejects(client.relocateProjectFolder(item,space,true),/位置已變更/);
});

test('複製世界觀後，同一張地圖的各顯示窗指向新的世界地圖',()=>{
 const world=createItem('world');
 const map=createItem('map',world.id);
 world.world_data={sections:[{contents:[{type:'map',mapId:map.id}]}],
  tabs:[{sections:[{contents:[{type:'map',mapId:map.id},{type:'map',mapId:'unrelated'}]}]}]};
 const [copy,mapCopy]=cloneSubtree([world,map],world.id);
 assert.equal(copy.world_data.sections[0].contents[0].mapId,mapCopy.id);
 assert.equal(copy.world_data.tabs[0].sections[0].contents[0].mapId,mapCopy.id);
 assert.equal(copy.world_data.tabs[0].sections[0].contents[1].mapId,null);
 assert.equal(world.world_data.sections[0].contents[0].mapId,map.id);
});

test('永久刪除標記阻止舊裝置版本復活',()=>{
 const item=createItem('world');
 const original=revision(item,[]);
 const marker=revision({...item,deleted:true,purged:true,purgePending:true},[original.id]);
 const late=revision({...item,title:'另一台裝置的草稿'},[original.id]);
 assert.deepEqual(heads([late,original,marker]),[marker]);
 const complete=revision({...marker.item,purgePending:false},[marker.id]);
 assert.deepEqual(heads([late,marker,complete]),[complete]);
});
