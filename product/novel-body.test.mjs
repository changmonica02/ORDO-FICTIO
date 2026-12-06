import test from 'node:test';
import assert from 'node:assert/strict';
import {parseNovelBody} from './novel-editor.mjs';

test('小說正文安全解析段落、標題及粗體／斜體標記',()=>{
  assert.deepEqual(parseNovelBody('# 第一章\n\n普通段落與 **粗體**、*斜體*。\n保留行尾\n\n## 第二章\n內容'),[
    {type:'h1',segments:[{type:'text',text:'第一章'}]},
    {type:'paragraph',segments:[{type:'text',text:'普通段落與 '},{type:'strong',text:'粗體'},{type:'text',text:'、'},{type:'em',text:'斜體'},{type:'text',text:'。\n保留行尾'}]},
    {type:'h2',segments:[{type:'text',text:'第二章'}]},
    {type:'paragraph',segments:[{type:'text',text:'內容'}]},
  ]);
  assert.deepEqual(parseNovelBody('<img src=x onerror=alert(1)>'),[
    {type:'paragraph',segments:[{type:'text',text:'<img src=x onerror=alert(1)>'}]},
  ]);
});
