const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function bridge() {
  const workers = [], timers = new Map(), results = [], downloads = [];
  let nextTimer = 0, constructorError = null, platforms = [];
  const host = { appendChild(child) { child.parentElement = this; } };
  const chip = {
    dataset: {}, parentElement: null, classList: { add() {}, remove() {} },
    querySelector() { return { style: {} }; }, addEventListener() {},
  };
  class Worker {
    constructor() {
      if (constructorError) throw constructorError;
      this.messages = [];
      workers.push(this);
    }
    postMessage(message) {
      if (this.sendError) throw this.sendError;
      this.messages.push(message);
    }
    terminate() { this.terminated = true; }
    emit(data) { this.onmessage({ data }); }
  }
  const window = { addEventListener() {} };
  const document = {
    readyState: 'complete', body: host,
    createElement(tag) {
      return tag === 'div' ? chip : { click() { downloads.push(this.download); }, remove() {} };
    },
    querySelector() { return host; },
    querySelectorAll(selector) {
      return selector === '#mod-pack-platforms input:checked' ? platforms.map(value => ({ value })) : [];
    },
    getElementById() { return null; },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../web-bridge.js'), 'utf8'), {
    window, document, Worker, console, Blob,
    navigator: { connection: { saveData: true } }, location: { protocol: 'https:' },
    URL: { createObjectURL() { return 'blob:test'; }, revokeObjectURL() {} },
    setTimeout(fn, ms) { const id = ++nextTimer; timers.set(id, { fn, ms }); return id; },
    clearTimeout(id) { timers.delete(id); },
  });
  const webview = window.chrome.webview;
  webview.addEventListener('message', ({ data }) => results.push(data));
  return {
    workers, timers, results, downloads,
    setConstructorError(error) { constructorError = error; },
    setPlatforms(value) { platforms = value; },
    export(id) { webview.postMessage({ type: 'export-solar-pack', id, payload: { name: 'Test' } }); },
    expireExports() {
      for (const [id, timer] of [...timers]) if (timer.ms === 300000) { timers.delete(id); timer.fn(); }
    },
  };
}

const flush = () => new Promise(resolve => setImmediate(resolve));

test('worker crash settles current export immediately and retry starts a fresh worker', async () => {
  const b = bridge();
  b.export('first');
  const first = b.workers[0];
  first.emit({ type: 'ready' });
  first.onerror({ message: 'out of memory' });
  await flush();
  assert.equal(b.results[0].id, 'first');
  assert.equal(b.results[0].ok, false);
  assert.match(b.results[0].message, /out of memory/);
  assert.equal(first.terminated, true);
  assert.equal([...b.timers.values()].some(t => t.ms === 300000), false);
  b.export('retry');
  const second = b.workers[1];
  // Late events from the discarded thread must not terminate the replacement.
  first.emit({ type: 'fatal', message: 'old failure' });
  first.onerror({ message: 'old error' });
  assert.equal(second.terminated, undefined);
  second.emit({ type: 'result', id: second.messages[0].id, ok: true, bytes: new ArrayBuffer(1) });
  await flush();
  assert.equal(b.results[1].id, 'retry');
  assert.equal(b.results[1].ok, true);
  assert.equal(b.downloads.length, 1);
});

test('worker constructor failure returns an export failure and allows retry', async () => {
  const b = bridge();
  b.setConstructorError(new Error('Worker blocked'));
  b.export('blocked');
  await flush();
  assert.equal(b.results[0].ok, false);
  assert.match(b.results[0].message, /Worker blocked/);
  assert.equal(b.timers.size, 0);
  b.setConstructorError(null);
  b.export('retry');
  assert.equal(b.workers.length, 1);
});

test('postMessage failure clears the job timer and reports failure', async () => {
  const b = bridge();
  b.export('first');
  const worker = b.workers[0];
  worker.emit({ type: 'result', id: worker.messages[0].id, ok: false, message: 'invalid payload' });
  await flush();
  worker.sendError = new Error('DataCloneError');
  b.export('second');
  await flush();
  assert.equal(b.results[1].ok, false);
  assert.match(b.results[1].message, /DataCloneError/);
  assert.equal([...b.timers.values()].some(t => t.ms === 300000), false);
});

test('timeout discards a hung worker and settles every queued job', async () => {
  const b = bridge();
  b.export('first');
  b.export('second');
  b.expireExports();
  await flush();
  assert.equal(b.workers[0].terminated, true);
  assert.equal(b.results.length, 2);
  assert.ok(b.results.every(r => !r.ok && /超时/.test(r.message)));
  b.export('retry');
  assert.equal(b.workers.length, 2);
});

test('message deserialization failure settles exports', async () => {
  const b = bridge();
  b.export('first');
  b.workers[0].onmessageerror();
  await flush();
  assert.equal(b.results[0].ok, false);
  assert.equal(b.workers[0].terminated, true);
});

test('download name reflects a single selected target platform', async () => {
  const b = bridge();
  b.setPlatforms(['win']);
  b.export('single');
  const worker = b.workers[0];
  assert.equal(JSON.stringify(worker.messages[0].platforms), JSON.stringify(['win']));
  worker.emit({ type: 'result', id: worker.messages[0].id, ok: true,
    bytes: new ArrayBuffer(1), info: JSON.stringify({ file: 1024, platforms: ['win'] }) });
  await flush();
  assert.equal(b.downloads[0], 'Test-Windows.pack');
});

test('download name lists selected platforms for a combined pack', async () => {
  const b = bridge();
  b.setPlatforms(['android', 'win', 'ios', 'mac']);
  b.export('combined');
  const worker = b.workers[0];
  worker.emit({ type: 'result', id: worker.messages[0].id, ok: true,
    bytes: new ArrayBuffer(1), info: JSON.stringify({ file: 1024, platforms: worker.messages[0].platforms }) });
  await flush();
  assert.equal(b.downloads[0], 'Test-Android-Windows-iOS-macOS.pack');
});

test('pack status reports textures that could not be converted for a target platform', async () => {
  const b = bridge();
  b.setPlatforms(['win']);
  b.export('warning');
  const worker = b.workers[0];
  worker.emit({ type: 'result', id: worker.messages[0].id, ok: true,
    bytes: new ArrayBuffer(1), info: JSON.stringify({ file: 1024, platforms: ['win'],
      portableWarnings: ['windows:missing-sprite: no PNG fallback'] }) });
  await flush();
  assert.match(b.results[0].message, /windows:missing-sprite: no PNG fallback/);
});

test('android export keeps donor flame shaders instead of replacing them', () => {
  const source = fs.readFileSync(path.join(__dirname, '../pyodide-worker.js'), 'utf8');
  const fn = source.match(/def patch_flame_shaders\(bundle, platform\):([\s\S]*?)\n# 供体贴图/);
  assert.ok(fn, 'missing patch_flame_shaders in EXPORT_PY');
  assert.match(fn[1], /if platform == 'android':\s*\n\s*return bundle/);
});
