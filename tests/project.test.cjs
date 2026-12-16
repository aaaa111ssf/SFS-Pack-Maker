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
  const app = await readFile(require('node:path').join(__dirname, '../app.js'), 'utf8');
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
