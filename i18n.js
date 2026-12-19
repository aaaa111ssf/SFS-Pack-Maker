// 轻量多语言：中文 / 英文，静态界面用 data-i18n 标记
(function () {
  'use strict';

  var KEY = 'sfs-lang';
  var DICT = {
    // 顶栏
    'app.title': { zh: 'Pack 模组制作器', en: 'Pack Mod Maker' },
    'app.subtitle': { zh: 'SFS-Pack-Maker', en: 'SFS-Pack-Maker' },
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
    // 右侧属性面板
    'right.props': { zh: '属性', en: 'Properties' },
    'right.attach': { zh: '装配连接', en: 'Attachments' },
    'right.modules': { zh: '游戏功能', en: 'Game modules' },
    'right.addedModules': { zh: '已添加属性', en: 'Added modules' },
    'right.partName': { zh: '零件名称', en: 'Part name' },
    'right.desc': { zh: '简介（游戏里显示）', en: 'Description' },
    'right.mass': { zh: '质量', en: 'Mass' },
    'right.density': { zh: '密度', en: 'Density' },
    'right.posX': { zh: '位置 X', en: 'Pos X' },
    'right.posY': { zh: '位置 Y', en: 'Pos Y' },
    'right.centerX': { zh: '中心 X', en: 'Center X' },
    'right.centerY': { zh: '中心 Y', en: 'Center Y' },
    'right.angle': { zh: '逆时针角度', en: 'CCW angle' },
    'right.rotAngle': { zh: '逆时针旋转角度', en: 'Rotate CCW' },
    'right.height': { zh: '高度', en: 'Height' },
    'right.width': { zh: '宽度', en: 'Width' },
    'right.width2': { zh: '宽', en: 'W' },
    'right.height2': { zh: '高', en: 'H' },
    'right.tankName': { zh: '油箱名称', en: 'Tank name' },
    'right.color': { zh: '颜色', en: 'Color' },
    'right.material': { zh: '材质', en: 'Material' },
    'right.tint': { zh: '染色', en: 'Tint' },
    'right.colorTex': { zh: '颜色贴图', en: 'Color map' },
    'right.shapeTex': { zh: '形状贴图', en: 'Shape map' },
    'right.shadowTex': { zh: '阴影贴图', en: 'Shadow map' },
    'right.lineWidth': { zh: '线宽', en: 'Line width' },
    'right.add': { zh: '添加', en: 'Add' },
    'right.remove': { zh: '移除', en: 'Remove' },
    'right.addLayer': { zh: '添加图层', en: 'Add layer' },
    'right.opacity': { zh: '不透明度', en: 'Opacity' },
    'right.flame': { zh: '尾焰', en: 'Flame' },
    'right.flameStyle': { zh: '尾焰样式', en: 'Flame style' },
    'right.flameLayers': { zh: '尾焰图层（越靠上越前）', en: 'Flame layers (top = front)' },
    'right.previewFlame': { zh: '预览尾焰', en: 'Preview flame' },
    'right.previewAll': { zh: '预览整组', en: 'Preview all' },
    'right.engineGroups': { zh: '发动机点击分组', en: 'Engine groups' },
    'right.nozzleGroup': { zh: '喷口所属分组', en: 'Nozzle group' },
    'right.nozzleGimbal': { zh: '喷口偏转', en: 'Nozzle gimbal' },
    'right.placeGimbal': { zh: '放置偏转点', en: 'Place gimbal' },
    'right.snapPoints': { zh: '吸附点', en: 'Snap points' },
    'right.addSnap': { zh: '添加吸附点', en: 'Add snap' },
    'right.magnet': { zh: '磁吸点', en: 'Magnet' },
    'right.dockEdge': { zh: '对接边', en: 'Dock edge' },
    'right.pickDock': { zh: '添加对接边', en: 'Add dock edge' },
    'right.clearDock': { zh: '清除对接边', en: 'Clear dock' },
    'right.connectEdge': { zh: '连接边', en: 'Connect edge' },
    'right.pickEdge': { zh: '选择连接边', en: 'Pick edge' },
    'right.chutePos': { zh: '伞的位置', en: 'Chute position' },
    'right.setChute': { zh: '设置伞的位置', en: 'Set chute' },
    'right.clearChute': { zh: '清除伞的位置', en: 'Clear chute' },
    'right.cancel': { zh: '取消', en: 'Cancel' },
    'right.done': { zh: '完成选择', en: 'Done' },
    'right.pickAssembly': { zh: '选择装配零件', en: 'Pick assembly' },
    'right.pickTwo': { zh: '请选择两个装配零件。', en: 'Pick two assemblies.' },
    'right.partA': { zh: '零件 A', en: 'Part A' },
    'right.partB': { zh: '零件 B', en: 'Part B' },
    'right.swapAB': { zh: '互换 A/B', en: 'Swap A/B' },
    'right.addRect': { zh: '添加矩形', en: 'Add rect' },
    'right.delRect': { zh: '移除矩形', en: 'Remove rect' },
    'right.selectRegion': { zh: '框选区域', en: 'Select region' },
    'right.reselect': { zh: '重新框选所选区域', en: 'Reselect' },
    'right.addZone': { zh: '添加激活区', en: 'Add zone' },
    'right.selectZone': { zh: '框选激活区', en: 'Select zone' },
    'right.clickZone': { zh: '点击激活区', en: 'Click zone' },
    'right.straighten': { zh: '拉直', en: 'Straighten' },
    'right.bend': { zh: '弯曲角度', en: 'Bend angle' },
    'right.maxExtend': { zh: '最大伸长', en: 'Max extend' },
    'right.joint': { zh: '接头直径', en: 'Joint dia.' },
    'right.bottomShape': { zh: '底端形状', en: 'Bottom shape' },
    'right.flatEnd': { zh: '平口', en: 'Flat' },
    'right.bareRound': { zh: '裸圆头', en: 'Bare round' },
    'right.ringRound': { zh: '带环圆头', en: 'Ring round' },
    'right.parallel': { zh: '平行四边形', en: 'Parallelogram' },
    'right.left': { zh: '左', en: 'L' },
    'right.right': { zh: '右', en: 'R' },
    'right.fullWidth': { zh: '全宽', en: 'Full width' },
    // 左侧面板
    'left.assembly': { zh: '装配零件', en: 'Assemblies' },
    'left.tanks': { zh: '油箱层级', en: 'Tank layers' },
    'left.profile': { zh: '轮廓', en: 'Profile' },
    'left.groups': { zh: '组合', en: 'Groups' },
    'left.decalLayers': { zh: '贴花图层', en: 'Decal layers' },
    'left.decalFront': { zh: '贴花置顶', en: 'Decal front' },
    'left.multi': { zh: '多选', en: 'Multi' },
    'left.dropTop': { zh: '拖到此处设为顶层', en: 'Drop here to set top' },
    'left.addModule': { zh: '添加属性', en: 'Add module' },
    'left.edges': { zh: '连接点与边', en: 'Nodes & edges' },
    'left.targetAssembly': { zh: '目标装配', en: 'Target' },
    'left.group': { zh: '编组', en: 'Group' },
    'left.ungroup': { zh: '解组', en: 'Ungroup' },
    'left.front': { zh: '置顶', en: 'Front' },
    'left.back': { zh: '置底', en: 'Back' },
    'left.pinFront': { zh: '始终在最前', en: 'Always front' },
    'left.up': { zh: '上移', en: 'Up' },
    'left.down': { zh: '下移', en: 'Down' },
    'left.moveInto': { zh: '移入装配', en: 'Move in' },
    'left.newPart': { zh: '新建零件', en: 'New part' },
    'left.importPart': { zh: '导入零件', en: 'Import' },
    'left.addTank': { zh: '添加油箱', en: 'Add tank' },
    'left.addPipe': { zh: '添加管路', en: 'Add pipe' },
    'left.addPanel': { zh: '添加面片', en: 'Add panel' },
    'left.addFairing': { zh: '添加整流罩', en: 'Add fairing' },
    'left.addSphere': { zh: '添加球形', en: 'Add sphere' },
    'left.pickAssembly': { zh: '选择目标装配', en: 'Pick assembly' },
    'left.importTex': { zh: '导入贴图', en: 'Import texture' },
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
    applyDom(document.body);
  }

  // ---- 自动文本映射：扫描 DOM，按短语库替换（原文缓存，可切回） ----
  var PHRASES = window.SFS_PHRASES || {};
  var textOrigin = new WeakMap();   // 文本节点 -> 原始中文
  var attrOrigin = new WeakMap();   // 元素 -> { attr: 原始中文 }
  var ATTRS = ['title', 'aria-label', 'placeholder'];

  // 动态计数/带数字的句子：用正则批量转换
  var PATTERNS = [
    [/(\d+)\s*个油箱/g, '$1 tanks'],
    [/(\d+)\s*个装配零件/g, '$1 assemblies'],
    [/(\d+)\s*个零件/g, '$1 parts'],
    [/(\d+)\s*个动作/g, '$1 actions'],
    [/(\d+)\s*个激活区/g, '$1 zones'],
    [/(\d+)\s*个偏转点/g, '$1 gimbals'],
    [/(\d+)\s*个区域/g, '$1 zones'],
    [/(\d+)\s*个喷口/g, '$1 nozzles'],
    [/(\d+)\s*个铰链/g, '$1 hinges'],
    [/(\d+)\s*个贴花/g, '$1 decals'],
    [/(\d+)\s*个截面/g, '$1 sections'],
    [/(\d+)\s*个顶點/g, '$1 vertices'],
    [/(\d+)\s*个功能模块/g, '$1 modules'],
    [/已选\s*(\d+)/g, 'Selected $1'],
    [/第\s*(\d+)\s*层/g, 'Layer $1'],
    [/喷口\s*(\d+)/g, 'Nozzle $1'],
    [/删除第\s*(\d+)\s*层/g, 'Delete layer $1'],
    [/已绑定\s*(\d+)/g, 'Bound $1'],
    [/^截面\s*(\d+)/g, 'Section $1'],
    [/Y\s*(-?\d+(?:\.\d+)?)\s*·\s*宽\s*(-?\d+(?:\.\d+)?)/g, 'Y $1 · W $2'],
    [/宽\s*(-?\d+(?:\.\d+)?)\s*·\s*高\s*(-?\d+(?:\.\d+)?)/g, 'W $1 · H $2'],
    [/^贴花\s*(\d+)/g, 'Decal $1'],
    [/^组合\s*(\d+)/g, 'Group $1'],
    [/暂无/g, 'None']
  ];
  function translatePattern(zh) {
    var out = zh;
    for (var i = 0; i < PATTERNS.length; i++) out = out.replace(PATTERNS[i][0], PATTERNS[i][1]);
    return out !== zh ? out : null;
  }

  function translate(zh) {
    if (zh == null) return null;
    var key = zh.replace(/\s+/g, ' ').trim();
    if (!key) return null;
    var hit = PHRASES[key];
    if (hit != null) return hit;
    return translatePattern(key);
  }

  function applyTextNode(node) {
    var orig = textOrigin.get(node);
    if (orig === undefined) {
      orig = node.nodeValue;
      // 只缓存含中文的
      if (!/[\u4e00-\u9fff]/.test(orig)) return;
      textOrigin.set(node, orig);
    }
    var target = lang === 'en' ? (translate(orig) || orig) : orig;
    if (node.nodeValue !== target) node.nodeValue = target;
  }

  function applyAttrs(el) {
    for (var i = 0; i < ATTRS.length; i++) {
      var attr = ATTRS[i];
      var val = el.getAttribute && el.getAttribute(attr);
      if (!val || !/[\u4e00-\u9fff]/.test(val)) continue;
      var map = attrOrigin.get(el);
      if (!map) { map = {}; attrOrigin.set(el, map); }
      if (map[attr] === undefined) map[attr] = val;
      var orig = map[attr];
      var target = lang === 'en' ? (translate(orig) || orig) : orig;
      if (el.getAttribute(attr) !== target) el.setAttribute(attr, target);
    }
  }

  function applyDom(root) {
    if (!root) return;
    // 跳过已被 data-i18n 管理的元素，避免冲突
    if (root.nodeType === 1 && root.hasAttribute && root.hasAttribute('data-i18n')) {
      // 仍处理其属性提示
      applyAttrs(root);
      return;
    }
    if (root.nodeType === 3) { applyTextNode(root); return; }
    if (root.nodeType === 1) applyAttrs(root);
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: function (n) {
        if (n.nodeType === 1) {
          var tag = n.tagName;
          if (tag === 'SCRIPT' || tag === 'STYLE') return NodeFilter.FILTER_REJECT;
          if (n.hasAttribute('data-i18n')) { applyAttrs(n); return NodeFilter.FILTER_REJECT; }
          applyAttrs(n);
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var node;
    while ((node = walker.nextNode())) {
      if (node.nodeType === 3) applyTextNode(node);
    }
  }

  function setLang(next) {
    lang = next === 'en' ? 'en' : 'zh';
    try { localStorage.setItem(KEY, lang); } catch (e) { /* 忽略 */ }
    apply();
    // 面板里有些文本在渲染后不再变动，全量扫一遍确保切换到位
    applyDom(document.body);
    window.dispatchEvent(new CustomEvent('sfs-lang-change', { detail: lang }));
  }

  function toggle() {
    setLang(lang === 'en' ? 'zh' : 'en');
  }

  // 默认零件名：随当前语言变
  var NAMES = {
    tank: { zh: '油箱零件', en: 'Tank Part' },
    tank1: { zh: '油箱 1', en: 'Tank 1' },
    part: { zh: '零件 ', en: 'Part ', },
    unnamed: { zh: '未命名零件', en: 'Untitled Part' },
    fairing: { zh: '整流罩', en: 'Fairing' },
    panel: { zh: '面片', en: 'Panel' },
    sphere: { zh: '球形零件', en: 'Sphere Part' },
    rocket: { zh: '空白火箭', en: 'Empty Rocket' },
    unnamedRocket: { zh: '未命名火箭', en: 'Untitled Rocket' }
  };
  function name(key) {
    var item = NAMES[key];
    if (!item) return key;
    return item[lang] || item.zh;
  }
  window.sfsDefaultName = name;

  // 对外：别的脚本要用 t() 或读取当前语言
  window.sfsI18n = { t: t, lang: function () { return lang; }, setLang: setLang, toggle: toggle, apply: apply, applyDom: applyDom };

  function boot() {
    lang = preferred();
    apply();
    // 动态渲染的面板：监听新增节点，自动翻译
    if (window.MutationObserver) {
      var observer = new MutationObserver(function (records) {
        for (var i = 0; i < records.length; i++) {
          var rec = records[i];
          if (rec.type === 'characterData') {
            // 状态栏文案是直接改 textContent，需要重新翻译
            if (rec.target && rec.target.nodeType === 3) {
              textOrigin.delete(rec.target);
              applyTextNode(rec.target);
            }
            continue;
          }
          var added = rec.addedNodes;
          for (var k = 0; k < added.length; k++) {
            if (added[k].nodeType === 3) { textOrigin.delete(added[k]); applyTextNode(added[k]); }
            else if (added[k].nodeType === 1) applyDom(added[k]);
          }
        }
      });
      observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
