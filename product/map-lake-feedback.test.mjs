import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeEnvironment,decodeEnvironment} from '../src/features/worldMap/environmentAttachment.mjs';
test('legacy lake coupling diagnostics survive attachment decoding',async()=>{
 const coupling={version:1,passes:5,evaporationMm:.01,wetFraction:0,changedWetCells:0,converged:true};
 const {reference,blob}=await encodeEnvironment('legacy-lake',{coupling});
 const restored=await decodeEnvironment(reference,blob,'legacy-lake');
 assert.deepEqual(restored.coupling,coupling);
});
