const assert = require('node:assert/strict');
const test = require('node:test');

const projectModule = import('../project.js');
const catalog = {
  default: { color: 'white', shape: 'flat', shadow: 'none', intensity: 1 },
  colors: [{ id: 'white' }], shapes: [{ id: 'flat' }], shadows: [],
};

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < .00011, `${actual} should equal ${expected}`);
}

function samePose(actual, expected, dx = 0, dy = 0) {
  close(actual.x, expected.x + dx);
  close(actual.y, expected.y + dy);
  close(((actual.rotation - expected.rotation) % 360 + 360) % 360, 0);
}

test('copy preserves a mirrored part around a translated and rotated assembly axis', async () => {
  const m = await projectModule;
  const part = m.createTank(catalog, { x: 12, y: 7, rotation: 20, mirror: true });
  const component = m.createComponent('source', [part.id], 8, 4);
  component.rotation = 60;
  component.symmetry = { axisX: -0.5, rotation: 30 };
  const source = { version: 2, name: 'source', parts: [part], components: [component] };
  const clipboard = m.importProject(m.makePartClipboard(source, [part.id]), catalog);
  const before = m.partInstances(source), after = m.partInstances(clipboard);
  assert.equal(after.length, 2);
  samePose(after[0], before[0]);
  samePose(after[1], before[1]);
});

test('partial mirrored-group copy preserves the project mirror axis', async () => {
  const m = await projectModule;
  const first = m.createTank(catalog, { x: 3, y: 4 });
  const second = m.createTank(catalog, { x: 5, y: 6 });
  const source = { version: 2, name: 'source', parts: [first, second], symmetry: { axisX: 7 },
    groups: [{ id: 'group', name: 'group', memberIds: [first.id, second.id], x: 4, y: 5, rotation: 0, mirror: true }] };
  const clipboard = m.importProject(m.makePartClipboard(source, [first.id]), catalog);
  assert.equal(clipboard.parts[0].mirror, true);
  assert.equal(clipboard.groups, undefined);
  samePose(m.partInstances(clipboard)[1], m.partInstances(source)[1]);
});

test('paste translates the mirror axis and converts it to the target assembly frame', async () => {
  const m = await projectModule;
  const part = m.createTank(catalog, { x: 11, y: 6, rotation: 15, mirror: true });
  part.mirrorAxis = { axisX: 8, rotation: 30 };
  const source = { version: 2, name: 'source', parts: [part] };
  const clipboard = m.importProject(m.makePartClipboard(source, [part.id]), catalog);
  const target = m.createComponent('destination', [], -5, 9);
  target.rotation = -45;
  const pasted = m.clonePartClipboard(clipboard, .75, -.75, target);
  target.memberIds = pasted.parts.map(part => part.id);
  const destination = { version: 2, parts: pasted.parts, components: [target] };
  const before = m.partInstances(source), after = m.partInstances(destination);
  assert.notEqual(after[0].id, before[0].id);
  samePose(after[0], before[0], .75, -.75);
  samePose(after[1], before[1], .75, -.75);
});

test('copy keeps separate axes for mirrored parts from different assemblies', async () => {
  const m = await projectModule;
  const first = m.createTank(catalog, { x: 3, y: 2, mirror: true });
  const second = m.createTank(catalog, { x: 10, y: 5, mirror: true });
  const a = m.createComponent('a', [first.id], 2, 1);
  const b = m.createComponent('b', [second.id], 8, 4);
  b.rotation = 90;
  const source = { version: 2, name: 'source', parts: [first, second], components: [a, b] };
  const clipboard = m.importProject(m.makePartClipboard(source, [first.id, second.id]), catalog);
  const before = m.partInstances(source), after = m.partInstances(clipboard);
  assert.equal(after.length, 4);
  after.forEach((part, index) => samePose(part, before[index]));
});

test('pasting a complete mirrored group translates both original and reflected members', async () => {
  const m = await projectModule;
  const first = m.createTank(catalog, { x: 3, y: 2 });
  const second = m.createTank(catalog, { x: 6, y: 5 });
  const source = { version: 2, name: 'source', parts: [first, second], symmetry: { axisX: -1 },
    groups: [{ id: 'group', name: 'group', memberIds: [first.id, second.id], x: 4, y: 3, rotation: 0, mirror: true }] };
  const clipboard = m.importProject(m.makePartClipboard(source, [first.id, second.id]), catalog);
  const target = m.createComponent('destination', [], 8, -7);
  target.rotation = 60;
  const pasted = m.clonePartClipboard(clipboard, .25, -.25, target);
  target.memberIds = pasted.parts.map(part => part.id);
  const before = m.partInstances(source);
  const after = m.partInstances({ ...pasted, components: [target] });
  assert.equal(after.length, 4);
  assert.equal(pasted.groups[0].memberIds.length, 2);
  after.forEach((part, index) => samePose(part, before[index], .25, -.25));
});

test('ordinary clipboard parts keep their geometry and do not gain a mirror axis', async () => {
  const m = await projectModule;
  const part = m.createTank(catalog, { x: 1, y: 2 });
  const source = { version: 2, parts: [part] };
  const clipboard = m.makePartClipboard(source, [part.id]);
  assert.equal(clipboard.parts[0].mirrorAxis, undefined);
  const pasted = m.clonePartClipboard(clipboard, 1, -1);
  assert.equal(pasted.parts[0].mirrorAxis, undefined);
  samePose(pasted.parts[0], part, 1, -1);
});

test('project identity survives reload and legacy projects get a persistent unique identity', async () => {
  const m = await projectModule;
  const first = m.newProject(catalog);
  const second = m.newProject(catalog);
  assert.match(first.projectId, /^[a-f0-9-]{36}$/i);
  assert.notEqual(first.projectId, second.projectId);
  assert.equal(m.importProject(JSON.parse(JSON.stringify(first)), catalog).projectId, first.projectId);
  const legacy = { version: 2, name: 'legacy', parts: first.parts };
  const migrated = m.importProject(legacy, catalog);
  assert.match(migrated.projectId, /^[a-f0-9-]{36}$/i);
  assert.equal(m.importProject({ ...legacy, projectId: migrated.projectId }, catalog).projectId, migrated.projectId);
  assert.notEqual(m.importProject(legacy, catalog).projectId, migrated.projectId);
});

test('importing an animated hook remaps its recovery contact to the copied track', async () => {
  const m = await projectModule;
  const solar = await import('../solar-model.js');
  const { readFile } = require('node:fs/promises');
  const app = await readFile(require('node:path').join(__dirname, '../assembly-actions.js'), 'utf8');
  const start = app.indexOf('  async function importComponents(files) {');
  const end = app.indexOf('  async function removeComponent(id) {', start);
  const importSource = app.slice(start, end).trim();
  const part = m.createTank(catalog);
  const hook = m.createComponent('hook', [part.id]);
  hook.packGeometry = { recoveryContact: { role: 'hook', trackId: hook.id,
    boxes: [{ x: -1, y: 0, width: 1, height: 1 }, { x: 1, y: 0, width: 1, height: 1 }] } };
  const fragment = { version: 2, name: 'hook', parts: [part], components: [hook],
    animation: { duration: 2, tracks: [solar.newTrack(hook)] } };
  let current = { version: 2, name: 'destination', parts: [] };
  const messages = [];
  const dependencies = {
    ...m, ...solar, catalog,
    renderer: { readyFor: async () => {}, bounds: () => null },
    viewport: { cancel() {} }, options: {},
    doc: () => current, message: text => messages.push(text),
    history: { get snapshot() { return structuredClone(current); }, replace: project => { current = project; } },
    wrapExistingParts() {}, placeComponents() {}, change: update => update(),
    selectComponent() {}, fitIfPartsOutsideView() {},
  };
  // 拆到 assembly-actions.js 后 viewport 走 ctx，这里补上
  dependencies.ctx = { get viewport() { return dependencies.viewport; } };
  const importComponents = Function('dependencies', `with (dependencies) { return (${importSource}); }`)(dependencies);
  await importComponents([{ name: 'hook.json', text: async () => JSON.stringify(fragment) }]);
  assert.deepEqual(messages, []);
  assert.equal(current.components.length, 1);
  const copied = current.components[0];
  assert.notEqual(copied.id, hook.id);
  assert.equal(copied.packGeometry.recoveryContact.trackId, copied.id);
  assert.equal(current.animation.tracks[0].componentId, copied.id);
  assert.equal(current.animation.sequence.steps[0].componentId, copied.id);
});

test('part levels reorder parts, keep ties stable and survive import', async () => {
  const m = await projectModule;
  const a = m.createTank(catalog, { name: 'A' }), b = m.createTank(catalog, { name: 'B' }), c = m.createTank(catalog, { name: 'C' });
  const project = { version: 2, name: 'p', parts: [a, b, c] };
  assert.equal(m.applyPartLevels(project, new Map([[a.id, 3], [b.id, 1], [c.id, 2]])), true);
  assert.deepEqual(project.parts.map(p => p.name), ['B', 'C', 'A']);
  assert.equal(project.customLayerOrder, true);
  // 相同数值保持原来的先后
  const d = m.createTank(catalog, { name: 'D' });
  project.parts.push(d);
  m.applyPartLevels(project, new Map([[d.id, 2]]));
  assert.deepEqual(project.parts.map(p => p.name), ['B', 'C', 'D', 'A']);
  // 小数和负数都支持
  m.applyPartLevels(project, new Map([[d.id, -1.5]]));
  assert.equal(d.layer, -1.5);
  assert.deepEqual(project.parts.map(p => p.name), ['D', 'B', 'C', 'A']);
  // 导出再导入后层级还在，渲染顺序也一致
  const imported = m.importProject(JSON.parse(JSON.stringify(project)), catalog);
  assert.equal(imported.parts.find(p => p.name === 'D').layer, -1.5);
  assert.deepEqual(m.layeredParts(imported.parts, imported.customLayerOrder).map(p => p.name), ['D', 'B', 'C', 'A']);
});

test('front parts stay ahead of ordinary parts even with lower level', async () => {
  const m = await projectModule;
  const a = m.createTank(catalog, { name: 'A' }), b = m.createTank(catalog, { name: 'B' });
  const project = { version: 2, name: 'p', parts: [a, b] };
  m.applyPartLevels(project, new Map([[a.id, 10], [b.id, 1]]), new Map([[b.id, true]]));
  assert.deepEqual(m.layeredParts(project.parts, project.customLayerOrder).map(p => p.name), ['A', 'B']);
  m.applyPartLevels(project, new Map([[b.id, 0]]), new Map([[b.id, false]]));
  assert.deepEqual(m.layeredParts(project.parts, project.customLayerOrder).map(p => p.name), ['B', 'A']);
});

test('renumberPartLayers keeps levels in sync after up/down moves', async () => {
  const m = await projectModule;
  const a = m.createTank(catalog, { name: 'A' }), b = m.createTank(catalog, { name: 'B' }), c = m.createTank(catalog, { name: 'C' });
  const project = { version: 2, name: 'p', parts: [a, b, c] };
  m.applyPartLevels(project, new Map([[a.id, 10], [b.id, 20], [c.id, 30]]));
  assert.deepEqual(m.layeredParts(project.parts, true).map(p => p.name), ['A', 'B', 'C']);
  const order = m.reorderPartLayers(project, [c.id], 'down', {});
  assert.ok(order);
  project.parts = order;
  assert.equal(m.renumberPartLayers(project), true);
  assert.deepEqual(m.layeredParts(project.parts, project.customLayerOrder).map(p => p.name), ['A', 'C', 'B']);
  assert.deepEqual(project.parts.map(p => p.layer).sort((x, y) => x - y), [1, 2, 3]);
});

test('invalid part levels are dropped on import', async () => {
  const m = await projectModule;
  const a = m.createTank(catalog, { name: 'A' });
  const raw = JSON.parse(JSON.stringify({ version: 2, name: 'p', parts: [{ ...a, layer: 'abc' }] }));
  const imported = m.importProject(raw, catalog);
  assert.equal('layer' in imported.parts[0], false);
  raw.parts[0].layer = 2.34567;
  assert.equal(m.importProject(raw, catalog).parts[0].layer, 2.346);
});

test('sphere preset builds a round profile that passes import validation', async () => {
  const m = await projectModule;
  const sphere = m.createSphereTank(catalog);
  assert.ok(sphere.profile.length >= 9);
  const middle = sphere.profile[Math.floor(sphere.profile.length / 2)];
  assert.ok(middle.width > sphere.profile.at(-1).width);
  assert.equal(Math.max(...sphere.profile.map(s => s.width)), middle.width);
  for (let i = 1; i < sphere.profile.length; i++) {
    assert.ok(sphere.profile[i].y - sphere.profile[i - 1].y >= m.MIN_INTERVAL - 1e-9);
  }
  const project = { version: 2, name: 'p', parts: [sphere] };
  assert.equal(m.importProject(JSON.parse(JSON.stringify(project)), catalog).parts.length, 1);
  const small = m.createSphereTank(catalog, { diameter: 0.25 });
  assert.doesNotThrow(() => m.importProject(JSON.parse(JSON.stringify({ version: 2, name: 's', parts: [small] })), catalog));
});

test('geometry values keep six decimal places', async () => {
  const m = await projectModule;
  const part = m.createTank(catalog, { width: 1.2345678, x: 0.1234567 });
  assert.equal(part.x, 0.123457);
  assert.equal(part.profile[0].width, 1.234568);
});

test('sphere size can be adjusted and decals scale with it', async () => {
  const m = await projectModule;
  const sphere = m.createSphereTank(catalog);
  assert.equal(m.isSpherePart(sphere), true);
  const plain = m.createTank(catalog, { width: 2, height: 2 });
  assert.equal(m.isSpherePart(plain), false);
  // 没带标记的旧球也能认出来
  const legacy = m.createSphereTank(catalog, { name: '旧球' });
  delete legacy.sphere;
  assert.equal(m.isSpherePart(legacy), true);
  sphere.decals.push({ id: m.createId(), type: 'rect', x: 0.5, y: 1, width: 0.4, height: 0.3, rotation: 0, opacity: 1, color: '#ffffff', lineWidth: 0.035 });
  m.resizeSpherePart(sphere, 4);
  assert.ok(Math.abs(Math.max(...sphere.profile.map(s => s.width)) - 4) < 0.01);
  assert.ok(Math.abs(sphere.profile.at(-1).y - 4) < 1e-9);
  assert.equal(sphere.decals[0].x, 1);
  assert.equal(sphere.decals[0].y, 2);
  assert.equal(sphere.decals[0].width, 0.8);
  const project = { version: 2, name: 'p', parts: [sphere] };
  const imported = m.importProject(JSON.parse(JSON.stringify(project)), catalog);
  assert.equal(imported.parts[0].sphere, true);
  assert.throws(() => m.resizeSpherePart(sphere, 0.05));
});

test('center of mass is mass weighted across assemblies', async () => {
  const m = await projectModule;
  const a = m.createTank(catalog, { name: 'A', x: 0, y: 0 });
  const b = m.createTank(catalog, { name: 'B', x: 10, y: 0 });
  // 两个独立装配，各自算一个游戏零件
  const project = { version: 2, name: 'p', parts: [a, b],
    components: [m.createComponent('A', [a.id], 0, 0), m.createComponent('B', [b.id], 10, 0)] };
  // 都没填质量时按面积估，两个一样的油箱重心在中间
  const com = m.centerOfMass(project);
  assert.ok(Math.abs(com.x - 5) < 0.2);
  assert.ok(Math.abs(com.y - 2) < 0.01);
  // B 填 0.15 t，A 按面积算 0.96 t，重心往 A 偏
  b.mass = 0.15;
  const weighted = m.centerOfMass(project);
  const massA = Math.max(.15, m.partArea(a) * .12), massB = .15;
  assert.ok(Math.abs(weighted.mass - (massA + massB)) < 1e-6);
  assert.ok(Math.abs(weighted.x - (10 * massB) / (massA + massB)) < 0.2);
});

test('mass is stored in tons and legacy kg projects are converted on import', async () => {
  const m = await projectModule;
  const a = m.createTank(catalog, { name: 'A' });
  a.mass = 0.15;
  assert.equal(a.mass, 0.15);
  const current = { version: 2, name: 'p', massUnit: 't', parts: [a] };
  assert.equal(m.importProject(JSON.parse(JSON.stringify(current)), catalog).parts[0].mass, 0.15);
  // 旧工程没有 massUnit，里面的 150 是 kg，导入后要变成 0.15 t
  const legacy = { version: 2, name: 'old', parts: [{ ...a, mass: 150 }] };
  const migrated = m.importProject(JSON.parse(JSON.stringify(legacy)), catalog);
  assert.equal(migrated.parts[0].mass, 0.15);
  assert.equal(migrated.massUnit, 't');
  // 新工程里质量直接按吨写，不会被再除一次
  const heavy = { version: 2, name: 't', massUnit: 't', parts: [{ ...a, mass: 12.5 }] };
  assert.equal(m.importProject(JSON.parse(JSON.stringify(heavy)), catalog).parts[0].mass, 12.5);
});

test('manual center of mass overrides auto and follows component frame', async () => {
  const m = await projectModule;
  const a = m.createTank(catalog, { name: 'A', x: 0, y: 0 });
  const component = m.createComponent('A', [a.id], 0, 0);
  const project = { version: 2, name: 'p', parts: [a], components: [component] };
  const auto = m.componentCenterOfMass(project, component);
  assert.equal(auto.custom, false);
  assert.deepEqual(auto.position, auto.auto);
  // 手动填局部坐标 (1, -2)，装配没旋转时世界坐标就是 (1, -2)
  component.centerOfMass = { x: 1, y: -2 };
  const manual = m.componentCenterOfMass(project, component);
  assert.equal(manual.custom, true);
  assert.ok(Math.abs(manual.position.x - 1) < 1e-9 && Math.abs(manual.position.y + 2) < 1e-9);
  // 装配旋转 90 度并平移后，手动重心跟着转过去
  component.rotation = 90;
  component.x = 5;
  component.y = 1;
  const moved = m.centerOfMass(project);
  assert.ok(Math.abs(moved.x - 7) < 1e-9 && Math.abs(moved.y - 2) < 1e-9);
  // 导出再导入后手动重心还在
  const imported = m.importProject(JSON.parse(JSON.stringify(project)), catalog);
  assert.deepEqual(imported.components[0].centerOfMass, { x: 1, y: -2 });
  // 坏坐标直接报错
  const bad = JSON.parse(JSON.stringify(project));
  bad.components[0].centerOfMass = { x: 'abc', y: 0 };
  assert.throws(() => m.importProject(bad, catalog));
});
