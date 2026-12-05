import test from "node:test";
import assert from "node:assert/strict";
import {safeCharacterLink} from "./character-view.mjs";
globalThis.location={href:"https://fictio.example/"};
test("character links allow only web protocols",()=>{
 assert.equal(safeCharacterLink("https://example.com/a"),"https://example.com/a");
 assert.equal(safeCharacterLink("javascript:alert(1)"),null);
 assert.equal(safeCharacterLink("data:text/html,unsafe"),null);
 assert.equal(safeCharacterLink("not a url"),null);
});
