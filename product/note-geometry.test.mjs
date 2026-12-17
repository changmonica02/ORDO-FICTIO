import test from 'node:test';
import assert from 'node:assert/strict';
import {geometryBounds,geometryTransform,geometryResize,geometrySnap,geometrySnapDefaults,geometryOutline,geometryMoveNode,geometryAlign} from './note-geometry.mjs';
import {defaultGeometry,validateNoteShape} from './note-diagrams.mjs';
import {withCharacterData,characterDataForItem} from './character-data.mjs';
import {buildNoteExample} from './note-example.mjs';
import {createItem} from './model.mjs';
const line=(a,b,extra={})=>({type:'line',points:[a,b],...extra});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,a+' != '+b);
const nearPoint=(a,b)=>a.forEach((v,i)=>near(v,b[i]));
const only=(...keys)=>Object.fromEntries(Object.keys(geometrySnapDefaults).map(k=>[k,keys.includes(k)]));
test('corner resize scales points, distances and control nodes from the opposite anchor',()=>{
 const shapes=[line([10,10],[20,20]),{type:'curve',points:[[30,10],[40,0],[50,10]]}];
 const b=geometryBounds(shapes),t=geometryResize(b,'se',[b.x+b.w*2,b.y+b.h*2]);
 const result=shapes.map(s=>geometryTransform(s,t));
 near(t.sx,2);near(t.sy,2);nearPoint(result[1].points[1],[70,-5]);near(result[0].width,2.8);
 assert.deepEqual(shapes[0].points,[[10,10],[20,20]]);
});
test('edge resize transforms only its axis and can preserve styles',()=>{
 const s={type:'arrow',points:[[10,20],[30,40]],width:2,arrowSize:4};
 const b={x:10,y:20,w:20,h:20},t=geometryResize(b,'w',[-10,30]);
 assert.deepEqual(geometryTransform(s,{...t,scaleStyle:false}).points,[[-10,20],[30,40]]);
 assert.equal(geometryTransform(s,{...t,scaleStyle:false}).width,2);
 assert.equal(geometryTransform(s,t).arrowSize,4*Math.sqrt(2));
});
test('actual quadratic range excludes the unused control point',()=>{
 const s={type:'curve',points:[[0,0],[50,100],[100,0]]};
 assert.deepEqual(geometryBounds([s]),{x:0,y:0,w:100,h:50});
});
test('rotation preserves rect type and transformed outline, including subsequent node change',()=>{
 const s={type:'rect',points:[[0,0],[10,20]],fill:'#123456'};
 const rotated=geometryTransform(s,{angle:90});assert.equal(rotated.type,'rect');
 nearPoint(rotated.points[1],[-20,10]);const box=geometryBounds([rotated]);near(box.x,-20);near(box.w,20);near(box.h,10);
 const moved=geometryMoveNode(rotated,1,[-40,20]);nearPoint(moved.points[1],[-40,20]);assert.equal(moved.fill,s.fill);assert.ok(moved.outline.length);
});
test('screen pixel snap tolerance is unchanged by zoom',()=>{
 const s=line([20,20],[40,20]),settings=only('vertex');
 assert.equal(geometrySnap([25,20],[s],{settings,scale:1}).kind,'vertex');
 assert.equal(geometrySnap([25,20],[s],{settings,scale:2}).kind,null);
 assert.equal(geometrySnap([22.5,20],[s],{settings,scale:2}).kind,'vertex');
});
test('each snap source works and hidden shapes do not participate',()=>{
 const a=line([0,10],[20,10]),b=line([10,0],[10,20]);
 for(const [kind,p,expected] of [['vertex',[1,10],[0,10]],['midpoint',[11,10],[10,10]],['intersection',[12,12],[10,10]],['edge',[10,12],[10,10]],['path',[5,12],[5,10]],['grid',[4.5,5.1],[5,5]],['angle',[9,1],[Math.hypot(9,1),0]]]){
  const result=geometrySnap(p,[a,b],{settings:only(kind),scale:1,origin:[0,0]});assert.equal(result.kind,kind);nearPoint(result.point,expected);
 }
 assert.equal(geometrySnap([0,10],[{...a,hidden:true}],{settings:only('vertex')}).kind,null);
 assert.equal(geometrySnap([1,2],[a],{settings:only()}).kind,null);
});
test('group alignment and distribution preserve individual shape sizes',()=>{
 const shapes=[line([0,0],[10,10]),line([40,9],[50,19]),line([60,20],[70,30])];
 const aligned=geometryAlign(shapes,'top');assert.deepEqual(aligned.map(s=>geometryBounds([s]).y),[0,0,0]);
 const spaced=geometryAlign(shapes,'distributeX');assert.deepEqual(spaced.map(s=>geometryBounds([s]).x),[0,30,60]);
});
test('legacy shapes and added geometry metadata round-trip through note storage',()=>{
 const item=createItem('note'),data=buildNoteExample(item.id),component=data.sections[0].contents.find(c=>c.type==='note_geometry');
 const original=defaultGeometry().shapes;original.forEach(validateNoteShape);
 component.geometry={shapes:[...original,geometryTransform({type:'ellipse',points:[[10,10],[20,40]],group:'g',locked:true,fill:'#123456'},{angle:30})],ratioLock:true,scaleStyle:false};
 const saved=characterDataForItem(withCharacterData(item,data));
 assert.deepEqual(saved.sections[0].contents.find(c=>c.id===component.id).geometry,component.geometry);
 assert.throws(()=>validateNoteShape({...original[0],outline:[[NaN,0]]}));
});
