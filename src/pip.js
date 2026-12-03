/* =========================================================
 * pip.js — 小窗摸鱼模式（Document Picture-in-Picture）
 * 把整个 #app 搬进一个始终置顶的系统小窗：
 *   · 小窗支持键盘 / 鼠标 / 触屏，不只是画面镜像
 *   · 主标签页被切走时不再自动暂停，主循环改由小窗的 rAF 驱动
 *   · 关闭小窗（右上角 × 或按钮）后原样搬回，并恢复原来的暂停逻辑
 * 仅 Chromium 116+（Chrome / Edge）支持，其余浏览器给出提示。
 * ========================================================= */
window.RG = window.RG || {};
RG.pip = (function () {
  /* 尺寸按「窗口外框」记录：Chromium 的 PiP 外框含 16×42 的标题栏 */
  const SIZE_KEY = 'rg_roguelite_pip_size_v2';
  const DEF_W = 636;
  const DEF_H = 422;
  const MIN_W = 376;
  const MIN_H = 282;
  const MAX_W = 996;
  const MAX_H = 762;

  let win = null;
  let opening = false;
  let closing = false;
  let appEl = null;
  let standbyEl = null;
  let resizeRaf = 0;
  let lastSize = loadSize();
  let adoptAt = 0;
  let shrinkAt = 0;
  let userSized = false;
  let shrinkBound = false;

  function api() {
    return window.documentPictureInPicture || null;
  }

  function supported() {
    const a = api();
    return !!(a && typeof a.requestWindow === 'function');
  }

  function isActive() {
    return !!(win && !win.closed) || opening;
  }

  function rafHost() {
    return (win && !win.closed) ? win : window;
  }

  function dpr() {
    return (win && !win.closed ? win.devicePixelRatio : window.devicePixelRatio) || 1;
  }

  function viewport() {
    const host = (win && !win.closed) ? win : window;
    return {
      w: host.innerWidth || 1280,
      h: host.innerHeight || 720
    };
  }

  function loadSize() {
    const fallback = { w: DEF_W, h: DEF_H };
    try {
      const raw = window.localStorage.getItem(SIZE_KEY);
      if (!raw) return fallback;
      const data = JSON.parse(raw);
      return {
        w: clampSize(data.w, MIN_W, MAX_W, DEF_W),
        h: clampSize(data.h, MIN_H, MAX_H, DEF_H)
      };
    } catch (e) {
      return fallback;
    }
  }

  function saveSize(w, h) {
    try {
      window.localStorage.setItem(SIZE_KEY, JSON.stringify({
        w: clampSize(w, MIN_W, MAX_W, DEF_W),
        h: clampSize(h, MIN_H, MAX_H, DEF_H)
      }));
    } catch (e) { /* 隐私模式等场景忽略 */ }
  }

  function clampSize(v, min, max, fallback) {
    const n = Number(v);
    if (!isFinite(n) || n <= 0) return fallback;
    return Math.round(Math.min(max, Math.max(min, n)));
  }

  /* ---------- 样式迁移 ---------- */
  function copyStyles(doc) {
    const head = doc.head || doc.documentElement;
    if (!head) return;

    /* 先内联一份当前样式表快照，保证小窗第一帧就有样式 */
    const rules = [];
    try {
      const sheets = document.styleSheets || [];
      for (let i = 0; i < sheets.length; i++) {
        let list = null;
        try { list = sheets[i].cssRules; } catch (e) { list = null; }   /* 跨域字体表跳过 */
        if (!list) continue;
        for (let j = 0; j < list.length; j++) {
          try { rules.push(list[j].cssText); } catch (e) { /* 忽略单条异常 */ }
        }
      }
    } catch (e) { /* 整体失败则退回 link 方案 */ }

    const base = doc.createElement('style');
    base.textContent =
      'html,body{height:100%;margin:0;padding:0;background:#0F1115;overflow:hidden;}' +
      'body{font-family:"Noto Sans SC",system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;color:#F3F4F6;}' +
      '#app{position:fixed;inset:0;}';
    head.appendChild(base);

    if (rules.length) {
      const snap = doc.createElement('style');
      snap.textContent = rules.join('\n');
      head.appendChild(snap);
    }

    /* 再挂原始样式表：字体等跨域资源仍能加载；本地 styles.css 已有快照时可跳过 */
    const links = document.querySelectorAll ? document.querySelectorAll('link[rel="stylesheet"]') : [];
    Array.prototype.forEach.call(links, function (link) {
      const raw = link.getAttribute('href') || link.href;
      if (!raw) return;
      if (rules.length && raw.indexOf('styles.css') >= 0) return;
      let abs = raw;
      try { abs = new URL(raw, document.baseURI).href; } catch (e) { return; }
      const clone = doc.createElement('link');
      clone.rel = 'stylesheet';
      clone.href = abs;
      head.appendChild(clone);
    });
  }

  /* ---------- 按钮状态 ---------- */
  function buttons() {
    /* #app 搬进小窗后，里面的按钮要用小窗文档查；返回按钮始终留在主窗口占位层 */
    const root = (appEl && appEl.ownerDocument) ? appEl.ownerDocument : document;
    return {
      float: root.getElementById('btn-pip'),
      menu: root.getElementById('btn-pip-menu'),
      pause: root.getElementById('btn-pause-pip'),
      back: document.getElementById('btn-pip-return')
    };
  }

  function syncButtons() {
    const b = buttons();
    const ok = supported();
    const on = !!(win && !win.closed);
    const busy = opening || closing;
    const en = !!(RG.i18n && RG.i18n.lang === 'en');

    if (b.float) {
      b.float.disabled = !ok || busy;
      b.float.classList.toggle('is-on', on);
      b.float.title = !ok ? (en ? 'This browser does not support always-on-top PiP (Chrome / Edge 116+)' : '当前浏览器不支持置顶小窗（需 Chrome / Edge 116+）')
        : (on ? (en ? 'Exit Miniwindow · Back to Main Window' : '退出小窗 · 回到大窗口') : (en ? 'Miniwindow · Always on Top' : '小窗模式 · 悬浮置顶'));
      b.float.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (b.menu) {
      b.menu.disabled = !ok || busy;
      b.menu.textContent = !ok ? (en ? 'Miniwindow (unsupported browser)' : '小窗模式（浏览器不支持）')
        : (opening ? (en ? 'Opening Miniwindow…' : '正在打开小窗…') : (on ? (en ? 'Exit Miniwindow' : '退出小窗') : (en ? 'Miniwindow' : '小窗模式')));
      b.menu.title = b.float ? b.float.title : '';
    }
    if (b.pause) {
      b.pause.disabled = !ok || busy;
      b.pause.textContent = !ok ? (en ? 'Miniwindow unavailable' : '小窗不可用')
        : (opening ? (en ? 'Opening Miniwindow…' : '正在打开小窗…') : (on ? (en ? 'Exit Miniwindow' : '退出小窗') : (en ? 'Continue in Miniwindow' : '小窗继续')));
      b.pause.title = b.float ? b.float.title : '';
    }
  }

  function notify(msg) {
    if (RG.ui && RG.ui.toast) RG.ui.toast(msg);
  }

  /* ---------- 打开 / 关闭 ---------- */
  function open(opts) {
    opts = opts || {};
    if (!supported()) {
      notify('当前浏览器不支持置顶小窗，请使用 Chrome / Edge 116 及以上版本');
      return;
    }
    if (win && !win.closed) {
      if (opts.resume && RG.api && RG.api.resume) RG.api.resume();
      return;
    }
    if (opening) return;

    opening = true;
    syncButtons();

    let req;
    try {
      req = api().requestWindow({
        width: lastSize.w,
        height: lastSize.h,
        preferInitialWindowPlacement: true
      });
    } catch (e) {
      opening = false;
      syncButtons();
      notify('小窗打开失败，请确认浏览器版本后重试');
      return;
    }

    Promise.resolve(req).then(function (pipWin) {
      opening = false;
      if (!pipWin) {
        syncButtons();
        return;
      }
      adopt(pipWin, opts);
    }).catch(function () {
      opening = false;
      syncButtons();
      notify('小窗打开失败，请确认浏览器允许画中画');
    });
  }

  function adopt(pipWin, opts) {
    win = pipWin;
    closing = false;
    adoptAt = Date.now();
    shrinkAt = 0;
    userSized = false;
    shrinkBound = false;

    const doc = pipWin.document;
    try { doc.title = document.title; } catch (e) { /* 忽略 */ }
    try {
      doc.documentElement.style.height = '100%';
      doc.body.className = ((document.body && document.body.className) || '') + ' pip-body pip-mode';
    } catch (e) { /* 忽略 */ }

    copyStyles(doc);

    if (standbyEl) standbyEl.hidden = false;
    if (appEl) {
      try { doc.body.appendChild(appEl); } catch (e) { /* 保留原窗口，避免游戏丢失 */ }
    }

    try { pipWin.focus(); } catch (e) { /* 忽略 */ }

    /* 键盘：小窗的 document 才是事件目标，必须重新挂一份 */
    if (RG.Input && RG.Input.attach) {
      try { RG.Input.attach(pipWin); } catch (e) { /* 忽略 */ }
    }
    if (RG.ui && RG.ui.bindWindow) {
      try { RG.ui.bindWindow(pipWin); } catch (e) { /* 忽略 */ }
    }

    pipWin.addEventListener('pagehide', onPageHide);
    pipWin.addEventListener('resize', onResize);
    doc.addEventListener('visibilitychange', onPipVisibility);

    /* 主循环改用小窗的 requestAnimationFrame：主标签页切走也不会停 */
    if (RG.sim && RG.sim.rebindLoop) RG.sim.rebindLoop();
    if (opts.resume && RG.api && RG.api.resume) RG.api.resume();

    onResize();
    /* 有些窗口在 append 后要等一帧才有正确的 clientWidth */
    try {
      pipWin.requestAnimationFrame(function () {
        if (RG.sim && RG.sim.resize) RG.sim.resize();
        if (RG.sim && RG.sim.render) RG.sim.render();
      });
    } catch (e) { /* 忽略 */ }

    bindShrink();
    syncButtons();
    notify('已进入小窗模式 · 点一下画面即缩成小窗，Esc 仍可暂停');
  }

  /* Chromium 会忽略 requestWindow 的宽高、按主窗口尺寸打开；
   * 用户第一次在小窗里点击 / 按键时已有用户手势，这时再缩到记忆尺寸。 */
  function bindShrink() {
    if (!win || win.closed || shrinkBound) return;
    shrinkBound = true;
    const tryShrink = function () {
      if (!win || win.closed || userSized || closing) return;
      const ow = win.outerWidth || win.innerWidth;
      const oh = win.outerHeight || win.innerHeight;
      if (Math.abs(ow - lastSize.w) < 12 && Math.abs(oh - lastSize.h) < 12) return;
      shrinkAt = Date.now();
      try {
        win.resizeTo(lastSize.w, lastSize.h);
        win.focus();
      } catch (e) { /* 没有用户手势时忽略，下一次按键/点击还会再试 */ }
    };
    try {
      /* 用 pointerup + 延迟：先让这一次点击/按键完整落到目标上，再缩窗。
       * 0ms 在部分 Chromium 版本会在 click 之前抢跑，导致「开始」这类按钮第一次点不动。 */
      win.addEventListener('pointerup', function () {
        setTimeout(tryShrink, 120);
      }, { once: true, capture: true });
      win.addEventListener('keydown', function () {
        setTimeout(tryShrink, 120);
      }, { once: true, capture: true });
    } catch (e) { /* 忽略 */ }
  }

  function close() {
    if (!win || win.closed) return;
    const pipWin = win;
    try { pipWin.close(); } catch (e) { /* 下面兜底还原 */ }
    /* 某些实现 close 不触发 pagehide，直接兜底；onPageHide 内部有幂等保护 */
    onPageHide();
  }

  function toggle() {
    if (win && !win.closed) close();
    else open();
  }

  function onPageHide() {
    if (closing || !win) return;
    closing = true;
    const pipWin = win;
    try {
      /* 只保存用户亲手拖过的尺寸；否则 Chromium 默认的「主窗口大小」会覆盖 636×422 */
      if (userSized) saveSize(pipWin.outerWidth || lastSize.w, pipWin.outerHeight || lastSize.h);
    } catch (e) { /* 忽略 */ }

    win = null;
    if (resizeRaf && pipWin && pipWin.cancelAnimationFrame) {
      try { pipWin.cancelAnimationFrame(resizeRaf); } catch (e) { /* 忽略 */ }
    }
    resizeRaf = 0;

    if (RG.Input && RG.Input.clear) {
      try { RG.Input.clear(); } catch (e) { /* 忽略 */ }
    }

    /* 搬回原窗口：优先放回占位提示后面，保持原来的文档顺序 */
    if (appEl) {
      try {
        if (standbyEl && standbyEl.parentNode === document.body) {
          document.body.insertBefore(appEl, standbyEl.nextSibling);
        } else {
          document.body.appendChild(appEl);
        }
      } catch (e) { /* 忽略 */ }
    }
    if (standbyEl) standbyEl.hidden = true;

    closing = false;
    if (RG.sim && RG.sim.resize) RG.sim.resize();
    if (RG.sim && RG.sim.render) RG.sim.render();

    /* 主标签页仍在别的网页后面 → 回到原来的「切走即暂停」，避免小窗关闭后角色被白白打死 */
    if (document.hidden && RG.game && RG.game.state === 'BATTLE') {
      if (RG.api && RG.api.togglePause) RG.api.togglePause();
    } else if (RG.sim && RG.sim.rebindLoop) {
      RG.sim.rebindLoop();
    }

    syncButtons();
  }

  function onResize() {
    if (!win || win.closed) return;
    try {
      const now = Date.now();
      /* 打开后 0.8s 内的是窗口自身初始化，不算用户改尺寸；
       * 我们自己缩窗后的 0.6s 内也不算，避免把默认尺寸写进存档。 */
      if (!userSized && now - adoptAt > 800 && now - shrinkAt > 600) {
        userSized = true;
        lastSize = {
          w: clampSize(win.outerWidth || win.innerWidth, MIN_W, MAX_W, DEF_W),
          h: clampSize(win.outerHeight || win.innerHeight, MIN_H, MAX_H, DEF_H)
        };
        saveSize(lastSize.w, lastSize.h);
      }
      if (resizeRaf && win.cancelAnimationFrame) win.cancelAnimationFrame(resizeRaf);
      resizeRaf = win.requestAnimationFrame(function () {
        resizeRaf = 0;
        if (!win) return;
        if (RG.sim && RG.sim.resize) RG.sim.resize();
        if (RG.sim && RG.sim.render) RG.sim.render();
      });
    } catch (e) {
      if (RG.sim && RG.sim.resize) RG.sim.resize();
    }
  }

  function onPipVisibility() {
    if (!win || closing) return;
    if (win.document.hidden && RG.game && RG.game.state === 'BATTLE') {
      if (RG.api && RG.api.togglePause) RG.api.togglePause();
    }
  }

  /* ---------- 初始化 ---------- */
  function init() {
    appEl = document.getElementById('app');
    standbyEl = document.getElementById('pip-standby');
    if (standbyEl) standbyEl.hidden = true;

    const b = buttons();
    const bind = function (node, mode) {
      if (!node || !node.addEventListener) return;
      node.addEventListener('click', function () {
        if (!supported()) {
          notify('当前浏览器不支持置顶小窗，请使用 Chrome / Edge 116 及以上版本');
          return;
        }
        if (mode === 'pause' && !(win && !win.closed)) open({ resume: true });
        else toggle();
      });
    };
    bind(b.float, 'float');
    bind(b.menu, 'menu');
    bind(b.pause, 'pause');

    if (b.back && b.back.addEventListener) {
      b.back.addEventListener('click', function () { close(); });
    }

    syncButtons();
  }

  return {
    init: init,
    supported: supported,
    isActive: isActive,
    open: open,
    close: close,
    toggle: toggle,
    rafHost: rafHost,
    dpr: dpr,
    viewport: viewport
  };
})();
