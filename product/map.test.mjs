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

test('高度筆畫保留先前地形，河道改點同步支流且刪除只移除當前河流',async()=>{
  const {build}=await import('esbuild');
  const {outputFiles}=await build({
    stdin:{contents:`
      export {applyHeightSession} from './src/features/worldMap/heightSession.ts';
      export {patchSessionRiver,deleteSessionRiver,addSessionRiver} from './src/features/worldMap/riverSession.ts';
    `, resolveDir:process.cwd()},write:false,bundle:true,format:'esm',platform:'node',
  });
  const {applyHeightSession,patchSessionRiver,deleteSessionRiver,addSessionRiver}=await import('data:text/javascript;base64,'+
    Buffer.from(outputFiles[0].text).toString('base64'));
  const source={project:{climateVersion:2,terrain:{heights:[5,-10,2],oceanSeed:1,revision:0}},
    drawing:{scalarMesh:{heights:[5,-10,2],points:[[1,0,0],[-1,0,0],[0,1,0]],neighbors:[[1,2],[0,2],[0,1]],oceanMask:[0,1,0]}}};
  const edited=applyHeightSession(source,{brush:{longitude:0,latitude:0,radius:3,strength:20,tool:'raise',mode:'preserve',target:'land'}});
  assert.deepEqual(source.project.terrain.heights,[5,-10,2]);
  assert.deepEqual(edited.project.terrain.heights,[25,-10,2]);
  assert.equal(edited.project.environmentTerrain,source.project.terrain);
  assert.equal(edited.project.terrain.revision,1);

  const parent={id:'parent',name:'主河',notes:'',geometry:[[0,0],[1,0],[2,0]],parentId:null,sourceLakeId:null,mouthLakeId:null};
  const sourceRivers={version:1,rivers:[parent],lakes:[],overlays:[]};
  const rivers=addSessionRiver(sourceRivers,'tributary',[[0,2],[1,0.1]],'parent');
  const moved=patchSessionRiver(rivers,{id:'parent',geometry:[[0,0],[1,-1],[2,0]]});
  assert.deepEqual(rivers.rivers[1].geometry.at(-1),[1,0]);
  assert.deepEqual(moved.rivers[1].geometry.at(-1),[1,-1]);
  const removed=deleteSessionRiver({...moved,lakes:[{inletIds:['parent','tributary'],outletId:'parent'}]},'parent');
  assert.equal(removed.rivers[0].parentId,null);
  assert.deepEqual(removed.lakes,[{inletIds:['tributary'],outletId:null}]);
});

test('載入既有地圖時先接收岸線預覽，直到完整資料回傳才完成', async () => {
  const previousWorker = globalThis.Worker;
  const preview = {land: []};
  const complete = {land: [], climate: {}};
  const seen = [];
  globalThis.Worker = class {
    postMessage({id, action, project, previewFirst, ...payload}) {
      assert.equal(action, 'load');
      assert.equal(project.format, 'nexus-global-map');
      assert.equal(previewFirst, true);
      assert.equal(payload.onPreview, undefined);
      queueMicrotask(() => {
        this.onmessage({data: {id, previewDrawing: preview}});
        this.onmessage({data: {id, progress: {fraction: 0.9}}});
        this.onmessage({data: {id, drawing: complete}});
      });
    }
  };
  try {
    const {requestMap} = await import('./map.mjs?progressive-load');
    const result = await requestMap('load', {format: 'nexus-global-map'},
      progress => seen.push(progress.fraction), {onPreview: drawing => seen.push(drawing)});
    assert.deepEqual(seen, [preview, 0.9]);
    assert.equal(result.drawing, complete);
  } finally {
    if (previousWorker) globalThis.Worker = previousWorker;
    else delete globalThis.Worker;
  }
});
