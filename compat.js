// 兼容老浏览器：补几个新 API，避免面板整块报错（微信/旧 WebView 常见）
(function () {
  'use strict';

  if (typeof Object.hasOwn !== 'function') {
    Object.hasOwn = function (object, key) {
      return Object.prototype.hasOwnProperty.call(object, key);
    };
  }

  if (typeof Array.prototype.at !== 'function') {
    Object.defineProperty(Array.prototype, 'at', {
      writable: true,
      configurable: true,
      value: function (index) {
        let i = Math.trunc(Number(index)) || 0;
        if (i < 0) i += this.length;
        return i < 0 || i >= this.length ? undefined : this[i];
      },
    });
  }

  if (typeof globalThis.structuredClone !== 'function') {
    globalThis.structuredClone = function (value) {
      return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
    };
  }

  // 老 Safari 没有 <dialog> 的 showModal，用 open 属性顶一下
  const DialogProto = window.HTMLDialogElement && window.HTMLDialogElement.prototype;
  if (DialogProto && typeof DialogProto.showModal !== 'function') {
    DialogProto.showModal = function () {
      this.setAttribute('open', '');
      document.body.classList.add('sfs-dialog-open');
    };
    DialogProto.show = DialogProto.showModal;
    DialogProto.close = function (value) {
      this.removeAttribute('open');
      this.returnValue = value ?? '';
      document.body.classList.remove('sfs-dialog-open');
    };
  }
})();
