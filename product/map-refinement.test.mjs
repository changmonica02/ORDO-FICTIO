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

import {identityGlobe,rotateGlobe} from '../src/features/worldMap/globeRotation.ts';
test('球體拖曳跟隨畫面方向，且可跨過極點持續旋轉',()=>{
 const start=identityGlobe(),right=rotateGlobe(start,.2,0),up=rotateGlobe(start,0,.2);
 assert.ok(right[6]>0);assert.ok(up[7]>0);
 const pole=rotateGlobe(start,0,Math.PI);assert.ok(pole[8]<-.99);
 let matrix=start;for(let i=0;i<600;i++)matrix=rotateGlobe(matrix,.023,.015);
 for(let i=0;i<9;i+=3)assert.ok(Math.abs(Math.hypot(...matrix.slice(i,i+3))-1)<.0001);
});

import {smoothDisplayHeights} from '../src/features/worldMap/core/scalarBands.mjs';
import {createHeightContours} from '../src/features/worldMap/globalMapGeometry.ts';
import {contourIntervals,contourMajor,stitchContours,smoothContourBands,contourArc,contourParts} from '../src/features/worldMap/mapContourGeometry.ts';
import {angleAllowed,linePlacements,MapLabelIndex,labelBounds} from '../src/features/worldMap/mapLabels.ts';
import {canonicalCurrents,nestedSelection} from '../src/features/worldMap/naturalOverlayGeometry.ts';
import {traceOceanStreams} from '../experiments/spherical-grid/ocean-streamlines.mjs';

test('顯示高度不改動來源，固定級距及閉合等高線共用同一份樣本',()=>{
 const points=[[1,1,1],[-1,-1,1],[-1,1,-1],[1,-1,-1]].map(p=>p.map(v=>v/Math.sqrt(3)));
 const triangles=[[0,1,2],[0,3,1],[0,2,3],[1,3,2]],heights=Float32Array.from([-47,-7,13,63]);
 const original=Array.from(heights),mesh={points,triangles,heights},display=smoothDisplayHeights(mesh,heights);
 assert.deepEqual(Array.from(heights),original);
 assert.ok(display.every((v,i)=>(v<0)===(heights[i]<0)));
 const bands=createHeightContours(mesh,500,1000,display);
 assert.ok(bands.some(b=>b.height<0)&&bands.some(b=>b.height>0));
 for(const band of bands){
  assert.ok(band.height%(band.height<0?1000:500)===0);
  for(const ring of band.curves){
   assert.ok(ring.length>=4);
   assert.ok(Math.abs(ring[0][1]-ring.at(-1)[1])<1e-8);
   assert.ok(Math.abs((ring[0][0]-ring.at(-1)[0])%360)<1e-8);
  }
 }
 assert.deepEqual(contourIntervals(0),{land:1000,sea:1000});
 assert.deepEqual(contourIntervals(3),{land:100,sea:500});
 assert.equal(contourMajor(-2500,500),true);
 assert.equal(contourMajor(200,100),false);
});

test('接縫線串接、曲線封閉及單一曲線標籤缺口',()=>{
 const curves=stitchContours([[[179,0],[180,1]],[[-180,1],[-179,0]],[[-179,0],[179,0]]]);
 assert.equal(curves.length,1);
 assert.ok(curves[0].slice(1).every((p,i)=>Math.abs(p[0]-curves[0][i][0])<=2));
 const original=JSON.stringify(curves);
 const refined=smoothContourBands([{lines:[],curves}],8)[0].curves;
 assert.equal(JSON.stringify(curves),original);
 assert.deepEqual(refined[0][0],refined[0].at(-1));
 const a=contourArc([[0,0],[10,0],[20,0]]),b=contourArc([[0,1],[20,1]]);
 assert.deepEqual(contourParts(a,[[8,12]]),[[[0,0],[8,0]],[[12,0],[20,0]]]);
 assert.deepEqual(contourParts(b,[]),[[[0,1],[20,1]]]);
});

test('名稱方向限制及共用碰撞索引',()=>{
 assert.equal(angleAllowed('river',Math.PI/2),false);
 assert.equal(angleAllowed('town',.01),false);
 assert.equal(angleAllowed('river',Math.PI),true);
 assert.ok(linePlacements([[179,0],[-179,0]],10,20,'river').length);
 assert.equal(linePlacements([[0,0],[0,10]],10,20,'river').length,0);
 const index=new MapLabelIndex();index.add(labelBounds(30,30,40,12));
 assert.ok(index.overlaps(labelBounds(35,31,20,12)));
 assert.equal(index.overlaps(labelBounds(200,200,20,12)),false);
});

test('完整鄰接格線洋流不越陸並消除經度副本，細節層級保留既有選擇',()=>{
 const points=Array.from({length:24},(_,i)=>{const a=(172+i)*Math.PI/180;return [Math.cos(a),Math.sin(a),0];});
 const heights=points.map((_,i)=>i>=18?1:-10),neighbors=points.map((_,i)=>[i-1,i+1].filter(j=>j>=0&&j<points.length));
 const vectors=points.map(([x,y])=>[-y*.1,x*.1,0]);
 const streams=traceOceanStreams({points,heights,neighbors},{vectors});
 assert.ok(streams.length>=3);
 assert.ok(streams.every(s=>s.cells.every(i=>heights[i]<0)&&s.speed>.09));
 assert.ok(streams.every(s=>s.line.slice(1).every((p,i)=>Math.abs(p[0]-s.line[i][0])<2)));
 assert.ok(canonicalCurrents({streams}).length<streams.length);
 const items=[[179,0],[-179,0],[30,0],[32,0],[90,0]];
 const low=nestedSelection(items,p=>p,0,8),high=nestedSelection(items,p=>p,3,8);
 assert.ok(low.every(p=>high.includes(p)));
});
