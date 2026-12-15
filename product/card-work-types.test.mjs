import test from 'node:test';
import assert from 'node:assert/strict';
import {createItem,revision,validRevision,isCardWork,cloneSubtree} from './model.mjs';
import {characterDataForItem,withCharacterData} from './character-data.mjs';
test('notes and presentations are independent card-based works',()=>{
 const works=['character','note','presentation'].map(kind=>createItem(kind));
 assert.equal(new Set(works.map(w=>w.id)).size,3);
 for(const work of works){assert.ok(isCardWork(work.kind));const data=characterDataForItem(work);data.basic.name=work.kind;const saved=withCharacterData(work,data);assert.ok(validRevision(revision(saved,[])));assert.equal(characterDataForItem(saved).basic.name,work.kind);assert.equal(cloneSubtree([saved],saved.id)[0].kind,work.kind);}
});
