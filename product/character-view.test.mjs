import test from "node:test";import assert from "node:assert/strict";import {characterDataForItem} from "./character-data.mjs";import {renderCharacterCard} from "./character-view.mjs";
test("renders migrated character fields as text without interpreting markup",()=>{
 const data=characterDataForItem({id:"x",kind:"character",title:"<img>",body:"<script>x</script>",fields:[{id:"f",label:"A",value:"<b>"}]});
 const view=renderCharacterCard({id:"x",kind:"character",title:"<img>",body:"<script>x</script>"},data);
 assert.equal(view.querySelector("h2").textContent,"<img>");assert.equal(view.querySelector("script"),null);assert.equal(view.querySelectorAll("dd")[0].textContent,"<b>");
});
