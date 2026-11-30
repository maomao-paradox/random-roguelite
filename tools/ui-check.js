/* =========================================================
 * tools/ui-check.js — 界面层运行时校验（不开浏览器）
 * 用带事件派发的迷你 DOM 走一遍真实启动流程与各弹窗渲染，
 * 捕捉 null 引用、字段缺失一类只在 DOM 环境里才会暴露的错误。
 * 运行：node tools/ui-check.js
 * ========================================================= */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const FILES = [
  'src/config.js', 'src/utils.js', 'src/save.js', 'src/audio.js', 'src/player.js', 'src/enemy.js',
  'src/projectile.js', 'src/skill.js', 'src/reward.js', 'src/ui.js', 'src/main.js'
];

/* ---------------- 迷你 DOM ---------------- */
class Node {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.parentNode = null;
    this._text = '';
    this._html = '';
    this.style = {
      setProperty: function (k, v) { this[k] = v; },
      removeProperty: function (k) { delete this[k]; },
      getPropertyValue: function (k) { return this[k] === undefined ? '' : String(this[k]); }
    };
    this.dataset = {};
    this._class = new Set();
    this._ev = {};
    this.disabled = false;
    this.title = '';
    this.offsetWidth = 0;
    const self = this;
    this.classList = {
      add: function (c) { self._class.add(c); },
      remove: function (c) { self._class.delete(c); },
      toggle: function (c, on) {
        const want = on === undefined ? !self._class.has(c) : !!on;
        if (want) self._class.add(c); else self._class.delete(c);
        return want;
      },
      contains: function (c) { return self._class.has(c); }
    };
  }
  set innerHTML(v) { this._html = String(v); this.children = []; }
  get innerHTML() { return this._html; }
  set textContent(v) { this._text = v === undefined || v === null ? '' : String(v); this.children = []; }
  get textContent() { return this._text; }
  get className() { return Array.from(this._class).join(' '); }
  set className(v) {
    this._class = new Set(String(v || '').split(/\s+/).filter(Boolean));
  }
  appendChild(c) { this.children.push(c); c.parentNode = this; return c; }
  removeChild(c) { this.children = this.children.filter(function (x) { return x !== c; }); }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  addEventListener(type, fn) { (this._ev[type] = this._ev[type] || []).push(fn); }
  removeEventListener(type, fn) {
    if (this._ev[type]) this._ev[type] = this._ev[type].filter(function (f) { return f !== fn; });
  }
  dispatch(type, ev) {
    const event = Object.assign({
      type: type, target: this, clientX: 40, clientY: 40,
      stopPropagation: function () {}, preventDefault: function () {}
    }, ev || {});
    (this._ev[type] || []).forEach(function (fn) { fn(event); });
  }
  click() { this.dispatch('click'); }
  setAttribute() {}
  getBoundingClientRect() { return { width: 280, height: 200, left: 0, top: 0 }; }
  querySelector(sel) {
    const cls = sel.replace(/[.#]/g, '');
    return findNode(this, cls);
  }
  querySelectorAll(sel) {
    const out = [];
    walk(this, function (n) { if (n._class.has(sel.replace(/[.#]/g, ''))) out.push(n); });
    return out;
  }
}
function walk(node, fn) {
  fn(node);
  node.children.forEach(function (c) { walk(c, fn); });
}
function findNode(node, cls) {
  let found = null;
  walk(node, function (n) {
    if (!found && n._class.has(cls)) found = n;
  });
  return found;
}

/* 从 index.html 收集 id，为每个 id 造一个节点 */
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const ids = Array.from(html.matchAll(/id="([^"]+)"/g)).map(function (m) { return m[1]; });
const nodes = {};
ids.forEach(function (id) { nodes[id] = new Node(id === 'stage' ? 'canvas' : 'div'); });

/* canvas 的 2D 上下文桩 */
function makeCtx() {
  const noop = function () {};
  return {
    setTransform: noop, clearRect: noop, fillRect: noop, strokeRect: noop,
    beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, arc: noop,
    ellipse: noop, rect: noop, fill: noop, stroke: noop, save: noop, restore: noop,
    translate: noop, rotate: noop, scale: noop, fillText: noop,
    createRadialGradient: function () { return { addColorStop: noop }; },
    createLinearGradient: function () { return { addColorStop: noop }; },
    fillStyle: '', strokeStyle: '', lineWidth: 1, font: '', textAlign: '', globalAlpha: 1
  };
}
nodes.stage.getContext = function () { return makeCtx(); };
nodes.stage.clientWidth = 1280;
nodes.stage.clientHeight = 720;
nodes.stage.width = 1280;
nodes.stage.height = 720;

const sandbox = {
  console: console, Math: Math, Date: Date, JSON: JSON, Object: Object, Array: Array,
  String: String, Number: Number, Boolean: Boolean, Error: Error,
  isNaN: isNaN, parseInt: parseInt, parseFloat: parseFloat,
  setTimeout: function (fn) { return 0; }, clearTimeout: function () {},
  requestAnimationFrame: function () { return 0; }, cancelAnimationFrame: function () {},
  performance: { now: function () { return 0; } },
  devicePixelRatio: 1, innerWidth: 1280, innerHeight: 720,
  RG: {}
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
const winListeners = {};
sandbox.addEventListener = function (t, fn) { (winListeners[t] = winListeners[t] || []).push(fn); };
sandbox.removeEventListener = function () {};
sandbox.localStorage = {
  _s: {},
  getItem: function (k) { return this._s[k] === undefined ? null : this._s[k]; },
  setItem: function (k, v) { this._s[k] = String(v); },
  removeItem: function (k) { delete this._s[k]; }
};
sandbox.document = {
  readyState: 'complete', hidden: false,
  body: new Node('body'),
  addEventListener: (winListeners['doc'] = winListeners['doc'] || [], function (t, fn) { winListeners['doc'].push(fn); }),
  removeEventListener: function () {},
  getElementById: function (id) { return nodes[id] || null; },
  createElement: function (tag) { return new Node(tag); },
  createElementNS: function (ns, tag) { return new Node(tag); }
};
vm.createContext(sandbox);

/* ---------------- 加载（headless=false，走真实 boot） ---------------- */
let pass = 0;
const failures = [];
function check(name, fn) {
  try { fn(); pass++; console.log('  PASS  ' + name); }
  catch (e) { failures.push({ name: name, err: e }); console.log('  FAIL  ' + name + ' -> ' + e.message); }
}
function assert(c, m) { if (!c) throw new Error(m || 'assert'); }

FILES.forEach(function (rel) {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  vm.runInContext(code, sandbox, { filename: rel });
});
const RG = sandbox.RG;

console.log('\n[UI-1] 启动与菜单');
check('boot 成功：canvas / HUD / 菜单就绪', function () {
  assert(RG.game && RG.ui, 'RG 未初始化');
  assert(RG.game.state === 'MENU', '初始状态 ' + RG.game.state);
  assert(RG.game.view.w === 1280 && RG.game.view.h === 720, '视口 ' + JSON.stringify(RG.game.view));
  assert(nodes['screen-menu']._class.has('is-open'), '主菜单未打开');
  assert(nodes['record-line'].textContent.length > 0, '记录行未渲染');
});

console.log('\n[UI-2] 选职业');
check('点击开始 → 三张职业卡渲染', function () {
  nodes['btn-start'].click();
  assert(RG.game.state === 'CLASS_SELECT', '状态 ' + RG.game.state);
  assert(nodes['class-grid'].children.length === 3, '职业卡 ' + nodes['class-grid'].children.length);
  const first = nodes['class-grid'].children[0];
  assert(first._class.has('class-card'), '缺少 class-card 类');
  assert(first._class.has('is-selected'), '默认未选中');
});
check('重 roll 与切换职业', function () {
  const before = JSON.stringify(RG.game.classRolls);
  nodes['btn-reroll-class'].click();
  assert(nodes['btn-reroll-class'].disabled === true, '用尽后按钮未禁用');
  assert(before !== JSON.stringify(RG.game.classRolls), '重 roll 未改变结果');
  nodes['class-grid'].children[2].click();
  assert(RG.game.classSelected === 'mage', '点击未切换职业');
  assert(nodes['class-grid'].children[2]._class.has('is-selected'), '选中态未更新');
});

console.log('\n[UI-3] 进入战斗与 HUD');
check('确认职业 → HUD 生效并渲染进度条', function () {
  nodes['btn-confirm-class'].click();
  assert(RG.game.state === 'BATTLE', '状态 ' + RG.game.state);
  assert(nodes['hud']._class.has('is-on'), 'HUD 未显示');
  RG.sim.simulate(1 / 60);
  RG.ui.syncHUD(RG.game);
  assert(nodes['hud-wave'].textContent === '1', '波次显示 ' + nodes['hud-wave'].textContent);
  assert(nodes['hud-lv'].textContent === 'Lv.1', '等级显示');
  assert(/^\d+ \/ \d+$/.test(nodes['hp-text'].textContent), 'HP 文案 ' + nodes['hp-text'].textContent);
  assert(nodes['skill-bar'].children.length === 3, '技能槽 ' + nodes['skill-bar'].children.length);
});

console.log('\n[UI-4] 三选一');
check('升级 → 卡片 DOM 结构与稀有度属性', function () {
  const p = RG.game.player;
  p.exp = RG.U.expNeed(p.level);
  RG.sim.checkLevelUp();
  assert(RG.game.state === 'LEVEL_UP', '状态 ' + RG.game.state);
  const grid = nodes['offer-grid'];
  assert(grid.children.length >= 3, '卡片数 ' + grid.children.length);
  grid.children.forEach(function (card) {
    assert(card.dataset.rarity, '卡片缺 rarity');
    assert(card._class.has('card'), '缺 card 类');
    assert(card.children.length >= 4, '卡片内结构不足');
  });
  assert(nodes['btn-offer-reroll'].textContent.indexOf('×') > 0, '重掷按钮文案');
});
check('诅咒卡有专用样式与骷髅角标', function () {
  const p = RG.game.player;
  const g = RG.game;
  const curse = RG.reward.cardFrom('curse', RG.CURSES[0]);
  RG.ui.renderOffers({ player: p, offers: [curse, RG.reward.cardFrom('attr', RG.ATTR_UPGRADES[0]), RG.reward.cardFrom('skill', RG.SKILLS[0])], pendingLegend: 0 });
  const grid = nodes['offer-grid'];
  assert(grid.children[0]._class.has('is-curse'), '诅咒卡无 is-curse');
  assert(grid.children[0].children.length >= 2, '诅咒卡缺角标');
});
check('选卡 → 关闭弹窗回到战斗', function () {
  RG.ui.renderOffers(RG.game);
  nodes['offer-grid'].children[0].click();
  assert(RG.game.state === 'BATTLE' || RG.game.state === 'REPLACE', '状态 ' + RG.game.state);
});
check('重掷与跳过按钮可用', function () {
  const p = RG.game.player;
  p.exp = RG.U.expNeed(p.level);
  p.rerolls = 3;
  RG.sim.checkLevelUp();
  nodes['btn-offer-reroll'].click();
  const before = p.rerolls;
  nodes['btn-offer-reroll'].click();
  assert(p.rerolls < before, '重掷未扣次数');
  nodes['btn-offer-skip'].click();
  assert(RG.game.state === 'BATTLE', '跳过未回到战斗');
});

console.log('\n[UI-5] 商店与结算');
check('商店三件商品 + 关闭按钮', function () {
  const p = RG.game.player;
  p.gold = 200;
  RG.ui.renderShop({ player: p, shopOffers: RG.SHOP.slice(0, 3).map(function (s) { return Object.assign({}, s, { sold: false }); }) });
  assert(nodes['shop-grid'].children.length === 3, '商品数 ' + nodes['shop-grid'].children.length);
  assert(nodes['shop-gold'].textContent.indexOf('200') > 0, '金币文案');
  const buy = nodes['shop-grid'].children[0].children.filter(function (n) { return n.tagName === 'button'; })[0];
  assert(buy && buy.textContent.indexOf('购买') >= 0, '购买按钮缺失');
});
check('结算面板含属性 / 构筑 / 决策时间轴', function () {
  const g = RG.game;
  const p = g.player;
  p.collectibles.push(RG.COLLECTIBLES[0], RG.COLLECTIBLES[3]);
  p.curseStacks = 2;
  g.timeline = [{ level: 2, text: '选择「锐利之刃」' }, { level: 3, text: '选择「狂战之心」' }];
  g.recordInfo = { data: { bestWave: 7, bestLevel: 6 }, fresh: true };
  RG.ui.renderResult(g);
  const body = nodes['result-body'];
  const text = body.children.map(function (c) { return c._class.toString ? '' : ''; }).join('');
  assert(body.children.length >= 4, '结算区块不足 ' + body.children.length);
  const all = [];
  walk(body, function (n) { if (n._text) all.push(n._text); });
  assert(all.indexOf('最终属性') >= 0, '缺属性面板标题');
  assert(all.indexOf('关键决策') >= 0, '缺决策时间轴');
  assert(all.some(function (t) { return t.indexOf('诅咒 2 层') >= 0; }), '缺诅咒信息');
  assert(all.some(function (t) { return t.indexOf('新纪录') >= 0; }), '缺纪录行');
});
check('技能替换面板', function () {
  const g = RG.game;
  g.pendingReplace = RG.SKILLS[0];
  RG.ui.renderReplace(g);
  const expect = 1 + g.player.skills.length;
  assert(nodes['replace-slots'].children.length === expect, '替换槽 ' + nodes['replace-slots'].children.length + ' != ' + expect);
  assert(nodes['replace-title'].textContent.indexOf(RG.SKILLS[0].name) >= 0, '标题未带技能名');
});

console.log('\n[UI-6] 画布渲染不抛错');
check('带实体的完整一帧渲染', function () {
  const g = RG.game;
  g.state = 'BATTLE';
  for (let i = 0; i < 6; i++) {
    const e = RG.enemy.build(['slime', 'bat', 'skeleton', 'archer', 'mage', 'heavy'][i], 3, {});
    e.pos.x = i * 40 - 100; e.pos.y = 60;
    g.enemies.push(e);
  }
  g.projectiles.push({ kind: 'arrow', x: 0, y: 0, dir: 0, life: 1, r: 4, trail: [], owner: 'player', color: '#fff', len: 20, hit: [] });
  g.projectiles.push({ kind: 'fire', x: 10, y: 10, dir: 0, life: 1, r: 11, trail: [], owner: 'player', color: '#F97316', hit: [] });
  g.orbs.push({ x: 20, y: 20, vx: 0, vy: 0, value: 4, life: 5, r: 4 });
  RG.fx.slash(0, 0, 0, Math.PI / 4, 80, '#F97316', false);
  RG.fx.ring(0, 0, 60, '#F59E0B');
  RG.fx.burst(0, 0, '#E5484D', 8, 12);
  RG.fx.text(0, -20, '24', '#fff', 18, true);
  g.hurt = 0.2; g.shake = 5; g.curseFlash = 0.3; g.levelFlash = 0.2;
  g.player.stats.hp = g.player.stats.maxHp * 0.2;
  RG.sim.render();
  assert(true);
});

console.log('\n[UI-7] 音效开关');
check('右上角音效按钮已挂载并反映当前静音态', function () {
  const btn = nodes['btn-sound'];
  assert(btn, '缺少 #btn-sound');
  assert(RG.audio && RG.audio.mount, '音效模块未加载');
  assert(btn._class.has('is-muted') === RG.audio.isMuted(), '按钮静音态与模块不一致');
});
check('点击切换静音、刷新按钮并写入存档', function () {
  const btn = nodes['btn-sound'];
  const before = RG.audio.isMuted();
  btn.click();
  assert(RG.audio.isMuted() === !before, '点击未切换静音');
  assert(btn._class.has('is-muted') === !before, '按钮状态未刷新');
  const raw = sandbox.localStorage._s['rg_roguelite_audio_v1'];
  assert(raw && JSON.parse(raw).muted === !before, '静音状态未落盘');
  const t = nodes['toast-stack'].children[nodes['toast-stack'].children.length - 1];
  assert(t && t._text && t._text.indexOf('音效已') === 0, '缺少音效切换提示');
  btn.click();
  assert(RG.audio.isMuted() === before, '二次点击未恢复原状态');
  assert(btn._class.has('is-muted') === before, '二次点击后按钮状态不一致');
});

console.log('\n=========================================');
console.log('通过 ' + pass + ' 项，失败 ' + failures.length + ' 项');
if (failures.length) {
  failures.forEach(function (f) {
    console.log('\n[FAIL] ' + f.name);
    console.log(f.err && f.err.stack ? f.err.stack.split('\n').slice(0, 8).join('\n') : f.err);
  });
  process.exit(1);
}
console.log('界面层校验全部通过');
process.exit(0);
