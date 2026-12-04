import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

test('NEXUS 地圖引擎可由 FICTIO 的 Worker 產生海陸預覽',async()=>{
  const responses=[];
  const self={postMessage:message=>responses.push(message)};
  const source=await readFile('dist/global-map-worker.js','utf8');
  vm.runInNewContext(source,{self,console,URL,structuredClone,performance,Buffer,TextEncoder,TextDecoder,btoa,atob});
  self.onmessage({data:{id:1,action:'preview',settings:{seed:42,landPercent:32,continentCores:8,gridCells:36002}}});
  assert.equal(responses.at(-1).error,undefined);
  assert.ok(responses.at(-1).drawing.land.length>0);
});
