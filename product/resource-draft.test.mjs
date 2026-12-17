import test from 'node:test';
import assert from 'node:assert/strict';
import {createResourceDraftAutosave} from './resource-draft.mjs';

test('resource draft autosave serializes edits and adopts the acknowledged revision', async () => {
  const writes = [];
  const statuses = [];
  let finish;
  const autosave = createResourceDraftAutosave({revision: 2, manifest: {}}, {
    write(revision, manifest) {
      writes.push([revision, manifest.title]);
      if (revision === 2) return new Promise(resolve => {finish = resolve;});
      return {revision: revision + 1};
    },
    change: status => statuses.push(status),
    failure: assert.fail,
  });
  autosave.update({title: 'First layout'});
  const saving = autosave.flush();
  autosave.update({title: 'Latest layout'});
  finish({revision: 3});
  await saving;
  assert.deepEqual(writes, [[2, 'First layout'], [3, 'Latest layout']]);
  assert.equal(statuses.at(-1), 'saved');
  assert.equal(autosave.hasChanges(), false);
  await autosave.flush();
});

test('an unacknowledged write retains the edits and never advances the expected revision', async () => {
  const writes = [];
  const autosave = createResourceDraftAutosave({revision: 4, manifest: {}}, {
    write(revision, manifest) {
      writes.push([revision, manifest.title]);
      if (writes.length === 1) throw new Error('Draft conflict');
      return {revision: revision + 1};
    },
    change() {},
    failure: assert.fail,
  });
  autosave.update({title: 'Retention'});
  await assert.rejects(autosave.flush(), /Draft conflict/);
  assert.equal(autosave.hasChanges(), true);
  await autosave.flush();
  assert.deepEqual(writes, [[4, 'Retention'], [4, 'Retention']]);
});
