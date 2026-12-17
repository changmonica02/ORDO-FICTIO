import test from 'node:test';
import assert from 'node:assert/strict';
import {purgeLevels} from './purge.mjs';
import {retryAt} from './workspace-store.mjs';

test('永久刪除先完成最深層的子項目，保留目前的刪除標記及其他作品',()=>{
  const record=(id,item,parent=null)=>({id,item:{id:item,parent}});
  const rows=[
    record('a','root'),record('b','child','root'),record('c','grandchild','child'),
    record('d','child','root'),record('current','root'),record('private','unrelated'),
  ];
  assert.deepEqual(purgeLevels(rows,'root','current').map(level=>level.map(row=>row.id)),[['c'],['b','d'],['a']]);
});

test('重試退避具上限',()=>{
  assert.equal(retryAt(1,0),2000);
  assert.equal(retryAt(2,0),4000);
  assert.equal(retryAt(99,0),60000);
});
