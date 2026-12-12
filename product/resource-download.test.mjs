import test from 'node:test';
import assert from 'node:assert/strict';
import {reserveResourceDownload} from './resource-download.mjs';

test('下載回應或 Drive 寫入遺失後，同一資源重用請求及私人模板識別',()=>{
 const records=new Map();
 const storage={getItem:key=>records.get(key),setItem:(key,value)=>records.set(key,value)};
 const createId=()=>crypto.randomUUID();
 const first=reserveResourceDownload(storage,'drive-first:resource',createId);
 assert.deepEqual(reserveResourceDownload(storage,'drive-first:resource',()=>assert.fail('重試不應產生新識別')),first);
 const other=reserveResourceDownload(storage,'drive-other:resource',createId);
 assert.notEqual(other.requestId,first.requestId);
 assert.notEqual(other.itemId,first.itemId);
});
