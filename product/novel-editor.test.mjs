import assert from 'node:assert/strict';
import test from 'node:test';
import {chapterNeighbors,normalizeNovelSettings,novelReaderStyle,orderedNovelChapters,wordCount,isSupportedNovelCover,novelCoverAsset,NOVEL_COVER_MAX_BYTES} from './novel-editor.mjs';
test('normalizes persistent novel reading preferences to the supported range',()=>{
 const settings=normalizeNovelSettings({theme:'dark',fontSize:40,lineHeight:1,fontFamily:'sans',chapterOrder:['a','a',3]});
 assert.equal(settings.fontSize,26);assert.equal(settings.lineHeight,1.6);assert.deepEqual(settings.chapterOrder,['a']);
 assert.equal(novelReaderStyle(settings).backgroundColor,'#242424');
 assert.match(novelReaderStyle({fontFamily:'kai'}).fontFamily,/KaiTi/);
});
test('uses stable chapter ordering and returns adjacent chapters',()=>{
 const novel={id:'n',novel_settings:{chapterOrder:['b','a']}};
 const chapters=[{id:'a',parent:'n',title:'A'},{id:'b',parent:'n',title:'B'},{id:'c',parent:'n',title:'C'}];
 const ordered=orderedNovelChapters(novel,chapters);
 assert.deepEqual(ordered.map(item=>item.id),['b','a','c']);
 assert.deepEqual(chapterNeighbors(ordered,'a'),{previous:ordered[0],next:ordered[2]});
});
test('counts CJK and Latin text while ignoring spaces and punctuation',()=>{
 assert.equal(wordCount('月城凜 walks slowly。'),5);
});

test('validates novel cover type and size and resolves the stored project asset',()=>{
 assert.equal(isSupportedNovelCover({type:'image/png',size:1024}),true);
 assert.equal(isSupportedNovelCover({type:'image/gif',size:1024}),false);
 assert.equal(isSupportedNovelCover({type:'image/jpeg',size:NOVEL_COVER_MAX_BYTES+1}),false);
 const novel={assets:[{id:'cover-1',mimeType:'image/webp'},{id:'wrong-type',mimeType:'image/gif'}]};
 assert.equal(novelCoverAsset(novel,{coverAssetId:'cover-1'})?.id,'cover-1');
 assert.equal(novelCoverAsset(novel,{coverAssetId:'wrong-type'}),null);
});
