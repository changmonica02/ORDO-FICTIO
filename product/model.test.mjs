import test from 'node:test';
import assert from 'node:assert/strict';
import {createItem,heads,revision,validRevision} from './model.mjs';
import {Drive} from './drive.mjs';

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
    return created ? [{}] : [];
  };
  client.create=async (meta,content)=>{
    assert.deepEqual(meta.parents,['appDataFolder']);
    created=JSON.parse(await content.text());
    assert.equal(meta.appProperties.fictioRevision,created.id);
  };
  const row=await client.save(item,[]);
  assert.deepEqual(row,created);
  const snapshot=created;
  await client.save(item,[],row);
  assert.equal(created,snapshot);
});
test('外部圖片不能被 FICTIO 改名或移動',()=>{
  const client=new Drive('test');
  assert.throws(()=>client.move({id:'external'},'trash'),/外部資料夾/);
});
