import test from 'node:test';
import assert from 'node:assert/strict';
import {projectClimate} from '../experiments/spherical-grid/climate-display.mjs';
import {joinMapSegments} from '../src/features/worldMap/core/mapLinework.mjs';
import {buildRiverStrokes} from '../src/features/worldMap/core/riverDrawing.mjs';

test('洋流沿真正有向海域格線追蹤，不穿越陸地且換日線連續',()=>{
 const points=Array.from({length:12},(_,i)=>{const a=(175+i)*Math.PI/180;return [Math.cos(a),Math.sin(a),0];});
 const heights=points.map((_,i)=>i===9?1:-10),vectors=points.map(()=>[.1,0,0]);
 const model={ocean:{edges:points.slice(1).map((_,i)=>({i,j:i+1,flux:1})),vectors,diagnostics:{}},months:[{sst:heights,sstAnomaly:heights,temperature:heights,precipitation:heights}],koppen:[]};
 const climate=projectClimate({points,heights},model,[]);
 assert.equal(climate.streams.length,3);
 assert.ok(climate.streams.every(s=>s.cells.every(i=>heights[i]<0)));
 assert.ok(climate.streams.every(s=>s.line.slice(1).every((p,i)=>Math.abs(p[0]-s.line[i][0])<2)));
 assert.ok(climate.streams.every(s=>s.speed>.09));
});
test('板塊線段在換日線串接，交會節點不改變原始邊界',()=>{
 const lines=joinMapSegments([[[178,0],[180,0]],[[-180,0],[-178,0]],[[-178,0],[-177,1]],[[-178,0],[-177,-1]]]);
 assert.equal(lines.reduce((n,l)=>n+l.length-1,0),4);
 assert.ok(lines.some(l=>l.length===3));
 assert.ok(lines.every(l=>l.slice(1).every((p,i)=>Math.abs(p[0]-l[i][0])<=2)));
});
test('尚未手動計算的新河道保留可見線段，不偽造乾涸狀態',()=>{
 const strokes=buildRiverStrokes({pending:true,lines:[[[1,2],[3,4]]],monthly:[]},0);
 assert.ok(strokes.length&&strokes.every(s=>s.pending&&!s.dry));
});
