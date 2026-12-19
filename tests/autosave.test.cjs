const assert = require('node:assert/strict');
const test = require('node:test');

const projectModule = import('../project.js');

const MAIN_KEY = 'sfs-texture-editor/project-v1';
const BACKUP_KEY = MAIN_KEY + '-backup';
const catalog = {
  default: { color: 'white', shape: 'flat', shadow: 'none', intensity: 1 },
  colors: [{ id: 'white' }], shapes: [{ id: 'flat' }], shadows: [],
};

// 用内存 Map 顶替 localStorage（Node 里没有 IndexedDB，正好测回退分支）
function stubStorage(t, initial = {}) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map(Object.entries(initial));
  const state = { values, rejectWrites: false };
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: key => values.get(key) ?? null,
      setItem(key, value) {
        if (state.rejectWrites) throw new Error('QuotaExceededError');
        values.set(key, value);
      },
      removeItem(key) { values.delete(key); },
    },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  return state;
}

test('autosave failures stay visible until a later write succeeds', async t => {
  const state = stubStorage(t);
  const { makeHistory, MAX_AUTOSAVE_BYTES } = await projectModule;
  const notifications = [];
  const history = await makeHistory(catalog, (message, options) => {
    notifications.push({ message, ...options });
  });
  const savedAtStartup = state.values.get(MAIN_KEY);
  const originalProjectId = JSON.parse(savedAtStartup).projectId;
  assert.ok(originalProjectId, 'a fresh project should be saved with its stable identity');
  const restored = await makeHistory(catalog, () => {});
  assert.equal(restored.project.projectId, originalProjectId, 'reloading must preserve the fresh project identity');

  let before = history.snapshot;
  history.project.name = 'x'.repeat(MAX_AUTOSAVE_BYTES / 2 + 1);
  history.commit(before);
  await history.flush();
  assert.equal(notifications.length, 1);
  assert.equal(notifications[0].autosave, 'failed');
  assert.match(notifications[0].message, /自动保存上限/);
  assert.equal(state.values.size, 1, 'an oversized project must not replace the last saved copy');
  assert.equal(state.values.get(MAIN_KEY), savedAtStartup);

  before = history.snapshot;
  history.project.name += 'y';
  history.commit(before);
  await history.flush();
  assert.equal(notifications.length, 1, 'repeated edits should not emit identical warning spam');

  before = history.snapshot;
  history.project.name = 'small again';
  state.rejectWrites = true;
  history.commit(before);
  await history.flush();
  assert.equal(notifications.length, 2);
  assert.equal(notifications[1].autosave, 'failed');
  assert.match(notifications[1].message, /无法自动保存/);
  assert.equal(state.values.get(MAIN_KEY), savedAtStartup);

  before = history.snapshot;
  history.project.name = 'small and saved';
  state.rejectWrites = false;
  history.commit(before);
  await history.flush();
  // 上一份好的存档留作备份，主存档更新
  assert.equal(state.values.get(BACKUP_KEY), savedAtStartup);
  assert.equal(JSON.parse(state.values.get(MAIN_KEY)).name, 'small and saved');
  assert.deepEqual(notifications[2], { message: '', autosave: 'recovered' });

  const legacyV2 = JSON.parse(savedAtStartup);
  delete legacyV2.projectId;
  state.values.set(MAIN_KEY, JSON.stringify(legacyV2));
  const migrated = await makeHistory(catalog, () => {});
  const migratedId = JSON.parse(state.values.get(MAIN_KEY)).projectId;
  assert.ok(migratedId, 'older saved projects should receive a stable identity during migration');
  assert.equal(migrated.project.projectId, migratedId);
  assert.equal((await makeHistory(catalog, () => {})).project.projectId, migratedId);
});

test('a broken main autosave falls back to the backup copy', async t => {
  const { makeHistory } = await projectModule;
  const seed = await (async () => {
    const state = stubStorage(t);
    const history = await makeHistory(catalog, () => {});
    let before = history.snapshot;
    history.project.name = '上一份好的';
    history.commit(before);
    before = history.snapshot;
    history.project.name = '最新一份';
    history.commit(before);
    await history.flush();
    return { main: state.values.get(MAIN_KEY), backup: state.values.get(BACKUP_KEY) };
  })();
  assert.equal(JSON.parse(seed.backup).name, '上一份好的');

  // 主存档写坏，备份还在
  const state = stubStorage(t, { [MAIN_KEY]: '{坏掉的 JSON', [BACKUP_KEY]: seed.backup });
  const notifications = [];
  const recovered = await makeHistory(catalog, (message, options) => notifications.push({ message, ...options }));
  assert.equal(recovered.project.name, '上一份好的');
  assert.ok(notifications.some(item => /从备份恢复/.test(item.message)));
  // 恢复后主存档被重写为可用内容
  assert.equal(JSON.parse(state.values.get(MAIN_KEY)).name, '上一份好的');
});
