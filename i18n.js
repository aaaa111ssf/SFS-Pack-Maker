// 轻量多语言：中文 / 英文，静态界面用 data-i18n 标记
(function () {
  'use strict';

  var KEY = 'sfs-lang';
  var DICT = {
    // 顶栏
    'app.title': { zh: '零件贴图编辑器', en: 'Part Editor' },
    'app.subtitle': { zh: '航天模拟器', en: 'Spaceflight Simulator' },
    'mode.mod': { zh: 'MOD 制作', en: 'MOD' },
    'top.project': { zh: '项目', en: 'Project' },
    'top.open': { zh: '打开', en: 'Open' },
    'top.savePart': { zh: '保存零件 JSON', en: 'Save Part JSON' },
    'top.saveAssembly': { zh: '保存装配图', en: 'Save Assembly' },
    'top.exportPack': { zh: '导出 .pack', en: 'Export .pack' },
    'top.reset': { zh: '重置项目', en: 'Reset project' },
    'top.exportPng': { zh: '导出 PNG', en: 'Export PNG' },
    // 工具条
    'bar.grid': { zh: '网格', en: 'Grid' },
    'bar.snap': { zh: '吸附', en: 'Snap' },
    'bar.collision': { zh: '碰撞体', en: 'Collision' },
    // 关于对话框
    'about.title': { zh: '关于本工具', en: 'About' },
    'about.lead': {
      zh: '这是一个移植项目 把原作者的桌面版零件编辑器搬到网页 还加了浏览器内直接打包',
      en: 'A port of the original desktop part editor, rebuilt for the web with in-browser packing.'
    },
    'about.author': { zh: '原作者', en: 'Original author' },
    'about.porter': { zh: '移植者', en: 'Ported by' },
    'about.groupAuthor': { zh: '作者 QQ 群', en: "Author's QQ group" },
    'about.repoOriginal': { zh: '原仓库', en: 'Original repo' },
    'about.groupPorter': { zh: '移植者 QQ 群', en: "Porter's QQ group" },
    'about.repoPorter': { zh: '移植仓库', en: 'Ported repo' },
    'about.note': {
      zh: '游戏素材版权归各自权利人所有 本工具仅用于模组创作',
      en: 'Game assets belong to their respective owners. This tool is for mod creation only.'
    },
    'about.confirm': { zh: '我已知悉 开始使用', en: 'Got it, start' },
    // 导出对话框
    'pack.title': { zh: '导出 .pack 零件包', en: 'Export .pack' },
    'pack.scope': { zh: '打包范围', en: 'Scope' },
    'pack.scopeProject': { zh: '整个项目', en: 'Whole project' },
    'pack.scopeSelected': { zh: '当前装配', en: 'Current assembly' },
    'pack.platforms': { zh: '目标平台', en: 'Platforms' },
    'pack.version': { zh: '版本', en: 'Version' },
    'pack.author': { zh: '作者', en: 'Author' },
    'pack.description': { zh: '包简介', en: 'Description' },
    'pack.compress': { zh: '压缩包体', en: 'Compress' },
    'pack.save': { zh: '导出', en: 'Export' },
    'pack.cancel': { zh: '取消', en: 'Cancel' },
    // 强制横屏
    'landscape.title': { zh: '请横屏使用', en: 'Please rotate' },
    'landscape.body': {
      zh: '竖屏下面板会挡住画布 横过来操作更顺手',
      en: 'Portrait hides the canvas behind panels. Landscape works better.'
    },
    'landscape.retry': { zh: '已转横屏 重试', en: 'Rotated, retry' },
    'landscape.skip': { zh: '仍然竖屏使用', en: 'Keep portrait' },
    'landscape.tip': {
      zh: '没反应的话 先关掉手机竖屏锁定 把手机横过来 再点上面的按钮',
      en: 'No effect? Unlock rotation, turn the phone sideways, then tap the button again.'
    },
    // 手机底栏
    'drawer.parts': { zh: '零件', en: 'Parts' },
    'drawer.props': { zh: '属性', en: 'Props' },
    'drawer.fullscreen': { zh: '全屏', en: 'Full' },
    'view.fit': { zh: '适应', en: 'Fit' },
    // 语言按钮
    'lang.label': { zh: '语言', en: 'Language' }
  };

  var lang = 'zh';

  function stored() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }

  function preferred() {
    var saved = stored();
    if (saved === 'zh' || saved === 'en') return saved;
    // 默认中文（作者和用户群都是中文）；只有系统明确是纯英文环境才用英文
    var nav = (navigator.language || 'zh').toLowerCase();
    return nav.indexOf('en') === 0 ? 'en' : 'zh';
  }

  function t(key) {
    var item = DICT[key];
    if (!item) return key;
    return item[lang] || item.zh;
  }

  function apply() {
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-CN';
    var nodes = document.querySelectorAll('[data-i18n]');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var key = el.getAttribute('data-i18n');
      var text = t(key);
      if (el.hasAttribute('data-i18n-attr')) el.setAttribute(el.getAttribute('data-i18n-attr'), text);
      else el.textContent = text;
    }
    var buttons = document.querySelectorAll('[data-lang-current]');
    for (var j = 0; j < buttons.length; j++) buttons[j].textContent = lang === 'en' ? 'EN' : '中';
  }

  function setLang(next) {
    lang = next === 'en' ? 'en' : 'zh';
    try { localStorage.setItem(KEY, lang); } catch (e) { /* 忽略 */ }
    apply();
    window.dispatchEvent(new CustomEvent('sfs-lang-change', { detail: lang }));
  }

  function toggle() {
    setLang(lang === 'en' ? 'zh' : 'en');
  }

  // 对外：别的脚本要用 t() 或读取当前语言
  window.sfsI18n = { t: t, lang: function () { return lang; }, setLang: setLang, toggle: toggle, apply: apply };

  function boot() {
    lang = preferred();
    apply();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
