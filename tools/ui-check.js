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
  'src/config.js', 'src/i18n.js', 'src/utils.js', 'src/save.js', 'src/audio.js', 'src/player.js', 'src/enemy.js',
  'src/crate.js', 'src/wall.js', 'src/projectile.js', 'src/skill.js', 'src/reward.js', 'src/ui.js', 'src/pip.js', 'src/effects.js', 'src/main.js'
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
    translate: noop, rotate: noop, scale: noop, fillText: noop, setLineDash: noop,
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
check('首页四档难度：普通默认高亮，可切换并回写 game', function () {
  const grid = nodes['difficulty-grid'];
  assert(grid, '缺少难度网格');
  assert(grid.children.length === 4, '难度卡数量 ' + grid.children.length);
  const names = grid.children.map(function (c) {
    return c.children[0].textContent;
  });
  assert(names.join(',') === '普通,困难,噩梦,地狱', '难度名称 ' + names.join(','));
  assert(grid.children[0]._class.has('is-on'), '默认未高亮普通');
  assert(RG.game.difficultyId === 'normal', '默认难度 ' + RG.game.difficultyId);
  const hell = grid.children[3];
  hell.click();
  assert(RG.game.difficultyId === 'hell', '点击地狱未切换，当前 ' + RG.game.difficultyId);
  assert(RG.game.difficulty.statMult === 2, '地狱倍率 ' + RG.game.difficulty.statMult);
  assert(grid.children[3]._class.has('is-on'), '地狱卡未高亮');
  assert(!grid.children[0]._class.has('is-on'), '普通卡仍高亮');
  grid.children[0].click();
  assert(RG.game.difficultyId === 'normal', '切回普通失败，当前 ' + RG.game.difficultyId);
});
check('首页游玩模式：标准模式默认，超越生死模式可选', function () {
  const grid = nodes['mode-grid'];
  assert(grid && grid.children.length === 2, '游玩模式卡片数量异常');
  assert(grid.children[0].children[0].textContent === '标准模式' && grid.children[0]._class.has('is-on'),
    '标准模式应为默认选项');
  assert(grid.children[1].children[0].textContent === '超越生死', '缺少超越生死模式');
  grid.children[1].click();
  assert(RG.game.modeId === 'beyond_life_death', '选择超越生死模式未更新游戏状态');
  assert(nodes['mode-grid'].children[1]._class.has('is-on'), '超越生死模式未显示选中态');
  nodes['mode-grid'].children[0].click();
  assert(RG.game.modeId === 'standard' && nodes['mode-grid'].children[0]._class.has('is-on'),
    '切回标准模式失败');
});

console.log('\n[UI-1.5] 图鉴预览与禁用');
check('主菜单右上角：藏品 / 诅咒各 6 格，未解锁为黑 ?', function () {
  const grid = nodes['codex-preview-grid'];
  assert(grid && grid.children.length === 2, '预览行数 ' + (grid ? grid.children.length : 'null'));
  const colStrip = grid.children[0].children[1];
  const curStrip = grid.children[1].children[1];
  assert(colStrip.children.length === 6, '藏品预览格数 ' + colStrip.children.length);
  assert(curStrip.children.length === 6, '诅咒预览格数 ' + curStrip.children.length);
  assert(colStrip.children[0].textContent === '?', '未解锁藏品应显示 ?');
  assert(colStrip.children[0]._class.has('is-locked'), '未解锁藏品缺 is-locked');
  assert(nodes['codex-progress'].textContent.indexOf('藏品 0 / 59') >= 0, '进度文案 ' + nodes['codex-progress'].textContent);
  assert(nodes['codex-ban-summary'].textContent === '禁用 0 / 3 · 0 / 3', '禁用摘要 ' + nodes['codex-ban-summary'].textContent);
});

check('图鉴面板：锁定卡片无参数 / 无禁用按钮，标签页可切换', function () {
  nodes['btn-codex-open'].click();
  assert(RG.game.state === 'CODEX', '打开图鉴后状态 ' + RG.game.state);
  assert(nodes['screen-codex']._class.has('is-open'), '图鉴面板未打开');
  const grid = nodes['codex-grid'];
  assert(grid.children.length === RG.COLLECTIBLES.length, '藏品卡片数 ' + grid.children.length);
  const locked = grid.children[0];
  assert(locked._class.has('is-locked'), '首张应为锁定卡');
  assert(locked.children[0].textContent === '?', '锁定卡图标 ' + locked.children[0].textContent);
  assert(!findNode(locked, 'codex-lines'), '锁定卡不应展示参数');
  assert(!findNode(locked, 'codex-ban-btn'), '锁定卡不应有禁用按钮');
  nodes['codex-tabs'].children[1].click();
  assert(grid.children.length === RG.CURSES.length, '诅咒卡片数 ' + grid.children.length);
  assert(nodes['codex-tabs'].children[1]._class.has('is-on'), '诅咒标签页未高亮');
  nodes['btn-codex-close'].click();
  assert(RG.game.state === 'MENU', '关闭图鉴后状态 ' + RG.game.state);
});

check('已解锁卡片可查看参数并禁用 / 取消禁用', function () {
  RG.Save.unlockItem('collectible', 'vamp_fang');
  RG.ui.renderCodexPreview();
  nodes['btn-codex-open'].click();
  const grid = nodes['codex-grid'];
  assert(grid.children[0].dataset.id === 'vamp_fang', '已解锁藏品未排到首位');
  assert(findNode(grid.children[0], 'codex-lines'), '已解锁卡片缺参数');
  const ban = findNode(grid.children[0], 'codex-ban-btn');
  assert(ban && ban.textContent === '禁用', '禁用按钮缺失');
  ban.click();
  assert(RG.Save.isBanned('collectible', 'vamp_fang'), '点击后未写入禁用');
  assert(nodes['codex-ban-line'].textContent.indexOf('禁用藏品 1 / 3') >= 0, '禁用计数未更新');
  const again = findNode(grid.children[0], 'codex-ban-btn');
  assert(again && again.textContent === '取消禁用', '按钮未切换为取消禁用');
  again.click();
  assert(!RG.Save.isBanned('collectible', 'vamp_fang'), '取消禁用未生效');
  nodes['btn-codex-close'].click();
  sandbox.localStorage.removeItem(RG.Save.KEY);
  RG.ui.renderMenu();
});

console.log('\n[UI-1.6] 首页角色技能预览');
check('点击技能预览：三职业 + 6 Boss 标签 / 4 只史莱姆 / 主动立即施放 / 返回首页', function () {
  nodes['btn-preview'].click();
  const g = RG.game;
  assert(g.state === 'PREVIEW', '打开预览后状态 ' + g.state);
  assert(nodes['screen-preview']._class.has('is-open'), '预览屏未打开');
  assert(!nodes['screen-menu']._class.has('is-open'), '主菜单未隐藏');
  const tabCount = 3 + Object.keys(RG.BOSSES).length;
  assert(nodes['preview-tabs'].children.length === tabCount,
    '标签数应为 3 职业 + 6 Boss，实际 ' + nodes['preview-tabs'].children.length);
  assert(nodes['preview-tabs'].children[0]._class.has('is-on'), '默认职业标签未高亮');
  const skillCount = RG.SKILLS.filter(function (s) { return s.cls === 'melee'; }).length;
  assert(nodes['preview-skills'].children.length === skillCount, '战士技能卡 ' + nodes['preview-skills'].children.length);
  assert(nodes['preview-stat'].textContent.indexOf('第 1 波') >= 0 &&
    nodes['preview-stat'].textContent.indexOf('HP 30') >= 0 &&
    nodes['preview-stat'].textContent.indexOf('ATK 5') >= 0, '数值行 ' + nodes['preview-stat'].textContent);
  assert(nodes['preview-count'].textContent === '史莱姆 4 / 4', '计数行 ' + nodes['preview-count'].textContent);
  assert(g.enemies.length === 4, '预览敌人 ' + g.enemies.length);
  assert(nodes['preview-elements'].querySelectorAll('.preview-element').length === 7,
    '主动技能应提供无派系和六种元素选项');

  nodes['preview-tabs'].children[1].click();
  assert(g.preview.classId === 'archer', '未切到游侠预览');
  assert(g.enemies.length === 4, '切职业后敌人 ' + g.enemies.length);
  assert(nodes['preview-tabs'].children[1]._class.has('is-on'), '游侠标签未高亮');
  const archerCount = RG.SKILLS.filter(function (s) { return s.cls === 'archer'; }).length;
  assert(nodes['preview-skills'].children.length === archerCount, '游侠技能卡 ' + nodes['preview-skills'].children.length);

  g.projectiles.length = 0;
  const multi = nodes['preview-skills'].children.filter(function (c) { return c.dataset.skill === 'multi_shot'; })[0];
  assert(multi, '游侠预览缺少多重射击卡');
  multi.click();
  assert(g.projectiles.length > 0, '点击主动技能后没有生成弹体');
  assert(g.preview.selectedSkill === 'multi_shot', '点击后没有选中技能');
  assert(nodes['preview-detail'].textContent.indexOf('多重射击') >= 0, '详情行 ' + nodes['preview-detail'].textContent);
  const lightning = nodes['preview-elements'].children.filter(function (option) {
    return option.dataset.element === 'lightning';
  })[0];
  assert(lightning, '技能元素选项缺少雷派系');
  lightning.click();
  assert(g.preview.elementId === 'lightning' && g.player.elementAffinity.id === 'lightning',
    '切换雷派系后演示角色未应用元素');
  assert(nodes['preview-elements'].children.filter(function (option) {
    return option.dataset.element === 'lightning';
  })[0]._class.has('is-on'), '当前元素选项未高亮');

  /* Boss 标签：技能卡来自 boss.skillIds，临时施法者不计入 4 只史莱姆靶子 */
  const bossTab = nodes['preview-tabs'].children.filter(function (c) { return c.dataset.cls === 'boss:heavy'; })[0];
  assert(bossTab, '缺少重装统领 Boss 标签');
  assert(bossTab._class.has('is-boss'), 'Boss 标签缺少 is-boss 标记');
  bossTab.click();
  assert(g.preview.bossId === 'heavy', '未切到重装统领预览');
  assert(nodes['preview-skills'].children.length === RG.BOSSES.heavy.skillIds.length,
    'Boss 技能卡数 ' + nodes['preview-skills'].children.length);
  assert(nodes['preview-skills'].children[0].dataset.bossSkill === RG.BOSSES.heavy.skillIds[0],
    'Boss 技能卡未带 bossSkill 标记');
  assert(g.enemies.filter(function (e) { return !e.dead && e.previewCaster; }).length === 1,
    'Boss 预览应存在 1 个临时施法者');
  assert(g.enemies.filter(function (e) { return !e.dead && !e.previewCaster; }).length === 4,
    'Boss 预览靶子应仍为 4 只史莱姆');
  assert(nodes['preview-count'].textContent === '史莱姆 4 / 4', 'Boss 预览计数 ' + nodes['preview-count'].textContent);
  assert(nodes['preview-elements'].children.length === 0, 'Boss 技能不应显示玩家派系选项');

  nodes['btn-preview-close'].click();
  assert(g.state === 'MENU', '关闭预览后状态 ' + g.state);
  assert(nodes['screen-menu']._class.has('is-open'), '关闭后主菜单未恢复');
  assert(!nodes['screen-preview']._class.has('is-open'), '关闭后预览屏仍打开');
  assert(g.player === null && g.enemies.length === 0, '关闭后没有释放预览实体');
});console.log('\n[UI-2] 选职业');
check('点击开始 → 三张职业卡渲染', function () {
  nodes['btn-start'].click();
  assert(RG.game.state === 'CLASS_SELECT', '状态 ' + RG.game.state);
  assert(nodes['class-grid'].children.length === 3, '职业卡 ' + nodes['class-grid'].children.length);
  const first = nodes['class-grid'].children[0];
  assert(first._class.has('class-card'), '缺少 class-card 类');
  assert(first._class.has('is-selected'), '默认未选中');
});
check('职业卡不预置被动，三职业新被动都在技能池里', function () {
  nodes['class-grid'].children.forEach(function (card) {
    let hasInnate = false;
    walk(card, function (n) { if (n._class.has('class-innate')) hasInnate = true; });
    assert(!hasInnate, '职业卡仍带常驻被动');
  });
  ['melee', 'archer', 'mage'].forEach(function (cls) {
    const pas = RG.SKILLS.filter(function (s) { return s.cls === cls && s.type === 'passive'; });
    assert(pas.length >= 3, cls + ' 技能池被动不足 3 个：' + pas.length);
  });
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
check('升级池固定 3 张：无额外卡、无藏品 / 诅咒，并提示新来源', function () {
  const p = RG.game.player;
  p.skills = [];
  RG.ui.renderOffers({
    player: p, pendingLegend: 0,
    offers: [
      RG.reward.cardFrom('attr', RG.ATTR_UPGRADES[0]),
      RG.reward.cardFrom('attr', RG.ATTR_UPGRADES[3]),
      RG.reward.cardFrom('skill', RG.SKILLS[0])
    ]
  });
  const grid = nodes['offer-grid'];
  assert(grid.children.length === 3, '卡片数 ' + grid.children.length);
  for (let i = 0; i < grid.children.length; i++) {
    assert(!grid.children[i]._class.has('is-bonus'), '第 ' + (i + 1) + ' 张卡仍带额外卡样式');
  }
  const note = nodes['offer-note'].textContent;
  assert(note.indexOf('开局只有普攻') >= 0, '缺开局提示：' + note);
  assert(note.indexOf('藏品 / 诅咒来自波间事件') >= 0, '缺藏品/诅咒来源提示：' + note);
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
  g.recordInfo = { data: { bestWave: 7, bestLevel: 6 }, fresh: true, shardsEarned: 18, totalShards: 22 };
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
  assert(all.some(function (t) { return t.indexOf('命运碎片 +18') >= 0 && t.indexOf('累计 22') >= 0; }), '缺碎片结算行');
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
  const box = RG.crate.build(3);
  box.pos.x = 120; box.pos.y = -60; box.flash = 0.05;
  g.crates.push(box);
  const box2 = RG.crate.build(2);
  box2.pos.x = -160; box2.pos.y = 90; box2.holdT = RG.CFG.crate.openTime * 0.75; box2.inRange = true;
  g.crates.push(box2);

  /* Boss 预警（冲撞走廊 + 震地圆圈）也要能画 */
  const bossC = RG.enemy.build('heavy', 5, { boss: true });
  bossC.pos.x = -60; bossC.pos.y = -80;
  bossC.bossState.cur = 'charge';
  bossC.bossState.phase = 'telegraph';
  bossC.bossState.total = 0.7;
  bossC.bossState.timer = 0.3;
  bossC.bossState.dir = 0;
  g.enemies.push(bossC);
  const bossS = RG.enemy.build('heavy', 5, { boss: true });
  bossS.pos.x = 300; bossS.pos.y = 160;
  bossS.bossState.cur = 'slam';
  bossS.bossState.phase = 'telegraph';
  bossS.bossState.total = 0.9;
  bossS.bossState.timer = 0.6;
  g.enemies.push(bossS);
  RG.fx.slash(0, 0, 0, Math.PI / 4, 80, '#F97316', false);
  RG.fx.ring(0, 0, 60, '#F59E0B');
  RG.fx.burst(0, 0, '#E5484D', 8, 12);
  RG.fx.text(0, -20, '24', '#fff', 18, true);
  /* 新技能视觉：连锁闪电折线 / 猎手印记 / 法力护盾 / 爆裂箭弹体 */
  RG.fx.bolt(-20, 30, 120, -40, '#3B82F6', 0.18);
  if (g.enemies[0]) { g.enemies[0].markTimer = 4; g.enemies[0].markAmt = 0.25; }
  g.player.guardTimer = 6;
  g.player.guardPct = 0.4;
  g.projectiles.push({ kind: 'arrow', x: 40, y: -30, dir: 0.6, life: 1, r: 4, trail: [], owner: 'player', color: '#FACC15', len: 22, hit: [], splash: 85 });
  /* 本轮新技能：冲撞前摇走廊 / 环绕彗星 / 追猎箭 */
  g.player.windup = { timer: 0.28, total: 0.5, dir: 0.4, def: RG.SKILLS.filter(function (s) { return s.id === 'bull_charge'; })[0] };
  g.player.comet = { timer: 5, angle: 1.1, cd: 0.4, x: 62, y: 24, def: RG.SKILLS.filter(function (s) { return s.id === 'comet'; })[0] };
  g.projectiles.push({ kind: 'arrow', x: 120, y: 40, dir: 1.2, life: 2, r: 4, trail: [], owner: 'player', color: '#FACC15', len: 24, hit: ['en0'], homing: true, maxHits: 5, speed: 640 });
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

console.log('\n[UI-8] 暂停：角色面板');
check('暂停后展示属性 / 技能 / 收藏品 / 诅咒', function () {
  RG.api.gotoClassSelect();
  RG.api.confirmClass();
  const g = RG.game;
  const p = g.player;
  p.collectibles.push(RG.COLLECTIBLES[0], RG.COLLECTIBLES[3],
    RG.COLLECTIBLES.filter(function (c) { return c.id === 'vamp_ring'; })[0]);
  p.add.regen = 1.2;
  p.curses.push(RG.CURSES[0], RG.CURSES[1], RG.CURSES[1]);   /* 同名诅咒应合并计数 */
  p.curseStacks = 3;
  if (!p.skills.length) {
    RG.skill.addSkill(p, RG.SKILLS.filter(function (s) { return s.cls === p.classId && s.type === 'active'; })[0], g);
  }
  RG.player.recalc(p);

  RG.api.togglePause();
  assert(g.state === 'PAUSE', '状态 ' + g.state);
  assert(nodes['screen-pause']._class.has('is-open'), '暂停面板未打开');
  assert(nodes['pause-summary'].textContent.indexOf('Lv.') >= 0, '摘要行缺失: ' + nodes['pause-summary'].textContent);

  /* 属性：至少 12 格，且关键项都在 */
  assert(nodes['pause-stats'].children.length >= 12, '属性格 ' + nodes['pause-stats'].children.length);
  const statText = nodes['pause-stats'].children.map(function (c) {
    return (c.children[0] && c.children[0]._text) + '=' + (c.children[1] && c.children[1]._text);
  });
  ['暴击率', '闪避', '吸血', '反伤', '技能增伤', '受伤倍率'].forEach(function (k) {
    assert(statText.some(function (t) { return t.indexOf(k + '=') === 0; }), '缺属性 ' + k);
  });
  assert(statText.some(function (t) {
    return t.indexOf('生命/秒=') === 0 && t.indexOf('固定') >= 0 && t.indexOf('百分比') >= 0;
  }), '暂停面板未区分固定再生与百分比再生: ' + statText.filter(function (t) { return t.indexOf('生命/秒') === 0; }).join(','));

  /* 技能：主动槽 + 被动，meta 里带 CD 与资源消耗 */
  assert(nodes['pause-skills'].children.length >= 1, '技能行缺失');
  assert(nodes['pause-skills'].children.every(function (row) {
    return !!row.style.getPropertyValue('--r');
  }), '技能行缺稀有度边框色');
  const skillText = [];
  walk(nodes['pause-skills'], function (n) { if (n._text) skillText.push(n._text); });
  assert(skillText.some(function (t) { return t.indexOf('CD ') >= 0; }), '技能行缺 CD 信息');

  /* 收藏品 3 个、诅咒合并成 2 个 chip */
  assert(nodes['pause-collects'].children.length === 3, '收藏品 chip ' + nodes['pause-collects'].children.length);
  assert(nodes['pause-collects'].children.every(function (chip) {
    return !!chip.style.getPropertyValue('--r');
  }), '收藏品 chip 缺稀有度边框色');
  assert(nodes['pause-collects'].children[0].style.getPropertyValue('--r') ===
    RG.RARITY[RG.COLLECTIBLES[0].rarity].color, '收藏品边框色与稀有度不一致');
  assert(nodes['pause-curses'].children.length === 2, '诅咒 chip 未合并: ' + nodes['pause-curses'].children.length);
  assert(nodes['pause-curse-count'].textContent.indexOf('3') >= 0, '诅咒层数文案 ' + nodes['pause-curse-count'].textContent);
  assert(nodes['pause-collect-count'].textContent.indexOf('3') >= 0, '收藏品计数 ' + nodes['pause-collect-count'].textContent);
});
check('悬停技能 / 收藏品 / 诅咒显示细节 tooltip', function () {
  const oldTimeout = sandbox.setTimeout;
  sandbox.setTimeout = function (fn) { fn(); return 0; };   /* 让 300ms 延迟立即生效 */
  try {
    const tipText = function () {
      const out = [];
      walk(nodes['tip'], function (n) { if (n._text) out.push(n._text); });
      return out;
    };

    nodes['pause-collects'].children[0].dispatch('mouseenter', { clientX: 240, clientY: 300 });
    assert(nodes['tip']._class.has('is-on'), '收藏品悬停未出现 tooltip');
    const t1 = tipText();
    assert(t1.indexOf('未寒之牙') >= 0, 'tooltip 标题不对: ' + t1[0]);
    assert(t1.some(function (t) { return t.indexOf('吸血') >= 0 && t.indexOf('+') === 0; }), '收藏品效果行缺失');

    nodes['pause-curses'].children[0].dispatch('mouseenter', { clientX: 240, clientY: 300 });
    const t2 = tipText();
    assert(t2.indexOf(RG.CURSES[0].name) >= 0, '诅咒 tooltip 标题不对: ' + (t2[0] || ''));
    assert(t2.some(function (t) { return t.indexOf('最大生命 25%') >= 0; }), '诅咒负面行缺失');
    assert(!t2.some(function (t) { return t.indexOf('攻击力 +20%') >= 0; }), 'v50 诅咒卡仍显示正面诱饵');

    /* v1.1：被动不再固定占第一行，技能列表从主动技能开始 */
    nodes['pause-skills'].children[0].dispatch('mouseenter', { clientX: 240, clientY: 300 });
    const t3 = tipText();
    assert(t3.length >= 3, '技能 tooltip 内容过少');
    assert(t3.some(function (t) { return t.indexOf('CD') >= 0 && t.indexOf('undefined') < 0; }), '技能 meta 异常: ' + t3.join('|'));

    nodes['pause-collects'].children[0].dispatch('mouseleave');
    assert(!nodes['tip']._class.has('is-on'), '移出后 tooltip 未隐藏');
  } finally {
    sandbox.setTimeout = oldTimeout;
  }
});
check('继续 → 关闭面板回到战斗', function () {
  nodes['btn-resume'].click();
  assert(RG.game.state === 'BATTLE', '状态 ' + RG.game.state);
  assert(!nodes['screen-pause']._class.has('is-open'), '暂停面板未关闭');
  assert(nodes['hud']._class.has('is-on'), 'HUD 未恢复');
});

console.log('\n[UI-9] 命运殿堂 / 波间路线 / 随机事件');
check('命运殿堂：6 张印记卡、碎片数、解锁按钮与装备态', function () {
  sandbox.localStorage.removeItem('rg_roguelite_v1');
  RG.Save.record({ wave: 3, level: 5, kills: 0, eliteKills: 1, classId: 'melee', collectibles: [], curseStacks: 0 });
  RG.api.gotoMeta();
  assert(RG.game.state === 'META', '状态 ' + RG.game.state);
  assert(nodes['screen-meta']._class.has('is-open'), '命运殿堂未打开');
  assert(nodes['meta-grid'].children.length === 6, '印记卡 ' + nodes['meta-grid'].children.length);
  assert(nodes['meta-shards'].textContent.indexOf('18') >= 0, '碎片文案 ' + nodes['meta-shards'].textContent);

  const first = nodes['meta-grid'].children[0];
  assert(first.children.length >= 2, '印记卡结构不足');
  const btn = first.children[1].children[0];
  assert(btn && btn.textContent.indexOf('解锁') >= 0, '首张印记缺解锁按钮');
  btn.click();
  assert(RG.Save.load().unlocked.iron_heart === true, '点击未解锁铁心护符');
  assert(RG.Save.load().sigil === 'iron_heart', '解锁后未自动装备');
  assert(RG.Save.load().shards === 6, '解锁后碎片应为 6');
  assert(nodes['meta-grid'].children[0]._class.has('is-on'), '装备态未高亮');
});

check('关闭殿堂 → 选职业页显示本局印记', function () {
  nodes['btn-meta-close'].click();
  assert(RG.game.state === 'MENU', '关闭后应回主菜单');
  nodes['btn-start'].click();
  assert(RG.game.state === 'CLASS_SELECT', '未进入选职业');
  assert(nodes['class-sigil'].textContent.indexOf('铁心护符') >= 0 &&
    nodes['class-sigil'].textContent.indexOf('致命伤') >= 0, '选职业页未显示印记: ' + nodes['class-sigil'].textContent);
});

check('路线面板：两张卡、稳推 / 绕路配色与点击结算', function () {
  nodes['btn-confirm-class'].click();
  const g = RG.game;
  g.wave = 3;
  g.huntRouteCheckWave = 3;
  g.huntRouteAvailable = false;
  g.state = 'BATTLE';
  g.player.gold = 0;
  RG.sim.openRoute();
  assert(g.state === 'ROUTE', '状态 ' + g.state);
  assert(nodes['screen-route']._class.has('is-open'), '路线屏未打开');
  assert(nodes['route-grid'].children.length === 2, '路线卡 ' + nodes['route-grid'].children.length);
  assert(nodes['route-grid'].children[0]._class.has('route-safe'), '稳推卡配色');
  assert(nodes['route-grid'].children[1]._class.has('route-mystery'), '第 3 波绕路卡应为未知事件');
  const texts = [];
  walk(nodes['route-grid'], function (n) { if (n._text) texts.push(n._text); });
  assert(texts.indexOf('继续深入') >= 0 && texts.indexOf('绕行未知之地') >= 0, '路线卡标题缺失: ' + texts.join('|'));
  nodes['route-grid'].children[0].click();
  assert(g.state === 'BATTLE' && g.wave === 4, '点击稳推未进入第 4 波');
  assert(g.player.gold === 10, '稳推金币 ' + g.player.gold);
});

check('事件面板：三张选项卡、置灰态与选择后回战斗', function () {
  const g = RG.game;
  g.wave = 3;
  g.huntRouteCheckWave = 3;
  g.huntRouteAvailable = false;
  g.state = 'BATTLE';
  RG.sim.openRoute();
  assert(g.state === 'ROUTE', '状态 ' + g.state);
  nodes['route-grid'].children[1].click();
  assert(g.state === 'EVENT', '点击事件卡后状态 ' + g.state);
  assert(nodes['screen-event']._class.has('is-open'), '事件屏未打开');
  const expectedOptions = g.currentEvent.id === 'element_attunement' ? 4 : 3;
  assert(nodes['event-grid'].children.length === expectedOptions, '事件选项 ' + nodes['event-grid'].children.length);
  assert(nodes['event-title'].textContent.length > 0 && nodes['event-text'].textContent.length > 0, '事件文案缺失');
  assert(nodes['event-grid'].children[0]._class.has('event-option'), '选项缺 event-option 类');

  g.player.gold = 0;
  g.player.stats.hp = 1;
  g.currentEvent = RG.EVENTS.filter(function (e) { return e.id === 'blood_altar'; })[0];
  RG.ui.renderEvent(g);
  assert(nodes['event-grid'].children[0]._class.has('is-disabled'), '生命 1 时以血换宝应置灰');
  assert(!nodes['event-grid'].children[2]._class.has('is-disabled'), '免费治疗选项不应置灰');
  const bloodTexts = [];
  walk(nodes['event-grid'].children[0], function (n) { if (n._text) bloodTexts.push(n._text); });
  assert(bloodTexts.some(function (t) { return t.indexOf('风险：') >= 0 && t.indexOf('本次诅咒概率') >= 0 && t.indexOf('祭坛失效') >= 0; }),
    '血祭风险行缺失：' + bloodTexts.join(' | '));

  const caravan = RG.EVENTS.filter(function (e) { return e.id === 'lost_caravan'; })[0];
  g.player.gold = 0;
  g.player.stats.hp = g.player.stats.maxHp;
  g.currentEvent = caravan;
  RG.ui.renderEvent(g);
  assert(!nodes['event-grid'].children[0]._class.has('is-disabled'), '杀光商队不应因 0 金币置灰');
  const caravanTexts = [];
  walk(nodes['event-grid'].children[0], function (n) { if (n._text) caravanTexts.push(n._text); });
  assert(caravanTexts.some(function (t) { return t.indexOf('满载之祸') >= 0; }), '商队卡未提示必得诅咒：' + caravanTexts.join(' | '));

  const stone = RG.EVENTS.filter(function (e) { return e.id === 'name_stone'; })[0];
  g.player.skills = [];
  g.currentEvent = stone;
  RG.ui.renderEvent(g);
  assert(nodes['event-grid'].children[0]._class.has('is-disabled'), '无主动技能时石碑升级应置灰');
  const stoneTexts = [];
  walk(nodes['event-grid'].children[0], function (n) { if (n._text) stoneTexts.push(n._text); });
  assert(stoneTexts.some(function (t) { return t.indexOf('需要至少 1 个主动技能') >= 0; }), '石碑技能不足提示缺失：' + stoneTexts.join(' | '));

  nodes['event-grid'].children[2].click();
  assert(g.state === 'BATTLE', '选择事件后应回战斗，实际 ' + g.state);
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
