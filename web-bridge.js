// 网页版外壳：把原来 Qt 那边的消息桥换成浏览器里的 Pyodide 导出
(function () {
  'use strict';

  const listeners = new Set();
  const emit = (data) => {
    for (const fn of [...listeners]) {
      try { fn({ data }); } catch (error) { console.error(error); }
    }
  };

  // ---- 和 WebView2 一样的外壳，原编辑器代码不用改 ----
  const webview = {
    __sfsWeb: true, // 给编辑器判断：这是网页版，没有 ADB
    postMessage(message) { handle(message || {}); },
    addEventListener(type, fn) { if (type === 'message') listeners.add(fn); },
    removeEventListener(type, fn) { if (type === 'message') listeners.delete(fn); },
  };
  window.chrome = window.chrome || {};
  window.chrome.webview = webview;

  // ---- 导出引擎（后台线程里的 Pyodide）----
  let worker = null;
  let engineReady = false;
  let engineFailed = '';
  const pending = new Map();
  let seq = 0;

  const chip = document.createElement('div');
  chip.id = 'sfs-engine-chip';
  chip.dataset.state = 'loading';
  chip.innerHTML = '<span class="sfs-engine-text">正在启动导出引擎…</span><span class="sfs-engine-bar"><i></i></span>';

  function mountChip() {
    // 挂进画布区域，避免压住抽屉和底部按钮
    const host = document.querySelector('.viewport') || document.body;
    if (chip.parentElement !== host) host.appendChild(chip);
  }

  function chipState(text, ratio, state) {
    mountChip();
    chip.dataset.state = state || chip.dataset.state;
    const label = chip.querySelector('.sfs-engine-text');
    const bar = chip.querySelector('.sfs-engine-bar i');
    if (text) label.textContent = text;
    if (typeof ratio === 'number') bar.style.width = Math.round(ratio * 100) + '%';
    if (state === 'ready') setTimeout(() => {
      if (chip.dataset.state === 'ready') chip.classList.add('is-hidden');
    }, 2600);
  }

  function startEngine() {
    if (worker) return;
    engineFailed = '';
    chip.classList.remove('is-hidden');
    chipState('正在启动导出引擎…', 0.02, 'loading');
    worker = new Worker('./pyodide-worker.js');
    worker.onmessage = ({ data }) => {
      if (data.type === 'progress') {
        chipState(data.text, data.ratio, engineReady ? 'ready' : 'loading');
        // 导出对话框开着时同步进度条
        if (!document.getElementById('mod-pack-progress')?.hidden) {
          packProgress(data.ratio, data.text);
        }
      } else if (data.type === 'ready') {
        engineReady = true;
        chip.classList.remove('is-hidden');
        chipState('导出引擎就绪', 1, 'ready');
      } else if (data.type === 'result') {
        const job = pending.get(data.id);
        pending.delete(data.id);
        job?.resolve(data);
      } else if (data.type === 'log') {
        console.warn('[python]', data.text);
      } else if (data.type === 'fatal') {
        engineFailed = data.message;
        worker.terminate();
        worker = null;
        chipState('导出引擎加载失败 · 点这里重试', 0, 'error');
        for (const [id, job] of pending) {
          pending.delete(id);
          job.resolve({ ok: false, message: '导出引擎加载失败：' + data.message });
        }
      }
    };
    worker.onerror = (event) => {
      engineFailed = event.message || '脚本错误';
      chipState('导出引擎加载失败 · 点这里重试', 0, 'error');
    };
  }

  chip.addEventListener('click', () => {
    if (chip.dataset.state !== 'error') return;
    worker?.terminate();
    worker = null;
    startEngine();
  });

  // 引擎不抢首屏带宽：用户一动手、或者 6 秒后再后台启动
  function warmUp() {
    // 手机流量下不主动下载 14 MB，等真的点导出再启动
    const conn = navigator.connection;
    if (conn && (conn.saveData || /^(2g|3g|slow-2g)$/.test(conn.effectiveType || ''))) {
      mountChip();
      chip.classList.remove('is-hidden');
      chipState('导出引擎待启动（弱网省流量）', 0, 'idle');
      return;
    }
    const start = () => { if (!worker) startEngine(); };
    // 已经有缓存就别等，直接起（sw 命中时几乎不占带宽）
    if (navigator.storage?.estimate) {
      navigator.storage.estimate().then(({ usage = 0 }) => {
        if (usage > 8 * 1024 * 1024) start();
      }).catch(() => {});
    }
    window.addEventListener('pointerdown', start, { once: true, passive: true });
    window.addEventListener('keydown', start, { once: true, passive: true });
    setTimeout(start, 6000);
  }

  // 注册离线缓存，第二次打开直接走本地缓存
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch((error) => console.warn('离线缓存未启用', error));
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', warmUp);
  else warmUp();

  function runExport(payload, timeout = 300000) {
    return new Promise((resolve) => {
      if (!worker) startEngine();
      const id = 'web-' + (++seq);
      const timer = setTimeout(() => {
        pending.delete(id);
        resolve({ ok: false, message: '打包超时，请降低导出分辨率或分装配导出。' });
      }, timeout);
      pending.set(id, {
        resolve: (result) => { clearTimeout(timer); resolve(result); },
      });
      const compress = document.getElementById('mod-pack-compress')?.checked !== false;
      // 剧情/作者/版本从对话框读，直接塞进 payload
      const info = {};
      for (const [key, id] of [['version', 'mod-pack-version'], ['author', 'mod-pack-author'],
        ['description', 'mod-pack-description']]) {
        const value = document.getElementById(id)?.value?.trim();
        if (value) info[key] = value.slice(0, 200);
      }
      if (Object.keys(info).length) payload.meta = info;
      const platforms = [...document.querySelectorAll('#mod-pack-platforms input:checked')].map(input => input.value);
      worker.postMessage({ type: 'export', id, payload: JSON.stringify(payload), compress,
        platforms: platforms.length ? platforms : ['android'] });
    });
  }

  // ---- 文件名规则跟桌面版一致 ----
  function packFileName(payload) {
    let name = String(payload?.name ?? '').trim().slice(0, 80).replace(/[\\/:*?"<>|]/g, '_');
    if (!name) name = 'SFS-MOD';
    return name + '-Android.pack';
  }

  function saveFile(bytes, name, type = 'application/octet-stream') {
    const blob = new Blob([bytes], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  // 报一下最终体积和做了什么处理
  function sizeDetail(info, fallbackSize) {
    let data = info;
    if (typeof info === 'string') {
      try { data = JSON.parse(info); } catch { data = null; }
    }
    const size = data?.file ?? fallbackSize;
    if (!size) return '';
    const parts = [Math.round(size / 1024) + ' KB'];
    if (data?.platforms?.length > 1) parts.push(data.platforms.length + ' 平台');
    if (data?.compressed) parts.push('已压缩');
    return parts.join(' · ');
  }

  // 导出进度条
  function packProgress(ratio, text) {
    const box = document.getElementById('mod-pack-progress');
    const bar = box?.querySelector('.mod-pack-progress-bar > i');
    const label = box?.querySelector('.mod-pack-progress-text');
    if (!box) return;
    if (ratio == null && !text) { box.hidden = true; return; }
    box.hidden = false;
    const pct = Math.max(0, Math.min(1, ratio ?? 0));
    if (bar) bar.style.width = (pct * 100).toFixed(0) + '%';
    if (label && text != null) label.textContent = text;
  }

  // 导出结果回写到对话框状态栏
  function packStatus(text, state) {
    const el = document.getElementById('mod-pack-status');
    if (!el) return;
    el.textContent = text;
    el.dataset.state = state;
    el.hidden = !text;
  }

  // ---- 消息分发 ----
  async function handle(message) {
    const { type, id } = message;
    if (type === 'export-solar-pack') {
      const payload = message.payload || {};
      chip.classList.remove('is-hidden');
      chipState('正在导出零件包…', 0.15, 'loading');
      packProgress(0.15, '正在准备导出…');
      const result = await runExport(payload);
      if (!result.ok) {
        packProgress(null);
        chipState('导出失败', 0, 'error');
        packStatus(result.message || 'SFS 零件包导出失败。', 'error');
        emit({ type: 'solar-pack-result', id, ok: false, message: result.message || 'SFS 零件包导出失败。' });
        return;
      }
      packProgress(0.95, '正在保存文件…');
      const name = packFileName(payload);
      saveFile(result.bytes, name);
      packProgress(null);
      const detail = sizeDetail(result.info, result.bytes?.byteLength);
      chip.classList.remove('is-hidden');
      chipState('已导出 ' + name + (detail ? ' · ' + detail : ''), 1, 'ready');
      packStatus('已导出 ' + name + (detail ? ' · ' + detail : ''), 'ok');
      emit({ type: 'solar-pack-result', id, ok: true, message: '已导出 ' + name + (detail ? ' · ' + detail : '') });
      return;
    }

    // 其余都是桌面版专有功能（蓝图、ADB、原生预览），网页版直接回绝
    const rejected = {
      'export-blueprint': 'blueprint-export-result',
      'native-part-previews': 'native-part-previews-result',
      'adb-pack-install': 'adb-pack-install-result',
      'adb-blueprint-install': 'adb-blueprint-install-result',
      'adb-devices': 'adb-devices-result',
    }[type];
    if (rejected) emit({ type: rejected, id, ok: false, message: '网页版不支持这个功能。', devices: [] });
  }
})();
