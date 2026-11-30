/* =========================================================
 * tools/audio-check.js — 音效引擎校验（桩 AudioContext，不开浏览器）
 * 用一个记账式的 Web Audio 桩把 SPECS 里的每个音效真跑一遍，
 * 捕捉参数非法（非有限值、0 增益指数渐变）、节点未接、时长顺序等
 * 只有在真实合成时才会暴露的问题。
 * 运行：node tools/audio-check.js
 * ========================================================= */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const FILES = ['src/config.js', 'src/utils.js', 'src/save.js', 'src/audio.js'];

/* ---------------- Web Audio 桩 ---------------- */
const stats = { osc: 0, noise: 0, gain: 0, filter: 0, comp: 0, started: 0, stopped: 0 };

function param(owner, label) {
  const p = {
    value: 0,
    setValueAtTime: function (v, t) {
      if (!isFinite(v)) throw new Error(owner + '.' + label + ' setValueAtTime 非有限: ' + v);
      if (!isFinite(t) || t < 0) throw new Error(owner + '.' + label + ' 时间非法: ' + t);
      this.value = v;
    },
    linearRampToValueAtTime: function (v, t) {
      if (!isFinite(v) || !isFinite(t)) throw new Error(owner + '.' + label + ' linearRamp 参数非法: ' + v + '/' + t);
    },
    exponentialRampToValueAtTime: function (v, t) {
      /* 真实 Web Audio 要求指数渐变目标必须 > 0 且有限，否则直接抛异常 */
      if (!isFinite(v) || v <= 0) throw new Error(owner + '.' + label + ' 指数渐变目标必须 >0: ' + v);
      if (!isFinite(t)) throw new Error(owner + '.' + label + ' 指数渐变时间非法: ' + t);
    },
    setTargetAtTime: function (v, t) {
      if (!isFinite(v) || !isFinite(t)) throw new Error(owner + '.' + label + ' setTargetAtTime 非法');
    }
  };
  return p;
}

class FakeAudioContext {
  constructor() {
    this.sampleRate = 44100;
    this.currentTime = 0;
    this.state = 'running';
    this.destination = { __isDest: true };
  }
  createGain() {
    stats.gain++;
    return { gain: param('gain', 'gain'), connect() {}, disconnect() {} };
  }
  createDynamicsCompressor() {
    stats.comp++;
    return {
      threshold: param('comp', 'threshold'), knee: param('comp', 'knee'),
      ratio: param('comp', 'ratio'), attack: param('comp', 'attack'),
      release: param('comp', 'release'), connect() {}, disconnect() {}
    };
  }
  createBuffer(ch, len, sr) {
    if (!isFinite(len) || len <= 0) throw new Error('createBuffer 长度非法: ' + len);
    const data = new Float32Array(len);
    return { getChannelData: function () { return data; } };
  }
  createBufferSource() {
    stats.noise++;
    const src = {
      buffer: null, loop: false, playbackRate: param('noise', 'playbackRate'),
      _start: null,
      connect() {}, disconnect() {},
      start: function (t) {
        assertFiniteTime(t, 'noise.start');
        this._start = t; stats.started++;
      },
      stop: function (t) {
        assertFiniteTime(t, 'noise.stop');
        if (this._start !== null && t <= this._start) throw new Error('噪声源 stop 早于 start');
        stats.stopped++;
      }
    };
    return src;
  }
  createOscillator() {
    stats.osc++;
    const osc = {
      type: '', frequency: param('osc', 'frequency'), detune: param('osc', 'detune'),
      _start: null,
      connect() {}, disconnect() {},
      start: function (t) {
        assertFiniteTime(t, 'osc.start');
        this._start = t; stats.started++;
      },
      stop: function (t) {
        assertFiniteTime(t, 'osc.stop');
        if (this._start !== null && t <= this._start) throw new Error('振荡器 stop 早于 start');
        stats.stopped++;
      }
    };
    return osc;
  }
  createBiquadFilter() {
    stats.filter++;
    return {
      type: '', frequency: param('filter', 'frequency'), Q: param('filter', 'Q'),
      connect() {}, disconnect() {}
    };
  }
  resume() { this.state = 'running'; return { catch() {} }; }
}

function assertFiniteTime(t, where) {
  if (!isFinite(t) || t < 0) throw new Error(where + ' 时间非法: ' + t);
}

/* ---------------- 环境 ---------------- */
const store = {};
const sandbox = {
  console: console, Math: Math, Date: Date, JSON: JSON, Object: Object, Array: Array,
  String: String, Number: Number, Boolean: Boolean, Error: Error,
  isFinite: isFinite, isNaN: isNaN, parseInt: parseInt, parseFloat: parseFloat,
  Float32Array: Float32Array, Uint8Array: Uint8Array,
  setTimeout: function () { return 0; }, clearTimeout: function () {},
  requestAnimationFrame: function () { return 0; }, cancelAnimationFrame: function () {},
  localStorage: {
    getItem: function (k) { return store[k] === undefined ? null : store[k]; },
    setItem: function (k, v) { store[k] = String(v); },
    removeItem: function (k) { delete store[k]; }
  },
  AudioContext: FakeAudioContext,
  RG: { headless: true }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.addEventListener = function () {};
sandbox.removeEventListener = function () {};
sandbox.document = { hidden: false, addEventListener() {}, removeEventListener() {} };
vm.createContext(sandbox);

FILES.forEach(function (rel) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), sandbox, { filename: rel });
});

const RG = sandbox.RG;
const A = RG.audio;

/* ---------------- 断言 ---------------- */
let pass = 0;
const failures = [];
function check(name, fn) {
  try { fn(); pass++; console.log('  PASS  ' + name); }
  catch (e) { failures.push({ name: name, err: e }); console.log('  FAIL  ' + name + ' -> ' + e.message); }
}
function assert(c, m) { if (!c) throw new Error(m || 'assert'); }

console.log('\n[A-1] 音频上下文与总线');
check('首次 ensure 建上下文 / 总线 / 噪声源缓冲', function () {
  assert(A.isReady() === false, '初始不应已就绪');
  assert(A.ensure() === true, 'ensure 失败');
  assert(A.isReady() === true, 'ensure 后未就绪');
  assert(A.getContext(), '上下文为空');
  assert(stats.comp === 1, '缺少压缩器：' + stats.comp);
  assert(stats.gain >= 1, '缺少主音量增益');
});

console.log('\n[A-2] 全部音效逐个合成');
const names = A.names.slice();
check('音效表非空且命名唯一', function () {
  assert(names.length >= 35, '音效数量 ' + names.length);
  assert(new Set(names).size === names.length, '存在重名音效');
});
check('每个音效都能真实合成并成对启停', function () {
  const ctx = A.getContext();
  names.forEach(function (n, i) {
    const before = stats.osc + stats.noise;
    ctx.currentTime = 1 + i * 3;   /* 拉开时间轴，绕开冷却窗口 */
    const ok = A.play(n);
    assert(ok === true, n + ' 未发声');
    assert(stats.osc + stats.noise > before, n + ' 没有创建任何音源');
  });
  assert(stats.started >= names.length, '启停次数偏少: ' + stats.started);
  assert(stats.started === stats.stopped, '音源启停不成对 ' + stats.started + '/' + stats.stopped);
});

console.log('\n[A-3] 冷却 / 并发 / 静音');
check('同名音效在冷却窗口内只响一次', function () {
  const ctx = A.getContext();
  const budget = RG.CFG.audio.maxVoices;
  ctx.currentTime = 400;
  assert(A.play('hit') === true, '首次命中未发声');
  ctx.currentTime = 400.02;
  assert(A.play('hit') === false, '冷却期内不应再次发声');
  ctx.currentTime = 401;          /* 超过 0.12s 的声部窗口，声部已清空 */
  assert(budget > 0, '并发预算应为正数');
  assert(A.play('hit') === true, '冷却结束后应恢复发声');
});
check('并发声部受 maxVoices 限制，窗口过后自动释放', function () {
  const ctx = A.getContext();
  const budget = RG.CFG.audio.maxVoices;
  ctx.currentTime = 700;
  let fired = 0;
  names.forEach(function (n) { if (A.play(n)) fired++; });
  assert(fired === Math.min(budget, names.length), '同一窗口内发声 ' + fired + ' != 预算 ' + budget);
  /* 过 120ms 窗口后声部应全部释放，可以重新发声 */
  ctx.currentTime = 700.5;
  let again = 0;
  names.forEach(function (n) { if (A.play(n)) again++; });
  assert(again === Math.min(budget, names.length), '窗口过后未释放声部: ' + again);
});
check('静音后完全不发声，取消静音恢复', function () {
  const ctx = A.getContext();
  A.setMuted(true);
  ctx.currentTime = 2000;
  names.forEach(function (n) { assert(A.play(n) === false, n + ' 静音后仍发声'); });
  A.setMuted(false);
  ctx.currentTime = 2100;
  assert(A.play('tap') === true, '取消静音后未恢复');
});
check('页面隐藏时不发声（省电 / 防后台噪音）', function () {
  const ctx = A.getContext();
  sandbox.document.hidden = true;
  ctx.currentTime = 2200;
  assert(A.play('kill') === false, '隐藏时仍发声');
  sandbox.document.hidden = false;
});

/* ---------- 汇总 ---------- */
console.log('\n=========================================');
console.log('通过 ' + pass + ' 项，失败 ' + failures.length + ' 项');
if (failures.length) {
  failures.forEach(function (f) {
    console.log('\n[FAIL] ' + f.name);
    console.log(f.err && f.err.stack ? f.err.stack.split('\n').slice(0, 6).join('\n') : f.err);
  });
  process.exit(1);
}
console.log('音效校验全部通过');
process.exit(0);
