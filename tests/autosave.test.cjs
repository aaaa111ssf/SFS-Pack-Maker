const assert = require('node:assert/strict');
const test = require('node:test');

const projectModule = import('../project.js');

test('autosave failures stay visible until a later write succeeds', async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map();
  let rejectWrites = false;
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => values.get(key) ?? null,
      setItem(key, value) {
        if (rejectWrites) throw new Error('QuotaExceededError');
        values.set(key, value);
      },
    },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });

  const { makeHistory, MAX_AUTOSAVE_BYTES } = await projectModule;
  const notifications = [];
  const catalog = {
    default: { color: 'white', shape: 'flat', shadow: 'none', intensity: 1 },
    colors: [{ id: 'white' }], shapes: [{ id: 'flat' }], shadows: [],
  };
  const history = makeHistory(catalog, (message, options) => {
    notifications.push({ message, ...options });
  });
  const savedAtStartup = [...values.values()][0];
  const originalProjectId = JSON.parse(savedAtStartup).projectId;
  assert.ok(originalProjectId, 'a fresh project should be saved with its stable identity');
  const restored = makeHistory(catalog, () => {});
  assert.equal(restored.project.projectId, originalProjectId, 'reloading must preserve the fresh project identity');

  let before = history.snapshot;
  history.project.name = 'x'.repeat(MAX_AUTOSAVE_BYTES / 2 + 1);
  history.commit(before);
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].autosave, 'failed');
  assert.match(notifications[0].message, /自动保存上限/);
  assert.equal(values.size, 1, 'an oversized project must not replace the last saved copy');
  assert.equal(values.values().next().value, savedAtStartup);

  before = history.snapshot;
  history.project.name += 'y';
  history.commit(before);
  assert.equal(notifications.length, 1, 'repeated edits should not emit identical warning spam');

  before = history.snapshot;
  history.project.name = 'small again';
  rejectWrites = true;
  history.commit(before);
  assert.equal(notifications.length, 2);
  assert.equal(notifications[1].autosave, 'failed');
  assert.match(notifications[1].message, /无法自动保存/);
  assert.equal(values.values().next().value, savedAtStartup);

  before = history.snapshot;
  history.project.name = 'small and saved';
  rejectWrites = false;
  history.commit(before);
  assert.equal(values.size, 1);
  assert.deepEqual(notifications[2], { message: '', autosave: 'recovered' });

  const legacyV2 = JSON.parse(savedAtStartup);
  delete legacyV2.projectId;
  values.set('sfs-texture-editor/project-v1', JSON.stringify(legacyV2));
  const migrated = makeHistory(catalog, () => {});
  const migratedId = JSON.parse(values.get('sfs-texture-editor/project-v1')).projectId;
  assert.ok(migratedId, 'older saved projects should receive a stable identity during migration');
  assert.equal(migrated.project.projectId, migratedId);
  assert.equal(makeHistory(catalog, () => {}).project.projectId, migratedId);
});
