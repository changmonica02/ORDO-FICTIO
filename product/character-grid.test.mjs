import test from 'node:test';
import assert from 'node:assert/strict';
import {placeCharacterComponents} from './character-grid.mjs';

test('版面保留固定位置並讓不同高度的元件獨立緊密排列', () => {
  const placed=placeCharacterComponents([
    {id:'short',span:4,height:16}, {id:'tall',span:4,height:40},
    {id:'following',span:4,height:16},
    {id:'fixed',span:4,height:40,position:{fixed:true,x:8,y:0}},
    {id:'collision',span:4,height:8,position:{x:8,y:3}},
  ],12);
  assert.deepEqual(placed.get('fixed'),{x:8,y:0,w:4,h:5});
  assert.deepEqual(placed.get('collision'),{x:8,y:5,w:4,h:1});
  assert.deepEqual(placed.get('following'),{x:0,y:2,w:4,h:2});
});
