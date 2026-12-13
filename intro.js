// 进入提示（来源说明）+ 手机强制横屏
(function () {
  'use strict';

  var ABOUT_KEY = 'sfs-about-seen';
  var ORIENT_KEY = 'sfs-force-landscape-skip';
  var mobileQuery = window.matchMedia('(max-width: 760px), (pointer: coarse)');

  // ---------- 进入提示 ----------
  function showAbout() {
    var dialog = document.getElementById('about-dialog');
    if (!dialog) return;
    var seen = false;
    try { seen = localStorage.getItem(ABOUT_KEY) === '1'; } catch (e) { seen = false; }
    if (seen) return;

    var dismiss = function () {
      try { localStorage.setItem(ABOUT_KEY, '1'); } catch (e) { /* 隐私模式忽略 */ }
      if (typeof dialog.close === 'function' && dialog.open) dialog.close();
    };

    // 必须点「我已知悉」才关闭：点遮罩、按 ESC 都拦着
    dialog.addEventListener('click', function (event) {
      event.stopPropagation();
    });
    dialog.addEventListener('cancel', function (event) {
      event.preventDefault();
    });
    var button = document.getElementById('about-dismiss');
    if (button) button.addEventListener('click', dismiss);

    try {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    } catch (e) {
      /* 打不开就算了，不阻塞使用 */
    }
  }

  // ---------- 强制横屏 ----------
  var overlay = null;

  function portrait() {
    return window.innerHeight > window.innerWidth;
  }

  async function lockLandscape() {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      }
      if (screen.orientation && screen.orientation.lock) {
        await screen.orientation.lock('landscape');
        removeOverlay();
        return true;
      }
    } catch (e) {
      /* 下面继续走遮罩 */
    }
    showOverlay();
    return false;
  }

  function removeOverlay() {
    if (overlay) {
      overlay.remove();
      overlay = null;
    }
  }

  function showOverlay() {
    if (overlay || !portrait()) return;
    if (!mobileQuery.matches) return;
    var skip = false;
    try { skip = localStorage.getItem(ORIENT_KEY) === '1'; } catch (e) { skip = false; }
    if (skip) return;

    overlay = document.createElement('div');
    overlay.id = 'sfs-force-landscape';
    var T = window.sfsI18n ? window.sfsI18n.t : function (k) { return k; };
    overlay.innerHTML =
      '<div class="sfl-card">' +
      '<svg class="sfl-icon" viewBox="0 0 48 48" aria-hidden="true">' +
      '<rect x="17" y="6" width="14" height="26" rx="3" fill="none" stroke="currentColor" stroke-width="2.4"/>' +
      '<path d="M9 40c4-6 10-9 15-9s11 3 15 9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>' +
      '<path d="M24 22v10M20 28l4 4 4-4" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
      '</svg>' +
      '<p><strong>' + T('landscape.title') + '</strong><br>' + T('landscape.body') + '</p>' +
      '<div class="sfl-actions">' +
      '<button type="button" data-act="lock">' + T('landscape.retry') + '</button>' +
      '<button type="button" data-act="skip" class="ghost">' + T('landscape.skip') + '</button>' +
      '</div>' +
      '<small>' + T('landscape.tip') + '</small>' +
      '</div>';

    overlay.addEventListener('click', function (event) {
      var act = event.target.closest('[data-act]');
      if (!act) return;
      if (act.dataset.act === 'skip') {
        try { localStorage.setItem(ORIENT_KEY, '1'); } catch (e) { /* 忽略 */ }
        removeOverlay();
      } else {
        lockLandscape().then(function (ok) {
          if (ok) {
            try { localStorage.setItem(ORIENT_KEY, '1'); } catch (e) { /* 忽略 */ }
          }
        });
      }
    });
    document.body.append(overlay);
  }

  function evaluateOrientation() {
    if (!mobileQuery.matches) { removeOverlay(); return; }
    if (portrait()) {
      // 竖屏：先静默尝试自动锁横屏，不行再上遮罩
      lockLandscape();
    } else {
      removeOverlay();
    }
  }

  function boot() {
    var langBtn = document.getElementById('lang-toggle');
    if (langBtn && window.sfsI18n) {
      langBtn.addEventListener('click', function () { window.sfsI18n.toggle(); });
    }
    showAbout();
    // 首次加载稍等 App 就绪再判断方向
    setTimeout(evaluateOrientation, 600);
    window.addEventListener('resize', function () {
      // 已经横过来就撤掉遮罩
      if (!portrait()) removeOverlay();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
