// Serialize writes so each save uses the revision returned by the previous save.
export function createResourceDraftAutosave(draft, {write, change, failure, delay = 700}) {
  let revision = draft.revision;
  let manifest = draft.manifest;
  let pending = false;
  let active = null;
  let timer;

  function update(next) {
    manifest = next;
    pending = true;
    change('dirty', {revision, manifest});
    clearTimeout(timer);
    timer = setTimeout(() => void flush().catch(failure), delay);
  }

  async function flush() {
    clearTimeout(timer);
    if (active) return active;
    if (!pending) return;
    active = (async () => {
      while (pending) {
        pending = false;
        const snapshot = manifest;
        change('saving', {revision, manifest});
        try {
          const saved = await write(revision, snapshot);
          revision = saved.revision;
          change(pending ? 'dirty' : 'saved', {revision, manifest});
        } catch (error) {
          pending = true;
          change('failed', {revision, manifest});
          throw error;
        }
      }
    })();
    try {
      await active;
    } finally {
      active = null;
    }
  }

  return {update, flush, hasChanges: () => pending || active !== null};
}
