import test from "node:test";
import assert from "node:assert/strict";
import {characterDataForItem,createBlankCharacterData,withCharacterData} from "./character-data.mjs";
test("lazily adapts old character fields into the NEXUS block format",()=>{
 const old={id:"c1",kind:"character",title:"Rin",body:"Story",fields:[{id:"f1",label:"Height",value:"170"}]};
 const data=characterDataForItem(old);
 assert.equal(data.blocks_version,1);assert.equal(data.basic.name,"Rin");assert.deepEqual(data.basic.customFields,[]);assert.equal(data.sections[0].contents[0].keyValues[0].value,"170");
 assert.equal(data.sections[0].contents[1].richText,"Story");assert.equal(old.character_data,undefined);
});
test("new character profiles use stable IDs and retain unknown profile fields",()=>{
 const item={id:"c2",kind:"character",title:"A"},blank=createBlankCharacterData(item);
 const extended={...blank,world_id:"world-1",tabs:[{id:"tab-1",title:"Extra",sections:[]}]};
 const saved=withCharacterData(item,extended);
 assert.equal(saved.character_data.world_id,"world-1");assert.equal(saved.character_data.tabs[0].id,"tab-1");assert.equal(item.character_data,undefined);
});
test("rejects profiles attached to non-character items",()=>{
 assert.throws(()=>characterDataForItem({id:"n1",kind:"novel"}),/不是角色卡/);
});
