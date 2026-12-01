/* =========================================================
 * utils.js — 随机、向量、几何、格式化（15.6）
 * ========================================================= */
window.RG = window.RG || {};

RG.U = (function () {
  function rand() { return Math.random(); }
  function randFloat(a, b) { return a + Math.random() * (b - a); }
  function randInt(a, b) { return a + Math.floor(Math.random() * (b - a + 1)); }
  function chance(p) { return Math.random() < p; }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function weightedPick(items, weightFn) {
    if (!items.length) return null;
    const ws = items.map(weightFn);
    const total = ws.reduce(function (a, b) { return a + b; }, 0);
    if (total <= 0) return pick(items);
    let r = Math.random() * total;
    for (let i = 0; i < items.length; i++) {
      r -= ws[i];
      if (r <= 0) return items[i];
    }
    return items[items.length - 1];
  }

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function round(v) { return Math.round(v); }
  function dist(ax, ay, bx, by) { return Math.hypot(ax - bx, ay - by); }
  function dist2(ax, ay, bx, by) { const dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; }
  function norm(x, y) {
    const l = Math.hypot(x, y) || 1;
    return { x: x / l, y: y / l };
  }
  function angleTo(ax, ay, bx, by) { return Math.atan2(by - ay, bx - ax); }
  /* a 到 b 的最小夹角（弧度，0~PI） */
  function angleDiff(a, b) {
    let d = Math.abs(a - b) % (Math.PI * 2);
    if (d > Math.PI) d = Math.PI * 2 - d;
    return d;
  }
  /* 点是否落在以 (x,y) 为顶点、朝向 dir、半张角 half、半径 r 的扇形内 */
  function inCone(px, py, cx, cy, dir, half, r) {
    const d = dist(px, py, cx, cy);
    if (d > r) return false;
    if (d < 1) return true;
    return angleDiff(angleTo(cx, cy, px, py), dir) <= half;
  }

  function uid(prefix) {
    RG._uid = (RG._uid || 0) + 1;
    return (prefix || 'e') + '_' + RG._uid;
  }

  function fmt(n) {
    if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
    if (n >= 10000) return (n / 10000).toFixed(1) + '万';
    return String(Math.round(n));
  }

  function pct(v, digits) {
    return (v * 100).toFixed(digits === undefined ? 0 : digits) + '%';
  }

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }

    return a;
  }

  /* 升到下一级所需经验（6） */
  function expNeed(level) {
    return Math.floor(RG.CFG.levelBase * Math.pow(RG.CFG.levelGrowth, level - 1));
  }

  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }

  /* 点到线段的距离：冲撞走廊判定用 */
  function pointSegDist(px, py, ax, ay, bx, by) {
    const abx = bx - ax, aby = by - ay;
    const len2 = abx * abx + aby * aby;
    if (len2 <= 0.0001) return dist(px, py, ax, ay);
    let t = ((px - ax) * abx + (py - ay) * aby) / len2;
    t = clamp(t, 0, 1);
    return dist(px, py, ax + abx * t, ay + aby * t);
  }

  return {
    rand: rand, randFloat: randFloat, randInt: randInt, chance: chance, pick: pick,
    weightedPick: weightedPick, clamp: clamp, round: round, dist: dist, dist2: dist2,
    norm: norm, angleTo: angleTo, angleDiff: angleDiff, inCone: inCone, uid: uid,
    fmt: fmt, pct: pct, shuffle: shuffle, expNeed: expNeed, easeOutCubic: easeOutCubic,
    pointSegDist: pointSegDist
  };
})();
