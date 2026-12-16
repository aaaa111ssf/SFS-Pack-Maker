const assert = require('node:assert/strict');
const test = require('node:test');

const viewportModule = import('../canvas-editor.js');

class Surface {
  listeners = new Map();
  captured = new Set();
  parentElement = { dataset: {} };
  addEventListener(type, listener, options) {
    const entries = this.listeners.get(type) ?? [];
    entries.push({ listener, capture: options === true || options?.capture === true });
    this.listeners.set(type, entries);
  }
  dispatch(type, event) {
    const listeners = this.listeners.get(type) ?? [];
    for (const capture of [true, false]) {
      for (const entry of listeners) if (entry.capture === capture) entry.listener(event);
    }
  }
  getContext() { return {}; }
  getBoundingClientRect() { return { left: 0, top: 0 }; }
  focus() {}
  setPointerCapture(id) { this.captured.add(id); }
  hasPointerCapture(id) { return this.captured.has(id); }
  releasePointerCapture(id) { this.captured.delete(id); }
}

function pointer(id, x, y) {
  return { pointerId: id, pointerType: 'touch', button: 0, clientX: x, clientY: y, preventDefault() {} };
}

async function setup(t, tool = 'reference') {
  const { createViewport } = await viewportModule;
  const observers = [];
  const replacements = {
    window: new Surface(),
    document: Object.assign(new Surface(), { hidden: false }),
    ResizeObserver: class {
      constructor(callback) { observers.push(callback); }
      observe() {}
    },
    // The test drives events only; queued drawing does not affect gesture state.
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    devicePixelRatio: 1,
  };
  const descriptors = new Map(Object.keys(replacements).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  Object.assign(globalThis, replacements);
  t.after(() => {
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  const initial = {
    parts: [{ id: 'tank', x: 0, y: 2, rotation: 0, kind: 'tank', decals: [],
      profile: [{ id: 'bottom', y: -1, width: 2 }, { id: 'top', y: 1, width: 2 }] }],
    resolvedInstances: true,
    reference: { visible: true, x: 0, y: 2, width: 4, height: 2 },
  };
  let state = structuredClone(initial), commits = 0, rollbacks = 0, refreshes = 0;
  const history = {
    get project() { return state; },
    get snapshot() { return structuredClone(state); },
    replace(value) { state = value; rollbacks++; },
    commit() { commits++; },
  };
  const editor = {
    options: { tool, snap: false, decalsOnTop: false }, history,
    activePart: () => state.parts[0],
    selectedPartIds: () => [],
    select(kind, id) { this.selection = { kind, id }; },
    viewChanged() {}, status() {},
    refresh() { refreshes++; },
  };
  const canvas = new Surface();
  const viewport = createViewport(canvas, { bounds: () => null }, editor);
  observers[0]([{ contentRect: { width: 800, height: 600 } }]);
  Object.assign(viewport.view, { x: 0, y: 2, scale: 96 });
  return { canvas, viewport, initial, history, get commits() { return commits; },
    get rollbacks() { return rollbacks; }, get refreshes() { return refreshes; } };
}

for (const [name, tool, start, end] of [
  ['reference drag', 'reference', [400, 300], [448, 300]],
  ['reference resize', 'reference', [592, 204], [640, 180]],
  ['part drag', 'select', [400, 300], [448, 300]],
]) {
  test(`pinch cancels an in-progress ${name} without committing it`, async t => {
    const env = await setup(t, tool);
    const { canvas, viewport, history, initial } = env;
    canvas.dispatch('pointerdown', pointer(1, ...start));
    canvas.dispatch('pointermove', pointer(1, ...end));
    assert.notDeepEqual(history.project, initial, 'the first finger should preview an edit');
    assert.equal(env.commits, 0);
    assert.equal(canvas.hasPointerCapture(1), true);

    canvas.dispatch('pointerdown', pointer(2, end[0] + 100, end[1]));
    assert.deepEqual(history.project, initial, 'navigation must restore the project snapshot');
    assert.equal(env.rollbacks, 1);
    assert.equal(env.commits, 0);
    assert.equal(canvas.hasPointerCapture(1), false);
    assert.equal(canvas.hasPointerCapture(2), false);
    assert.ok(env.refreshes > 0);

    const scale = viewport.view.scale;
    canvas.dispatch('pointermove', pointer(2, end[0] + 200, end[1]));
    assert.ok(viewport.view.scale > scale, 'the replacement pinch should still zoom');
    canvas.dispatch('pointerup', pointer(2, end[0] + 200, end[1]));
    canvas.dispatch('pointerup', pointer(1, ...end));
    assert.deepEqual(history.project, initial);
    assert.equal(env.commits, 0);
  });
}

test('an uninterrupted one-finger drag still commits its edit', async t => {
  const env = await setup(t);
  env.canvas.dispatch('pointerdown', pointer(1, 400, 300));
  env.canvas.dispatch('pointermove', pointer(1, 448, 300));
  env.canvas.dispatch('pointerup', pointer(1, 448, 300));
  assert.equal(env.history.project.reference.x, .5);
  assert.equal(env.commits, 1);
  assert.equal(env.rollbacks, 0);
});
