// 桌面端左右面板宽度可拖动调节（手机端由 mobile-shell 处理）
(function () {
  'use strict';
  var desktopQuery = window.matchMedia('(min-width: 761px) and (pointer: fine)');
  var KEY = 'sfs-desktop-widths';
  var MIN = 160, MAX = 560;
  var state = { left: 0, right: 0 };
  var grips = {};

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || '{}');
      state.left = Number(s.left) || 0;
      state.right = Number(s.right) || 0;
    } catch (e) { /* 忽略 */ }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* 忽略 */ }
  }
  function clamp(v) { return Math.max(MIN, Math.min(MAX, v)); }

  function apply() {
    var ws = document.querySelector('.workspace');
    if (!ws) return;
    // grid: 64px 左 1fr 右
    var left = state.left ? clamp(state.left) + 'px' : '224px';
    var right = state.right ? clamp(state.right) + 'px' : '247px';
    ws.style.gridTemplateColumns = '64px ' + left + ' minmax(0, 1fr) ' + right;
  }

  function buildGrip(side) {
    if (grips[side]) return;
    var grip = document.createElement('div');
    grip.className = 'desktop-grip desktop-grip-' + side;
    grip.setAttribute('role', 'separator');
    grip.setAttribute('aria-label', '拖动调整面板宽度，双击恢复默认');
    var drag = null;

    function currentWidth() {
      var el = document.querySelector(side === 'left' ? '.tree-sidebar' : '.inspector');
      return el ? el.getBoundingClientRect().width : (side === 'left' ? 224 : 247);
    }
    function beginInput() {
      var v = window.prompt('面板宽度（像素）', String(Math.round(currentWidth())));
      if (v == null) return;
      var n = parseInt(v, 10);
      if (Number.isFinite(n)) { state[side] = clamp(n); apply(); save(); }
    }

    grip.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, w: currentWidth() };
      grip.classList.add('is-dragging');
    });
    grip.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var dx = e.clientX - drag.x;
      state[side] = clamp(drag.w + (side === 'left' ? dx : -dx));
      apply();
    });
    function end(e) {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null; grip.classList.remove('is-dragging'); save();
    }
    grip.addEventListener('pointerup', end);
    grip.addEventListener('pointercancel', end);
    grip.addEventListener('dblclick', function () { state[side] = 0; apply(); save(); });
    grip.addEventListener('contextmenu', function (e) { e.preventDefault(); beginInput(); });

    document.body.append(grip);
    grips[side] = grip;
    // 位置贴着面板边缘
    requestAnimationFrame(position);
    function position() {
      var el = document.querySelector(side === 'left' ? '.tree-sidebar' : '.inspector');
      if (!el || !grip) return;
      var r = el.getBoundingClientRect();
      grip.style.top = r.top + 'px';
      grip.style.height = r.height + 'px';
      grip.style[side === 'left' ? 'left' : 'right'] = (side === 'left' ? r.right - 4 : window.innerWidth - r.left - 4) + 'px';
    }
    window.addEventListener('resize', position);
    grip._reposition = position;
  }

  function build() {
    if (grips.left) return;
    load(); apply();
    buildGrip('left'); buildGrip('right');
  }
  function destroy() {
    ['left', 'right'].forEach(function (s) { grips[s]?.remove(); });
    grips = {};
    var ws = document.querySelector('.workspace');
    if (ws) ws.style.gridTemplateColumns = '';
  }
  function evaluate() {
    if (!document.body) return;
    if (desktopQuery.matches) build(); else destroy();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', evaluate);
  else evaluate();
  desktopQuery.addEventListener('change', evaluate);
})();
