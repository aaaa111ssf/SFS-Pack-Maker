// 手机端外壳：左右抽屉（可拖宽度、可收回）、全屏、横屏建议
(function () {
  'use strict';

  const mobileQuery = window.matchMedia('(max-width: 760px), (pointer: coarse)');
  const portraitQuery = window.matchMedia('(orientation: portrait)');

  const WIDTH_KEY = 'sfs-drawer-width';
  // 取词：i18n 有该键就用翻译，否则用中文兜底
  const L = (key, zh) => { const t = window.sfsI18n && window.sfsI18n.t(key); return t && t !== key ? t : zh; };
  const HINT_KEY = 'sfs-rotate-hint-hidden';

  const SIDES = ['left', 'right'];
  const MIN_W = 220;
  const MAX_W = 520;

  let dock = null;
  let hint = null;
  let grips = {};
  let closes = {};
  let widths = { left: 0, right: 0 };

  const isOpen = (side) => document.body.classList.contains('sfs-drawer-' + side);
  const anyOpen = () => SIDES.some(isOpen);

  // ---- 宽度 ----
  function defaultWidth() {
    const landscape = window.innerWidth > window.innerHeight;
    return landscape
      ? Math.min(340, window.innerWidth * 0.44)
      : Math.min(300, window.innerWidth * 0.74);
  }

  function clampWidth(value) {
    return Math.max(MIN_W, Math.min(MAX_W, Math.min(window.innerWidth * 0.9, value)));
  }

  function applyWidths() {
    const both = isOpen('left') && isOpen('right');
    for (const side of SIDES) {
      const base = clampWidth(widths[side] || defaultWidth());
      // 两个抽屉同时开时各自收窄，别把画布全占了
      const width = both ? Math.min(base, window.innerWidth * 0.44) : base;
      document.body.style.setProperty('--sfs-' + side + '-w', (Math.round(width * 100) / 100) + 'px');
    }
  }

  function saveWidths() {
    try { localStorage.setItem(WIDTH_KEY, JSON.stringify(widths)); } catch { /* 隐私模式下忽略 */ }
  }

  function loadWidths() {
    try {
      const saved = JSON.parse(localStorage.getItem(WIDTH_KEY) || '{}');
      widths = { left: Number(saved.left) || 0, right: Number(saved.right) || 0 };
    } catch { widths = { left: 0, right: 0 }; }
  }

  // ---- 开合 ----
  function syncButtons() {
    if (!dock) return;
    for (const side of SIDES) {
      dock.querySelector('[data-drawer="' + side + '"]').setAttribute('aria-pressed', String(isOpen(side)));
    }
  }

  function close() {
    document.body.classList.remove('sfs-drawer-left', 'sfs-drawer-right');
    syncButtons();
  }

  function toggle(side) {
    const open = !isOpen(side);
    document.body.classList.toggle('sfs-drawer-' + side, open);
    applyWidths();
    syncButtons();
  }

  // 抽屉打开时点其他地方收起；事件不拦，画布照样能立刻操作
  function onOutsidePointer(event) {
    if (!anyOpen()) return;
    // 软选择面板挂在 body 上，点它里面的选项不能把抽屉一起收掉
    if (event.target.closest?.('#sfs-dock, .tree-sidebar, .inspector, .sfs-grip, .sfs-drawer-close, .sfs-soft-picker, dialog, #sfs-rotate-hint')) return;
    close();
  }

  // ---- 抽屉边缘：拖动改宽度 ----
  function buildGrip(side) {
    const grip = document.createElement('div');
    grip.className = 'sfs-grip';
    grip.dataset.side = side;
    grip.setAttribute('role', 'separator');
    grip.setAttribute('aria-label', '拖动调整面板宽度，双击恢复默认');
    grip.innerHTML = '<i></i>';

    let drag = null;

    grip.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      grip.setPointerCapture(event.pointerId);
      const current = parseFloat(getComputedStyle(document.body).getPropertyValue('--sfs-' + side + '-w')) || defaultWidth();
      drag = { id: event.pointerId, x: event.clientX, width: current };
      grip.classList.add('is-dragging');
    });

    grip.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      widths[side] = clampWidth(drag.width + (side === 'left' ? dx : -dx));
      applyWidths();
    });

    const end = (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      drag = null;
      grip.classList.remove('is-dragging');
      saveWidths();
    };
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);

    // 双击边缘恢复默认宽度
    grip.addEventListener('dblclick', () => {
      widths[side] = 0;
      applyWidths();
      saveWidths();
    });

    document.body.append(grip);
    grips[side] = grip;
  }

  function buildClose(side) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'sfs-drawer-close';
    button.dataset.side = side;
    button.setAttribute('aria-label', '收起面板');
    button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
    button.addEventListener('click', (event) => { event.stopPropagation(); close(); });
    document.body.append(button);
    closes[side] = button;
  }

  // ---- 底部按钮 ----
  function buildDock() {
    dock = document.createElement('div');
    dock.id = 'sfs-dock';
    const fullscreen = document.documentElement.requestFullscreen
      ? '<button type="button" data-fullscreen="1" aria-pressed="false">' +
        '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
        'stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5m11-5v5h-5"/></svg>' +
        '<span>' + L('drawer.fullscreen','全屏') + '</span></button>'
      : '';
    dock.innerHTML =
      '<button type="button" data-drawer="left" aria-pressed="false">' +
      '<svg aria-hidden="true"><use href="#i-component"></use></svg><span>' + L('drawer.parts','零件') + '</span></button>' +
      '<button type="button" data-drawer="right" aria-pressed="false">' +
      '<svg aria-hidden="true"><use href="#i-sliders"></use></svg><span>' + L('drawer.props','属性') + '</span></button>' +
      fullscreen;
    dock.addEventListener('click', (event) => {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.dataset.fullscreen) toggleFullscreen(button);
      else toggle(button.dataset.drawer);
    });
    document.body.append(dock);
  }

  // 画布左下角常驻「适应」：工具条横滑时 zoom-fit 会跑到屏幕外
  function buildFit() {
    const host = document.querySelector('.viewport') || document.body;
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'sfs-fit';
    button.innerHTML = '<svg aria-hidden="true"><use href="#i-fit"></use></svg><span>' + L('view.fit','适应') + '</span>';
    button.addEventListener('click', () => document.getElementById('zoom-fit')?.click());
    host.append(button);
  }

  async function toggleFullscreen(button) {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    } catch (error) {
      console.warn('全屏失败', error);
    }
    button.setAttribute('aria-pressed', String(Boolean(document.fullscreenElement)));
  }

  // ---- 竖屏时建议转横屏 ----
  function hintHidden() {
    try { return localStorage.getItem(HINT_KEY) === '1'; } catch { return true; }
  }

  function buildHint() {
    if (hint || hintHidden() || !portraitQuery.matches) return;
    hint = document.createElement('div');
    hint.id = 'sfs-rotate-hint';
    hint.innerHTML =
      '<p><strong>横屏更好用</strong>两侧面板不挡画布，画布也更宽。</p>' +
      '<button type="button" data-act="rotate">转横屏</button>' +
      '<button type="button" data-act="dismiss">先这样</button>';
    hint.addEventListener('click', async (event) => {
      const action = event.target.closest('button')?.dataset.act;
      if (action === 'dismiss') {
        try { localStorage.setItem(HINT_KEY, '1'); } catch { /* 忽略 */ }
        hint.remove();
        hint = null;
      } else if (action === 'rotate') {
        await rotateLandscape();
      }
    });
    (document.querySelector('.viewport') || document.body).append(hint);
  }

  // 安卓可以全屏后锁定横屏；iPhone 只能手动转
  async function rotateLandscape() {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      }
      if (screen.orientation?.lock) {
        await screen.orientation.lock('landscape');
        hint?.remove();
        hint = null;
        return;
      }
      throw new Error('不支持锁定方向');
    } catch {
      const text = hint?.querySelector('p');
      if (text) text.innerHTML = '这个浏览器不能自动转，请手动把手机横过来（记得关掉竖屏锁定）。';
    }
  }

  // 让页面高度跟着“实际可见区域”走，地址栏出现时也不会有内容被挡住
  function sizeApp() {
    const vv = window.visualViewport;
    if (!vv) return;
    const keyboard = vv.height < window.innerHeight * 0.75;
    document.documentElement.style.setProperty('--sfs-vh', (keyboard ? window.innerHeight : vv.height) + 'px');
  }

  function onLayoutChange() {
    applyWidths();
    sizeApp();
  }

  // 手机上年弹窗/输入框聚焦会把整页顶上去，看起来像“界面全乱”，这里钉死
  function pinScroll() {
    if (window.scrollX || window.scrollY) window.scrollTo(0, 0);
  }
  function onFocusPin() { setTimeout(pinScroll, 30); }

  function build() {
    if (dock) return;
    loadWidths();
    applyWidths();
    buildDock();
    buildFit();
    buildGrip('left');
    buildGrip('right');
    // 关闭按钮原本压在边缘拖拽条上，想拖宽度会误点关掉抽屉；用底部按钮收回就够
    buildHint();
    // 快速双击抽屉空白处也能收起（手机上 dblclick 不一定触发，自己数两下）
    for (const side of SIDES) {
      const drawer = document.querySelector(side === 'left' ? '.tree-sidebar' : '.inspector');
      if (!drawer) continue;
      let last = { time: 0, x: 0, y: 0 };
      drawer.addEventListener('pointerdown', (event) => {
        if (event.target.closest('input, select, textarea, button, a, label')) return;
        const now = event.timeStamp;
        if (now - last.time < 320 && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 36) {
          last.time = 0;
          close();
          return;
        }
        last = { time: now, x: event.clientX, y: event.clientY };
      }, true);
    }
    // 画布上开始放置类操作时自动收起抽屉，腾出画布
    window.addEventListener('sfs-close-drawers', close);
    document.addEventListener('pointerdown', onOutsidePointer, true);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') close();
    });
    document.addEventListener('fullscreenchange', syncButtons);
    document.addEventListener('fullscreenchange', pinScroll);
    document.addEventListener('scroll', pinScroll, true);
    document.addEventListener('focusin', onFocusPin, true);
    sizeApp();
  }

  function destroy() {
    close();
    document.removeEventListener('pointerdown', onOutsidePointer, true);
    window.removeEventListener('sfs-close-drawers', close);
    document.removeEventListener('scroll', pinScroll, true);
    document.removeEventListener('focusin', onFocusPin, true);
    document.removeEventListener('fullscreenchange', pinScroll);
    dock?.remove();
    hint?.remove();
    document.getElementById('sfs-fit')?.remove();
    SIDES.forEach((side) => { grips[side]?.remove(); closes[side]?.remove(); });
    dock = hint = null;
    grips = {};
    closes = {};
  }

  function apply() {
    if (!document.body) return;
    if (mobileQuery.matches) build();
    else destroy();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', apply);
  else apply();

  mobileQuery.addEventListener('change', apply);
  portraitQuery.addEventListener('change', () => {
    onLayoutChange();
    if (portraitQuery.matches) buildHint();
  });
  window.visualViewport?.addEventListener('resize', sizeApp);
  window.visualViewport?.addEventListener('scroll', sizeApp);
  window.addEventListener('resize', onLayoutChange);
  window.addEventListener('orientationchange', () => setTimeout(onLayoutChange, 300));
})();
