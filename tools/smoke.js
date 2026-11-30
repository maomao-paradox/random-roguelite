/* =========================================================
 * tools/smoke.js — 无头冒烟测试
 * 用 Node 的 vm 建一个桩环境，按 index.html 的顺序加载全部脚本，
 * 然后跑完整单局链路，验证不依赖浏览器 DOM 的规则与数值。
 * 运行：node tools/smoke.js
 * ========================================================= */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const FILES = [
  'src/config.js', 'src/utils.js', 'src/save.js', 'src/audio.js', 'src/player.js', 'src/enemy.js',
  'src/projectile.js', 'src/skill.js', 'src/reward.js', 'src/ui.js', 'src/main.js'
];

/* ---------- 最小 DOM / 环境桩 ---------- */
function makeNode(tag) {
  const node = {
    tagName: tag, className: '', textContent: '', innerHTML: '', disabled: false,
    style: {}, dataset: {}, children: [], parentNode: null, offsetWidth: 0,
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
    removeChild(c) { this.children = this.children.filter(function (x) { return x !== c; }); },
    addEventListener() {}, removeEventListener() {}, setAttribute() {},
    getBoundingClientRect() { return { width: 280, height: 200, left: 0, top: 0 }; },
    querySelector() { return null; },
    querySelectorAll() { return []; }
  };
  return node;
}

const store = {};
const sandbox = {
  console: console,
  Math: Math, Date: Date, JSON: JSON, Object: Object, Array: Array,
  String: String, Number: Number, Boolean: Boolean, Error: Error,
  isNaN: isNaN, parseInt: parseInt, parseFloat: parseFloat,
  setTimeout: function () { return 0; }, clearTimeout: function () {},
  setInterval: function () { return 0; }, clearInterval: function () {},
  requestAnimationFrame: function () { return 0; },
  cancelAnimationFrame: function () {},
  performance: { now: function () { return 0; } },
  localStorage: {
    getItem: function (k) { return store[k] === undefined ? null : store[k]; },
    setItem: function (k, v) { store[k] = String(v); },
    removeItem: function (k) { delete store[k]; }
  },
  RG: { headless: true }
};
sandbox.window = sandbox;
sandbox.globalThis = sandbox;
sandbox.document = {
  readyState: 'complete', hidden: false,
  addEventListener() {}, removeEventListener() {},
  getElementById() { return null; },
  createElement: makeNode, createElementNS(ns, tag) { return makeNode(tag); },
  body: makeNode('body')
};
vm.createContext(sandbox);

/* ---------- 加载脚本 ---------- */
FILES.forEach(function (rel) {
  const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  vm.runInContext(code, sandbox, { filename: rel });
});

const RG = sandbox.RG;

/* ---------- 断言 ---------- */
let pass = 0;
const failures = [];
function check(name, fn) {
  try {
    fn();
    pass++;
    console.log('  PASS  ' + name);
  } catch (e) {
    failures.push({ name: name, err: e });
    console.log('  FAIL  ' + name + '  -> ' + e.message);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'assertion failed');
}
function near(a, b, tol, msg) {
  if (Math.abs(a - b) > tol) throw new Error((msg || 'near') + ': ' + a + ' vs ' + b);
}

/* ---------- 把 DOM 相关 UI 换成无副作用桩 ---------- */
const noop = function () {};
RG.ui = {
    init: noop, showScreen: noop, syncHUD: noop, renderMenu: noop,
    renderClassSelect: noop, renderOffers: noop, renderShop: noop,
    renderResult: noop, renderReplace: noop,
    toast: noop, banner: noop, hideTip: noop, screen: function () { return null; },
    buildCard: noop
};

/* ---------- 自动走位机器人（保持射程内的走位 + 自动放技能） ---------- */
let immortal = false;
RG.Input.axis = function () {
  const g = RG.game;
  const p = g.player;
  if (!p) return { x: 0, y: 0, active: false };
  const near = RG.player.nearestEnemy(p, g, 900);
  if (!near) return { x: 0, y: 0, active: false };
  const dx = p.pos.x - near.pos.x;
  const dy = p.pos.y - near.pos.y;
  const d = Math.hypot(dx, dy) || 1;
  const target = Math.min(400, Math.max(62, p.stats.range * 0.85));
  if (d < target * 0.85) return { x: dx / d, y: dy / d, active: true };
  if (d > target * 1.15) return { x: -dx / d, y: -dy / d, active: true };
  return { x: -dy / d, y: dx / d, active: true };
};

function runBot(classId, opt) {
  opt = opt || {};
  immortal = !!opt.immortal;
  RG.api.gotoClassSelect();
  RG.api.selectClass(classId);
  RG.api.confirmClass();

  const g = RG.game;
  const stats = { picks: 0, curses: 0, shops: 0, replaces: 0, frames: 0, deaths: 0, maxWave: 1, legendPicks: 0 };
  const maxFrames = Math.round((opt.seconds || 300) * 60);

  while (stats.frames < maxFrames) {
    if (g.state === 'BATTLE') {
      const p = g.player;
      if (immortal) { p.stats.hp = p.stats.maxHp; p.dead = false; }
      for (let i = 0; i < 3; i++) {
        if (RG.skill.canCast(p, i).ok) RG.api.castSkill(i);
      }
      RG.sim.simulate(1 / 60);
      stats.maxWave = Math.max(stats.maxWave, g.wave);
    } else if (g.state === 'LEVEL_UP') {
      const offers = g.offers || [];
      if (!offers.length) { RG.api.skipOffer(); stats.picks++; stats.frames++; continue; }
      assert(offers.length >= 3 && offers.length <= 4, '三选一卡片数量异常: ' + offers.length);
      offers.forEach(function (c) {
        assert(c.name && c.lines && c.lines.length, '卡片字段缺失: ' + JSON.stringify(c).slice(0, 60));
      });
      /* 有诅咒卡且本局还没试过诅咒时优先吃诅咒，覆盖诅咒链路 */
      let pick = offers[0];
      if (stats.curses < 3) {
        const curse = offers.filter(function (c) { return c.kind === 'curse'; })[0];
        if (curse) pick = curse;
      } else {
        pick = offers[Math.floor(Math.random() * offers.length)];
      }
      if (pick.kind === 'curse') stats.curses++;
      if (pick.rarity === 'legend') stats.legendPicks++;
      RG.api.chooseCard(pick.uid);
      stats.picks++;
    } else if (g.state === 'REPLACE') {
      RG.api.replaceWith(0);
      stats.replaces++;
    } else if (g.state === 'SHOP') {
      const idx = g.shopOffers.findIndex(function (o) { return !o.sold && g.player.gold >= o.price; });
      if (idx >= 0) RG.api.buyShopItem(idx);
      RG.api.closeShop();
      stats.shops++;
    } else if (g.state === 'RESULT' || g.state === 'DEATH') {
      stats.deaths++;
      break;
    } else if (g.state === 'PAUSE') {
      break;
    } else {
      break;
    }
    stats.frames++;
  }

  stats.level = g.player ? g.player.level : 0;
  stats.kills = g.kills;
  stats.eliteKills = g.eliteKills;
  stats.curseStacks = g.player ? g.player.curseStacks : 0;
  stats.pendingCorrupt = g.pendingCorrupt;
  stats.executed = g.curseEvents || 0;
  return stats;
}

/* =====================================================
 * 0. 静态自检：DOM 接线、脚本齐全、无 emoji
 * ===================================================== */
console.log('\n[0] 静态自检');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const htmlIds = new Set(Array.from(html.matchAll(/id="([^"]+)"/g)).map(function (m) { return m[1]; }));
const jsText = FILES.map(function (f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }).join('\n');

check('index.html 里引用的每个 DOM id 都存在', function () {
  const refs = [];
  const re1 = /\$\('([^']+)'\)/g;
  const re2 = /getElementById\('([^']+)'\)/g;
  let m;
  while ((m = re1.exec(jsText))) refs.push(m[1]);
  while ((m = re2.exec(jsText))) refs.push(m[1]);
  const missing = refs.filter(function (r) { return !htmlIds.has(r); });
  assert(missing.length === 0, '缺少 DOM id: ' + missing.join(', '));
});
check('index.html 的脚本顺序与文件清单一致', function () {
  const srcs = Array.from(html.matchAll(/<script src="([^"]+)"><\/script>/g)).map(function (m) { return m[1]; });
  assert(srcs.length === FILES.length, '脚本数量 ' + srcs.length);
  srcs.forEach(function (s, i) { assert(s === FILES[i], '第 ' + (i + 1) + ' 个脚本应为 ' + FILES[i] + '，实际 ' + s); });
});
check('源码里不含 emoji', function () {
  const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/u;
  const bad = FILES.filter(function (f) {
    return emoji.test(fs.readFileSync(path.join(ROOT, f), 'utf8'));
  });
  assert(bad.length === 0, '含 emoji 的文件: ' + bad.join(', '));
});
check('没有引用任何平台 CDN（字体白名单除外）', function () {
  const cdn = /(cdn\.jsdelivr|unpkg|bootcdn|staticfile|polyfill\.io|fonts\.googleapis)/i;
  assert(!cdn.test(html), 'index.html 出现三方 CDN');
});
check('CSS 变量与文档色板一致', function () {
  const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
  ['#E5484D', '#3B82F6', '#F97316', '#FACC15', '#22C55E', '#FBBF24', '#0F1115', '#1A1D24']
    .forEach(function (c) { assert(css.indexOf(c) >= 0, '缺少色值 ' + c); });
});

/* =====================================================
 * 1. 数据表完整性
 * ===================================================== */
console.log('\n[1] 数据表完整性');
check('三职业模版齐全', function () {
  assert(Object.keys(RG.CLASSES).length === 3, '职业数量不对');
  ['melee', 'archer', 'mage'].forEach(function (k) { assert(RG.CLASSES[k].hp.length === 2, k + ' 缺区间'); });
});
check('20 个收藏品 / 8 个诅咒 / 12 个技能 / 6 种敌人', function () {
  assert(RG.COLLECTIBLES.length === 20, '收藏品 ' + RG.COLLECTIBLES.length);
  assert(RG.CURSES.length === 8, '诅咒 ' + RG.CURSES.length);
  assert(RG.SKILLS.length === 12, '技能 ' + RG.SKILLS.length);
  assert(Object.keys(RG.ENEMIES).length === 6, '敌人 ' + Object.keys(RG.ENEMIES).length);
});
check('属性强化池覆盖 4 个稀有度', function () {
  const rarities = new Set(RG.ATTR_UPGRADES.map(function (a) { return a.rarity; }));
  assert(rarities.size === 4, '稀有度覆盖不足: ' + Array.from(rarities).join(','));
});
check('所有效果键都有可读文案', function () {
  const keys = new Set();
  RG.COLLECTIBLES.concat(RG.CURSES).forEach(function (it) {
    Object.keys(it.effects).forEach(function (k) { keys.add(k); });
  });
  RG.SKILLS.forEach(function (s) { if (s.effects) Object.keys(s.effects).forEach(function (k) { keys.add(k); }); });
  keys.forEach(function (k) {
    const d = RG.describeEffect(k, 1);
    assert(d.text && d.text.indexOf('undefined') < 0, '效果 ' + k + ' 无文案');
  });
});
check('11 个技能与本职业技能表对应', function () {
  ['melee', 'archer', 'mage'].forEach(function (cls) {
    const n = RG.SKILLS.filter(function (s) { return s.cls === cls; }).length;
    assert(n === 4, cls + ' 技能数量 ' + n);
  });
});

/* =====================================================
 * 2. 属性重算（15.5 / 3.2）
 * ===================================================== */
console.log('\n[2] 属性重算');
check('加法与乘法叠加', function () {
  const p = RG.player.create('melee', { maxHp: 100, atk: 15, defense: 8 });
  RG.player.recalc(p);
  const baseHp = p.stats.maxHp;
  RG.reward.apply({ player: p, dryStreak: 0 }, RG.reward.cardFrom('collectible', RG.COLLECTIBLES.filter(function (c) { return c.id === 'glass_cannon'; })[0]), {});
  near(p.stats.atk, 15 * 1.35, 1, '玻璃大炮 atk ×1.35');
  near(p.stats.maxHp, baseHp * 0.8, 1, '玻璃大炮 maxHp ×0.8');
});
check('生命上限变化按比例同步', function () {
  const p = RG.player.create('melee', { maxHp: 100, atk: 15, defense: 8 });
  p.stats.hp = 50;
  p.levelHp += 50;
  RG.player.recalc(p);
  near(p.stats.hp, Math.ceil(50 / 100 * 150), 1, 'hp 比例同步');
});
check('上限 clamp：攻速 ≤3 / 暴击 ≤1 / 闪避 ≤0.6 / 移速 ≤400', function () {
  const p = RG.player.create('archer');
  RG.COLLECTIBLES.forEach(function (c) { p.collectibles.push(c); });
  RG.CURSES.forEach(function (c) { p.curses.push(c); });
  RG.SKILLS.filter(function (s) { return s.type === 'passive'; }).forEach(function (s) { p.passives.push(s); });
  RG.player.recalc(p);
  assert(p.stats.atkSpeed <= 3 && p.stats.atkSpeed > 0, '攻速 ' + p.stats.atkSpeed);
  assert(p.stats.crit <= 1 && p.stats.crit >= 0, '暴击 ' + p.stats.crit);
  assert(p.stats.dodge <= 0.6, '闪避 ' + p.stats.dodge);
  assert(p.stats.moveSpeed <= 400 && p.stats.moveSpeed >= 60, '移速 ' + p.stats.moveSpeed);
  assert(p.stats.lifesteal <= 1, '吸血 ' + p.stats.lifesteal);
  Object.keys(p.stats).forEach(function (k) {
    assert(isFinite(p.stats[k]), '数值非有限: ' + k + '=' + p.stats[k]);
  });
});
check('法系/物理系资源上限处理', function () {
  const mage = RG.player.create('mage');
  const orb = RG.COLLECTIBLES.filter(function (c) { return c.id === 'arcane_orb'; })[0];
  mage.collectibles.push(orb);
  RG.player.recalc(mage);
  assert(mage.resource.max === 80, '法师法力上限应为 80，实际 ' + mage.resource.max);
  const melee = RG.player.create('melee');
  melee.collectibles.push(orb);
  RG.player.recalc(melee);
  assert(melee.resource.max === 100, '近战怒气上限不应受法力词条影响');
});

/* =====================================================
 * 3. 稀有度 / PRD / 三选一（7.2 / 7.3）
 * ===================================================== */
console.log('\n[3] 稀有度与三选一');
check('2000 次 roll 的稀有度分布贴近 60/28/10/2（有 boost）', function () {
  const p = RG.player.create('melee');
  const g = { player: p, dryStreak: 0, pendingLegend: 0 };
  const count = { common: 0, rare: 0, epic: 0, legend: 0 };
  for (let i = 0; i < 2000; i++) {
    g.dryStreak = 0;
    g.pendingLegend = 0;
    const rar = RG.reward.pickRarity(g);
    count[rar]++;
  }
  const commonRatio = count.common / 2000;
  assert(commonRatio > 0.5 && commonRatio < 0.68, '普通占比 ' + commonRatio);
  assert(count.legend > 5 && count.legend < 90, '传说数量异常 ' + count.legend);
});
check('单次三选一不重复、数量 3~4', function () {
  for (let i = 0; i < 300; i++) {
    const p = RG.player.create('mage');
    const g = { player: p, dryStreak: 0, pendingLegend: 0 };
    const offers = RG.reward.makeOffers(g);
    assert(offers.length === 3 || offers.length === 4, '卡片数 ' + offers.length);
    const ids = new Set();
    offers.forEach(function (c) { ids.add(c.item.id); });
    assert(ids.size === offers.length, '出现重复条目: ' + offers.map(function (c) { return c.item.id; }).join(','));
  }
});
check('dryStreak 提升稀有度权重', function () {
  const p = RG.player.create('melee');
  const low = RG.reward.rarityWeights({ player: p, dryStreak: 0 });
  const high = RG.reward.rarityWeights({ player: p, dryStreak: 6 });
  assert(high.legend > low.legend * 3, 'boost 未生效');
});
check('诅咒 3 层触发堕落精英', function () {
  const p = RG.player.create('melee');
  const g = { player: p, dryStreak: 0, pendingLegend: 0, pendingCorrupt: false, curseEvents: 0, wave: 1 };
  [0, 1, 2].forEach(function (i) {
    RG.reward.apply(g, RG.reward.cardFrom('curse', RG.CURSES[i]), {});
  });
  assert(p.curseStacks === 3, '诅咒层数 ' + p.curseStacks);
  assert(g.pendingCorrupt === true, '未触发堕落精英');
  assert(g.curseEvents === 1, '堕落事件计数 ' + g.curseEvents);
});
check('重掷 / 锁定 / 跳过', function () {
  const p = RG.player.create('archer');
  const g = { player: p, dryStreak: 0, pendingLegend: 0 };
  RG.reward.makeOffers(g);
  const before = p.rerolls;
  assert(RG.reward.reroll(g) && p.rerolls === before - 1, '重掷未扣次数');
  const card = g.offers.filter(function (c) { return c.kind !== 'curse'; })[0];
  RG.reward.toggleLock(g, card.uid);
  assert(p.lockedCard && p.lockedCard.item.id === card.item.id, '锁定失败');
  assert(p.rerolls === before - 2, '锁定应消耗 1 次重掷');
  RG.reward.skip(g);
  assert(p.gold >= 30, '跳过未给金币');
});

/* =====================================================
 * 4. 技能与收藏品逐条生效
 * ===================================================== */
console.log('\n[4] 技能 / 收藏品逐条生效');
check('12 个技能均可释放且造成伤害', function () {
  RG.SKILLS.forEach(function (def) {
    const p = RG.player.create(def.cls);
    p.resource.cur = p.resource.max;
    p.skills.push({ def: def, timer: 0 });
    const g = {
      enemies: [], projectiles: [], orbs: [], view: { w: 1280, h: 720 },
      camera: { x: 0, y: 0 }, time: 0, wave: 1, kills: 0, player: p, shake: 0, hitstop: 0
    };
    for (let i = 0; i < 4; i++) {
      const e = RG.enemy.build('slime', 1, {});
      e.pos.x = 40 + i * 30; e.pos.y = 0;
      g.enemies.push(e);
    }
    if (def.type === 'passive') {
      p.passives.push(def);
      RG.player.recalc(p);
      return;
    }
    p.pos.x = 0; p.pos.y = 0;
    const cast = RG.skill.cast(p, 0, g);
    assert(cast === true, def.name + ' 释放失败');
    RG.proj.update(g, 1 / 60);
    const damaged = g.enemies.some(function (e) { return e.hp < e.maxHp; }) ||
      def.id === 'war_cry' || def.id === 'roll' || def.id === 'blink';
    assert(damaged, def.name + ' 未产生效果');
    assert(isFinite(p.stats.hp), def.name + ' 后 hp 异常');
  });
});
check('20 个收藏品逐件应用后属性合法', function () {
  RG.COLLECTIBLES.forEach(function (item) {
    const p = RG.player.create('melee');
    p.collectibles.push(item);
    RG.player.recalc(p);
    assert(p.stats.maxHp >= 1 && p.stats.atk >= 1, item.name + ' 属性异常');
    assert(isFinite(p.stats.atkSpeed) && p.stats.atkSpeed > 0, item.name + ' 攻速异常');
  });
});
check('8 个诅咒逐条应用后属性合法', function () {
  RG.CURSES.forEach(function (item) {
    const p = RG.player.create('mage');
    p.curses.push(item);
    RG.player.recalc(p);
    assert(p.stats.maxHp >= 1, item.name + ' maxHp 异常');
    assert(isFinite(p.flags.damageTaken) && p.flags.damageTaken > 0, item.name + ' 受伤倍率异常');
  });
});
check('处刑 / 凤凰羽 / 反伤 三条特殊逻辑', function () {
  /* 处刑 */
  const p = RG.player.create('melee');
  p.flags.execute = 0.15;
  p.collectibles.push(RG.COLLECTIBLES.filter(function (c) { return c.id === 'executioner'; })[0]);
  RG.player.recalc(p);
  const e = RG.enemy.build('heavy', 1, {});
  e.pos.x = 20; e.pos.y = 0; e.hp = e.maxHp * 0.1;
  const g = { enemies: [e], projectiles: [], orbs: [], player: p, wave: 1, kills: 0, view: { w: 800, h: 600 }, camera: { x: 0, y: 0 } };
  RG.player.meleeSwing(p, g, 0, p.stats.range, 1, false);
  assert(e.dead, '处刑未生效');
  /* 凤凰羽 */
  const p2 = RG.player.create('melee');
  p2.collectibles.push(RG.COLLECTIBLES.filter(function (c) { return c.id === 'phoenix_feather'; })[0]);
  RG.player.recalc(p2);
  p2.stats.hp = 0; p2.dead = true;
  assert(p2.flags.revive === 1, '复活标记未写入');
  /* 反伤 */
  const p3 = RG.player.create('melee');
  p3.collectibles.push(RG.COLLECTIBLES.filter(function (c) { return c.id === 'thorn_mail'; })[0]);
  RG.player.recalc(p3);
  assert(p3.flags.reflect >= 0.5, '反伤系数 ' + p3.flags.reflect);
});

/* =====================================================
 * 5. 波次 / 敌人 / 精英 / Boss
 * ===================================================== */
console.log('\n[5] 波次与敌人');
check('波次数量与成长公式', function () {
  const wave = 5;
  const expectCount = RG.CFG.waveBaseCount + Math.floor(wave * RG.CFG.waveCountPer);
  const p = RG.player.create('melee');
  const g = { player: p, wave: wave, pendingCorrupt: false };
  const prep = RG.enemy.prepareWave(g, wave);
  const normal = prep.queue.filter(function (q) { return !q.spec.elite && !q.spec.boss && !q.spec.corrupt; }).length;
  assert(normal === expectCount, '普通敌人 ' + normal + ' != ' + expectCount);
  const bossQueue = (RG.enemy.prepareWave({ player: p, wave: 5, pendingCorrupt: false }, 5).queue || []).filter(function (q) { return q.spec.boss; });
  assert(bossQueue.length === 1, '第 5 波应有 Boss');
  const hp5 = RG.enemy.build('slime', 5, {}).maxHp;
  const hp1 = RG.enemy.build('slime', 1, {}).maxHp;
  near(hp5 / hp1, Math.pow(1.12, 4), 0.05, 'HP 每波 ×1.12');
});
check('6 种敌人解锁顺序', function () {
  assert(RG.enemy.unlockedTypes(1).length === 1, '第 1 波应只有 1 种');
  assert(RG.enemy.unlockedTypes(6).length === 6, '第 6 波应解锁 6 种');
});
check('精英词缀与分裂', function () {
  const g = { player: RG.player.create('melee'), wave: 4, kills: 0, enemies: [], orbs: [], projectiles: [],
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, eliteKills: 0, pendingPicks: 0, pendingLegend: 0 };
  const strong = RG.enemy.build('slime', 4, { elite: 'tough' });
  const normal = RG.enemy.build('slime', 4, {});
  near(strong.maxHp, normal.maxHp * 2.5, 3, '坚硬 HP ×2.5');
  const split = RG.enemy.build('skeleton', 4, { elite: 'split' });
  split.pos.x = 0; split.pos.y = 0;
  g.enemies.push(split);
  RG.enemy.hit(split, split.maxHp + 1, g, {});
  assert(g.enemies.length === 3, '分裂后数量 ' + g.enemies.length);
});
check('堕落精英掉落传说保底', function () {
  const g = { player: RG.player.create('melee'), wave: 3, kills: 0, enemies: [], orbs: [], projectiles: [],
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, pendingPicks: 0, pendingLegend: 0, curseEvents: 0 };
  const cu = RG.enemy.build('slime', 3, { corrupt: true });
  cu.hp = 1;
  g.enemies.push(cu);
  RG.enemy.hit(cu, 5, g, {});
  assert(g.pendingLegend === 1, '未给出传说保底');
});

/* =====================================================
 * 6. 完整单局链路
 * ===================================================== */
console.log('\n[6] 完整单局链路');
check('三职业各跑一局无异常（真实死亡路径）', function () {
  ['melee', 'archer', 'mage'].forEach(function (cls) {
    const st = runBot(cls, { seconds: 240, immortal: false });
    console.log('        ' + cls + ': 波次 ' + st.maxWave + ' / 等级 ' + st.level + ' / 击杀 ' + st.kills +
      ' / 升级选择 ' + st.picks + ' / 商店 ' + st.shops + ' / 复活替换 ' + st.replaces);
    assert(st.frames > 60, cls + ' 几乎没有推进');
    assert(st.level >= 2, cls + ' 等级过低 ' + st.level);
  });
});
check('免伤机器人可推进到第 8 波及 Boss/商店', function () {
  const st = runBot('archer', { seconds: 900, immortal: true });
  console.log('        archer(免伤): 波次 ' + st.maxWave + ' / 等级 ' + st.level + ' / 击杀 ' + st.kills +
    ' / 精英击杀 ' + st.eliteKills + ' / 商店 ' + st.shops + ' / 升级 ' + st.picks + ' / 诅咒 ' + st.curseStacks);
  assert(st.maxWave >= 8, '未推进到第 8 波，实际 ' + st.maxWave);
  assert(st.shops >= 2, '商店未按每 3 波开启，实际 ' + st.shops);
  assert(st.picks >= 8, '升级次数不足 ' + st.picks);
  assert(st.curseStacks >= 2, '诅咒层数 ' + st.curseStacks);
});
check('死亡结算写入存档', function () {
  const st = runBot('mage', { seconds: 240, immortal: false });
  const rec = RG.Save.load();
  assert(rec.runs >= 2, '存档局数 ' + rec.runs);
  assert(rec.bestWave >= 4, '最高波次未写入: ' + rec.bestWave);
  assert(rec.totalKills > 0 && rec.lastBuild, '存档内容不完整');
});
check('主动技能满 3 槽触发替换流程', function () {
  const p = RG.player.create('melee');
  const actives = RG.SKILLS.filter(function (s) { return s.cls === 'melee' && s.type === 'active'; });
  const g = { player: p, pendingReplace: null, dryStreak: 0, pendingLegend: 0 };
  p.skills = actives.map(function (d) { return { def: d, timer: 0 }; });
  const extra = RG.SKILLS.filter(function (s) { return s.cls === 'archer' && s.type === 'active'; })[0];
  const card = RG.reward.cardFrom('skill', extra);
  const res = RG.reward.apply(g, card);
  assert(res.needReplace === true && g.pendingReplace, '未进入替换流程');
  RG.reward.confirmReplace(g, 1);
  assert(g.player.skills[1].def.id === extra.id, '替换未生效');
  assert(p.skills.length === 3, '槽位数量变化: ' + p.skills.length);
});
check('重开（reset）清空本局状态', function () {
  const before = RG.game.kills;
  RG.api.gotoClassSelect();
  RG.api.confirmClass();
  assert(RG.game.kills === 0, '击杀数未重置');
  assert(RG.game.enemies.length === 0, '敌人未清空');
  assert(RG.game.wave === 1, '波次未重置');
  assert(RG.game.player.level === 1, '等级未重置');
  assert(RG.game.player.skills.length === 1, '初始技能数量异常');
  RG.api.gotoMenu();
});
check('暂停真停主循环（无 headless 时状态语义）', function () {
  RG.api.gotoClassSelect();
  RG.api.confirmClass();
  RG.api.togglePause();
  assert(RG.game.state === 'PAUSE', '暂停状态 ' + RG.game.state);
  const enemies = RG.game.enemies.length;
  RG.api.resume();
  assert(RG.game.state === 'BATTLE', '恢复失败');
});

/* =====================================================
 * 7. 音效（Web Audio 全合成，无素材）
 * ===================================================== */
console.log('\n[7] 音效');
check('代码里引用的每个音效名都在库里', function () {
  const names = new Set(RG.audio.names);
  assert(names.size >= 35, '音效数量偏少: ' + names.size);
  const used = [];
  const re = /RG\.audio\.play\('([^']+)'\)/g;
  let m;
  while ((m = re.exec(jsText))) used.push(m[1]);
  assert(used.length > 20, '触发点太少: ' + used.length);
  const missing = used.filter(function (n) { return !names.has(n); });
  assert(missing.length === 0, '未定义的音效: ' + Array.from(new Set(missing)).join(', '));
});
check('音效音量有范围保护', function () {
  const v = RG.audio.getVolume();
  assert(isFinite(v) && v > 0 && v <= 1, '初始音量异常: ' + v);
  RG.audio.setVolume(1.5);
  assert(RG.audio.getVolume() === 1, '音量未 clamp 到 1，实际 ' + RG.audio.getVolume());
  RG.audio.setVolume(v);
  assert(Math.abs(RG.audio.getVolume() - v) < 1e-6, '音量未按原值恢复');
});
check('静音开关落盘到 rg_roguelite_audio_v1', function () {
  const before = RG.audio.isMuted();
  const next = RG.audio.toggleMute();
  assert(next === !before, 'toggleMute 未取反');
  const raw = store['rg_roguelite_audio_v1'];
  assert(raw, '未写入音效存档键');
  const saved = JSON.parse(raw);
  assert(saved.muted === next, '静音状态未落盘');
  RG.audio.setMuted(before);
  assert(RG.audio.isMuted() === before, 'setMuted 未生效');
});
check('无 AudioContext 时 play 静默失败且不抛错', function () {
  assert(RG.audio.ensure() === false, '桩环境不应拿到 AudioContext');
  ['hit', 'crit', 'kill', 'boss', 'heartbeat', 'explode', 'blink'].forEach(function (n) {
    assert(RG.audio.play(n) === false, n + ' 在无音频环境应返回 false');
  });
  assert(RG.audio.play('不存在的音效名') === false, '未知音效应安全返回 false');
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
console.log('全部通过');
process.exit(0);
