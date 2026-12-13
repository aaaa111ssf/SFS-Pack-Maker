// 手机端把系统下拉/调色盘换成本地小面板，免得全屏弹出挡住画面
(function () {
  'use strict';

  const coarse = () => window.matchMedia('(pointer: coarse)').matches || window.innerWidth <= 760;
  const PALETTE = [
    '#ffffff', '#d9e2ea', '#9fb3c4', '#5d7b93', '#2b3d4e', '#000000',
    '#ffdf9e', '#ffb347', '#ff8a1f', '#f45b2a', '#d62f2f', '#8f1d1d',
    '#e9ffb0', '#b8f06a', '#5fd06a', '#17a35a', '#0d6b45', '#063d2c',
    '#cfe8ff', '#7fc4ff', '#3b8fff', '#1e5fd0', '#5a3bd0', '#2a1a7a',
    '#e8d6ff', '#c4a3ff', '#8a4bff', '#c04bff', '#ff8ad0', '#7a2d5a',
  ];

  let panel = null;
  let anchor = null;

  // 视口高度会变（地址栏收起、进全屏），面板要跟着重新摆，否则会跑到屏幕外
  function reflow() {
    if (panel && anchor) place(anchor);
  }

  function close() {
    panel?.remove();
    panel = null;
    anchor = null;
    document.removeEventListener('pointerdown', onOutside, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', reflow);
    window.visualViewport?.removeEventListener('resize', reflow);
  }

  function onOutside(event) {
    if (!panel) return;
    // 点锚点本身不算“外面”，否则刚点开就被自己关掉
    if (anchor && (event.target === anchor || anchor.contains(event.target))) return;
    if (!panel.contains(event.target)) close();
  }

  function onKey(event) {
    if (event.key === 'Escape') close();
  }

  function place(target) {
    // visualViewport 才是真正看得见的高度，innerHeight 有时会把地址栏算进去
    const vh = Math.round(window.visualViewport?.height || window.innerHeight);
    const rect = target.getBoundingClientRect();
    const margin = 8;
    const width = Math.min(Math.max(rect.width, 200), window.innerWidth - margin * 2);
    panel.style.width = width + 'px';
    panel.style.left = Math.round(Math.min(Math.max(margin, rect.left), window.innerWidth - width - margin)) + 'px';
    // 高度不能超过屏幕，否则横屏矮屏时面板会跑到屏幕外面，选项点不到
    const height = Math.round(Math.min(vh * 0.6, 420, vh - margin * 2));
    panel.style.maxHeight = height + 'px';
    const below = vh - rect.bottom - margin;
    const above = rect.top - margin;
    let top = (below >= 180 || below >= above) ? rect.bottom + 6 : rect.top - height - 6;
    top = Math.max(margin, Math.min(top, vh - height - margin));
    panel.style.top = Math.round(top) + 'px';
    panel.style.bottom = 'auto';
  }

  function openFor(target, builder) {
    if (panel && anchor === target) return close();
    close();
    anchor = target;
    panel = document.createElement('div');
    panel.className = 'sfs-soft-picker';
    panel.setAttribute('role', 'dialog');
    builder(panel, target);
    document.body.append(panel);
    place(target);
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', reflow);
    window.visualViewport?.addEventListener('resize', reflow);
  }

  function pickSelect(select) {
    openFor(select, (host) => {
      const list = document.createElement('div');
      list.className = 'sfs-picker-list';
      [...select.options].forEach((option) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'sfs-picker-item';
        item.textContent = option.textContent || option.value;
        item.disabled = option.disabled;
        const chosen = option.value === select.value;
        item.setAttribute('aria-pressed', String(chosen));
        item.onclick = () => {
          select.value = option.value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          close();
        };
        list.append(item);
      });
      host.append(list);
    });
  }

  function pickColor(input) {
    openFor(input, (host) => {
      const grid = document.createElement('div');
      grid.className = 'sfs-picker-colors';
      for (const color of PALETTE) {
        const swatch = document.createElement('button');
        swatch.type = 'button';
        swatch.className = 'sfs-picker-swatch';
        swatch.style.setProperty('--swatch', color);
        swatch.setAttribute('aria-label', color);
        swatch.onclick = () => {
          input.value = color;
          input.dispatchEvent(new Event('change', { bubbles: true }));
          close();
        };
        grid.append(swatch);
      }
      const row = document.createElement('label');
      row.className = 'sfs-picker-hex';
      const caption = document.createElement('span');
      caption.textContent = '色值';
      const field = document.createElement('input');
      field.type = 'text';
      field.maxLength = 7;
      field.value = input.value || '#ffffff';
      const apply = () => {
        const text = field.value.trim();
        if (!/^#[0-9a-f]{6}$/i.test(text)) return;
        input.value = text;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        close();
      };
      field.onkeydown = (event) => { if (event.key === 'Enter') apply(); };
      const ok = document.createElement('button');
      ok.type = 'button';
      ok.className = 'command';
      ok.textContent = '确定';
      ok.onclick = apply;
      row.append(caption, field, ok);
      host.append(grid, row);
    });
  }

  // 捕获阶段拦下来，别让系统弹全屏选择器
  // pointerdown 负责开面板；touchstart 只负责压掉安卓原生下拉（原生是在触摸结束时弹的）
  document.addEventListener('touchstart', (event) => {
    if (!coarse() || panel?.contains(event.target)) return;
    const select = event.target.closest('select');
    const input = event.target.closest('input[type="color"]');
    if ((select && !select.disabled) || (input && !input.disabled)) event.preventDefault();
  }, { capture: true, passive: false });

  document.addEventListener('pointerdown', (event) => {
    if (!coarse() || panel?.contains(event.target)) return;
    const select = event.target.closest('select');
    const input = event.target.closest('input[type="color"]');
    if (select && !select.disabled) {
      event.preventDefault();
      pickSelect(select);
    } else if (input && !input.disabled) {
      event.preventDefault();
      pickColor(input);
    }
  }, true);
})();
