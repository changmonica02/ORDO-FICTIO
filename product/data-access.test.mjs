import test from "node:test";import assert from "node:assert/strict";import {createCreativeDataAccess} from "./data-access.mjs";
test("routes structured reads and writes through configured storage",async()=>{
 const calls=[],storage={records:async()=>[{id:"r1"}],reserveRevisionFile:async()=>"f1",save:async(...args)=>{calls.push(["save",...args]);return{id:"r2"}},deleteRevision:async row=>calls.push(["delete",row.id])};
 const data=createCreativeDataAccess(storage);assert.deepEqual(await data.listRevisions(),[{id:"r1"}]);assert.equal(await data.reserveRevision(),"f1");assert.equal((await data.saveRevision({id:"i1"},[],{id:"r2"})).id,"r2");await data.deleteRevision({id:"r2"});
 assert.deepEqual(calls,[["save",{id:"i1"},[],{id:"r2"}],["delete","r2"]]);
});
test("preserves storage method receiver",async()=>assert.equal(await createCreativeDataAccess({value:42,records(){return this.value}}).listRevisions(),42));
test("reports missing capabilities at the call boundary",()=>assert.throws(()=>createCreativeDataAccess({}).listRevisions(),/不支援/));
