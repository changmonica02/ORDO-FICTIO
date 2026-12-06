import assert from 'node:assert/strict';
import test from 'node:test';
import {renderCharacterEditor} from './character-editor.mjs';
test('角色工作區模組可在無瀏覽器全域環境載入',()=>assert.equal(typeof renderCharacterEditor,'function'));
