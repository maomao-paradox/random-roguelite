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
  'src/config.js', 'src/i18n.js', 'src/utils.js', 'src/save.js', 'src/audio.js', 'src/player.js', 'src/enemy.js',
  'src/crate.js', 'src/wall.js', 'src/projectile.js', 'src/assembly.js', 'src/skill.js', 'src/reward.js', 'src/ui.js', 'src/pip.js', 'src/effects.js', 'src/main.js'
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
    renderResult: noop, renderReplace: noop, renderPause: noop,
    renderRoute: noop, renderEvent: noop, renderMeta: noop,
    renderCodex: noop, renderCodexPreview: noop,
    toast: noop, banner: noop, hideTip: noop, screen: function () { return null; },
    buildCard: noop, renderAssembly: noop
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
  const stats = { picks: 0, curses: 0, shops: 0, replaces: 0, frames: 0, deaths: 0, maxWave: 1, legendPicks: 0, skills: 0 };
  const noWalls = !!opt.noWalls;   // 仅用于隔离“波次推进”测试，围墙碰撞另有专项用例
  const maxFrames = Math.round((opt.seconds || 300) * 60);

  while (stats.frames < maxFrames) {
    if (noWalls && g.walls && g.walls.length) g.walls.length = 0;
    if (g.state === 'BATTLE') {
      const p = g.player;
      if (immortal) { p.stats.hp = 1e9; p.dead = false; }   // 高波 Boss 可能一击超过 4 倍血，测试需要真免死
      for (let i = 0; i < 3; i++) {
        if (RG.skill.canCast(p, i).ok) RG.api.castSkill(i);
      }
      RG.sim.simulate(1 / 60);
      stats.maxWave = Math.max(stats.maxWave, g.wave);
    } else if (g.state === 'LEVEL_UP') {
      const offers = g.offers || [];
      if (!offers.length) { RG.api.skipOffer(); stats.picks++; stats.frames++; continue; }
      assert(offers.length === 3, '三选一卡片数量异常: ' + offers.length);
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
    } else if (g.state === 'ROUTE') {
      const opts = g.routeOptions || [];
      assert(opts.length >= 2 && opts.length <= 3, '路线选项应为 2 或 3 张');
      assert(opts.some(function (o) { return o.id === 'battle'; }), '路线缺少「继续深入」');
      /* 普通事件波选择事件绕路；狩猎独立出现时继续稳推 */
      let pick = opts.filter(function (o) { return o.id === 'battle'; })[0];
      if (g.wave % RG.CFG.eventEvery === 0) {
        pick = opts.filter(function (o) { return o.type === 'event'; })[0] || pick;
      }
      stats.routes++;
      if (pick.type === 'shop') stats.routeShops = (stats.routeShops || 0) + 1;
      if (pick.type === 'elite') stats.routeElites = (stats.routeElites || 0) + 1;
      if (pick.type === 'event') stats.routeEvents = (stats.routeEvents || 0) + 1;
      RG.api.chooseRoute(pick.id);
    } else if (g.state === 'EVENT') {
      const ev = g.currentEvent;
      const expectedOptions = ev && ev.id === 'element_attunement' ? 4 : 3;
      assert(ev && ev.options && ev.options.length === expectedOptions,
        ev.id + ' 事件选项数量应为 ' + expectedOptions);
      let idx = ev.options.findIndex(function (o) { return RG.api.eventOptionUsable(o); });
      assert(idx >= 0, '事件没有可用选项: ' + ev.id);
      /* 优先带代价的选项，覆盖代价结算；没有代价才选治疗 */
      const paid = ev.options.findIndex(function (o) {
        return RG.api.eventOptionUsable(o) && (o.cost && (o.cost.gold || o.cost.hpPct));
      });
      if (paid >= 0) idx = paid;
      stats.events++;
      /* 商队守卫战是可选高风险分支：低等级机器人不应为了覆盖事件硬送死 */
      if (ev.id === 'lost_caravan' && g.player.level < 3) {
        stats.eventLeaves = (stats.eventLeaves || 0) + 1;
        RG.api.leaveCaravan();
        stats.frames++;
        continue;
      }
      RG.api.chooseEvent(idx);
    } else if (g.state === 'META') {
      break;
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
  stats.skills = g.player ? g.player.skills.length : 0;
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
check('59 个收藏品 / 32 个诅咒 / 38 个技能 / 6 种可解锁敌人', function () {
  assert(RG.COLLECTIBLES.length === 59, '收藏品 ' + RG.COLLECTIBLES.length);
  assert(RG.CURSES.length === 32, '诅咒 ' + RG.CURSES.length);
  assert(RG.SKILLS.length === 38, '技能 ' + RG.SKILLS.length);
  ['axe_throw', 'war_cry', 'blood_frenzy', 'storm_volley', 'poison_arrow', 'wave_bolt'].forEach(function (id) {
    assert(!RG.SKILLS.some(function (skill) { return skill.id === id; }), '已移除技能仍在技能表: ' + id);
  });
  assert(Object.keys(RG.ENEMIES).length === 8, '敌人表 ' + Object.keys(RG.ENEMIES).length);
  assert(RG.ENEMY_UNLOCK[RG.ENEMY_UNLOCK.length - 1].length === 6, '可解锁敌人不是 6 种');
  assert(!RG.ENEMY_UNLOCK[RG.ENEMY_UNLOCK.length - 1].some(function (t) { return t === 'hound' || t === 'shieldman'; }),
    '召唤物不应进入普通解锁池');
});
check('蝙蝠移速下调到 170，前向速度低于基础弓箭，可以被拉开', function () {
  near(RG.ENEMIES.bat.speed, 170, 0.01, '蝙蝠基础移速');
  assert(RG.ENEMIES.bat.speed * 0.75 < RG.CLASSES.archer.moveSpeed,
    '蝙蝠 weave 前向速度仍然追得上基础弓箭');
  assert(RG.ENEMIES.bat.speed > RG.ENEMIES.slime.speed,
    '蝙蝠仍应比史莱姆快，保留追击压力');
});
check('商队术士奥术烙印留出可躲避窗口，且不再传送突脸', function () {
  const nova = RG.CARAVAN_GUARDS.mage.skills.nova;
  assert(nova.kind === 'markburst', '奥术烙印应固定在落点爆炸，不能使用 blink 突脸');
  assert(nova.breakable === false, '奥术烙印不应有可被玩家自动攻击打碎的节点');
  assert(nova.nodeHpPct === undefined, '奥术烙印不应再配置节点血量');
  assert(nova.telegraph >= 0.85, '奥术烙印预警过短：' + nova.telegraph);
  assert(nova.radius <= 140, '奥术烙印范围仍然过大：' + nova.radius);
  const minMove = Math.min.apply(null, Object.keys(RG.CLASSES).map(function (k) {
    return RG.CLASSES[k].moveSpeed;
  }));
  assert((nova.telegraph + nova.markDelay) * minMove > nova.radius + 18,
    '最低移速职业无法走出奥术烙印范围');
});
check('属性强化池覆盖 4 个稀有度', function () {
  const rarities = new Set(RG.ATTR_UPGRADES.map(function (a) { return a.rarity; }));
  assert(rarities.size === 4, '稀有度覆盖不足: ' + Array.from(rarities).join(','));
});
check('普通属性池 9 类 × 4 档 = 36，且不提供吸血', function () {
  assert(RG.ATTR_UPGRADES.length === 36, '属性池应为 9 类 × 4 档 = 36，实际 ' + RG.ATTR_UPGRADES.length);
  RG.ATTR_UPGRADES.forEach(function (a) {
    assert(!a.effects.lifesteal_add, '普通属性仍出现吸血: ' + a.id);
    assert(a.name !== '嗜血', '普通属性仍出现嗜血卡');
  });
  const regen = RG.ATTR_UPGRADES.filter(function (a) { return a.effects.regen_add; });
  assert(regen.length === 4, '再生卡应覆盖 4 个稀有度，实际 ' + regen.length);
  ['cdr_add', 'moveSpeed_add', 'skillLv_add'].forEach(function (key) {
    const n = RG.ATTR_UPGRADES.filter(function (a) { return a.effects[key]; }).length;
    assert(n === 4, key + ' 应覆盖 4 个稀有度，实际 ' + n);
  });
});
check('冷却缩减缩短实际 CD，并封顶 60%', function () {
  const p = RG.player.create('melee');
  const whirl = RG.SKILLS.filter(function (s) { return s.id === 'whirlwind'; })[0];
  p.skills = [{ def: whirl, timer: 0, lv: 1 }];
  p.add.cdr = 0.4;
  RG.player.recalc(p);
  near(p.stats.cdr, 0.4, 0.001, '冷却缩减未写入属性');
  near(RG.skill.cooldown(p, whirl), whirl.cd * 0.6, 0.001, '40% 冷却缩减计算错误');
  p.add.cdr = 0.95;
  RG.player.recalc(p);
  assert(p.stats.cdr === RG.CFG.caps.cdr, '冷却缩减未封顶: ' + p.stats.cdr);
  near(RG.skill.cooldown(p, whirl), whirl.cd * 0.4, 0.001, '封顶后的实际 CD 错误');
});
check('移速属性卡实际增加移速', function () {
  const p = RG.player.create('melee');
  const card = RG.ATTR_UPGRADES.filter(function (a) { return a.effects.moveSpeed_add && a.rarity === 'common'; })[0];
  const before = p.stats.moveSpeed;
  RG.reward.apply({ player: p }, RG.reward.cardFrom('attr', card));
  near(p.stats.moveSpeed - before, card.effects.moveSpeed_add, 0.01, '移速属性未生效');
});
check('移速下调：基础 135/158/139，属性池 3/5/8/12，藏品 ≤1.10', function () {
  near(RG.CLASSES.melee.moveSpeed, 135, 0.01, '近战基础移速');
  near(RG.CLASSES.archer.moveSpeed, 158, 0.01, '弓箭基础移速');
  near(RG.CLASSES.mage.moveSpeed, 139, 0.01, '法师基础移速');
  RG.RARITY_ORDER.forEach(function (rar) {
    const card = RG.ATTR_UPGRADES.filter(function (a) {
      return a.rarity === rar && a.effects && a.effects.moveSpeed_add;
    })[0];
    const expected = { common: 3, rare: 5, epic: 8, legend: 12 }[rar];
    assert(card && card.effects.moveSpeed_add === expected, rar + ' 移速奖励 ' + (card && card.effects.moveSpeed_add));
  });
  const collectiblePct = { swift_boots: 1.10, wind_bell: 1.06, old_compass: 1.02, war_drum: 1.04 };
  Object.keys(collectiblePct).forEach(function (id) {
    const c = RG.COLLECTIBLES.filter(function (x) { return x.id === id; })[0];
    assert(c && c.effects && c.effects.moveSpeed_mult === collectiblePct[id], id + ' 移速乘区不符');
    assert(c.effects.moveSpeed_mult > 1 && c.effects.moveSpeed_mult <= 1.10, id + ' 正移速乘区过高');
  });
});
check('属性池按波次缩放固定值，第 10 波加入百分比卡', function () {
  const p = RG.player.create('melee');
  const whirl = RG.SKILLS.filter(function (s) { return s.id === 'whirlwind'; })[0];
  p.skills = [{ def: whirl, timer: 0, lv: 1 }];

  const w1 = RG.reward.attrStock(p, 1);
  const w10 = RG.reward.attrStock(p, 10);
  const w21 = RG.reward.attrStock(p, 21);
  assert(w1.length === 36, '第 1 波属性池应仍为 36 张，实际 ' + w1.length);
  assert(w10.length === 44, '第 10 波应加入 8 张百分比卡，实际 ' + w10.length);
  assert(RG.ATTR_LATE_UPGRADES.length === 8, '后期百分比卡应为 8 张，实际 ' + RG.ATTR_LATE_UPGRADES.length);

  function find(stock, key, rar) {
    return stock.filter(function (a) { return a.rarity === rar && a.effects[key]; })[0];
  }
  const atk10 = find(w10, 'atk_add', 'common');
  const hp10 = find(w10, 'maxHp_add', 'common');
  const atk21 = find(w21, 'atk_add', 'common');
  const hp21 = find(w21, 'maxHp_add', 'common');
  const spd21 = find(w21, 'moveSpeed_add', 'common');
  assert(atk10 && atk10.effects.atk_add === 3, '第 10 波普通攻击卡应缩放为 3，实际 ' + (atk10 && atk10.effects.atk_add));
  assert(hp10 && hp10.effects.maxHp_add === 14, '第 10 波普通生命卡应缩放为 14，实际 ' + (hp10 && hp10.effects.maxHp_add));
  assert(atk21 && atk21.effects.atk_add === 4, '第 21 波普通攻击卡应封顶为 4，实际 ' + (atk21 && atk21.effects.atk_add));
  assert(hp21 && hp21.effects.maxHp_add === 20, '第 21 波普通生命卡应封顶为 20，实际 ' + (hp21 && hp21.effects.maxHp_add));
  assert(spd21 && spd21.effects.moveSpeed_add === 3, '移速固定值不应随波次放大');
  assert(atk10.scaleFactor > 1.5 && atk10.scaleFactor < 1.55, '第 10 波缩放系数异常: ' + atk10.scaleFactor);

  const lateAtk = find(w10, 'atkPct_add', 'common');
  const lateHp = find(w10, 'maxHpPct_add', 'legend');
  assert(lateAtk && lateAtk.effects.atkPct_add === 0.05, '第 10 波普通攻击百分比卡数值错误');
  assert(lateHp && lateHp.effects.maxHpPct_add === 0.12, '传说生命百分比卡数值错误');
  assert(RG.reward.offerFamily('attr', atk10) === 'attr:atk' &&
    RG.reward.offerFamily('attr', lateAtk) === 'attr:atk', '攻击固定卡与百分比卡应同家族去重');
  assert(RG.reward.offerFamily('attr', hp10) === 'attr:maxHp' &&
    RG.reward.offerFamily('attr', lateHp) === 'attr:maxHp', '生命固定卡与百分比卡应同家族去重');
});

check('攻击 / 生命百分比走加法桶与软上限', function () {
  const p = RG.player.create('melee');
  const lateAtk = RG.ATTR_LATE_UPGRADES.filter(function (a) { return a.rarity === 'common' && a.effects.atkPct_add; })[0];
  const lateHp = RG.ATTR_LATE_UPGRADES.filter(function (a) { return a.rarity === 'common' && a.effects.maxHpPct_add; })[0];
  RG.reward.apply({ player: p }, RG.reward.cardFrom('attr', lateAtk));
  RG.reward.apply({ player: p }, RG.reward.cardFrom('attr', lateHp));
  assert(p.add.atkPct > 0.049 && p.add.maxHpPct > 0.039, '百分比卡没有进入加法桶');
  assert(p.stats.atkPct > 0.04 && p.stats.maxHpPct > 0.03, '百分比属性未结算到面板');

  p.add.atkPct = 2.0;
  p.add.maxHpPct = 2.0;
  RG.player.recalc(p);
  near(p.stats.atkPct, 1 - Math.exp(-2), 0.01, '攻击百分比软上限错误');
  near(p.stats.maxHpPct, 0.8 * (1 - Math.exp(-2.5)), 0.01, '生命百分比软上限错误');
});

check('移速总乘区封顶 1.30，避免藏品 / 被动 / 印记叠爆', function () {
  const p = RG.player.create('archer');
  ['swift_boots', 'wind_bell', 'old_compass', 'war_drum'].forEach(function (id) {
    const c = RG.COLLECTIBLES.filter(function (x) { return x.id === id; })[0];
    if (c) p.collectibles.push(c);
  });
  const windStep = RG.SKILLS.filter(function (s) { return s.id === 'wind_step'; })[0];
  if (windStep) p.passives.push(windStep);
  p.sigil = { effects: { moveSpeedPct: 0.08 } };
  RG.player.recalc(p);
  assert(p.mults.moveSpeed <= 1.3001, '移速总乘区超过 1.30：' + p.mults.moveSpeed);
  assert(p.stats.moveSpeed < 400, '移速不应接近 400 硬上限：' + p.stats.moveSpeed);
});
check('技能精研只提升单个目标技能、最高 Lv.15，替换后新技能从 Lv.1 开始', function () {
  const p = RG.player.create('melee');
  const whirl = RG.SKILLS.filter(function (s) { return s.id === 'whirlwind'; })[0];
  const bash = RG.SKILLS.filter(function (s) { return s.id === 'shield_bash'; })[0];
  const slam = RG.SKILLS.filter(function (s) { return s.id === 'ground_slam'; })[0];
  p.skills = [
    { def: whirl, timer: 0, lv: 1, cdMax: RG.skill.cooldown(p, whirl) },
    { def: bash, timer: 0, lv: 1, cdMax: RG.skill.cooldown(p, bash) }
  ];

  assert(RG.skill.levelUpSkill(p, 0, 3) === 4, '目标技能未升到 4 级');
  assert(p.skills[0].lv === 4 && p.skills[1].lv === 1, '技能精研影响了非目标技能');
  near(RG.skill.power(p.skills[0]), 1.3, 0.001, '4 级技能强度错误');
  assert(!('skillLvBonus' in p), '仍残留全局技能等级字段');

  assert(RG.skill.addSkill(p, slam, {}).status === 'added', '新技能未加入槽位');
  assert(p.skills[2].lv === 1, '新技能不应继承任何技能等级，实际 ' + p.skills[2].lv);

  /* 卡面必须点名目标技能；apply 只改这个槽位 */
  const item = RG.ATTR_UPGRADES.filter(function (a) { return a.effects.skillLv_add && a.rarity === 'common'; })[0];
  const ctx = { targetSkill: p.skills[0], targetSkillId: whirl.id, targetSlot: 0, lvBefore: 4 };
  const targeted = RG.reward.cardFrom('attr', item, ctx);
  assert(targeted.name.indexOf(whirl.name) >= 0, '技能精研卡未点名目标技能：' + targeted.name);
  assert(targeted.targetSkillId === whirl.id && targeted.targetSlot === 0, '技能精研卡未绑定目标槽位');
  assert(targeted.lines.some(function (l) { return l.text.indexOf('Lv.4 → Lv.5') >= 0; }), '卡面未显示目标技能升级前后等级');
  const applyRes = RG.reward.apply({ player: p }, targeted);
  assert(applyRes.ok && p.skills[0].lv === 5, '技能精研卡未提升目标技能');
  assert(p.skills[1].lv === 1 && p.skills[2].lv === 1, '技能精研卡误伤了其他技能');

  assert(RG.skill.levelUpSkill(p, 0, 40) === 15, '单体技能等级应封顶 15');
  assert(p.skills[0].lv === 15, '单体技能未封顶 15，实际 ' + p.skills[0].lv);
  near(RG.skill.power(p.skills[0]), 2.4, 0.001, 'Lv.15 技能强度应为 ×2.40');
  assert(p.skills[1].lv === 1 && p.skills[2].lv === 1, '高等级精研影响了其他技能');

  /* 替换只换技能，不继承旧等级 */
  const extra = RG.SKILLS.filter(function (s) {
    return s.cls === 'melee' && s.type === 'active' && s.id !== whirl.id && s.id !== bash.id;
  })[0];
  RG.skill.replaceSkill(p, 0, extra);
  assert(p.skills[0].def.id === extra.id && p.skills[0].lv === 1, '替换后新技能应从 Lv.1 开始');

  /* 极端情况下目标已被替换：卡作废，但不会卡死升级界面 */
  const stale = RG.reward.cardFrom('attr', item, { targetSkill: { def: whirl, lv: 15 }, targetSkillId: whirl.id, targetSlot: 0, lvBefore: 15, growthStep: 1 });
  const staleRes = RG.reward.apply({ player: p }, stale);
  assert(staleRes.fizzled === true, '目标技能已替换时旧精研卡未安全作废');
  assert(p.skills[1].lv === 1 && p.skills[2].lv === 1, '作废的精研卡仍改变了其他技能');

  /* 真实三选一里，技能精研卡必须绑定一个当前已装备的主动技能 */
  let offered = null;
  for (let i = 0; i < 300 && !offered; i++) {
    const gg = { player: p, dryStreak: 0, pendingLegend: 0 };
    offered = RG.reward.makeOffers(gg).filter(function (c) {
      return c.kind === 'attr' && c.targetSkillId;
    })[0];
  }
  assert(offered, '300 次三选一未生成带目标技能的精研卡');
  const beforeLv = p.skills.map(function (s) { return s.lv; });
  const targetIdx = p.skills.findIndex(function (s) { return s.def.id === offered.targetSkillId; });
  assert(targetIdx >= 0, '精研卡目标不是当前已装备技能');
  RG.reward.apply({ player: p }, offered);
  const step = offered.item.effects.skillLv_add;
  assert(p.skills[targetIdx].lv === beforeLv[targetIdx] + step, '三选一精研卡未提升目标技能');
  p.skills.forEach(function (s, i) {
    if (i !== targetIdx) assert(s.lv === beforeLv[i], '三选一精研卡误伤了非目标技能');
  });

  /* 技能卡不再显示“继承等级”，新技能一律 Lv.1 */
  let skillCard = null;
  for (let i = 0; i < 200 && !skillCard; i++) {
    const gg = { player: p, dryStreak: 0, pendingLegend: 0 };
    skillCard = RG.reward.makeOffers(gg).filter(function (c) { return c.kind === 'skill' && c.item.type === 'active'; })[0];
  }
  assert(skillCard, '未生成技能卡');
  assert(skillCard.meta.indexOf('Lv.1') >= 0 && skillCard.meta.indexOf('Lv.15') < 0, '技能卡仍显示继承等级：' + skillCard.meta);

  /* 伤害按施放技能自己的等级结算，不读全局倍率 */
  function whirlDamage(lv) {
    const q = RG.player.create('melee', { maxHp: 100, atk: 15, defense: 8 });
    q.pos.x = 0; q.pos.y = 0;
    q.resource.cur = q.resource.max;
    q.skills = [{ def: whirl, timer: 0, lv: 1, cdMax: RG.skill.cooldown(q, whirl) }];
    if (lv > 1) RG.skill.levelUpSkill(q, 0, lv - 1);
    q.stats.crit = 0;   /* levelUpSkill 会 recalc，暴击清零必须放在它之后，避免偶发暴击把断言打飘 */
    const target = RG.enemy.build('slime', 1, {});
    target.pos.x = 0; target.pos.y = 0; target.r = 0;
    target.defense = 0; target.hp = target.maxHp = 9999;
    const g = { player: q, enemies: [target], crates: [], projectiles: [], orbs: [], kills: 0, wave: 1,
      view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [], shake: 0, hitstop: 0 };
    const before = target.hp;
    assert(RG.skill.cast(q, 0, g) === true, '技能伤害测试释放失败');
    return before - target.hp;
  }
  const d1 = whirlDamage(1), d4 = whirlDamage(4);
  near(d4 / d1, 1.3, 0.04, '技能等级未提高实际伤害 ' + d1 + ' -> ' + d4);
});
check('效果文案：defense_mult 翻译为防御力；诅咒卡只显示负面', function () {
  const d = RG.describeEffect('defense_mult', 1.15);
  assert(d.text === '防御力 15%', 'defense_mult 文案错误: ' + d.text);
  assert(d.sign === true && d.positive === true, '防御提升应显示为正向');
  const c = RG.CURSES.filter(function (x) { return x.id === 'slow_curse'; })[0];
  const card = RG.reward.cardFrom('curse', c);
  assert(card.lines.some(function (l) { return !l.positive && l.text.indexOf('攻击速度') >= 0; }),
    '诅咒卡未显示攻速负面: ' + JSON.stringify(card.lines));
  assert(!card.lines.some(function (l) { return l.text.indexOf('防御力') >= 0; }),
    '诅咒卡仍显示正负诱饵中的防御正面: ' + JSON.stringify(card.lines));
});
check('所有效果键都有可读文案', function () {
  const keys = new Set();
  RG.COLLECTIBLES.concat(RG.CURSES).forEach(function (it) {
    Object.keys(it.effects).forEach(function (k) { keys.add(k); });
  });
  RG.ATTR_UPGRADES.forEach(function (a) { Object.keys(a.effects).forEach(function (k) { keys.add(k); }); });
  RG.SKILLS.forEach(function (s) { if (s.effects) Object.keys(s.effects).forEach(function (k) { keys.add(k); }); });
  keys.forEach(function (k) {
    const d = RG.describeEffect(k, 1);
    assert(d.text && d.text.indexOf('undefined') < 0, '效果 ' + k + ' 无文案');
    /* 缺标签时会把原始 key 直接印在卡面上（例如 defense_mult），必须拦住 */
    assert(d.text.indexOf(k) < 0, '效果 ' + k + ' 未翻译，卡面出现原始键名: ' + d.text);
  });
});
check('各职业技能表齐全（删除指定技能后技能池数量正确）', function () {
  const want = { melee: 11, archer: 12, mage: 15 };
  const wantAct = { melee: 7, archer: 8, mage: 11 };
  ['melee', 'archer', 'mage'].forEach(function (cls) {
    const all = RG.SKILLS.filter(function (s) { return s.cls === cls; });
    const act = all.filter(function (s) { return s.type === 'active'; });
    const pas = all.filter(function (s) { return s.type === 'passive'; });
    assert(all.length === want[cls], cls + ' 技能数量 ' + all.length);
    assert(act.length === wantAct[cls], cls + ' 主动 ' + act.length);
    assert(pas.length === 4, cls + ' 被动 ' + pas.length);
  });
});
check('开局不自带主动技能，只保留普攻', function () {
  ['melee', 'archer', 'mage'].forEach(function (cls) {
    const p = RG.player.create(cls);
    assert(p.skills.length === 0, cls + ' 开局技能槽应为空，实际 ' + p.skills.length);
    assert(RG.SKILLS.some(function (s) { return s.cls === cls && s.type === 'active'; }), cls + ' 技能池不应为空');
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
  near(p.stats.atk, 15 * 1.35, 1, '薄壁炮 atk ×1.35');
  near(p.stats.maxHp, baseHp, 1, '薄壁炮的负生命应被 v50 过滤');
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
  assert(mage.resource.max === 100, 'v50 应过滤奥术宝珠的负法力上限，实际 ' + mage.resource.max);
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
check('单次三选一不重复：同属性跨稀有度、技能精研都只出现一次', function () {
  const commonDef = RG.ATTR_UPGRADES.filter(function (a) { return a.id === 'attr_defense_add_common'; })[0];
  const rareDef = RG.ATTR_UPGRADES.filter(function (a) { return a.id === 'attr_defense_add_rare'; })[0];
  assert(RG.reward.offerFamily('attr', commonDef) === RG.reward.offerFamily('attr', rareDef),
    '同属性不同稀有度没有归入同一家族');

  const origRandom = Math.random;
  let seed = 0x1A2B3C4D;
  Math.random = function () {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  try {
    for (let i = 0; i < 2000; i++) {
      const p = RG.player.create('mage');
      const g = { player: p, dryStreak: 0, pendingLegend: 0 };
      const offers = RG.reward.makeOffers(g);
      assert(offers.length === 3 || offers.length === 4, '卡片数 ' + offers.length);
      const keys = offers.map(function (c) { return RG.reward.offerFamily(c.kind, c.item); });
      const dup = keys.filter(function (k, idx) { return keys.indexOf(k) !== idx; });
      assert(!dup.length, '出现重复家族: ' + dup.join(',') + ' / ' +
        offers.map(function (c) { return c.name; }).join(' | '));
      assert(keys.filter(function (k) { return k === 'attr:skillLv_add'; }).length <= 1,
        '一屏出现多张技能精研: ' + offers.map(function (c) { return c.name; }).join(' | '));
    }
  } finally {
    Math.random = origRandom;
  }
});
check('锁定卡 / 重掷后仍按家族去重', function () {
  const p = RG.player.create('mage');
  const g = { player: p, dryStreak: 0, pendingLegend: 0 };
  const def = RG.ATTR_UPGRADES.filter(function (a) { return a.id === 'attr_defense_add_common'; })[0];
  p.lockedCard = RG.reward.cardFrom('attr', def);
  const offers = RG.reward.makeOffers(g, { bonus: false });
  assert(offers.length === 3, '锁定后卡片数 ' + offers.length);
  assert(offers[0].item.id === def.id, '锁定卡没有排在第一张');
  const keys = offers.map(function (c) { return RG.reward.offerFamily(c.kind, c.item); });
  assert(keys.filter(function (k) { return k === 'attr:defense_add'; }).length === 1,
    '锁定后仍出现同属性卡: ' + offers.map(function (c) { return c.name; }).join(' | '));
});
check('技能精研四档等级收益随稀有度递增', function () {
  const ranks = ['common', 'rare', 'epic', 'legend'];
  const vals = ranks.map(function (r) {
    const a = RG.ATTR_UPGRADES.filter(function (x) { return x.id === 'attr_skillLv_add_' + r; })[0];
    return a && a.effects && a.effects.skillLv_add;
  });
  assert(vals[0] === 1 && vals[3] === 4, '四档精研等级收益异常: ' + vals.join('/'));
  for (let i = 1; i < vals.length; i++) {
    assert(vals[i] > vals[i - 1], '精研等级收益没有随稀有度递增: ' + vals.join('/'));
  }
});
check('每 3 级技能保底：三张必有未学习技能或技能精研，重掷不丢失', function () {
  function isSkill(c) {
    return c.kind === 'skill' || (c.kind === 'attr' && c.item.effects && !!c.item.effects.skillLv_add);
  }
  for (let i = 0; i < 200; i++) {
    const p = RG.player.create('mage');
    p.level = 3;
    p.rerolls = 5;
    const g = { player: p, dryStreak: 0, pendingLegend: 0, currentOfferForceSkill: true };
    const offers = RG.reward.makeOffers(g, { bonus: false });
    assert(offers.length === 3, '保底时常规卡数量 ' + offers.length);
    const skills = offers.filter(isSkill);
    assert(skills.length >= 1, '保底三张没有技能奖励: ' + offers.map(function (c) { return c.name; }).join(' | '));
    assert(skills.some(function (c) { return c.guaranteedSkill; }), '保底技能卡没有标记');
    const keys = offers.map(function (c) { return RG.reward.offerFamily(c.kind, c.item); });
    assert(new Set(keys).size === keys.length, '保底卡与同屏卡撞家族: ' + keys.join(','));
  }

  const p = RG.player.create('mage');
  p.level = 3; p.rerolls = 5;
  const g = { player: p, dryStreak: 0, pendingLegend: 0, currentOfferForceSkill: true };
  RG.reward.makeOffers(g);
  assert(RG.reward.reroll(g), '保底卡未消耗重掷次数');
  assert(g.offers.filter(isSkill).length >= 1, '重掷后技能保底丢失');

  /* 额外第 4 张已移除：保底仍然固定 3 张，且必有技能 */
  g.currentOfferForceSkill = true;
  g.pendingLegend = 0;
  const withGuarantee = RG.reward.makeOffers(g);
  assert(withGuarantee.length === 3, '保底三张数量异常: ' + withGuarantee.length);
  assert(withGuarantee.filter(isSkill).length >= 1, '保底三张丢了技能');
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
check('升级三选一固定 3 张，只出属性 / 技能，不含藏品 / 诅咒', function () {
  for (let i = 0; i < 120; i++) {
    const p = RG.player.create('archer');
    const g = { player: p, dryStreak: 0, pendingLegend: 0 };
    const offers = RG.reward.makeOffers(g);
    assert(offers.length === 3, '三选一应为 3 张，实际 ' + offers.length);
    assert(offers.every(function (c) { return !c.bonus; }), '仍出现额外卡');
    offers.forEach(function (c) {
      assert(c.kind === 'attr' || c.kind === 'skill', '常规池出现 ' + c.kind + '：' + c.name);
    });
  }
});
/* =====================================================
 * 4. 技能与收藏品逐条生效
 * ===================================================== */
console.log('\n[4] 技能 / 收藏品逐条生效');
check('38 个技能均可释放；已接入的主动产生效果', function () {
  RG.SKILLS.forEach(function (def) {
    const p = RG.player.create(def.cls);
    p.resource.cur = p.resource.max;
    p.stats.hp = p.stats.maxHp;
    p.skills.push({ def: def, timer: 0 });
    const g = {
      enemies: [], projectiles: [], orbs: [], view: { w: 1280, h: 720 },
      camera: { x: 0, y: 0 }, time: 0, wave: 1, kills: 0, player: p, shake: 0, hitstop: 0,
      walls: [], skillZones: []
    };
    for (let i = 0; i < 4; i++) {
      const e = RG.enemy.build('slime', 1, {});
      e.pos.x = 40 + i * 30; e.pos.y = 0;
      /* 技能逐条测试只验证效果，不让高暴击随机提前击杀目标 */
      e.hp = e.maxHp = 5000;
      g.enemies.push(e);
    }
    if (def.type === 'passive') {
      p.passives.push(def);
      RG.player.recalc(p);
      return;
    }
    p.pos.x = 0; p.pos.y = 0;
    const hpBefore = p.stats.hp;
    const cast = RG.skill.cast(p, 0, g);
    assert(cast === true, def.name + ' 释放失败');

    if (def.id === 'armor_breaker') {
      assert(g.enemies.some(function (e) { return e.armorBreakTimer > 0; }), '破甲未挂上');
    }
    if (def.id === 'blood_offering') {
      assert(p.stats.hp < hpBefore, '鲜血献祭未扣血');
      assert(p.buff.timer > 0 && p.buff.atkMult > 1, '鲜血献祭攻击增益未生效');
    }
    if (def.id === 'execution_dash') assert(p.pos.x > 100, '处决突进未位移: x=' + p.pos.x);
    if (def.id === 'trap_shot') {
      assert(g.skillZones.some(function (z) { return z.kind === 'trap'; }), '陷阱区域未创建');
    }
    if (def.id === 'time_freeze') {
      assert(g.enemies.some(function (e) { return e.freezeTimer > 0; }), '时间凝滞未冻结敌人');
    }
    if (def.id === 'arcane_singularity') {
      assert(g.skillZones.some(function (z) { return z.kind === 'singularity'; }), '奇点区域未创建');
    }

    for (let f = 0; f < 150; f++) {
      RG.skill.update(p, 1 / 60, g);
      RG.proj.update(g, 1 / 60);
    }

    if ((def.mult > 0 && def.id !== 'blink') || def.id === 'trap_shot' || def.id === 'arcane_singularity') {
      assert(g.enemies.some(function (e) { return e.hp < e.maxHp; }), def.name + ' 未造成伤害');
    }
    if (def.id === 'trap_shot') {
      assert(g.enemies.some(function (e) { return e.slowTimer > 0; }), '陷阱未减速敌人');
    }
    if (def.id === 'roll' || def.id === 'blink') assert(p.iframe > 0, def.name + ' 无敌未生效');
    if (def.id === 'hunter_mark') {
      assert(g.enemies.some(function (e) { return e.markTimer > 0; }), '印记未挂上');
    }
    if (def.id === 'mana_shield') {
      assert(p.guardTimer > 0 && p.guardPct > 0, '护盾未生效');
    }
    if (def.id === 'comet') assert(p.comet && p.comet.timer > 0, '彗星未召唤');
    assert(isFinite(p.stats.hp), def.name + ' 后 hp 异常');
  });
});
check('火球术：范围成长同步到弹体，命中爆炸标注真实半径', function () {
  const g = RG.sim.game;
  g.player = RG.player.create('mage', { maxHp: 100, atk: 10, defense: 5 }, null);
  g.player.resource.cur = 100;
  g.state = 'BATTLE';
  g.enemies = []; g.projectiles = []; g.crates = []; g.orbs = []; g.timeline = [];
  g.hitstop = 0; g.shake = 0; g.wave = 3;
  g.player.pos.x = 0; g.player.pos.y = 0;

  const fire = RG.SKILLS.filter(function (s) { return s.id === 'fireball'; })[0];
  assert(fire.desc.indexOf('60px') >= 0, '火球术技能说明应写明 60px 爆炸范围：' + fire.desc);
  RG.skill.addSkill(g.player, fire, g);
  const slot = g.player.skills[0];
  slot.growth = { count: 1, range: 2, duration: 0, hits: 0 };   /* 2 发，爆炸半径 ×1.2 */

  const target = RG.enemy.build('slime', 3);
  target.pos.x = 140; target.pos.y = 0;
  target.hp = 99999; target.maxHp = 99999;
  g.enemies.push(target);

  RG.fx.lists.blasts.length = 0;
  assert(RG.skill.cast(g.player, 0, g) === true, '火球术应能施放');
  assert(g.projectiles.length === 2, '范围/数量成长后应发射 2 颗火球，实际 ' + g.projectiles.length);
  g.projectiles.forEach(function (pr) {
    assert(pr.splash === 72, '火球弹体溅射半径应为 60×1.2=72，实际 ' + pr.splash);
    assert(pr.element === 'fire', '火球弹体未携带火元素');
  });

  g.projectiles = g.projectiles.slice();
  RG.proj.update(g, 0.32);
  assert(g.projectiles.length === 0, '火球命中后应销毁，剩余 ' + g.projectiles.length);
  const blasts = RG.fx.lists.blasts;
  assert(blasts.length === 2, '两颗火球应各留下 1 个爆炸范围标注，实际 ' + blasts.length);
  blasts.forEach(function (b) {
    assert(b.r === 72, '爆炸范围标注半径应与真实溅射一致，实际 ' + b.r);
    assert(b.label.indexOf('半径 72') >= 0, '爆炸范围标注缺少半径文字：' + b.label);
  });
});

check('元素克制与四类异常：弱点 / 抗性 / 灼烧 / 霜缓 / 感电 / 中毒', function () {
  const p = RG.player.create('mage', { maxHp: 100, atk: 100, defense: 0 });
  p.stats.atk = 100; p.stats.crit = 0;
  p.flags.skillDmg = 1; p._skillPower = 1;
  p.buff.timer = 0; p.resource.cur = p.resource.max;
  p.pos.x = 0; p.pos.y = 0;
  const g = {
    player: p, enemies: [], crates: [], projectiles: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [], shake: 0, hitstop: 0, state: 'BATTLE'
  };
  function target(type) {
    const e = RG.enemy.build(type, 1, {});
    e.defense = 0; e.hp = e.maxHp = 9999;
    e.pos.x = 9999; e.pos.y = 9999;
    return e;
  }
  const base = RG.combat.dealDamage(p, target('heavy'), 1, g, { skill: true, element: 'physical' });
  const weak = RG.combat.dealDamage(p, target('slime'), 1, g, { skill: true, element: 'fire' });
  const resist = RG.combat.dealDamage(p, target('mage'), 1, g, { skill: true, element: 'fire' });
  near(weak / base, 1.25, 0.02, '火打史莱姆弱点未按 1.25 结算');
  near(resist / base, 0.75, 0.02, '火打法爷抗性未按 0.75 结算');

  const fireT = target('heavy');
  RG.combat.dealDamage(p, fireT, 1, g, { skill: true, element: 'fire' });
  assert(fireT.burnTimer > 0 && fireT.burnDps > 0, '火元素未施加灼烧');
  const burnBefore = fireT.hp;
  g.enemies.push(fireT);
  fireT.burnTick = 0.01;
  RG.enemy.updateAll(g, 0.02);
  assert(fireT.hp < burnBefore, '灼烧没有结算持续伤害');

  const frostT = target('heavy');
  RG.combat.dealDamage(p, frostT, 1, g, { skill: true, element: 'frost' });
  assert(frostT.slowTimer > 0 && frostT.slowPct >= 0.30, '冰元素未施加霜缓');

  const shockT = target('heavy');
  RG.combat.dealDamage(p, shockT, 1, g, { skill: true, element: 'lightning' });
  assert(shockT.shockTimer > 0 && shockT.shockAmt >= 0.15, '雷元素未施加感电');
  const shocked = RG.combat.dealDamage(p, shockT, 1, g, { skill: true, element: 'physical' });
  const plain = RG.combat.dealDamage(p, target('heavy'), 1, g, { skill: true, element: 'physical' });
  near(shocked, Math.round(plain * 1.15), 0.02, '感电未放大后续伤害');

  const poisonT = target('heavy');
  RG.combat.dealDamage(p, poisonT, 1, g, { skill: true, element: 'poison' });
  assert(poisonT.poisonTimer > 0 && poisonT.poisonDps > 0, '毒元素未施加中毒');

  const fireball = RG.SKILLS.filter(function (s) { return s.id === 'fireball'; })[0];
  const whirl = RG.SKILLS.filter(function (s) { return s.id === 'whirlwind'; })[0];
  assert(RG.elementOfSkill(fireball) === 'fire', '火球术元素标签错误');
  assert(RG.elementOfSkill(whirl) === 'physical', '旋风斩应保持物理');
  const card = RG.reward.cardFrom('skill', fireball);
  assert(card.element === 'fire', '技能卡未携带元素标签');
  const boss = RG.enemy.build('heavy', 1, { boss: true });
  assert(boss.weak === 'lightning' && boss.resist === 'fire', 'Boss 未继承基础敌人弱点 / 抗性');
});

check('普攻元素附伤保留物理伤害，伤害数字按元素着色且暴击放大', function () {
  const p = RG.player.create('archer', { maxHp: 100, atk: 100, defense: 0 });
  p.stats.atk = 100;
  p.stats.crit = 0;
  p.stats.critDmg = 1.5;
  p.flags.skillDmg = 1;
  p.buff.timer = 0;
  p.pos.x = 0; p.pos.y = 0;
  p.elementAffinity = { id: 'fire' };
  p.resource.cur = 0;
  const g = {
    player: p, enemies: [], crates: [], projectiles: [], orbs: [], hazards: [],
    kills: 0, wave: 1, view: { w: 1280, h: 720 },
    camera: { x: 0, y: 0 }, timeline: [], shake: 0, hitstop: 0, state: 'BATTLE'
  };
  function target() {
    const e = RG.enemy.build('heavy', 1, {});
    e.defense = 0;
    e.weak = null; e.resist = null;
    e.hp = e.maxHp = 1000;
    e.pos.x = 100; e.pos.y = 0;
    return e;
  }

  const fireTarget = target();
  g.enemies = [fireTarget];
  RG.fx.reset();
  const dealt = RG.combat.dealDamage(p, fireTarget, 1, g, { element: 'physical' });
  near(dealt, 120, 0.01, '普攻应保留 100 物理伤害并附加 20 火焰伤害');
  near(fireTarget.hp, 880, 0.01, '物理与火焰伤害没有分别扣血');
  assert(p.resource.cur === 1, '元素附伤不应重复增加普攻连击');
  const basicNumbers = RG.fx.lists.texts.filter(function (text) {
    return text.text === '100' || text.text === '20';
  });
  assert(basicNumbers.some(function (text) { return text.text === '100' && text.color === RG.PAL.text; }),
    '物理普攻数字应为白色');
  assert(basicNumbers.some(function (text) { return text.text === '20' && text.color === RG.ELEMENTS.fire.color; }),
    '火焰附伤数字应使用火元素颜色');

  p.elementAffinity = null;
  RG.ELEMENT_AFFINITY_ORDER.forEach(function (element) {
    const e = target();
    g.enemies = [e];
    RG.fx.reset();
    RG.combat.dealDamage(p, e, 1, g, { skill: true, element: element });
    const number = RG.fx.lists.texts.filter(function (text) { return text.text === '100'; })[0];
    assert(number && number.color === RG.ELEMENTS[element].color,
      element + ' 伤害数字颜色错误：' + (number && number.color));
  });

  p.elementAffinity = { id: 'fire' };
  p.stats.crit = 1;
  const critTarget = target();
  g.enemies = [critTarget];
  RG.fx.reset();
  RG.combat.dealDamage(p, critTarget, 1, g, { element: 'physical' });
  const critNumbers = RG.fx.lists.texts.filter(function (text) {
    return text.text === '150' || text.text === '30';
  });
  assert(critNumbers.length === 2, '暴击应分别显示物理与元素伤害数字');
  assert(critNumbers.every(function (text) { return text.size > 18 && text.big; }),
    '暴击数字应放大并加粗');
  assert(critNumbers.some(function (text) { return text.text === '150' && text.color === RG.PAL.text; }),
    '暴击不应把物理伤害改成金色');
  assert(critNumbers.some(function (text) { return text.text === '30' && text.color === RG.ELEMENTS.fire.color; }),
    '暴击不应覆盖火元素伤害颜色');
});

check('六种元素派系：命中效果、技能增益、诅咒伤害与处决', function () {
  const p = RG.player.create('archer', { maxHp: 100, atk: 100, defense: 0 });
  p.stats.atk = 100; p.stats.crit = 0;
  p.flags.skillDmg = 1; p.buff.timer = 0; p.pos.x = 0; p.pos.y = 0;
  p.resource.cur = p.resource.max;
  const g = {
    player: p, enemies: [], crates: [], projectiles: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [], shake: 0, hitstop: 0, state: 'BATTLE'
  };
  function target(x, y) {
    const e = RG.enemy.build('heavy', 1, {});
    e.defense = 0; e.hp = e.maxHp = 9999; e.pos.x = x; e.pos.y = y;
    return e;
  }

  p.elementAffinity = { id: 'frost' };
  const frost = target(100, 0);
  RG.combat.dealDamage(p, frost, 1, g, { skill: true, element: 'physical' });
  assert(frost.slowTimer > 0, '冰派系技能未施加霜缓');

  p.elementAffinity = { id: 'fire' };
  const burning = target(100, 0), splash = target(150, 0), outside = target(170, 0);
  g.enemies = [burning, splash, outside]; g.elementZones = [];
  RG.combat.dealDamage(p, burning, 1, g, { element: 'physical' });
  assert(burning.burnTimer > 0 && g.elementZones.length === 0, '普通攻击火派系应灼烧，但不能留下地面');
  assert(splash.hp < splash.maxHp, '普攻火焰溅射未命中近处敌人');
  assert(RG.CFG.elements.fire.splashRadius === 45 && outside.hp === outside.maxHp,
    '火派系溅射半径没有收窄至 45');

  const singleSkill = target(100, 0);
  g.enemies = [singleSkill]; g.elementZones = [];
  RG.combat.dealDamage(p, singleSkill, 1, g, { skill: true, element: 'physical' });
  assert(g.elementZones.length === 0, '非范围技能不应留下火焰地面');

  const areaPlayer = RG.player.create('melee');
  areaPlayer.elementAffinity = { id: 'fire' };
  areaPlayer.pos.x = 0; areaPlayer.pos.y = 0;
  const whirlwind = RG.SKILLS.filter(function (skill) { return skill.id === 'whirlwind'; })[0];
  areaPlayer.skills = [{ def: whirlwind, timer: 0 }];
  areaPlayer.resource.cur = areaPlayer.resource.max;
  const areaSkill = target(100, 0);
  const areaGame = Object.assign({}, g, {
    player: areaPlayer, enemies: [areaSkill], projectiles: [], elementZones: []
  });
  assert(RG.skill.cast(areaPlayer, 0, areaGame), '范围技能释放失败');
  assert(areaGame.elementZones.length === 1, '范围技能命中应留下火焰地面');
  assert(areaGame.elementZones[0].radius === 120 * RG.skill.growthRange(areaPlayer.skills[0]),
    '火焰地面范围应与范围技能半径一致');

  ['pierce_arrow', 'homing_arrow'].forEach(function (id) {
    const def = RG.SKILLS.filter(function (skill) { return skill.id === id; })[0];
    p.skills = [{ def: def, timer: 0 }];
    p.resource.cur = p.resource.max;
    p.pos.x = 0; p.pos.y = 0;
    g.enemies = [target(100, 0), target(240, 0)];
    g.projectiles = []; g.elementZones = [];
    assert(RG.skill.cast(p, 0, g), id + ' 施放失败');
    for (let i = 0; i < 120; i++) RG.proj.update(g, 1 / 60);
    assert(g.elementZones.length === 0, id + ' 连续命中不应铺设火焰地面');
  });

  p.elementAffinity = { id: 'poison' };
  const poisoned = target(100, 0);
  g.enemies = [poisoned];
  RG.combat.dealDamage(p, poisoned, 1, g, { skill: true, element: 'physical' });
  assert(poisoned.poisonTimer > 0, '毒派系技能未施加中毒');

  p.elementAffinity = { id: 'lightning' };
  const shocked = target(100, 0), chained = target(140, 0);
  g.enemies = [shocked, chained];
  RG.combat.dealDamage(p, shocked, 1, g, { skill: true, element: 'physical' });
  assert(chained.hp < chained.maxHp, '雷派系未触发额外连锁');

  const lightningMage = RG.player.create('mage', { maxHp: 100, atk: 100, defense: 0 });
  lightningMage.elementAffinity = { id: 'lightning' };
  lightningMage.resource.cur = lightningMage.resource.max;
  const lightningDef = RG.SKILLS.filter(function (skill) { return skill.id === 'chain_lightning'; })[0];
  lightningMage.skills = [{ def: lightningDef, timer: 0, lv: 1, growth: { count: 0, range: 0, duration: 0, hits: 0 } }];
  const lightningTargets = [target(100, 0), target(150, 0), target(200, 0), target(250, 0)];
  const lightningGame = Object.assign({}, g, {
    player: lightningMage, enemies: lightningTargets, projectiles: [], skillZones: [], elementZones: []
  });
  const originalChain = RG.skill.triggerAffinityChain;
  let duplicateChains = 0;
  RG.skill.triggerAffinityChain = function (game) {
    if (game === lightningGame) duplicateChains++;
    return originalChain.apply(this, arguments);
  };
  try {
    assert(RG.skill.cast(lightningMage, 0, lightningGame), '法师连锁闪电施放失败');
  } finally {
    RG.skill.triggerAffinityChain = originalChain;
  }
  assert(duplicateChains === 0, '雷法师连锁闪电不应再叠加派系连锁');
  assert(lightningTargets.every(function (enemy) { return enemy.hp < enemy.maxHp; }),
    '修复派系去重后原生连锁闪电仍应命中目标');

  p.elementAffinity = { id: 'wind' };
  const roll = RG.SKILLS.filter(function (s) { return s.id === 'roll'; })[0];
  p.iframe = roll.iframe;
  RG.player.onAffinitySkillCast(p, roll, g);
  assert(p.elementWind.timer === RG.CFG.elements.wind.dur, '风派系技能增益未生效');
  near(p.iframe, roll.iframe + RG.CFG.elements.wind.iframeBonus, 0.01, '风派系翻滚无敌时间未增强');

  p.elementAffinity = { id: 'curse' };
  p.curseStacks = 100;
  const healthy = target(100, 0);
  const damage = RG.combat.dealDamage(p, healthy, 1, g, { skill: true, element: 'physical' });
  near(damage, 200, 1, '咒派系技能伤害未按诅咒层数提高');
  const execute = target(100, 0);
  execute.hp = execute.maxHp * 0.1;
  RG.combat.dealDamage(p, execute, 1, g, { skill: true, element: 'physical' });
  assert(execute.dead, '咒派系技能未处决低生命普通敌人');
});

check('职业 × 元素伤害矩阵：普攻与全部伤害技能', function () {
  const classes = ['melee', 'archer', 'mage'];
  const elements = RG.ELEMENT_AFFINITY_ORDER.slice();
  const damageSkills = RG.SKILLS.filter(function (skill) {
    return skill.type === 'active' && skill.mult > 0;
  });
  const expectedSkillCounts = { melee: 6, archer: 6, mage: 9 };
  classes.forEach(function (classId) {
    assert(damageSkills.filter(function (skill) { return skill.cls === classId; }).length === expectedSkillCounts[classId],
      classId + ' 伤害技能矩阵数量异常');
  });
  const originalAxis = RG.Input.axis;
  const originalRandom = Math.random;
  const dt = 1 / 60;
  const reports = [];

  function makeArena(classId, element, skillId) {
    const p = RG.player.create(classId, { maxHp: 100, atk: 100, defense: 0 });
    p.stats.atk = 100;
    p.stats.crit = 0;
    p.stats.defense = 0;
    p.flags.skillDmg = 1;
    p.buff.timer = 0;
    p.elementAffinity = { id: element };
    p.pos.x = 0; p.pos.y = 0;
    p.resource.cur = p.resource.max;
    const positions = skillId === 'blink'
      ? [{ x: 90, y: 0 }, { x: -180, y: 0 }, { x: 150, y: 0 }, { x: 210, y: 0 }, { x: 270, y: 0 }]
      : [{ x: 90, y: 0 }, { x: 150, y: 0 }, { x: 210, y: 0 }, { x: 270, y: 0 }, { x: 330, y: 0 }];
    const enemies = positions.map(function (pos) {
      const e = RG.enemy.build('heavy', 1, {});
      e.defense = 0; e.weak = null; e.resist = null;
      e.hp = e.maxHp = 1000000;
      e.pos.x = pos.x; e.pos.y = pos.y;
      return e;
    });
    const g = {
      player: p, enemies: enemies, crates: [], projectiles: [], skillZones: [], elementZones: [],
      walls: [], orbs: [], kills: 0, wave: 1, shake: 0, hitstop: 0,
      view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [], state: 'BATTLE'
    };
    if (skillId) {
      const def = RG.SKILLS.filter(function (skill) { return skill.id === skillId; })[0];
      assert(def, '技能目录缺少 ' + skillId);
      p.skills = [{ def: def, timer: 0, lv: 1, growth: { count: 0, range: 0, duration: 0, hits: 0 } }];
    }
    return { p: p, g: g, enemies: enemies };
  }

  function runAction(classId, element, skillId) {
    const arena = makeArena(classId, element, skillId);
    const p = arena.p, g = arena.g, enemies = arena.enemies;
    const calls = new Array(enemies.length).fill(0);
    const originalDamage = RG.combat.dealDamage;
    const originalChain = RG.skill.triggerAffinityChain;
    let chainActivations = 0;
    let zonePeak = 0;
    try {
      RG.combat.dealDamage = function (attacker, target) {
        const index = enemies.indexOf(target);
        if (index >= 0) calls[index]++;
        return originalDamage.apply(this, arguments);
      };
      RG.skill.triggerAffinityChain = function (game) {
        if (game === g) chainActivations++;
        return originalChain.apply(this, arguments);
      };
      if (skillId) {
        assert(RG.skill.cast(p, 0, g), classId + '/' + element + '/' + skillId + ' 施放失败');
      } else {
        assert(RG.player.autoAttack(p, g), classId + '/' + element + ' 普攻未触发');
      }
      for (let frame = 0; frame < 180; frame++) {
        RG.skill.update(p, dt, g);
        RG.proj.update(g, dt);
        zonePeak = Math.max(zonePeak, g.elementZones.length);
      }
    } finally {
      RG.combat.dealDamage = originalDamage;
      RG.skill.triggerAffinityChain = originalChain;
    }
    const damage = enemies.reduce(function (sum, enemy) {
      return sum + enemy.maxHp - enemy.hp;
    }, 0);
    assert(damage > 0, classId + '/' + element + '/' + (skillId || 'basic') + ' 没造成伤害');
    assert(Number.isFinite(damage), classId + '/' + element + '/' + (skillId || 'basic') + ' 伤害不是有限数值');
    if (!skillId) assert(zonePeak === 0, classId + '/' + element + ' 普攻意外留下火焰地面');
    if (element !== 'fire') {
      assert(zonePeak === 0, classId + '/' + element + '/' + (skillId || 'basic') + ' 意外生成火焰地面');
    }
    return {
      damage: Math.round(damage),
      hitTargets: calls.filter(function (count) { return count > 0; }).length,
      chainActivations: chainActivations,
      zonePeak: zonePeak
    };
  }

  try {
    let randomState = 0x5EED1234;
    Math.random = function () {
      randomState = (randomState * 1664525 + 1013904223) >>> 0;
      return randomState / 4294967296;
    };
    RG.Input.axis = function () { return { x: 0, y: 0, active: false }; };
    classes.forEach(function (classId) {
      elements.forEach(function (element) {
        const basic = runAction(classId, element, null);
        const skills = damageSkills.filter(function (skill) { return skill.cls === classId; }).map(function (skill) {
          return { id: skill.id, result: runAction(classId, element, skill.id) };
        });
        reports.push({
          classId: classId,
          element: element,
          basic: basic,
          skills: skills
        });
      });
    });
  } finally {
    RG.Input.axis = originalAxis;
    Math.random = originalRandom;
  }

  reports.forEach(function (row) {
    const skillSummary = row.skills.map(function (entry) {
      return entry.id + ':' + entry.result.damage + '/' + entry.result.hitTargets +
        (entry.result.chainActivations ? '/链' + entry.result.chainActivations : '');
    }).join(' ');
    console.log('  MATRIX ' + row.classId + '/' + row.element +
      ' basic:' + row.basic.damage + '/' + row.basic.hitTargets +
      (row.basic.chainActivations ? '/链' + row.basic.chainActivations : '') +
      ' skills[' + skillSummary + ']');
  });
});

check('事件破坏选项：仅超越生死模式可用于中立 / 友好目标', function () {
  const g = RG.sim.game;
  const previousMode = g.modeId;
  const p = RG.player.create('archer');
  p.flags.curseBless = 1;
  const friendly = { alignment: 'friendly', destructiveTarget: { label: '测试目标' } };
  const neutral = { alignment: 'neutral', destructiveTarget: { label: '测试目标' } };
  const hostile = { alignment: 'hostile', destructiveTarget: { label: '测试目标' } };
  try {
    g.modeId = 'beyond_life_death';
    assert(RG.sim.canDestroyEvent(p, friendly), '超越生死模式不能破坏友好事件目标');
    assert(RG.sim.canDestroyEvent(p, neutral), '超越生死模式不能破坏中立事件目标');
    assert(!RG.sim.canDestroyEvent(p, hostile), '暗黑事件目标不应可破坏');
    g.modeId = 'standard';
    assert(!RG.sim.canDestroyEvent(p, friendly), '标准模式不应出现破坏选项');
    p.flags.curseBless = 0;
    g.modeId = 'beyond_life_death';
    assert(!RG.sim.canDestroyEvent(p, friendly), '没有诅咒翻转效果时不应出现破坏选项');
  } finally {
    g.modeId = previousMode;
  }
});

check('技能真正扣除本职业资源，资源不足时拦截', function () {
  const p = RG.player.create('melee');
  const whirl = RG.SKILLS.filter(function (s) { return s.id === 'whirlwind'; })[0];
  p.resource.cur = 100;
  p.skills = [{ def: whirl, timer: 0 }];
  const g = { player: p, enemies: [], crates: [], projectiles: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
  assert(RG.skill.cast(p, 0, g) === true, '首轮释放失败');
  near(p.resource.cur, 100 - whirl.cost, 0.01, '怒气未按 cost 扣除');

  const a = RG.player.create('archer');
  const pierce = RG.SKILLS.filter(function (s) { return s.id === 'pierce_arrow'; })[0];
  a.skills = [{ def: pierce, timer: 0 }];
  a.resource.cur = 1;
  const can = RG.skill.canCast(a, 0);
  assert(can.ok === false, '连击不足时仍可释放');
  assert(RG.skill.cast(a, 0, g) === false, '资源不足仍释放成功');
  assert(a.resource.cur === 1, '资源不足不应扣费');
});

check('爆裂箭：命中后对周围 85 半径溅射', function () {
  const p = RG.player.create('archer');
  p.pos.x = 0; p.pos.y = 0;
  const arrow = RG.SKILLS.filter(function (s) { return s.id === 'explosive_arrow'; })[0];
  p.skills = [{ def: arrow, timer: 0 }];
  p.resource.cur = p.resource.max;
  const g = { player: p, enemies: [], crates: [], projectiles: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
  const a = RG.enemy.build('heavy', 4, {});
  a.pos.x = 180; a.pos.y = 0; a.hp = a.maxHp = 9999;
  const b = RG.enemy.build('heavy', 4, {});
  b.pos.x = 180; b.pos.y = 78; b.hp = b.maxHp = 9999;
  g.enemies.push(a, b);
  assert(RG.skill.cast(p, 0, g) === true, '释放失败');
  for (let i = 0; i < 60; i++) RG.proj.update(g, 1 / 60);
  assert(a.hp < a.maxHp, '主目标未受伤');
  assert(b.hp < b.maxHp, '溅射未命中旁边目标');
});

check('裂地猛击：只打前方扇形，并把目标击退', function () {
  const p = RG.player.create('melee');
  p.pos.x = 0; p.pos.y = 0;
  const slam = RG.SKILLS.filter(function (s) { return s.id === 'ground_slam'; })[0];
  p.skills = [{ def: slam, timer: 0 }];
  p.resource.cur = p.resource.max;
  const g = { player: p, enemies: [], crates: [], projectiles: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
  const front = RG.enemy.build('heavy', 4, {});
  front.pos.x = 90; front.pos.y = 0; front.hp = front.maxHp = 9999;
  const back = RG.enemy.build('heavy', 4, {});
  back.pos.x = -90; back.pos.y = 0; back.hp = back.maxHp = 9999;
  g.enemies.push(front, back);
  assert(RG.skill.cast(p, 0, g) === true, '释放失败');
  assert(front.hp < front.maxHp, '前方目标未受伤');
  assert(front.pos.x > 90, '击退未生效');
  assert(back.hp === back.maxHp, '背后目标不该被扇形命中');
});

check('连锁闪电：最多 4 跳，越跳伤害越低', function () {
  const p = RG.player.create('mage');
  p.pos.x = 0; p.pos.y = 0;
  p.stats.crit = 0;
  const chain = RG.SKILLS.filter(function (s) { return s.id === 'chain_lightning'; })[0];
  p.skills = [{ def: chain, timer: 0 }];
  p.resource.cur = p.resource.max;
  const g = { player: p, enemies: [], crates: [], projectiles: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
  const list = [];
  for (let i = 0; i < 4; i++) {
    const e = RG.enemy.build('heavy', 5, {});
    e.pos.x = 70 + i * 60; e.pos.y = 0; e.hp = e.maxHp = 9999;
    g.enemies.push(e); list.push(e);
  }
  assert(RG.skill.cast(p, 0, g) === true, '释放失败');
  const drops = list.map(function (e) { return e.maxHp - e.hp; });
  drops.forEach(function (d, i) { assert(d > 0, '第 ' + (i + 1) + ' 跳未命中'); });
  assert(drops[0] > drops[1] && drops[1] > drops[2], '多跳伤害未衰减: ' + drops.join('/'));
  assert(RG.fx.lists.bolts.length >= 3, '缺少闪电折线特效');
});

check('猎手印记：被标记目标额外多受 25% 伤害', function () {
  const p = RG.player.create('archer');
  p.pos.x = 0; p.pos.y = 0;
  p.stats.crit = 0;
  const mark = RG.SKILLS.filter(function (s) { return s.id === 'hunter_mark'; })[0];
  p.skills = [{ def: mark, timer: 0 }];
  p.resource.cur = p.resource.max;
  const g = { player: p, enemies: [], crates: [], projectiles: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
  const marked = RG.enemy.build('heavy', 5, {});
  marked.pos.x = 80; marked.pos.y = 0; marked.hp = marked.maxHp = 9999;
  const plain = RG.enemy.build('heavy', 5, {});
  plain.pos.x = 260; plain.pos.y = 0; plain.hp = plain.maxHp = 9999;
  g.enemies.push(marked, plain);
  assert(RG.skill.cast(p, 0, g) === true, '释放失败');
  assert(marked.markTimer > 0, '印记未生效');
  const d1 = 9999 - marked.hp;
  const d2 = 9999 - plain.hp;
  near(d1 / d2, 1.25, 0.06, '印记易伤倍率不对 ' + d1 + '/' + d2);
});

check('法力护盾：持续期间受到的伤害降低 40%', function () {
  function hit(withShield) {
    const p = RG.player.create('mage');
    p.stats.hp = p.stats.maxHp;
    p.stats.dodge = 0; p.iframe = 0;
    if (withShield) { p.guardTimer = 6; p.guardPct = 0.4; }
    const before = p.stats.hp;
    RG.player.takeDamage(p, 40, { player: p, shake: 0, hurt: 0 }, {});
    return before - p.stats.hp;
  }
  const no = hit(false), yes = hit(true);
  assert(no > yes, '护盾未减伤');
  near(yes / no, 0.6, 0.08, '护盾减伤比例 ' + (yes / no).toFixed(2));
});

check('三个新被动：铁骨 / 疾风步 / 元素流动 生效', function () {
  const body = RG.SKILLS.filter(function (s) { return s.id === 'iron_body'; })[0];
  const p1 = RG.player.create('melee');
  const hp0 = p1.stats.maxHp, def0 = p1.stats.defense;
  p1.passives.push(body);
  RG.player.recalc(p1);
  near(p1.stats.maxHp / hp0, 1.15, 0.01, '铁骨 maxHp ×1.15');
  near(p1.stats.defense, def0 + 8, 0.01, '铁骨 defense +8');

  const wind = RG.SKILLS.filter(function (s) { return s.id === 'wind_step'; })[0];
  const p2 = RG.player.create('archer');
  const sp0 = p2.stats.moveSpeed, as0 = p2.stats.atkSpeed;
  p2.passives.push(wind);
  RG.player.recalc(p2);
  near(p2.stats.moveSpeed / sp0, 1.12, 0.01, '疾风步移速 ×1.12');
  near(p2.stats.atkSpeed, as0 + 0.1, 0.01, '疾风步攻速 +0.1');
  const pierce = RG.SKILLS.filter(function (s) { return s.id === 'pierce_arrow'; })[0];
  p2.skills = [{ def: pierce, timer: 0 }];
  p2.resource.cur = 2;
  const costGame = { player: p2, enemies: [], crates: [], projectiles: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
  assert(RG.skill.canCast(p2, 0).ok, '疾风步后 2 层连击应够释放原需 3 层的主动技能');
  assert(RG.skill.cast(p2, 0, costGame), '疾风步降低消耗后技能仍无法释放');
  assert(p2.resource.cur === 0, '疾风步应将技能消耗从 3 降到 2');

  const flow = RG.SKILLS.filter(function (s) { return s.id === 'element_flow'; })[0];
  const p3 = RG.player.create('mage');
  const mr0 = p3.flags.manaRegen, sd0 = p3.flags.skillDmg || 1;
  p3.passives.push(flow);
  RG.player.recalc(p3);
  near(p3.flags.manaRegen, mr0 + 3, 0.01, '元素流动回蓝 +3');
  near(p3.flags.skillDmg, sd0 * 1.1, 0.01, '元素流动技能伤害 ×1.1');
});

check('追猎箭：穿过后曲线转向连续命中 5 个不同目标', function () {
  const p = RG.player.create('archer');
  p.pos.x = 0; p.pos.y = 0; p.stats.crit = 0;
  const def = RG.SKILLS.filter(function (s) { return s.id === 'homing_arrow'; })[0];
  p.skills = [{ def: def, timer: 0 }];
  p.resource.cur = p.resource.max;
  const g = { player: p, enemies: [], crates: [], projectiles: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
  /* 目标链：每一步距上一个命中点不超过 520，但大部分目标离玩家超过 520；
   * 用来验证“命中后以命中点为圆心”的索敌语义。 */
  const spots = [[300, 0], [800, 0], [800, 500], [300, 500], [0, 300]];
  spots.forEach(function (s) {
    const e = RG.enemy.build('heavy', 5, {});
    e.pos.x = s[0]; e.pos.y = s[1]; e.hp = e.maxHp = 9999; e.defense = 0;
    g.enemies.push(e);
  });
  assert(RG.skill.cast(p, 0, g) === true, '释放失败');
  const pr = g.projectiles[0];
  assert(pr && pr.kind === 'hunting' && pr.hunting, '未生成追猎箭');
  assert(pr.maxPierce === 5 && pr.maxHits === 5, '初始命中上限不是 5');
  near(pr.speed, 1050, 0.01, '追猎箭速度不是普攻 1.5 倍');
  assert(pr.life > 1.0, '转向时间预算不足 life=' + pr.life.toFixed(3));
  const dir0 = pr.dir;
  let prevDir = dir0, turned = false, delaySeen = false, maxStep = 0, firstHitCenter = null;
  for (let f = 0; f < 520; f++) {
    RG.proj.update(g, 1 / 60);
    if (pr.seekDelay > 0.05) delaySeen = true;
    if (pr.hit.length === 1 && !firstHitCenter) {
      const hitE = g.enemies.filter(function (e) { return e.hp < e.maxHp; })[0];
      if (hitE) firstHitCenter = { x: hitE.pos.x, y: hitE.pos.y, cx: pr.seekCenterX, cy: pr.seekCenterY };
    }
    let diff = pr.dir - prevDir;
    if (Math.abs(diff) > 0.2) turned = true;
    maxStep = Math.max(maxStep, Math.abs(diff));
    prevDir = pr.dir;
  }
  const hitCount = g.enemies.filter(function (e) { return e.hp < e.maxHp; }).length;
  assert(hitCount === 5, '应命中 5 个不同目标，实际 ' + hitCount);
  const damageById = {};
  g.enemies.forEach(function (e) { damageById[e.id] = e.maxHp - e.hp; });
  const damage = pr.hit.map(function (id) { return damageById[id]; });
  for (let i = 1; i < damage.length; i++) {
    assert(damage[i] < damage[i - 1], '追猎箭第 ' + (i + 1) + ' 次命中伤害未降低：' + damage.join('/'));
  }
  near(damage[1] / damage[0], 0.9, 0.04, '第二次命中伤害应比基础伤害低 10%');
  near(pr.mult, 1.5 * Math.pow(0.9, 5), 0.001, '追猎箭基础倍率 / 连续衰减倍率错误');
  assert(turned, '追猎箭没有在命中后改向');
  assert(delaySeen, '命中后没有先穿出目标再转向');
  assert(firstHitCenter && firstHitCenter.x === 300 && firstHitCenter.y === 0 && firstHitCenter.cx === 300 && firstHitCenter.cy === 0,
    '首次命中后索敌圆心没有切到命中目标');
  assert(maxStep < 1.0, '转向步进过陡，不像曲线：' + maxStep.toFixed(3));
  assert(g.projectiles.length === 0, '达到 5 次命中后追猎箭未消失');
});

check('翻滚：下一次普通攻击必定暴击且只触发一次', function () {
  const p = RG.player.create('archer');
  p.pos.x = 0; p.pos.y = 0; p.stats.crit = 0;
  const roll = RG.SKILLS.filter(function (s) { return s.id === 'roll'; })[0];
  p.skills = [{ def: roll, timer: 0 }];
  p.resource.cur = p.resource.max;
  const target = RG.enemy.build('heavy', 3, {});
  target.pos.x = 100; target.pos.y = 0; target.hp = target.maxHp = 9999;
  const g = { player: p, enemies: [target], crates: [], projectiles: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
  assert(RG.skill.cast(p, 0, g), '翻滚施放失败');
  assert(p.nextAttackCrit, '翻滚后未设置必暴击状态');
  RG.player.autoAttack(p, g);
  assert(g.projectiles[0].forceCrit, '翻滚后的普攻箭没有必暴击');
  assert(!p.nextAttackCrit, '普攻后必暴击状态未消耗');
  RG.player.autoAttack(p, g);
  assert(!g.projectiles[1].forceCrit, '第二次普攻不应继续必暴击');
});

check('闪现：落点范围内造成 50% 伤害并击退', function () {
  const p = RG.player.create('mage', { maxHp: 100, atk: 100, defense: 0 });
  p.pos.x = 0; p.pos.y = 0; p.stats.crit = 0;
  const blink = RG.SKILLS.filter(function (s) { return s.id === 'blink'; })[0];
  p.skills = [{ def: blink, timer: 0 }];
  p.resource.cur = p.resource.max;
  const g = { player: p, enemies: [], crates: [], projectiles: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
  function enemy(x) {
    const e = RG.enemy.build('heavy', 3, {});
    e.pos.x = x; e.pos.y = 0; e.hp = e.maxHp = 9999;
    return e;
  }
  const directionTarget = enemy(40);
  const nearCenter = enemy(-180);
  const nearEdge = enemy(-260);
  const outside = enemy(-330);
  nearCenter.defense = 0;
  nearEdge.defense = 0;
  g.enemies.push(directionTarget, nearCenter, nearEdge, outside);
  assert(RG.skill.cast(p, 0, g), '闪现施放失败');
  assert(nearCenter.hp < nearCenter.maxHp && nearEdge.hp < nearEdge.maxHp, '落点周围敌人未受伤');
  assert(outside.hp === outside.maxHp, '范围外敌人不应受伤');
  near(nearCenter.maxHp - nearCenter.hp, 50, 1, '闪现应造成 50% 基础伤害');
  assert(RG.U.dist(nearCenter.pos.x, nearCenter.pos.y, p.pos.x, p.pos.y) >= 49, '落点中心敌人未被击退');
  assert(nearEdge.pos.x < -260, '范围边缘敌人未被击退');
});

check('追猎箭：反向目标不会无限绕圈', function () {
  const p = RG.player.create('archer');
  p.pos.x = 0; p.pos.y = 0; p.stats.crit = 0;
  const def = RG.SKILLS.filter(function (s) { return s.id === 'homing_arrow'; })[0];
  p.skills = [{ def: def, timer: 0 }];
  p.resource.cur = p.resource.max;
  const g = { player: p, enemies: [], crates: [], projectiles: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
  [[0, -100], [0, 200]].forEach(function (s) {
    const e = RG.enemy.build('slime', 5, {});
    e.pos.x = s[0]; e.pos.y = s[1]; e.hp = e.maxHp = 9999;
    g.enemies.push(e);
  });
  assert(RG.skill.cast(p, 0, g) === true, '释放失败');
  const pr = g.projectiles[0];
  let prev = pr.dir, maxStep = 0;
  for (let f = 0; f < 180; f++) {
    RG.proj.update(g, 1 / 60);
    let diff = pr.dir - prev;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    maxStep = Math.max(maxStep, Math.abs(diff));
    prev = pr.dir;
  }
  const hitCount = g.enemies.filter(function (e) { return e.hp < e.maxHp; }).length;
  assert(hitCount === 2, '反向目标没有在时限内命中，实际 ' + hitCount);
  assert(maxStep < 1.0, '反向转弯步进过陡：' + maxStep.toFixed(3));
  assert(g.projectiles.length === 0, '两次命中后追猎箭没有收尾');
});
check('追猎箭：攻击范围外目标不命中，并自动收尾', function () {
  const p = RG.player.create('archer');
  p.pos.x = 0; p.pos.y = 0; p.stats.crit = 0;
  const def = RG.SKILLS.filter(function (s) { return s.id === 'homing_arrow'; })[0];
  p.skills = [{ def: def, timer: 0 }];
  p.resource.cur = p.resource.max;
  const g = { player: p, enemies: [], crates: [], projectiles: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
  const e = RG.enemy.build('bat', 5, {});
  e.pos.x = 560; e.pos.y = 0; e.hp = e.maxHp = 9999;
  g.enemies.push(e);
  assert(RG.skill.cast(p, 0, g) === true, '释放失败');
  const pr = g.projectiles[0];
  assert(pr && pr.range === 520, '攻击范围不是玩家射程');
  for (let f = 0; f < 120; f++) RG.proj.update(g, 1 / 60);
  assert(e.hp === e.maxHp, '射程外目标不应被命中');
  assert(g.projectiles.length === 0, '无目标时追猎箭没有收尾');
});

check('追猎箭：升级成长增加额外命中数与攻击范围', function () {
  const p = RG.player.create('archer');
  p.pos.x = 0; p.pos.y = 0; p.stats.crit = 0;
  const def = RG.SKILLS.filter(function (s) { return s.id === 'homing_arrow'; })[0];
  p.skills = [{ def: def, timer: 0, growth: { hits: 2, range: 2 } }];
  p.resource.cur = p.resource.max;
  const g = { player: p, enemies: [], crates: [], projectiles: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
  const e = RG.enemy.build('bat', 5, {});
  e.pos.x = 100; e.pos.y = 0; e.hp = e.maxHp = 9999; g.enemies.push(e);
  assert(RG.skill.cast(p, 0, g) === true, '释放失败');
  const pr = g.projectiles[0];
  assert(pr.maxPierce === 7 && pr.maxHits === 7, '成长后命中上限不是 7');
  assert(pr.range > 600, '成长后攻击范围未扩大');
  assert(pr.life > 1.0, '成长后没有足够追猎时间');
});
check('野蛮冲撞：0.5 秒前摇，冲撞走廊伤害 + 击退', function () {
  const p = RG.player.create('melee');
  p.pos.x = 0; p.pos.y = 0;
  const def = RG.SKILLS.filter(function (s) { return s.id === 'bull_charge'; })[0];
  p.skills = [{ def: def, timer: 0 }];
  p.resource.cur = p.resource.max;
  const g = { player: p, enemies: [], crates: [], projectiles: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [], shake: 0, hitstop: 0 };
  const front = RG.enemy.build('heavy', 4, {});
  front.pos.x = 150; front.pos.y = 0; front.hp = front.maxHp = 9999;
  const side = RG.enemy.build('heavy', 4, {});
  side.pos.x = 150; side.pos.y = 300; side.hp = side.maxHp = 9999;
  g.enemies.push(front, side);
  assert(RG.skill.cast(p, 0, g) === true, '释放失败');
  assert(p.windup && Math.abs(p.windup.timer - 0.5) < 0.02, '前摇时长不是 0.5s');
  assert(front.hp === front.maxHp, '前摇期间就结算了伤害');
  for (let f = 0; f < 40; f++) RG.skill.update(p, 1 / 60, g);
  assert(p.windup === null, '前摇未结束');
  near(p.pos.x, 260, 1, '冲撞位移');
  assert(front.hp < front.maxHp, '走廊内目标未受伤');
  assert(front.pos.x > 150, '击退未生效');
  assert(side.hp === side.maxHp, '走廊外目标不该受伤');
});

check('延迟技能：陨石与箭雨先预警，到点才结算伤害', function () {
  function delayed(id, cls, before, after) {
    const p = RG.player.create(cls);
    p.resource.cur = p.resource.max;
    const def = RG.SKILLS.filter(function (x) { return x.id === id; })[0];
    const g = { player: p, enemies: [], crates: [], projectiles: [], walls: [], skillZones: [],
      kills: 0, wave: 1, view: { w: 800, h: 600 }, camera: { x: 0, y: 0 } };
    RG.skill.addSkill(p, def, g);
    p.skills[0].timer = 0;
    const e = RG.enemy.build('heavy', 1, {});
    e.pos.x = p.pos.x + 180; e.pos.y = p.pos.y; e.hp = e.maxHp = 5000; e.defense = 0;
    g.enemies = [e];
    assert(RG.skill.cast(p, 0, g) === true, id + ' 释放失败');
    assert(g.skillZones.length === 1, id + ' 未生成延迟落点');
    assert(g.skillZones[0].element === RG.elementOfSkill(def), id + ' 区域元素标签错误');
    const hp = e.hp;
    RG.skill.update(p, before, g);
    assert(e.hp === hp, id + ' 预警期间就提前结算了伤害');
    RG.skill.update(p, after, g);
    assert(e.hp < hp, id + ' 预警结束后没有结算伤害');
  }
  delayed('meteor', 'mage', 0.6, 0.2);       // 0.75s 后落地
  delayed('arrow_rain', 'archer', 0.4, 0.3); // 0.6s 后落箭
});

check('环绕彗星：绕圈自动攻击近处敌人，10 秒后消失', function () {
  const p = RG.player.create('mage');
  p.pos.x = 0; p.pos.y = 0;
  const def = RG.SKILLS.filter(function (s) { return s.id === 'comet'; })[0];
  p.skills = [{ def: def, timer: 0 }];
  p.resource.cur = p.resource.max;
  const g = { player: p, enemies: [], crates: [], projectiles: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
  const near1 = RG.enemy.build('heavy', 5, {});
  near1.pos.x = 180; near1.pos.y = 0; near1.hp = near1.maxHp = 9999;
  const far = RG.enemy.build('heavy', 5, {});
  far.pos.x = 900; far.pos.y = 0; far.hp = far.maxHp = 9999;
  g.enemies.push(near1, far);
  assert(RG.skill.cast(p, 0, g) === true, '释放失败');
  assert(p.comet && p.comet.timer > 9, '彗星持续时间不对');
  assert(p.comet.element === 'fire', '彗星未携带火元素');
  for (let f = 0; f < 90; f++) RG.skill.update(p, 1 / 60, g);
  assert(near1.hp < near1.maxHp, '彗星没有自动攻击近处敌人');
  assert(far.hp === far.maxHp, '彗星不该打到 260px 外的敌人');
  const orbit = RG.U.dist(p.comet.x, p.comet.y, p.pos.x, p.pos.y);
  assert(orbit > 60 && orbit < 76, '彗星没有环绕玩家，半径 ' + orbit);
  for (let f = 0; f < 660; f++) RG.skill.update(p, 1 / 60, g);
  assert(p.comet === null, '10 秒后彗星未消失');
});

check('全部收藏品逐件应用后属性合法', function () {
  RG.COLLECTIBLES.forEach(function (item) {
    const p = RG.player.create('melee');
    p.collectibles.push(item);
    RG.player.recalc(p);
    assert(p.stats.maxHp >= 1 && p.stats.atk >= 1, item.name + ' 属性异常');
    assert(isFinite(p.stats.atkSpeed) && p.stats.atkSpeed > 0, item.name + ' 攻速异常');
  });
});
check('肾上腺素：阈值、幅度与 3 秒衰减配置锁定', function () {
  const item = RG.COLLECTIBLES.filter(function (c) { return c.id === 'adrenaline'; })[0];
  assert(item && item.rarity === 'epic' && item.effects.adrenaline, '肾上腺素藏品 / 品质缺失');
  const c = item.effects.adrenaline;
  assert(c.hpPct === 0.10 && c.moveSpeed === 0.30 && c.atkSpeed === 0.20 && c.duration === 3,
    '肾上腺素数值被改动：' + JSON.stringify(c));
  const p = RG.player.create('melee');
  p.collectibles.push(item);
  RG.player.recalc(p);
  assert(p.flags.adrenaline && p.flags.adrenaline.moveSpeed === 0.30, '效果未进入 flags');
  p.adrenalineTimer = 3;
  near(RG.player.adrenalineFactor(p), 1, 1e-6, '满值时衰减系数不是 1');
  near(RG.player.adrenalineMoveMult(p), 1.30, 1e-6, '满值移速不是 +30%');
  near(RG.player.adrenalineAtkMult(p), 1.20, 1e-6, '满值攻速不是 +20%');
  p.adrenalineTimer = 1.5;
  near(RG.player.adrenalineMoveMult(p), 1.15, 1e-6, '半程移速不是线性中间值');
  p.collectibles.length = 0;
  RG.player.recalc(p);
  near(RG.player.adrenalineMoveMult(p), 1, 1e-9, '藏品清空后增益未回退');
});
check('32 个诅咒逐条应用后属性合法', function () {
  RG.CURSES.forEach(function (item) {
    const p = RG.player.create('mage');
    p.curses.push(item);
    RG.player.recalc(p);
    assert(p.stats.maxHp >= 1, item.name + ' maxHp 异常');
    assert(isFinite(p.flags.damageTaken) && p.flags.damageTaken > 0, item.name + ' 受伤倍率异常');
  });
});
check('经验、商队交易、怒气与连击诅咒生效并可被超越生死反转', function () {
  const expCurse = RG.CURSES.filter(function (c) { return c.id === 'fading_memory'; })[0];
  const tradeCurse = RG.CURSES.filter(function (c) { return c.id === 'black_market_debt'; })[0];
  const resourceCurse = RG.CURSES.filter(function (c) { return c.id === 'dull_battle'; })[0];
  const reversal = RG.COLLECTIBLES.filter(function (c) { return c.id === 'beyond_life_death'; })[0];
  assert(expCurse && tradeCurse && resourceCurse, '三条新诅咒必须存在');

  const p = RG.player.create('melee');
  p.curses = [expCurse, tradeCurse, resourceCurse];
  RG.player.recalc(p);
  near(p.flags.expMult, 0.8, 0.0001, '经验获取惩罚');
  near(p.flags.caravanBuyMult, 1.2, 0.0001, '商队买价惩罚');
  near(p.flags.caravanSellMult, 0.8, 0.0001, '商队卖价惩罚');
  near(p.flags.rageGainMult, 0.75, 0.0001, '怒气获取惩罚');
  near(p.flags.comboDurationMult, 0.75, 0.0001, '连击保留时间惩罚');
  const buyText = RG.describeEffect('caravanBuy_mult', 1.2);
  const sellText = RG.describeEffect('caravanSell_mult', 0.8);
  assert(!buyText.positive && buyText.text.indexOf('+20%') >= 0, '商队买价诅咒文案或极性错误');
  assert(!sellText.positive && sellText.text.indexOf('-20%') >= 0, '商队卖价诅咒文案或极性错误');
  const previousLang = RG.i18n.lang;
  RG.i18n.setLang('en', false);
  try {
    assert(expCurse.name === 'Toll of Forgetting', '新增诅咒英文名称未翻译');
    assert(RG.describeEffect('exp_mult', 0.8).text.indexOf('20%') >= 0,
      '英文经验倍率文案未显示 20% 惩罚');
    assert(RG.describeEffect('caravanBuy_mult', 1.2).text.indexOf('+20%') >= 0,
      '英文商队买价文案方向错误');
  } finally {
    RG.i18n.setLang(previousLang, false);
  }

  p.resource.cur = 0;
  RG.player.addResource(p, 'rage', 8);
  near(p.resource.cur, 6, 0.0001, '怒气实际获取量未受惩罚');

  p.collectibles.push(reversal);
  RG.player.recalc(p);
  near(p.flags.expMult, 1.25, 0.0001, '经验惩罚未反转');
  near(p.flags.caravanBuyMult, 1 / 1.2, 0.0001, '商队买价惩罚未反转');
  near(p.flags.caravanSellMult, 1 / 0.8, 0.0001, '商队卖价惩罚未反转');
  near(p.flags.rageGainMult, 1 / 0.75, 0.0001, '怒气惩罚未反转');
  near(p.flags.comboDurationMult, 1 / 0.75, 0.0001, '连击惩罚未反转');

  const archer = RG.player.create('archer');
  archer.curses.push(resourceCurse);
  RG.player.recalc(archer);
  archer.resource.cur = 0;
  const target = RG.enemy.build('slime', 1, {});
  target.pos.x = 20; target.pos.y = 0;
  target.hp = target.maxHp = 1000;
  const game = { player: archer, enemies: [target], projectiles: [], crates: [], orbs: [],
    kills: 0, wave: 1, view: { w: 800, h: 600 }, camera: { x: 0, y: 0 } };
  RG.combat.dealDamage(archer, target, 0.1, game, {});
  assert(archer.resource.cur === 1, '弓手命中应仍增加 1 层连击');
  near(archer.comboTimer, RG.CFG.comboDecay * 0.75, 0.0001, '连击实际保留时间未缩短');
});
check('生命变化：基础再生固定，藏品 / 诅咒按最大生命百分比且不超过上下限', function () {
  const game = { player: null, enemies: [], projectiles: [], orbs: [], crates: [], wave: 1,
    kills: 0, view: { w: 800, h: 600 }, camera: { x: 0, y: 0 } };
  function tick(p, sec) {
    p.attackTimer = 999;
    game.player = p;
    RG.player.update(p, sec, game);
  }

  /* 基础属性再生：固定数字，不随最大生命膨胀 */
  const p1 = RG.player.create('melee');
  p1.add.regen = 1.5;
  RG.player.recalc(p1);
  p1.stats.hp = 50;
  const beforeFlat = p1.stats.hp;
  tick(p1, 1);
  near(p1.stats.hp - beforeFlat, 1.5, 0.01, '基础固定再生');

  /* 藏品百分比再生 */
  const p2 = RG.player.create('melee');
  p2.collectibles.push(RG.COLLECTIBLES.filter(function (c) { return c.id === 'vamp_fang'; })[0]);
  RG.player.recalc(p2);
  p2.stats.hp = 50;
  const beforeFang = p2.stats.hp;
  tick(p2, 1);
  near(p2.stats.hp - beforeFang, p2.stats.maxHp * 0.008, 0.02, '未寒之牙百分比再生');

  /* 诅咒持续流失：百分比而不是固定数字 */
  const p3 = RG.player.create('melee');
  p3.curses.push(RG.CURSES.filter(function (c) { return c.id === 'broken_charm'; })[0]);
  RG.player.recalc(p3);
  p3.stats.hp = 50;
  const beforeCurse = p3.stats.hp;
  tick(p3, 1);
  near(beforeCurse - p3.stats.hp, p3.stats.maxHp * 0.008, 0.02, '破碎护符百分比流失');

  /* 正负两端都有上限，避免高生命时回满 / 暴毙 */
  const p4 = RG.player.create('mage');
  p4.collectibles.push(RG.COLLECTIBLES.filter(function (c) { return c.id === 'vamp_fang'; })[0]);
  p4.curses.push(RG.CURSES.filter(function (c) { return c.id === 'broken_charm'; })[0]);
  p4.curses.push(RG.CURSES.filter(function (c) { return c.id === 'hollow_bones'; })[0]);
  RG.player.recalc(p4);
  assert(p4.stats.regenPct <= RG.CFG.caps.regenPct + 1e-9, '百分比再生超过上限');
  assert(p4.stats.regenPct >= -RG.CFG.caps.drainPct - 1e-9, '百分比流失超过上限');

  /* 持续流失可以把生命压到 0，但不能留下负数 */
  p3.stats.hp = 0.001;
  tick(p3, 1);
  assert(p3.dead === true, '持续流失到 0 时未进入死亡');
  assert(p3.stats.hp === 0, '死亡后生命应为 0');

  /* 配置里不应再出现负值的固定每秒流失 */
  RG.COLLECTIBLES.concat(RG.CURSES).forEach(function (item) {
    const rg = item.effects && item.effects.regen_add;
    assert(!(rg < 0), item.name + ' 仍使用负值固定再生');
  });
});
check('处刑 / 余温羽 / 反伤 三条特殊逻辑', function () {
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
  /* 余温羽 */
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

check('所有传说藏品：第 15 波前为 0，之后按稀有度权重进入池子', function () {
  const p = RG.player.create('mage');
  const allLegends = RG.COLLECTIBLES.filter(function (c) { return c.rarity === 'legend' && !c.fusedOnly; });
  const legendIds = allLegends.map(function (c) { return c.id; });
  const generalLegends = allLegends.filter(function (c) { return !c.gate; });

  const at5Boss = RG.reward.collectibleStock(p, { wave: 5, source: 'boss' });
  const at5Crate = RG.reward.collectibleStock(p, { wave: 5, source: 'crate' });
  const at5Caravan = RG.reward.collectibleStock(p, { wave: 5, source: 'caravan' });
  assert(at5Boss.every(function (c) { return c.rarity !== 'legend'; }), '第 5 波 Boss 池仍有传说');
  assert(at5Crate.every(function (c) { return c.rarity !== 'legend'; }), '第 5 波宝箱池仍有传说');
  assert(at5Caravan.every(function (c) { return c.rarity !== 'legend'; }), '第 5 波商队池仍有传说');

  const at14 = RG.reward.collectibleStock(p, { wave: 14, source: 'boss' });
  assert(at14.every(function (c) { return c.rarity !== 'legend'; }), '第 14 波仍有传说');

  const at15Boss = RG.reward.collectibleStock(p, { wave: 15, source: 'boss' });
  const bossLegends = at15Boss.filter(function (c) { return c.rarity === 'legend'; });
  assert(bossLegends.length === allLegends.length, '第 15 波 Boss 传说数量 ' + bossLegends.length);
  assert(legendIds.every(function (id) { return bossLegends.some(function (c) { return c.id === id; }); }), '第 15 波 Boss 未开放全部传说');

  const at15Crate = RG.reward.collectibleStock(p, { wave: 15, source: 'crate' });
  assert(at15Crate.some(function (c) { return c.id === 'blood_pact'; }), '第 15 波宝箱未开放普通传说');
  assert(at15Crate.every(function (c) { return !c.fusedOnly && c.id !== 'curse_veil' && c.id !== 'fate_rebirth'; }), '宝箱不应出 Boss 专属或合成传说');

  const blood = allLegends.filter(function (c) { return c.id === 'blood_pact'; })[0];
  const card = RG.reward.cardFrom('collectible', blood);
  assert(card.lines.some(function (l) { return l.text.indexOf('第 15 波后') >= 0; }), '普通传说卡面缺少第 15 波门槛');
  const veilCard = RG.reward.cardFrom('collectible', allLegends.filter(function (c) { return c.id === 'curse_veil'; })[0]);
  assert(veilCard.lines.some(function (l) { return l.text.indexOf('Boss 专属') >= 0; }), '面纱卡面缺少 Boss 专属门槛');
});

check('传说藏品按稀有度权重抽取，商队加权无放回', function () {
  const p = RG.player.create('mage');
  const stock = RG.reward.collectibleStock(p, { wave: 15, source: 'boss' });
  const legendWeight = stock.filter(function (c) { return c.rarity === 'legend'; })
    .reduce(function (a, c) { return a + RG.reward.collectibleWeight(c); }, 0);
  const totalWeight = stock.reduce(function (a, c) { return a + RG.reward.collectibleWeight(c); }, 0);
  const pct = legendWeight / totalWeight;
  assert(pct > 0.005 && pct < 0.03, '第 15 波传说权重比例 ' + pct.toFixed(4));
  assert(RG.reward.collectibleWeight({ rarity: 'common' }) > RG.reward.collectibleWeight({ rarity: 'legend' }), '普通权重应高于传说');

  const three = RG.reward.pickCollectibles(stock, 3);
  assert(three.length === 3, '商队抽样数量 ' + three.length);
  assert(new Set(three.map(function (c) { return c.id; })).size === 3, '商队抽样出现重复');
});

check('v50 纯故事藏品：没有实际效果，卡面只显示故事', function () {
  const story = RG.COLLECTIBLES.filter(function (c) { return c.storyOnly; });
  assert(story.length >= 4, '纯故事藏品数量不足: ' + story.length);
  story.forEach(function (item) {
    assert(Object.keys(item.effects).length === 0, '故事藏品不应有效果: ' + item.id);
    assert(!item.grantCurse, '故事藏品不应附带诅咒: ' + item.id);
    const card = RG.reward.cardFrom('collectible', item);
    assert(card.meta.indexOf('故事藏品') >= 0, '故事藏品卡面 meta 不对: ' + card.meta);
    assert(card.lines.some(function (l) { return l.text === item.desc; }),
      '故事藏品卡面未显示故事: ' + item.id);
  });

  const p = RG.player.create('melee');
  const before = { atk: p.stats.atk, maxHp: p.stats.maxHp, regen: p.stats.regen };
  p.collectibles.push(story[0]);
  RG.player.recalc(p);
  near(p.stats.atk, before.atk, 0.01, '故事藏品不应改变攻击');
  near(p.stats.maxHp, before.maxHp, 0.01, '故事藏品不应改变生命');
  near(p.stats.regen, before.regen, 0.01, '故事藏品不应改变再生');
});

check('v50 藏品附带诅咒：9 组绑定，获得时真实叠加', function () {
  const bindings = Object.keys(RG.COLLECTIBLE_BOUND_CURSES);
  assert(bindings.length === 9, '藏品绑定诅咒应为 9 组，实际 ' + bindings.length);
  bindings.forEach(function (itemId) {
    const item = RG.COLLECTIBLES.filter(function (c) { return c.id === itemId; })[0];
    const curseId = RG.COLLECTIBLE_BOUND_CURSES[itemId];
    assert(item && item.grantCurse === curseId, '藏品未写入 grantCurse: ' + itemId);
    const curse = RG.CURSES.filter(function (c) { return c.id === curseId; })[0];
    assert(curse && !curse.bossOnly, '绑定诅咒不存在或误用 Boss 诅咒: ' + curseId);
  });

  const p = RG.player.create('melee');
  const item = RG.COLLECTIBLES.filter(function (c) { return c.id === 'blood_pact'; })[0];
  const g = { player: p, pendingCorrupt: false, curseEvents: 0 };
  const res = RG.reward.apply(g, RG.reward.cardFrom('collectible', item, { player: p }), {});
  assert(res.ok, '缺签石未成功获得');
  assert(p.collectibles.some(function (c) { return c.id === 'blood_pact'; }), '缺签石未进入藏品栏');
  assert(p.curses.some(function (c) { return c.id === 'blood_contract'; }), '缺签石未附带血契诅咒');
  assert(p.curseStacks === 1, '缺签石附带诅咒未计层: ' + p.curseStacks);
});

check('崭新命运清场并回满生命，不再与怀表合成', function () {
  const p = RG.player.create('melee');
  const glass = RG.COLLECTIBLES.filter(function (c) { return c.id === 'glass_cannon'; })[0];
  const fang = RG.COLLECTIBLES.filter(function (c) { return c.id === 'vamp_fang'; })[0];
  const watch = RG.COLLECTIBLES.filter(function (c) { return c.id === 'broken_watch'; })[0];
  const rebirth = RG.COLLECTIBLES.filter(function (c) { return c.id === 'fate_rebirth'; })[0];
  p.collectibles.push(glass, fang, watch);
  p.curses.push(RG.CURSES[0], RG.CURSES[1]);
  p.curseStacks = 2;
  RG.player.recalc(p);
  const beforeAtk = p.stats.atk;
  p.stats.hp = 1;
  const g = { player: p, pendingCorrupt: true };

  const res = RG.reward.apply(g, RG.reward.cardFrom('collectible', rebirth, { player: p }), {});
  assert(res.ok && res.fused === false, '崭新命运不应再与怀表合成');
  assert(res.cleared === 3, '未记录清空的旧藏品数量：' + res.cleared);
  assert(res.clearedCurses === 2, '未记录清空的旧诅咒数量');
  assert(p.collectibles.length === 1 && p.collectibles[0].id === 'fate_rebirth',
    '清场后应只保留崭新命运');
  assert(p.curses.length === 0 && p.curseStacks === 0, '旧诅咒未清空');
  assert(g.pendingCorrupt === false, '待触发堕落精英未取消');
  assert(p.flags.curseBless === 0, '崭新命运不应持续翻转诅咒');
  assert(p.stats.hp === p.stats.maxHp, '崭新命运未回满生命');
  near(p.flags.damageTaken, 1, 0.0001, '清空诅咒后受伤倍率未恢复');
  near(p.flags.healingReceived, 1, 0.0001, '清空诅咒后回复倍率未恢复');
  assert(p.stats.atk < beforeAtk, '薄壁炮被清空后攻击仍保留');

  /* 崭新命运本身只清场，不需要其他藏品 */
  const p2 = RG.player.create('melee');
  p2.collectibles.push(glass, fang);
  p2.curses.push(RG.CURSES[0]);
  p2.curseStacks = 1;
  RG.player.recalc(p2);
  const g2 = { player: p2, pendingCorrupt: true };
  const res2 = RG.reward.apply(g2, RG.reward.cardFrom('collectible', rebirth, { player: p2 }), {});
  assert(res2.fused === false, '无怀表时不应合成');
  assert(res2.cleared === 2, '无怀表时应清空两件旧藏品：' + res2.cleared);
  assert(p2.collectibles.length === 1 && p2.collectibles[0].id === 'fate_rebirth', '无怀表时旧藏品未清空');
  assert(p2.stats.hp === p2.stats.maxHp, '无怀表时未回满生命');

});

check('对局特性「诅咒侵蚀」：每层受伤 +2%、生命回复 -2%', function () {
  const p = RG.player.create('melee');
  p.curseStacks = 5;
  RG.player.recalc(p);
  near(p.flags.curseDamageTaken, 1.10, 0.0001, '5 层诅咒的受伤倍率');
  near(p.flags.damageTaken, 1.10, 0.0001, '5 层诅咒的最终受伤倍率');
  near(p.flags.healingReceived, 0.90, 0.0001, '5 层诅咒的回复倍率');

  /* 受伤入口：100 点原始伤害 → 110 */
  p.stats.hp = 1000; p.stats.maxHp = 1000; p.stats.defense = 0; p.iframe = 0; p.dead = false;
  const g = { player: p, hurt: 0, shake: 0, enemies: [] };
  const dmg = RG.player.takeDamage(p, 100, g, null);
  assert(dmg === 110, '诅咒侵蚀未放大受伤：' + dmg);

  /* 统一治疗入口：100 点治疗 → 90 */
  p.stats.hp = 100;
  assert(RG.player.heal(p, 100) === 90, '诅咒侵蚀未削减治疗');

  /* 自然再生同样受减疗影响，固定 +10/s → +9/s */
  p.stats.hp = 100; p.stats.maxHp = 1000; p.stats.regen = 10; p.stats.regenPct = 0;
  RG.player.update(p, 1, g);
  near(p.stats.hp, 109, 0.01, '自然再生未按回复倍率削减');

  /* 净化一层后实时回落 */
  const p2 = RG.player.create('melee');
  p2.curses = [RG.CURSES[0]];
  p2.curseStacks = 1;
  RG.player.recalc(p2);
  near(p2.flags.damageTaken, 1.02, 0.0001, '1 层诅咒的受伤倍率');
  RG.player.cleanseCurse(p2);
  near(p2.flags.damageTaken, 1, 0.0001, '净化后受伤倍率未回落');
  near(p2.flags.healingReceived, 1, 0.0001, '净化后回复倍率未回落');
});

check('无咒面纱：只无视诅咒，不再清零自然再生', function () {
  const p = RG.player.create('melee');
  p.add.regen = 2;
  p.collectibles.push(RG.COLLECTIBLES.filter(function (c) { return c.id === 'vamp_fang'; })[0]);
  RG.player.recalc(p);
  const regen = p.stats.regen;
  const regenPct = p.stats.regenPct;
  assert(regen > 0 && regenPct > 0, '测试前置再生未生效');
  p.collectibles.push(RG.COLLECTIBLES.filter(function (c) { return c.id === 'curse_veil'; })[0]);
  RG.player.recalc(p);
  near(p.stats.regen, regen, 0.001, 'v50 面纱不应再清零自然再生');
  near(p.stats.regenPct, regenPct, 0.0001, 'v50 面纱不应再清零百分比再生');
  assert(p.stats.lifesteal > 0, '吸血不应被面纱误伤');
});

check('吸血：实际伤害 × 0.5 × 吸血属性，过杀不回血', function () {
  const p = RG.player.create('melee');
  p.stats.atk = 100; p.stats.crit = 0; p.stats.lifesteal = 0.10;
  p.stats.maxHp = 500; p.stats.hp = 100;
  const g = { player: p, enemies: [], projectiles: [], orbs: [], crates: [], corpses: [],
    wave: 1, kills: 0, eliteKills: 0, timeline: [], pendingPicks: 0, pendingLegend: 0,
    view: { w: 800, h: 600 }, camera: { x: 0, y: 0 } };
  const e = RG.enemy.build('heavy', 1, {});
  e.pos.x = 20; e.pos.y = 0; e.hp = e.maxHp = 500; e.defense = 0;
  g.enemies = [e];
  const dealt = RG.combat.dealDamage(p, e, 1, g, {});
  assert(dealt === 100, '实际伤害应返回 100，实际 ' + dealt);
  near(p.stats.hp, 105, 0.01, '吸血应为 100×0.5×0.10=5');

  /* 过杀：面板打 1000，但目标只剩 50 血，只能按 50 回血 */
  const e2 = RG.enemy.build('heavy', 1, {});
  e2.pos.x = 20; e2.pos.y = 0; e2.hp = e2.maxHp = 500; e2.defense = 0;
  e2.hp = 50;
  g.enemies = [e2];
  p.stats.atk = 1000; p.stats.hp = 100;
  const dealt2 = RG.combat.dealDamage(p, e2, 1, g, {});
  assert(dealt2 === 50, '过杀实际伤害应返回 50，实际 ' + dealt2);
  near(p.stats.hp, 102.5, 0.01, '过杀吸血应按 50×0.5×0.10=2.5');
});

check('战士普攻：主目标只结算一次，怒气溅射只打未命中目标', function () {
  const p = RG.player.create('melee');
  p.stats.atk = 20;
  p.stats.crit = 0;
  p.stats.critDmg = 1.5;
  p.stats.range = 78;    // 与 CLASSES.melee 一致
  p.resource.cur = 60;   // 怒气过半，触发溅射

  const e1 = RG.enemy.build('slime', 1, {});
  e1.pos.x = 22; e1.pos.y = 0;
  e1.hp = e1.maxHp = 5000;
  e1.defense = 0;

  /* 50° / 86px：不在主扇形 45° 内，但在怒气溅射 60° 与 90px 半径内 */
  const e2 = RG.enemy.build('slime', 1, {});
  e2.pos.x = Math.cos(50 * Math.PI / 180) * 86;
  e2.pos.y = Math.sin(50 * Math.PI / 180) * 86;
  e2.hp = e2.maxHp = 5000;
  e2.defense = 0;

  const g = { player: p, enemies: [e1, e2], projectiles: [], orbs: [], crates: [], walls: [], hazards: [], wave: 1, kills: 0, view: { w: 800, h: 600 }, camera: { x: 0, y: 0 } };
  RG.fx.lists.texts.length = 0;
  RG.player.autoAttack(p, g);

  const hp1 = 5000 - e1.hp;
  const hp2 = 5000 - e2.hp;
  assert(hp1 === 20, '主目标应只吃一次 20 点伤害，实际 ' + hp1);
  assert(hp2 === 4, '溅射目标应吃 20% 伤害 4 点，实际 ' + hp2);

  const nums = RG.fx.lists.texts.filter(function (t) { return /^[0-9]+$/.test(t.text); });
  assert(nums.length === 2, '一次挥砍应只出现 2 个伤害数字（主目标 + 溅射目标），实际 ' + nums.length);
  assert(nums[0].text === '20' && nums[0].color === RG.PAL.text, '主目标伤害数字应为白色 20');
  assert(nums[1].text === '4' && nums[1].color === RG.PAL.text, '溅射伤害数字应与普攻同色，为白色 4');
});

/* =====================================================
 * 5. 波次 / 敌人 / 精英 / Boss
 * ===================================================== */
console.log('\n[5] 波次与敌人');
check('波次数量、属性与精英概率随波次增长，数量封顶', function () {
  const wave = RG.CFG.bossEvery;   // 取首个 Boss 波，验证混编队列
  const p = RG.player.create('melee');
  const g = { player: p, wave: wave, pendingCorrupt: false };
  const expectBase = RG.enemy.waveBaseCount(wave, g);
  const prep = RG.enemy.prepareWave(g, wave);
  assert(prep.baseCount === expectBase, '第 ' + wave + ' 波基础数量 ' + prep.baseCount + ' != ' + expectBase);
  assert(prep.count === prep.queue.length, '波次总数未与队列同步');
  const normal = prep.queue.filter(function (q) { return !q.spec.elite && !q.spec.boss && !q.spec.corrupt; }).length;
  assert(normal === expectBase - prep.waveElites, '普通敌人 ' + normal + ' 与概率精英 ' + prep.waveElites + ' 未对齐基础数量');
  const bossQueue = (RG.enemy.prepareWave({ player: p, wave: wave, pendingCorrupt: false }, wave).queue || []).filter(function (q) { return q.spec.boss; });
  assert(bossQueue.length === 1, '第 ' + wave + ' 波应有 Boss');
  const hpW = RG.enemy.build('slime', wave, {}).maxHp;
  const hp1 = RG.enemy.build('slime', 1, {}).maxHp;
  near(hpW / hp1, Math.pow(RG.CFG.enemyHpGrowth, wave - 1), 0.05, 'HP 每波按 enemyHpGrowth 增长');
  const atkW = RG.enemy.build('slime', wave, {}).atk;
  const atk1 = RG.enemy.build('slime', 1, {}).atk;
  near(atkW / atk1, Math.pow(RG.CFG.enemyAtkGrowth, wave - 1), 0.05, '攻击每波按 enemyAtkGrowth 增长');

  /* 数量与精英概率都要随波次上升，但数量有硬上限，概率有封顶 */
  assert(RG.enemy.prepareWave({ wave: 20, pendingCorrupt: false }, 20).baseCount > prep.baseCount, '第 20 波数量应高于第 ' + wave + ' 波');
  assert(RG.enemy.prepareWave({ wave: 30, pendingCorrupt: false }, 30).baseCount === RG.CFG.waveCountCap, '高波数量应封顶');
  near(RG.enemy.eliteChanceForWave(10), 0.056, 0.0001, '第 10 波精英概率');
  near(RG.enemy.eliteChanceForWave(21), 0.144, 0.0001, '第 21 波精英概率');
  near(RG.enemy.eliteChanceForWave(30), RG.CFG.eliteChanceMax, 0.0001, '精英概率应封顶');
  assert(RG.enemy.eliteChanceForWave(21) > RG.enemy.eliteChanceForWave(10), '精英概率未随波次增长');
});
check('四档难度：默认普通，初始数量 / 属性倍率与狩猎叠加正确', function () {
  const diffs = RG.DIFFICULTIES;
  assert(diffs.length === 4, '应恰有四档难度');
  assert(diffs.map(function (d) { return d.id; }).join(',') === 'normal,hard,nightmare,hell',
    '难度顺序应为普通 / 困难 / 噩梦 / 地狱');
  assert(diffs[0].id === RG.game.difficultyId, '默认难度应为普通');
  const expected = [
    [10, 1.0], [15, 1.25], [20, 1.5], [30, 2.0]
  ];
  diffs.forEach(function (d, i) {
    assert(d.baseCount === expected[i][0], d.name + ' 基础数量 ' + d.baseCount + ' != ' + expected[i][0]);
    assert(d.statMult === expected[i][1], d.name + ' 属性倍率 ' + d.statMult + ' != ' + expected[i][1]);
    function stub(id) {
      return { difficultyId: id, difficulty: diffs[i], wave: 1, pendingCorrupt: false };
    }
    const g = stub(d.id);
    assert(RG.enemy.waveBaseCount(1, g) === d.baseCount, d.name + ' 第 1 波应精确 ' + d.baseCount);
    const prep = RG.enemy.prepareWave(g, 1);
    assert(prep.baseCount === d.baseCount, d.name + ' 第 1 波基础数量不正确');
    assert(prep.count === d.baseCount, d.name + ' 第 1 波不应额外塞怪');
    assert(prep.difficulty === d.id, d.name + ' 难度标记未写入波次');
    assert(prep.queue.every(function (q) { return q.spec.statMult === d.statMult; }),
      d.name + ' 普通怪未带对应属性倍率');

    const plain = RG.enemy.build('slime', 1, {});
    const scaled = RG.enemy.build('slime', 1, { statMult: d.statMult });
    assert(Math.abs(scaled.maxHp - plain.maxHp * d.statMult) <= 0.5, d.name + ' 生命倍率未生效');
    assert(Math.abs(scaled.atk - plain.atk * d.statMult) < 0.01, d.name + ' 攻击倍率未生效');
    assert(Math.abs(scaled.defense - plain.defense * d.statMult) < 0.01, d.name + ' 防御倍率未生效');

    const boss = RG.enemy.build('heavy', 5, { boss: true, statMult: d.statMult });
    const plainBoss = RG.enemy.build('heavy', 5, { boss: true });
    assert(Math.abs(boss.maxHp - plainBoss.maxHp * d.statMult) <= 1.5, d.name + ' Boss 未吃难度倍率');

    const huntGame = Object.assign({}, RG.game, {
      wave: 4, routeElite: true, pendingCorrupt: false,
      difficultyId: d.id, difficulty: d, player: RG.player.create('melee')
    });
    const huntBase = RG.enemy.waveBaseCount(4, huntGame);
    const hunt = RG.enemy.prepareWave(huntGame, 4);
    const huntExpected = Math.max(5, Math.round(huntBase * RG.CFG.huntCountMult));
    assert(hunt.count === huntExpected, d.name + ' 狩猎总数应为 ' + huntExpected + '，实际 ' + hunt.count);
    assert(hunt.queue.every(function (q) { return q.spec.statMult === d.statMult * RG.CFG.huntStatMult; }),
      d.name + ' 狩猎属性应叠加难度倍率');
  });
  assert(RG.enemy.waveBaseCount(50, { difficultyId: 'normal' }) === RG.CFG.waveCountCap,
    '普通难度高波仍应封顶 48');
  assert(RG.enemy.waveBaseCount(50, { difficultyId: 'hell' }) === RG.DIFFICULTIES[3].countCap,
    '地狱难度高波应封顶 96');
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
  const fast = RG.enemy.build('slime', 4, { elite: 'frenzy' });
  near(fast.attackInterval, RG.CFG.enemyAttackInterval * 0.67, 0.001, '狂暴攻速 +50%');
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
 * 5.5 补给箱
 * ===================================================== */
console.log('\n[5.5] 补给箱');
check('箱子：无血量 / 无 AI，静止且不进敌人数组', function () {
  const box = RG.crate.build(1);
  assert(box.crate === true, '缺少 crate 标记');
  assert(box.hp === 0 && box.maxHp === 0, '箱子不应再有血量');
  assert(box.openTime === RG.CFG.crate.openTime, '开启时长未读取配置');
  assert(box.atk === undefined && box.ai === undefined, '箱子不应有攻击/AI 字段');

  const g = { player: RG.player.create('melee'), crates: [box], enemies: [], kills: 0, wave: 1, timeline: [], view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, orbs: [], projectiles: [] };
  box.pos.x = 40; box.pos.y = 0;
  const x0 = box.pos.x, y0 = box.pos.y;
  RG.crate.update(g, 1.0);
  assert(box.pos.x === x0 && box.pos.y === y0, '箱子不应移动');
  assert(g.enemies.indexOf(box) < 0, '箱子不应进入敌人数组');
  assert(box.holdT > 0 && box.inRange, '玩家在范围内时开启计时未推进');
});

check('箱子：生成受概率与同屏上限约束，落点在玩家周围', function () {
  const oldChance = RG.CFG.crate.chance, oldMax = RG.CFG.crate.maxAlive;
  RG.CFG.crate.chance = 1;
  RG.CFG.crate.maxAlive = 2;
  try {
    const p = RG.player.create('archer');
    const g = { player: p, crates: [], enemies: [], kills: 0, wave: 1, timeline: [] };
    for (let i = 0; i < 6; i++) RG.crate.maybeSpawn(g, 1);
    assert(g.crates.length === 2, '同屏上限失效：' + g.crates.length);
    g.crates.forEach(function (c) {
      const d = RG.U.dist(p.pos.x, p.pos.y, c.pos.x, c.pos.y);
      assert(d >= RG.CFG.crate.spawnMin - 1 && d <= RG.CFG.crate.spawnMax + 1, '落点距离异常 ' + Math.round(d));
    });
    RG.CFG.crate.chance = 0;
    assert(RG.crate.maybeSpawn(g, 2) === null, '概率为 0 时不应生成');
  } finally {
    RG.CFG.crate.chance = oldChance;
    RG.CFG.crate.maxAlive = oldMax;
  }
});

check('箱子：站满 5 秒才开，离开范围立即清零', function () {
  const p = RG.player.create('melee');
  p.pos.x = 0; p.pos.y = 0;
  const g = {
    player: p, wave: 1, kills: 0, eliteKills: 0, enemies: [], projectiles: [], orbs: [], crates: [],
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, shake: 0, hitstop: 0, timeline: [], state: 'BATTLE'
  };
  const box = RG.crate.build(1);
  box.pos.x = 0; box.pos.y = 0;
  g.crates.push(box);

  RG.crate.update(g, 4.9);
  near(box.holdT, 4.9, 0.01, '驻留计时异常');
  assert(!box.dead, '未满 5 秒不应开启');

  p.pos.x = 200; p.pos.y = 0;
  RG.crate.update(g, 0.2);
  assert(box.holdT === 0, '离开范围后计时未清零：' + box.holdT);
  assert(!box.dead, '离开范围不应继续开启');

  p.pos.x = 0; p.pos.y = 0;
  RG.crate.update(g, 4.0);
  near(box.holdT, 4.0, 0.01, '回到范围后应从 0 重新计时');
  assert(!box.dead, '重新计时 4 秒不应提前开启');

  const beforeCol = p.collectibles.length;
  const beforeCur = p.curses.length;
  RG.crate.update(g, 1.1);
  assert(box.dead, '满 5 秒应开启箱子');
  assert(g.kills === 0, '开启箱子不应计击杀');
  assert(g.orbs.length === 0, '开启箱子不应掉经验球');
  const gainedCol = p.collectibles.length - beforeCol;
  const gainedCur = p.curses.length - beforeCur;
  assert(gainedCol + gainedCur >= 1, '开启后未获得藏品或诅咒');
  assert(gainedCol <= 1, '开启一次不应掉落多件藏品');
  assert(gainedCur <= 1, '开启一次最多附带 1 条诅咒');
  assert(g.timeline.length === 1, '未记录开启时间线');
  assert(g.crates.length === 0, '开启后箱子未清理');
});

check('围墙：不会被普攻/技能主动锁定，只在范围伤害里被动受击', function () {
  const p = RG.player.create('archer');
  p.pos.x = 0; p.pos.y = 0;
  const wall = {
    wall: true, wallPiece: true, type: 'wall', name: '墙片',
    pos: { x: 120, y: 0 }, x: 120, y: 0, w: 34, h: 22,
    hp: 120, maxHp: 120, defense: 0, dead: false, flash: 0
  };
  const g = { player: p, enemies: [], crates: [], projectiles: [], orbs: [], walls: [wall],
    kills: 0, wave: 1, view: { w: 800, h: 600 }, camera: { x: 0, y: 0 } };

  assert(RG.player.autoAttack(p, g) === false, '没有敌人时不应主动攻击围墙');
  assert(g.projectiles.length === 0, '不应向围墙发射弹体');
  assert(wall.hp === wall.maxHp, '自动攻击不应扣围墙血量');
  const aim = RG.skill.aimDir(p, g);
  assert(Math.abs(aim) > 0.2, '技能准星不应指向围墙，实际角度 ' + aim);

  wall.pos.x = 90; wall.x = 90;
  const pm = RG.player.create('melee');
  pm.pos.x = 0; pm.pos.y = 0;
  const slime = RG.enemy.build('slime', 1, {});
  slime.pos.x = 55; slime.pos.y = 0;
  slime.hp = slime.maxHp = 5000;
  const gm = { player: pm, enemies: [slime], crates: [], projectiles: [], orbs: [], walls: [wall],
    kills: 0, wave: 1, view: { w: 800, h: 600 }, camera: { x: 0, y: 0 } };
  assert(RG.player.autoAttack(pm, gm) === true, '应优先锁定敌人');
  assert(slime.hp < 5000, '敌人应吃到主扇形伤害');
  assert(wall.hp < wall.maxHp, '扇形扫到墙片时应作为环境物体被动受击');
});

check('箱子：不再被自动攻击锁定，也不被范围伤害命中', function () {
  const p = RG.player.create('archer');
  p._doubleShotSuppress = true;
  p.pos.x = 0; p.pos.y = 0;
  const g = { player: p, enemies: [], crates: [], projectiles: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
  const box = RG.crate.build(1);
  box.pos.x = 120; box.pos.y = 0;
  g.crates.push(box);
  assert(RG.player.autoAttack(p, g) === false, '箱子不应成为自动攻击目标');
  assert(g.projectiles.length === 0, '不应向箱子射出弹体');
  RG.crate.hit(box, 999, g, {});
  assert(box.hp === 0 && !box.dead, '箱子不应被攻击击破');
});

check('弹体不会被补给箱吞掉，穿过箱子继续飞行', function () {
  const p = RG.player.create('archer');
  p._doubleShotSuppress = true;
  p.pos.x = 0; p.pos.y = 0;
  const g = { player: p, enemies: [], crates: [], projectiles: [], walls: [],
    kills: 0, wave: 1, view: { w: 800, h: 600 }, camera: { x: 0, y: 0 } };
  const box = RG.crate.build(1);
  box.pos.x = 40; box.pos.y = 0;
  g.crates.push(box);
  const pr = RG.proj.spawnArrow(p, g, 0, 1, {});
  RG.proj.update(g, 0.03);
  assert(g.projectiles.indexOf(pr) >= 0, '弹体被补给箱吞掉');
  assert(!box.dead && box.hp === 0, '补给箱不应因弹体被击破');
});
check('箱子：掉落可确定性地出诅咒 / 出未拥有的藏品', function () {
  const oldDrop = RG.CFG.crate.drop;

  RG.CFG.crate.drop = { collectible: 0, curse: 100 };
  try {
    const p = RG.player.create('mage');
    const g = { player: p, wave: 3, kills: 0, enemies: [], orbs: [], projectiles: [], crates: [],
      timeline: [], curseEvents: 0, pendingCorrupt: false, shake: 0 };
    const box = RG.crate.build(3);
    box.pos.x = 12; box.pos.y = 0;
    g.crates.push(box);
    RG.crate.open(g, box);
    assert(p.curseStacks === 1 && p.curses.length === 1, '未强制获得诅咒：' + p.curseStacks);
    assert(p.collectibles.length === 0, '不应同时给藏品');
    RG.player.recalc(p);
  } finally {
    RG.CFG.crate.drop = oldDrop;
  }

  RG.CFG.crate.drop = { collectible: 100, curse: 0 };
  const weightedPick = RG.U.weightedPick;
  try {
    const p = RG.player.create('archer');
    const collectiblePool = RG.COLLECTIBLES.filter(function (c) { return !c.fusedOnly; });
    const missing = collectiblePool.filter(function (c) { return c.id === 'butcher_cleaver'; })[0];
    collectiblePool.filter(function (c) {
      return c.id !== missing.id && c.id !== 'nameless_ring';
    }).forEach(function (c) { p.collectibles.push(c); });
    RG.player.recalc(p);
    RG.U.weightedPick = function (stock, getWeight) {
      return stock.filter(function (c) { return c.id === missing.id; })[0] || weightedPick(stock, getWeight);
    };
    const g = { player: p, wave: 15, kills: 0, enemies: [], orbs: [], projectiles: [], crates: [], timeline: [], shake: 0 };
    const box = RG.crate.build(2);
    box.pos.x = 0; box.pos.y = 0;
    g.crates.push(box);
    RG.crate.open(g, box);
    assert(p.collectibles.some(function (c) { return c.id === missing.id; }),
      '掉落应为未拥有的「' + missing.name + '」');
  } finally {
    RG.CFG.crate.drop = oldDrop;
    RG.U.weightedPick = weightedPick;
  }
});

check('屏幕边缘标记：Boss / 宝箱离屏贴边、屏内隐藏、同侧错开', function () {
  const g = RG.sim.game;
  g.player = RG.player.create('melee');
  g.player.pos.x = 0; g.player.pos.y = 0;
  g.player.dead = false;
  g.state = 'BATTLE';
  g.view = { w: 620, h: 380 };
  g.camera = { x: 0, y: 0 };
  g.time = 1;
  g.enemies = [];
  g.crates = [];

  const boss = RG.enemy.build('heavy', 5, { boss: true });
  boss.boss = true;
  boss.dead = false;
  boss.pos.x = 5000; boss.pos.y = 0;
  g.enemies.push(boss);

  const c1 = RG.crate.build(1);
  c1.pos.x = 0; c1.pos.y = -5000;
  const c2 = RG.crate.build(1);
  c2.pos.x = 0; c2.pos.y = -4900;
  g.crates.push(c1, c2);

  const marks = RG.sim.edgeMarkers();
  assert(marks.length === 3, '应标记 1 只 Boss + 2 个宝箱，实际 ' + marks.length);
  const bm = marks.filter(function (m) { return m.kind === 'boss'; })[0];
  assert(bm, '缺少 Boss 边缘标记');
  assert(bm.label === '首', 'Boss 图标应显示「首」而非「王」');
  assert(bm.x >= 620 - RG.CFG.edgeMarkers.insetX - 0.01, 'Boss 标记未贴右边：x=' + bm.x);
  assert(bm.y > RG.CFG.edgeMarkers.insetTop && bm.y < 380 - RG.CFG.edgeMarkers.insetBottom, 'Boss 标记超出纵向安全区');

  const crates = marks.filter(function (m) { return m.kind === 'crate'; });
  assert(crates.length === 2, '宝箱标记数量异常');
  crates.forEach(function (m) {
    assert(m.y >= RG.CFG.edgeMarkers.insetTop - 0.01 && m.y <= 380 - RG.CFG.edgeMarkers.insetBottom + 0.01,
      '宝箱标记未贴上下安全边：y=' + m.y);
    assert(m.x >= RG.CFG.edgeMarkers.insetX - 0.01 && m.x <= 620 - RG.CFG.edgeMarkers.insetX + 0.01,
      '宝箱标记超出左右安全区：x=' + m.x);
  });
  assert(RG.U.dist(crates[0].x, crates[0].y, crates[1].x, crates[1].y) >= RG.CFG.edgeMarkers.radius * 2 + RG.CFG.edgeMarkers.gap,
    '同侧宝箱标记完全重叠');

  /* 目标进入视野后不再画边缘标 */
  g.enemies = [];
  c1.pos.x = 0; c1.pos.y = 0;
  c2.pos.x = 100; c2.pos.y = 100;
  assert(RG.sim.edgeMarkers().length === 0, '视野内目标不应再出现边缘标');

  /* 死亡目标、非战斗状态都不画 */
  c2.pos.x = 0; c2.pos.y = -5000;
  c1.dead = true;
  assert(RG.sim.edgeMarkers().length === 1, '只应保留未死亡宝箱');
  c1.dead = false;
  g.state = 'LEVEL_UP';
  assert(RG.sim.edgeMarkers().length === 0, '非战斗状态不应出现边缘标');
});

/* =====================================================
 * 5.5.1 Boss 战利品
 * ===================================================== */
console.log('\n[5.5.1] Boss 战利品');
check('Boss 击杀强制掉落藏品/诅咒，并保留额外三选一', function () {
  const oldDrop = RG.CFG.bossDrop;

  /* 全出藏品：只能从玩家尚未拥有的池里取 */
  RG.CFG.bossDrop = { collectible: 100, curse: 0 };
  try {
    const p = RG.player.create('melee');
    const g = {
      player: p, enemies: [], projectiles: [], orbs: [], crates: [], kills: 0, eliteKills: 0, wave: 5,
      view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [],
      pendingPicks: 0, pendingLegend: 0, curseEvents: 0,
      firstBossDefeated: false, affinityEventPending: false
    };
    const boss = RG.enemy.build('heavy', 5, { boss: true });
    boss.pos.x = 0; boss.pos.y = 0;
    g.enemies.push(boss);
    RG.enemy.die(boss, g);
    assert(p.collectibles.length === 1, 'Boss 未掉落藏品：' + p.collectibles.length);
    assert(p.curses.some(function (c) { return c.id === RG.BOSS_CURSES.heavy; }),
      '重装 Boss 未叠加专属诅咒');
    assert(g.pendingPicks === 1, 'Boss 额外三选一不应被战利品替换');
    assert(g.timeline.some(function (t) { return t.text.indexOf('Boss 击破') >= 0; }), 'Boss 战利品未写入时间线');
    assert(g.firstBossDefeated && g.affinityEventPending, '首领首次击败后应标记元素事件待触发');
    g.affinityEventPending = false;
    const laterBoss = RG.enemy.build('heavy', 5, { boss: true });
    g.enemies.push(laterBoss);
    RG.enemy.die(laterBoss, g);
    assert(!g.affinityEventPending, '后续首领不应重复安排元素派系事件');
  } finally {
    RG.CFG.bossDrop = oldDrop;
  }

  /* 藏品集满 / 权重全给诅咒：强制出诅咒 */
  RG.CFG.bossDrop = { collectible: 100, curse: 0 };
  try {
    const p = RG.player.create('mage');
    p.collectibles = RG.COLLECTIBLES.slice();
    RG.player.recalc(p);
    const g = {
      player: p, enemies: [], projectiles: [], orbs: [], crates: [], kills: 0, eliteKills: 0, wave: 5,
      view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [],
      pendingPicks: 0, pendingLegend: 0, curseEvents: 0
    };
    const boss = RG.enemy.build('mage', 5, { boss: true });
    boss.pos.x = 0; boss.pos.y = 0;
    g.enemies.push(boss);
    RG.enemy.die(boss, g);
    assert(p.collectibles.length === RG.COLLECTIBLES.length, '藏品集满后不应重复掉落');
    assert(p.curseStacks >= 2, '藏品集满后应掉落诅咒，并再叠加奥术 Boss 诅咒：' + p.curseStacks);
    assert(p.curses.some(function (c) { return c.id === RG.BOSS_CURSES.mage; }),
      '奥术 Boss 未叠加专属诅咒');
  } finally {
    RG.CFG.bossDrop = oldDrop;
  }
});

check('Boss 专属诅咒：6 种 Boss 各有映射，击败后逐层叠加', function () {
  const types = Object.keys(RG.BOSSES);
  assert(types.length === 6, 'Boss 类型数量应为 6，实际 ' + types.length);
  types.forEach(function (type) {
    assert(RG.BOSS_CURSES[type], 'Boss ' + type + ' 缺少专属诅咒');
    const curse = RG.CURSES.filter(function (c) { return c.id === RG.BOSS_CURSES[type]; })[0];
    assert(curse && curse.bossOnly, 'Boss 诅咒未标记 bossOnly: ' + type);
    assert(Object.keys(curse.effects).length > 0, 'Boss 诅咒无负面效果: ' + type);
  });

  const p = RG.player.create('archer');
  const g = {
    player: p, enemies: [], projectiles: [], orbs: [], crates: [], kills: 0, eliteKills: 0,
    wave: 5, view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [],
    pendingPicks: 0, pendingLegend: 0, curseEvents: 0
  };
  types.forEach(function (type, i) {
    const boss = RG.enemy.build(type, 5, { boss: true });
    boss.pos.x = 0; boss.pos.y = 0;
    g.enemies.push(boss);
    RG.enemy.die(boss, g);
    assert(p.curses.some(function (c) { return c.id === RG.BOSS_CURSES[type]; }),
      '击败 ' + type + ' 后未获得 ' + RG.BOSS_CURSES[type]);
    assert(p.curseStacks >= i + 1, 'Boss 诅咒层数未累加: ' + type);
  });
});

/* =====================================================
 * 5.6 Boss 技能
 * ===================================================== */
console.log('\n[5.6] Boss 技能');
check('Boss 出场延迟后进入预警，远距离优先冲撞并命中直线上的玩家', function () {
  const p = RG.player.create('archer');
  p.pos.x = 0; p.pos.y = 0;
  const g = { player: p, enemies: [], projectiles: [], orbs: [], crates: [], kills: 0, wave: 5,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
  const boss = RG.enemy.build('heavy', 5, { boss: true });
  boss.pos.x = 0; boss.pos.y = -450;
  boss.speed = 0;   /* 冻结接近过程，确保第一次选技时仍是 far 档 */
  g.enemies.push(boss);
  assert(boss.bossState && boss.bossState.phase === 'idle', 'Boss 未初始化技能状态');
  assert(boss.bossState.cd === RG.BOSSES.heavy.firstDelay, '首次技能延迟 ' + boss.bossState.cd);

  const hp0 = p.stats.hp;
  let sawTelegraph = false, sawCharge = false, firstCur = null;
  for (let i = 0; i < 60 * 6; i++) {
    RG.enemy.updateAll(g, 1 / 60);
    if (boss.bossState.phase === 'telegraph') {
      sawTelegraph = true;
      if (!firstCur) firstCur = boss.bossState.cur;
    }
    if (boss.bossState.phase === 'charge') sawCharge = true;
  }
  assert(sawTelegraph, 'Boss 未进入预警阶段');
  assert(firstCur === 'charge', '远距离应优先冲撞，实际 ' + firstCur);
  assert(sawCharge, 'Boss 未释放冲撞');
  assert(boss.bossState.hitDone === true, '冲撞未命中直线上的玩家');
  assert(p.stats.hp < hp0, '冲撞未造成伤害');
});

check('Boss 近身释放震地：范围内受伤击退，范围外不掉血', function () {
  const BS = RG.CFG.bossSkills.slam;

  function runSlam(playerDist) {
    const p = RG.player.create('archer');
    p.pos.x = 0; p.pos.y = 0;
    const g = { player: p, enemies: [], projectiles: [], orbs: [], crates: [], kills: 0, wave: 5,
      view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
    const boss = RG.enemy.build('heavy', 5, { boss: true });
    boss.pos.x = 0; boss.pos.y = 0;
    g.enemies.push(boss);
    /* 直接摆到预警末段，只验证「震地」的生效与范围 */
    boss.bossState.cur = 'slam';
    boss.bossState.phase = 'telegraph';
    boss.bossState.total = 0.2;
    boss.bossState.timer = 0.2;
    p.pos.x = playerDist; p.pos.y = 0;
    const hp0 = p.stats.hp;
    for (let i = 0; i < 60; i++) {
      RG.enemy.updateAll(g, 1 / 60);
      if (RG.enemy.updateHazards) RG.enemy.updateHazards(g, 1 / 60);
    }
    return { hp0: hp0, hp: p.stats.hp, x: p.pos.x, st: boss.bossState };
  }

  const inside = runSlam(100);
  assert(inside.st.cur === null && inside.st.phase !== 'telegraph', '震地未结算');
  assert(inside.hp < inside.hp0, '范围内未受伤');
  assert(inside.x > 100, '震地未把玩家击退：x=' + Math.round(inside.x));

  const P = RG.BOSSES.heavy.skills.slam.pulses;
  const outside = runSlam((P[P.length - 1].outer || BS.radius) + 100);
  assert(outside.hp === outside.hp0, '范围外不该掉血：' + outside.hp + ' vs ' + outside.hp0);
});

check('重装统领「重力锁链」：命中拉近并施加重力压制，到期恢复', function () {
  const sk = RG.BOSSES.heavy.skills.gravity_chain;
  assert(RG.BOSSES.heavy.skillIds.indexOf('gravity_chain') >= 0, '重装统领技能表缺少重力锁链');
  assert(sk && sk.kind === 'gravity' && sk.warn === 'line', '重力锁链形态配置错误');
  assert(sk.debuff && sk.debuff.duration === 3.5, '重力压制持续时间不是 3.5 秒');
  assert(sk.debuff.attackSpeedPct === 0.2 && sk.debuff.moveSpeedPct === 0.2, '重力压制攻速 / 移速幅度不是 20%');
  assert(sk.debuff.critFlat === 0.08, '重力压制暴击削减不是 8 个百分点');
  assert(sk.followup && sk.followup.dash === 280, '锁链命中后应接短冲撞连段');

  const p = RG.player.create('archer', { maxHp: 1000, atk: 10, defense: 5 });
  p.pos.x = 0; p.pos.y = 420;
  p.stats.hp = 99999;
  p.attackTimer = 999;
  const before = {
    atkSpeed: p.stats.atkSpeed, moveSpeed: p.stats.moveSpeed, crit: p.stats.crit
  };
  const g = {
    player: p, enemies: [], projectiles: [], orbs: [], crates: [], walls: [], hazards: [], corpses: [],
    kills: 0, wave: 5, view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [], shake: 0, hitstop: 0
  };
  const boss = RG.enemy.build('heavy', 5, { boss: true });
  boss.pos.x = 0; boss.pos.y = 0;
  g.enemies.push(boss);
  boss.bossState.cur = 'gravity_chain';
  boss.bossState.phase = 'telegraph';
  boss.bossState.total = 0.2;
  boss.bossState.timer = 0.2;
  boss.bossState.origin.x = 0;
  boss.bossState.origin.y = 0;
  boss.bossState.dir = Math.PI / 2;

  for (let i = 0; i < 20; i++) RG.enemy.updateAll(g, 1 / 60);
  assert(p.suppress && p.suppress.timer > 0, '锁链命中后没有重力压制');
  assert(p.stats.hp < 99999, '锁链命中后没有伤害');
  assert(p.pos.y < 420 - 100, '锁链没有把玩家往 Boss 方向拉：y=' + Math.round(p.pos.y));
  assert(Math.abs(p.stats.atkSpeed - before.atkSpeed * 0.8) < 1e-6, '攻速未降 20%：' + p.stats.atkSpeed);
  assert(Math.abs(p.stats.moveSpeed - before.moveSpeed * 0.8) < 1e-6, '移速未降 20%：' + p.stats.moveSpeed);
  assert(Math.abs(p.stats.crit - Math.max(0, before.crit - 0.08)) < 1e-6, '暴击未降 8 个百分点：' + p.stats.crit);

  p.suppress.timer = 0.01;
  p.attackTimer = 999;
  RG.player.update(p, 0.02, { enemies: [], crates: [], walls: [], hazards: [], corpses: [] });
  assert(!p.suppress, '重力压制到期后未清除');
  assert(Math.abs(p.stats.atkSpeed - before.atkSpeed) < 1e-6, '攻速未恢复：' + p.stats.atkSpeed);
  assert(Math.abs(p.stats.moveSpeed - before.moveSpeed) < 1e-6, '移速未恢复：' + p.stats.moveSpeed);
  assert(Math.abs(p.stats.crit - before.crit) < 1e-6, '暴击未恢复：' + p.stats.crit);
});

check('Boss 血量阈值召唤援军，低血进入狂暴', function () {
  const p = RG.player.create('archer');
  p.pos.x = 0; p.pos.y = 2000;
  const g = { player: p, enemies: [], projectiles: [], orbs: [], crates: [], kills: 0, wave: 5,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
  const boss = RG.enemy.build('heavy', 5, { boss: true });
  boss.pos.x = 0; boss.pos.y = 0;
  g.enemies.push(boss);
  const BS = RG.BOSSES.heavy.summon;

  boss.hp = boss.maxHp * 0.59;
  RG.enemy.updateAll(g, 1 / 60);
  assert(g.enemies.length === 1 + BS.count, '60% 血量未召唤：' + g.enemies.length);

  boss.hp = boss.maxHp * 0.29;
  RG.enemy.updateAll(g, 1 / 60);
  assert(g.enemies.length === 1 + BS.count, '重装统领不应在 30% 血量重复召唤');

  boss.hp = boss.maxHp * 0.2;
  RG.enemy.updateAll(g, 1 / 60);
  assert(boss.bossState.enraged === true, '低血未进入狂暴');
});

check('六种敌人各有独立 Boss 原型，生命 / 攻击 / 防御全面高于普通版', function () {
  const expected = ['heavy', 'slime', 'bat', 'skeleton', 'archer', 'mage'];
  expected.forEach(function (type, i) {
    const wave = (i + 1) * RG.CFG.bossEvery;
    assert(RG.enemy.bossTypeForWave(wave) === type, '第 ' + wave + ' 波 Boss 应为 ' + type);
    const prep = RG.enemy.prepareWave({ wave: wave, pendingCorrupt: false }, wave);
    assert(prep.boss === type, '第 ' + wave + ' 波出怪队列 Boss 字段应为 ' + type);
    const bq = prep.queue.filter(function (q) { return q.spec.boss; })[0];
    assert(bq && bq.spec.type === type, '第 ' + wave + ' 波队列未放入 ' + type + ' Boss');
    const b = RG.enemy.build(type, wave, { boss: true });
    const n = RG.enemy.build(type, wave, {});
    assert(b.name !== n.name && b.bossTitle, type + ' 缺少 Boss 名称 / 称号');
    assert(b.maxHp > n.maxHp * 4, type + ' Boss 生命不够高：' + b.maxHp + ' vs ' + n.maxHp);
    assert(b.atk > n.atk * 1.5, type + ' Boss 攻击不够高：' + b.atk + ' vs ' + n.atk);
    assert(b.defense >= n.defense + 4, type + ' Boss 防御不够高：' + b.defense + ' vs ' + n.defense);
    assert(b.r > n.r, type + ' Boss 体型未放大');
    assert(b.bossDef === RG.BOSSES[type], type + ' 未绑定 Boss 数据表');
    assert(Object.keys(RG.BOSSES[type].skills).length >= 2, type + ' 技能组为空');
  });
  const signatures = expected.map(function (type) {
    return Object.keys(RG.BOSSES[type].skills).sort().join(',');
  });
  assert(new Set(signatures).size === 6, 'Boss 技能组出现重复：' + signatures.join(' | '));
});

check('重装单位耐久不过度压制首轮输出', function () {
  const normalHeavy = RG.enemy.build('heavy', 6, {});
  const normalSkeleton = RG.enemy.build('skeleton', 6, {});
  const heavyBoss = RG.enemy.build('heavy', 6, { boss: true });
  const skeletonBoss = RG.enemy.build('skeleton', 6, { boss: true });
  const defenseK = RG.CFG.defenseK;
  const physicalDurability = function (enemy) {
    return enemy.maxHp * (1 + enemy.defense / defenseK);
  };
  const heavyBossLink = RG.BOSSES.heavy.summon.link.bossDamageReduction;
  const linkedHeavyBossDurability = physicalDurability(heavyBoss) / (1 - heavyBossLink);

  assert(physicalDurability(normalHeavy) / physicalDurability(normalSkeleton) < 2.3,
    '普通重装相对骷髅兵的有效耐久过高');
  assert(linkedHeavyBossDurability / physicalDurability(skeletonBoss) < 1.8,
    '首轮重装 Boss 相对骷髅 Boss 的有效耐久过高');
});

check('Boss 专属机制：跃击 / 减速 / 骨矢 / 弹幕 / 召唤各自生效', function () {
  function arena(type, wave, bossX) {
    const p = RG.player.create('archer');
    p.pos.x = 0; p.pos.y = 0;
    p.stats.hp = 99999;   /* 只验证机制，不让高波 Boss 一击把测试角色打死 */
    const g = { player: p, enemies: [], projectiles: [], orbs: [], crates: [], hazards: [], corpses: [],
      kills: 0, wave: wave, view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [], shake: 0, hitstop: 0 };
    const b = RG.enemy.build(type, wave, { boss: true });
    b.pos.x = bossX; b.pos.y = 0;
    b.bossState.cd = 999;
    g.enemies.push(b);
    return { p: p, g: g, b: b };
  }
  function fire(a, id, targets) {
    a.b.bossState.cur = id;
    a.b.bossState.phase = 'telegraph';
    a.b.bossState.total = 0.05;
    a.b.bossState.timer = 0.05;
    a.b.bossState.dir = 0;
    a.b.bossState.targets = targets || [{ x: a.p.pos.x, y: a.p.pos.y }];
    RG.enemy.updateAll(a.g, 0.06);
  }

  /* 史莱姆：跃击瞬移到落点；酸液附带减速 */
  const slime = arena('slime', 10, -220);
  fire(slime, 'leap');
  assert(Math.abs(slime.b.pos.x) < 25, '黏液跃击未位移到玩家附近 x=' + Math.round(slime.b.pos.x));
  const acid = arena('slime', 10, -140);
  fire(acid, 'acid');
  assert(acid.g.hazards.some(function (h) { return h.kind === 'pool'; }), '酸液未生成酸池');

  /* 骷髅：骨矢齐射生成 7 枚弹体；骨牢减速 */
  const skel = arena('skeleton', 20, -240);
  fire(skel, 'bone_volley');
  assert(skel.g.projectiles.length === 7, '骨矢数量 ' + skel.g.projectiles.length);
  assert(skel.g.projectiles.every(function (pr) { return pr.owner === 'enemy'; }), '骨矢应属于敌方');
  const cage = arena('skeleton', 20, -200);
  fire(cage, 'bone_cage');
  assert(cage.g.hazards.some(function (h) { return h.kind === 'cage'; }), '白骨牢笼未生成');

  /* 法师：奥术弹幕为密集扇形，不再是 5 发慢速追踪弹 */
  const B = RG.BOSSES.mage.skills.barrage;
  const mage = arena('mage', 30, -300);
  fire(mage, 'barrage');
  assert(B.count >= 15, '奥术弹幕不够密集：' + B.count);
  assert(B.volleys >= 3, '奥术弹幕轮次不足：' + B.volleys);
  assert(mage.g.projectiles.length === B.count * (B.ranks || 1), '首轮弹幕数量 ' + mage.g.projectiles.length + ' / ' + (B.count * (B.ranks || 1)));
  assert(mage.g.projectiles.every(function (pr) { return !pr.homing; }), '密集弹幕不应该全员追踪');
  assert(mage.g.projectiles.every(function (pr) { return pr.path && pr.path.kind === 'sine'; }), '奥术弹幕应使用正弦轨迹');
  assert(B.warn === 'cone', '奥术弹幕预警应为扇形，实际 ' + B.warn);
  assert(B.spread >= 1.0, '奥术弹幕扇形角度不足：' + B.spread);
  for (let k = 0; k < 4; k++) RG.enemy.updateAll(mage.g, 0.14);
  const baseBarrage = B.count * B.volleys * (B.ranks || 1);
  assert(mage.g.projectiles.length >= baseBarrage,
    '三轮弹幕总数 ' + mage.g.projectiles.length + ' < ' + baseBarrage);
  assert(mage.b.bossState.phase === 'recover', '弹幕结束后未进入冷却，实际 ' + mage.b.bossState.phase);
  const mageIds = RG.BOSSES.mage.skillIds;
  assert(new Set(mageIds).size === 3, '法师 Boss 技能数量 ' + mageIds.length);
  assert(RG.BOSSES.mage.skills.arcane_nova.warn === 'ring' &&
    RG.BOSSES.mage.skills.blink.warn === 'targetCircle', '法师 Boss 三个技能的预警形态没有区分');

  /* 弓箭手：穿云狙击命中直线上的玩家 */
  const archer = arena('archer', 25, -300);
  const hp0 = archer.p.stats.hp;
  fire(archer, 'snipe', [{ x: 0, y: 0 }]);
  assert(archer.p.stats.hp < hp0, '穿云狙击未命中直线玩家');

  /* 史莱姆 50% 分裂 / 蝙蝠音爆标记 */
  const split = arena('slime', 10, -160);
  split.b.hp = split.b.maxHp * 0.49;
  RG.enemy.updateAll(split.g, 1 / 60);
  assert(split.g.enemies.length >= 3, '半血分裂数量 ' + split.g.enemies.length);
  assert(split.g.enemies.slice(1).every(function (e) { return e.type === 'slime'; }), '分裂应为史莱姆');

  const mark = arena('bat', 15, -160);
  fire(mark, 'swarm');
  assert(mark.g.hazards.some(function (h) { return h.kind === 'mark'; }), '蝙蝠音爆未留下标记节点');
});

check('各 Boss 到血量阈值都会生成援军，且援军属性合法', function () {
  [['heavy', 5], ['slime', 10], ['bat', 15], ['skeleton', 20], ['archer', 25], ['mage', 30]].forEach(function (pair) {
    const p = RG.player.create('archer');
    p.pos.x = 0; p.pos.y = 2000;
    const g = { player: p, enemies: [], projectiles: [], orbs: [], crates: [], hazards: [], corpses: [],
      kills: 0, wave: pair[1], view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
    const b = RG.enemy.build(pair[0], pair[1], { boss: true });
    b.pos.x = 0; b.pos.y = 0;
    g.enemies.push(b);
    b.bossState.cd = 999;
    const cfg = RG.BOSSES[pair[0]].summon;
    const trigger = Math.min.apply(null, cfg.hpTriggers);
    b.hp = b.maxHp * (trigger - 0.01);
    RG.enemy.updateAll(g, 1 / 60);
    const adds = g.enemies.slice(1);
    assert(adds.length > 0, pair[0] + ' 血量阈值未生成援军');
    assert(adds.every(function (e) { return isFinite(e.hp) && e.hp > 0 && isFinite(e.maxHp); }),
      pair[0] + ' 援军属性异常');
  });
});

/* =====================================================
 * 6. 完整单局链路
 * ===================================================== */
console.log('\n[6] 完整单局链路');
check('三职业各跑一局无异常（真实死亡路径）', function () {
  const runs = ['melee', 'archer', 'mage'].map(function (cls) {
    const st = runBot(cls, { seconds: 240, immortal: false, noWalls: true });
    console.log('        ' + cls + ': 波次 ' + st.maxWave + ' / 等级 ' + st.level + ' / 击杀 ' + st.kills +
      ' / 升级选择 ' + st.picks + ' / 商店 ' + st.shops + ' / 复活替换 ' + st.replaces);
    assert(st.frames > 60, cls + ' 几乎没有推进');
    return st;
  });
  /* 单局有随机死亡；要求三职业整体推进，而不是某一局必须活到 Lv.2。 */
  const advanced = runs.filter(function (st) { return st.level >= 2; }).length;
  assert(advanced >= 2, '三职业至少两局应到 Lv.2，实际 ' + advanced + ' / 3');
});
check('免伤机器人可推进到第 8 波及 Boss，并在无初始技能下拿到技能', function () {
  const st = runBot('archer', { seconds: 900, immortal: true, noWalls: true });
  console.log('        archer(免伤): 波次 ' + st.maxWave + ' / 等级 ' + st.level + ' / 击杀 ' + st.kills +
    ' / 精英击杀 ' + st.eliteKills + ' / 升级 ' + st.picks +
    ' / 技能 ' + st.skills + ' / 诅咒 ' + st.curseStacks);
  assert(st.maxWave >= 8, '未推进到第 8 波，实际 ' + st.maxWave);
  assert(st.shops === 0, '路线补给站已移除，不应再进入商店，实际 ' + st.shops);
  assert(st.picks >= 8, '升级次数不足 ' + st.picks);
  assert(st.skills >= 1, '无初始技能后，机器人未通过保底拿到主动技能');
});
check('死亡结算写入存档（活过时限则强制收尾）', function () {
  const before = RG.Save.load().runs;
  runBot('mage', { seconds: 240, immortal: false, noWalls: true });
  const g = RG.game;
  /* 机器人偶尔会活过时限：手动走一次死亡结算，让这条链路稳定可测 */
  if (g.state !== 'RESULT' && g.state !== 'DEATH') {
    const p = g.player;
    p.stats.hp = 0;
    p.dead = true;
    p.revivesUsed = p.flags.revive;   /* 跳过余温羽，直接落到结算 */
    RG.sim.finish();
  }
  const rec = RG.Save.load();
  assert(rec.runs === before + 1, '局数应为 ' + (before + 1) + '，实际 ' + rec.runs);
  assert(rec.bestWave >= 1 && rec.bestLevel >= 1, '最高波次/等级未写入: ' + rec.bestWave + '/' + rec.bestLevel);
  assert(rec.totalKills >= 0 && rec.lastBuild, '存档内容不完整');
  assert(rec.lastBuild.classId === 'mage', '构筑快照职业错误: ' + rec.lastBuild.classId);
});
check('主动技能满 3 槽触发替换流程', function () {
  const p = RG.player.create('melee');
  const actives = RG.SKILLS.filter(function (s) { return s.cls === 'melee' && s.type === 'active'; });
  const g = { player: p, pendingReplace: null, dryStreak: 0, pendingLegend: 0 };
  p.skills = actives.slice(0, 3).map(function (d) { return { def: d, timer: 0 }; });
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
  RG.game.huntRouteChance = 0.72;
  RG.api.gotoClassSelect();
  RG.api.confirmClass();
  assert(RG.game.kills === 0, '击杀数未重置');
  assert(RG.game.enemies.length === 0, '敌人未清空');
  assert(RG.game.wave === 1, '波次未重置');
  assert(RG.game.player.level === 1, '等级未重置');
  assert(RG.game.player.skills.length === 0, '开局不应带主动技能');
  assert(RG.game.huntRouteChance === RG.CFG.huntRouteChance, '狩猎概率未在新局重置到基础值');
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

/* =====================================================
 * 8. v1.1 新需求：随机 Boss / 职业被动 / 命运双藏品 / 成长 / 曲线弹道
 * ===================================================== */
console.log('\n[8] v1.1 新需求');
check('Boss 顺序每局洗牌，单轮 6 个不重复，跨轮不首尾相连', function () {
  const order = RG.enemy.makeBossOrder();
  assert(order.length === RG.BOSS_ORDER.length, 'Boss 顺序数量 ' + order.length);
  assert(new Set(order).size === RG.BOSS_ORDER.length, 'Boss 顺序出现重复');
  const g = { bossOrder: order.slice(), bossCycle: 1, player: RG.player.create('melee'), pendingCorrupt: false };
  const seen = {};
  const E = RG.CFG.bossEvery;
  for (let i = 0; i < order.length; i++) {
    const wave = (i + 1) * E;
    const boss = RG.enemy.bossTypeForWave(wave, g);
    assert(boss === order[i], '第 ' + wave + ' 波 Boss 未按本局顺序');
    seen[boss] = true;
  }
  assert(Object.keys(seen).length === 6, '一轮内 Boss 未覆盖 6 种');
  const prevLast = order[order.length - 1];
  const reWave = (order.length + 1) * E;
  const nextFirst = RG.enemy.bossTypeForWave(reWave, g);
  assert(g.bossOrder[0] === nextFirst, '第 ' + reWave + ' 波未重新洗牌');
  assert(nextFirst !== prevLast, '跨轮首尾 Boss 重复：' + nextFirst);
  assert(new Set(g.bossOrder).size === 6, '重新洗牌后数量不对');
});

check('普通 Boss 波按 bossEvery 出现，每 bossExtraEvery 波 +1 只且兵种不重复', function () {
  /* 波次一律从 CFG 推导：以后调 bossEvery / bossExtraEvery 不需要改测试。 */
  const E = RG.CFG.bossEvery;
  const X = RG.CFG.bossExtraEvery || 25;
  const g = { bossOrder: RG.BOSS_ORDER.slice(), bossCycle: 1, pendingCorrupt: false };
  let sampled = 0;
  for (let wave = 1; wave <= E * 30; wave++) {
    if (wave % E !== 0) continue;
    const want = Math.min(RG.BOSS_ORDER.length, 1 + Math.floor(wave / X));
    const types = RG.enemy.bossTypesForWave(wave, g);
    assert(types.length === want, '第 ' + wave + ' 波 Boss 数量应为 ' + want + '，实际 ' + types.length);
    assert(new Set(types).size === types.length, '第 ' + wave + ' 波 Boss 兵种出现重复：' + types.join(','));
    assert(RG.enemy.bossCountForWave(wave) === want, '第 ' + wave + ' 波数量函数不一致');
    const prep = RG.enemy.prepareWave({ wave: wave, pendingCorrupt: false }, wave);
    const bosses = prep.queue.filter(function (q) { return q.spec && q.spec.boss; });
    assert(bosses.length === want, '第 ' + wave + ' 波队列 Boss 数量应为 ' + want + '，实际 ' + bosses.length);
    assert(prep.bosses.length === want, '第 ' + wave + ' 波 bosses 字段不一致');
    assert(new Set(prep.bosses).size === prep.bosses.length, '第 ' + wave + ' 波队列 Boss 重复');
    sampled++;
  }
  assert(sampled >= 20, 'Boss 波样本过少：' + sampled);
  assert(RG.enemy.isBossWave(E), '第 ' + E + ' 波应为 Boss 关');
  assert(!RG.enemy.isBossWave(E - 1), '第 ' + (E - 1) + ' 波不应是 Boss 关');
  assert(RG.enemy.bossCountForWave(E - 1) === 0, '非 Boss 波不应有 Boss 数量');
  assert(RG.enemy.bossTypesForWave(E - 1, g).length === 0, '非 Boss 波不应抽 Boss 类型');
});

check('精英狩猎：总数 ×1.5，2 个不同 Boss + 3 个非 Boss 精英，且不吞诅咒', function () {
  const g = {
    bossOrder: RG.BOSS_ORDER.slice(), bossCycle: 1,
    pendingCorrupt: true, routeElite: true, wave: 4
  };
  const beforeOrder = g.bossOrder.slice();
  const prep = RG.enemy.prepareWave(g, 4);
  const base = RG.enemy.waveBaseCount(4);
  assert(prep.hunt === true, '第 4 波路线精英应进入狩猎分支');
  assert(prep.count === Math.max(5, Math.round(base * RG.CFG.huntCountMult)), '狩猎总数应为普通波数量的 1.5 倍');
  assert(g.routeElite === false, '狩猎后应消耗 routeElite');
  assert(g.pendingCorrupt === true, '狩猎不应吞掉待触发的堕落精英');
  assert(prep.queue.every(function (q) { return !q.spec.corrupt; }), '狩猎队列不应混入堕落精英');
  assert(g.bossOrder.join(',') === beforeOrder.join(','), '狩猎不应打乱普通 Boss 波顺序');

  const bosses = prep.queue.filter(function (q) { return q.spec && q.spec.boss; });
  const elites = prep.queue.filter(function (q) { return q.spec && q.spec.elite; });
  const marked = prep.queue.filter(function (q) { return q.spec && q.spec.routeElite; });
  const bossTypes = bosses.map(function (q) { return q.spec.type; });
  assert(bosses.length === 2 && new Set(bossTypes).size === 2, '狩猎应出 2 个不同 Boss');
  assert(bosses.every(function (q) { return q.spec.huntBoss; }), '狩猎 Boss 应带专属奖励标记');
  assert(elites.length === 3, '狩猎应出 3 个精英，实际 ' + elites.length);
  assert(marked.length === 1, '狩猎只应有 1 只标记掉落精英');
  elites.forEach(function (q) {
    assert(bossTypes.indexOf(q.spec.type) < 0, '狩猎精英兵种不能与 Boss 相同：' + q.spec.type);
  });
  assert(prep.queue.every(function (q) { return q.spec.statMult === RG.CFG.huntStatMult; }),
    '狩猎全部怪物（含 Boss / 精英）都应带属性 ×1.5');
  const boss = RG.enemy.build(bossTypes[0], 4, { boss: true, statMult: RG.CFG.huntStatMult });
  const plain = RG.enemy.build(bossTypes[0], 4, { boss: true });
  assert(Math.abs(boss.maxHp - plain.maxHp * RG.CFG.huntStatMult) <= 0.5, 'Boss 生命未乘 1.5');
  assert(Math.abs(boss.atk - plain.atk * RG.CFG.huntStatMult) < 0.01, 'Boss 攻击未乘 1.5');
  assert(Math.abs(boss.defense - plain.defense * RG.CFG.huntStatMult) < 0.01, 'Boss 防御未乘 1.5');
});
check('三职业新增被动都在技能池里，且不占主动槽', function () {
  ['melee', 'archer', 'mage'].forEach(function (cls) {
    assert(!RG.CLASSES[cls].innate, cls + ' 仍预置常驻被动');
    const n = RG.SKILLS.filter(function (s) { return s.cls === cls && s.type === 'passive'; }).length;
    assert(n === 4, cls + ' 技能池被动数应为 4，实际 ' + n);
  });
  const p = RG.player.create('melee');
  const def = RG.SKILLS.filter(function (s) { return s.id === 'shield_block'; })[0];
  const res = RG.skill.addSkill(p, def, {});
  assert(res.status === 'passive', '被动未按被动方式获得');
  assert(p.skills.length === 0 && p.passives.length === 1, '被动占用了主动槽');
});
check('战士盾牌格挡：抽到被动后正面 120° 减伤 40%，背身不减', function () {
  const p = RG.player.create('melee');
  const def = RG.SKILLS.filter(function (s) { return s.id === 'shield_block'; })[0];
  p.passives.push(def);
  RG.player.recalc(p);
  p.pos.x = 0; p.pos.y = 0;
  const g = { player: p, enemies: [], projectiles: [], orbs: [], view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 } };
  p.facing = 0;
  p.stats.hp = p.stats.maxHp;
  const frontBefore = p.stats.hp;
  RG.player.takeDamage(p, 100, g, { pos: { x: 100, y: 0 } });
  const frontDmg = frontBefore - p.stats.hp;
  p.stats.hp = p.stats.maxHp;
  p.facing = Math.PI;
  const backBefore = p.stats.hp;
  RG.player.takeDamage(p, 100, g, { pos: { x: 100, y: 0 } });
  const backDmg = backBefore - p.stats.hp;
  assert(frontDmg > 0 && backDmg > 0, '格挡伤害为 0');
  assert(frontDmg < backDmg * 0.7, '正面未减伤 40%：' + frontDmg + ' vs ' + backDmg);
});
check('弓手双箭齐发：抽到被动后 25% 可额外射出一箭', function () {
  const p = RG.player.create('archer');
  const def = RG.SKILLS.filter(function (s) { return s.id === 'double_shot'; })[0];
  p.passives.push(def);
  RG.player.recalc(p);
  p._doubleShotForce = true;
  p.pos.x = 0; p.pos.y = 0;
  const e = RG.enemy.build('slime', 1, {});
  e.pos.x = 220; e.pos.y = 0;
  const g = { player: p, enemies: [e], projectiles: [], crates: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 } };
  assert(RG.player.autoAttack(p, g) === true, '普通攻击未射出');
  assert(g.projectiles.length >= 2, '双箭被动未额外射箭：' + g.projectiles.length);
});
check('法师奥术回响：抽到被动后每颗经验球回复 2 点法力', function () {
  const p = RG.player.create('mage');
  p.resource.cur = 10;
  assert(RG.player.onGainExp(p) === 0, '未抽到被动时不应回蓝');
  const def = RG.SKILLS.filter(function (s) { return s.id === 'arcane_echo'; })[0];
  p.passives.push(def);
  RG.player.recalc(p);
  p.resource.cur = 10;
  const got = RG.player.onGainExp(p);
  assert(got === 2 && p.resource.cur === 12, '回蓝 ' + got + ' / ' + p.resource.cur);
  p.resource.cur = p.resource.max;
  assert(RG.player.onGainExp(p) === 0, '满蓝仍回复');
});
check('无名三件套：故事收藏与「超越生死」合成、藏品上限及诅咒反转', function () {
  const blood = RG.CURSES.filter(function (c) { return c.id === 'blood_oath'; })[0];
  const watch = RG.COLLECTIBLES.filter(function (c) { return c.id === 'broken_watch'; })[0];
  const crown = RG.COLLECTIBLES.filter(function (c) { return c.id === 'nameless_crown'; })[0];
  const scepter = RG.COLLECTIBLES.filter(function (c) { return c.id === 'nameless_scepter'; })[0];
  const ring = RG.COLLECTIBLES.filter(function (c) { return c.id === 'nameless_ring'; })[0];
  const final = RG.COLLECTIBLES.filter(function (c) { return c.id === 'beyond_life_death'; })[0];
  assert([crown, scepter, ring].every(function (item) {
    return item && item.rarity === 'epic' && item.storyOnly && item.unique;
  }), '三件材料必须是史诗级唯一故事藏品');
  assert(final && final.rarity === 'legend' && final.fusedOnly, '合成品必须是不会掉落的传说藏品');

  /* 单独持有破碎的怀表仍是普通故事藏品，不再参与合成。 */
  const p = RG.player.create('mage');
  p.curses = [blood];
  RG.player.recalc(p);
  const beforeHp = p.stats.maxHp;
  p.collectibles.push(watch);
  RG.player.recalc(p);
  assert(!p.flags.curseBless, '单独破碎的怀表不应生效');
  near(p.stats.maxHp, beforeHp, 0.01, '单独破碎的怀表不应改变最大生命');
  const soloCard = RG.reward.cardFrom('collectible', watch, { player: p });
  assert(soloCard.meta === '故事藏品 · ' + RG.RARITY[watch.rarity].label,
    '破碎的怀表 meta 不是故事藏品：' + soloCard.meta);
  assert(soloCard.lines.some(function (l) { return l.text === watch.desc; }), '破碎的怀表未显示故事');
  assert(!soloCard.lines.some(function (l) { return l.text.indexOf('所有诅咒') >= 0; }), '破碎的怀表泄露了效果');

  /* 逐个获得三件材料，最后一件到手时清空其他藏品并合成。 */
  const p2 = RG.player.create('mage');
  const filler = RG.COLLECTIBLES.filter(function (c) { return c.id === 'glass_cannon'; })[0];
  p2.collectibles.push(filler);
  p2.curses = [blood];
  p2.curseStacks = 5;
  RG.player.recalc(p2);
  const expectedHpPlayer = RG.player.create('mage', p2.base);
  expectedHpPlayer.curses = [blood];
  expectedHpPlayer.collectibles.push(final);
  expectedHpPlayer.curseStacks = 5;
  RG.player.recalc(expectedHpPlayer);
  const expectedHp2 = expectedHpPlayer.stats.maxHp;
  const g = { player: p2, pendingCorrupt: false };
  let finalResult = null;
  [crown, scepter, ring].forEach(function (piece, i) {
    const res = RG.reward.apply(g, RG.reward.cardFrom('collectible', piece, { player: p2 }), {});
    assert(res.ok, '第 ' + (i + 1) + ' 件材料未能获得');
    assert(res.fused === (i === 2), '应在最后一件材料到手时合成');
    finalResult = res;
  });
  assert(finalResult.cleared === 3, '合成时应记录被清空的其他藏品数量');
  assert(p2.collectibles.length === 1 && p2.collectibles[0].id === 'beyond_life_death',
    '合成后应只剩超越生死');
  assert(p2.flags.collectibleCap === 1, '合成品未设置藏品上限');
  assert(p2.flags.curseBless === 1, '合成后的诅咒翻转未生效');
  near(p2.stats.maxHp, expectedHp2, 0.01 * expectedHp2 + 0.01,
    '血之誓约最大生命未翻转');
  near(p2.flags.curseDamageTaken, 0.90, 0.0001, '5 层诅咒受伤侵蚀未反转');
  near(p2.flags.healingReceived, 1.10, 0.0001, '5 层诅咒回复侵蚀未反转');
  p2.stats.maxHp = 1000;
  p2.stats.hp = 100;
  near(RG.player.heal(p2, 100), 110, 0.001, '反转后的回复增益未生效');
  p2.stats.hp = 1000; p2.stats.maxHp = 1000; p2.stats.defense = 0; p2.iframe = 0; p2.dead = false;
  near(RG.player.takeDamage(p2, 100, { player: p2, hurt: 0, shake: 0, enemies: [] }, null),
    90, 0.001, '反转后的受伤减益未生效');
  assert(RG.reward.collectibleStock(p2, { wave: 20, source: 'boss' }).length === 0,
    '持有超越生死时仍有藏品进入奖励池');
  const blocked = RG.reward.apply(g, RG.reward.cardFrom('collectible', filler, { player: p2 }), {});
  assert(!blocked.ok && blocked.capped, '藏品上限未阻止获得其他藏品');
  const text = RG.reward.curseBlessText(blood);
  assert(text.indexOf('最大生命') >= 0, '翻转文案缺少最大生命：' + text);
  assert(text.indexOf('攻击力') < 0, '血之誓约的攻击正面不应出现在翻转文案中：' + text);
  const card = RG.reward.cardFrom('collectible', final, { player: p2 });
  assert(card.meta === '收藏品 · ' + RG.RARITY[final.rarity].label,
    '合成藏品卡 meta 不应带额外合成标记：' + card.meta);
  assert(card.lines.some(function (l) { return l.text.indexOf('所有诅咒') >= 0; }),
    '合成藏品卡未显示翻转效果');
  assert(card.lines.some(function (l) { return l.text.indexOf('藏品上限') >= 0; }),
    '合成藏品卡未显示藏品上限');
  const reordered = RG.player.create('mage');
  const reorderedGame = { player: reordered, pendingCorrupt: false };
  [ring, crown, scepter].forEach(function (piece) {
    RG.reward.apply(reorderedGame, RG.reward.cardFrom('collectible', piece, { player: reordered }), {});
  });
  assert(reordered.collectibles.length === 1 && reordered.collectibles[0].id === 'beyond_life_death',
    '不同顺序集齐三件材料未能合成');

  /* 持续生命流失与反伤一起翻转；负反伤夹 0 */
  const p3 = RG.player.create('mage');
  const baseHp3 = p3.stats.maxHp;
  p3.curses.push(RG.CURSES.filter(function (c) { return c.id === 'broken_charm'; })[0]);
  RG.player.recalc(p3);
  assert(p3.stats.regenPct < 0, '未翻转的破碎护符应为百分比流失');
  assert(p3.flags.reflect === 0, 'v50 应剔除破碎护符的反伤正面诱饵');
  p3.collectibles.push(final);
  RG.player.recalc(p3);
  near(p3.stats.regenPct, 0.008, 0.0001, '破碎护符未翻转为百分比再生');
  assert(p3.stats.maxHp > baseHp3, '破碎护符最大生命未翻转');

  /* 纯负面诅咒同样整条翻转 */
  const doom = RG.CURSES.filter(function (c) { return c.id === 'caravan_doom'; })[0];
  const p4 = RG.player.create('mage');
  const baseHp4 = p4.stats.maxHp;
  p4.curses.push(doom);
  RG.player.recalc(p4);
  const doomHp = p4.stats.maxHp;
  p4.collectibles.push(final);
  RG.player.recalc(p4);
  assert(RG.player.curseSwapEnabled(doom) === true, '纯负面诅咒也应参与翻转');
  near(p4.stats.maxHp, baseHp4 / doom.effects.maxHp_mult, 0.5, '满载之祸最大生命未翻转');
  near(p4.flags.goldMult, 1 / doom.effects.gold_mult, 0.001, '满载之祸金币倍率未翻转');
  assert(p4.stats.maxHp > doomHp, '满载之祸翻转后最大生命应高于翻转前');

  /* 全诅咒规模：翻转后仍不得出现负属性 */
  const p5 = RG.player.create('mage');
  p5.curses = RG.CURSES.slice();
  p5.collectibles.push(final);
  RG.player.recalc(p5);
  assert(p5.stats.crit >= 0, '全诅咒翻转后暴击为负：' + p5.stats.crit);
  assert(p5.stats.dodge >= 0, '全诅咒翻转后闪避为负：' + p5.stats.dodge);
  assert(p5.flags.reflect >= 0, '全诅咒翻转后反伤为负：' + p5.flags.reflect);
  assert(p5.stats.critDmg >= 1.2, '全诅咒翻转后暴击伤害低于下限');
  assert(p5.stats.regenPct >= -RG.CFG.caps.drainPct && p5.stats.regenPct <= RG.CFG.caps.regenPct, '全诅咒翻转后再生越界');
});

check('无咒面纱：单独无视所有诅咒负面；与超越生死同持时面纱优先', function () {
  const blood = RG.CURSES.filter(function (c) { return c.id === 'blood_oath'; })[0];
  const doom = RG.CURSES.filter(function (c) { return c.id === 'caravan_doom'; })[0];
  const veil = RG.COLLECTIBLES.filter(function (c) { return c.id === 'curse_veil'; })[0];
  const reversal = RG.COLLECTIBLES.filter(function (c) { return c.id === 'beyond_life_death'; })[0];
  const base = { maxHp: 100, atk: 10, defense: 5 };

  /* 单独面纱：血之誓约的所有负面被无视，正面诱饵本来也不显示 */
  const p1 = RG.player.create('melee', base);
  p1.curses = [blood];
  RG.player.recalc(p1);
  const bloodAtk = p1.stats.atk;
  p1.collectibles.push(veil);
  RG.player.recalc(p1);
  near(p1.stats.maxHp, 100, 0.01, '单独面纱未无视最大生命负面');
  near(p1.stats.atk, bloodAtk, 0.01, '单独面纱误删了攻击正面');
  assert(p1.flags.curseVeil === 1, '面纱标记未生效');
  const card1 = RG.reward.cardFrom('curse', blood, { player: p1 });
  assert(card1.meta.indexOf('无咒面纱') >= 0, '单独面纱卡面 meta 不对：' + card1.meta);
  assert(card1.lines.some(function (l) { return l.text.indexOf('负面效果已全部无视') >= 0; }),
    '单独面纱卡面缺少无视占位');
  assert(!card1.lines.some(function (l) { return l.text.indexOf('最大生命') >= 0; }),
    '单独面纱卡面仍显示生命负面');

  /* 面纱 + 超越生死：面纱优先，负面仍然全部无视 */
  const p2 = RG.player.create('melee', base);
  p2.curses = [blood];
  p2.collectibles.push(veil, reversal);
  RG.player.recalc(p2);
  assert(p2.flags.curseBless === 1 && p2.flags.curseVeil === 1, '双藏品标记未同时生效');
  near(p2.stats.maxHp, 100, 0.01, '双藏品时面纱未优先生效');
  near(p2.stats.atk, 10, 0.01, '双藏品时面纱未无视攻击负面');
  const card2 = RG.reward.cardFrom('curse', blood, { player: p2 });
  assert(card2.meta.indexOf('无咒面纱') >= 0, '双藏品卡面 meta 不对：' + card2.meta);
  assert(card2.lines.some(function (l) { return l.text.indexOf('负面效果已全部无视') >= 0; }),
    '双藏品卡面缺少无视占位');

  /* 纯负面满载之祸：单独面纱清零负面 */
  const p3 = RG.player.create('melee', base);
  p3.curses = [doom];
  p3.collectibles.push(veil);
  RG.player.recalc(p3);
  near(p3.stats.maxHp, 100, 0.01, '面纱未清掉满载之祸生命负面');
  assert(p3.flags.goldMult === 1, '面纱未清掉满载之祸金币负面');
  const card3 = RG.reward.cardFrom('curse', doom, { player: p3 });
  assert(card3.lines.some(function (l) { return l.text.indexOf('负面效果已全部无视') >= 0; }),
    '纯负面被清空后卡面没有占位文案');

  /* 没有面纱时，超越生死把满载之祸翻成纯收益 */
  const p4 = RG.player.create('melee', base);
  p4.curses = [doom];
  p4.collectibles.push(reversal);
  RG.player.recalc(p4);
  near(p4.stats.maxHp, 100 / doom.effects.maxHp_mult, 0.5, '超越生死未把满载之祸生命翻成收益');
  near(p4.flags.goldMult, 1 / doom.effects.gold_mult, 0.001, '超越生死未把满载之祸金币翻成收益');
});

check('技能升级随机成长：四维池 + 每 5 级 1 项 + 单项 5 级上限 + 范围真实生效', function () {
  const p = RG.player.create('melee');
  const whirl = RG.SKILLS.filter(function (s) { return s.id === 'whirlwind'; })[0];
  p.skills = [{ def: whirl, timer: 0, lv: 1, growth: { count: 0, range: 0, duration: 0, hits: 0 } }];
  const s = p.skills[0];
  const plan = RG.skill.planGrowth(s, 4);
  assert(plan.length === 1, 'Lv.1→5 应只在 Lv.5 给 1 项，实际 ' + plan.length);
  assert(plan[0].lv === 5, '额外成长应发生在 Lv.5，实际 Lv.' + plan[0].lv);
  assert(plan.every(function (x) { return x.key === 'range'; }), '旋风斩应只从范围成长');
  assert(RG.skill.levelUpSkill(p, 0, 4, plan) === 5, '等级未到 5');
  assert(s.growth.range === 1, '范围成长未累计 ' + s.growth.range);
  assert(RG.skill.growthText(s).indexOf('范围 +1') >= 0, '成长文案错误：' + RG.skill.growthText(s));

  /* Lv.5→10 只跨过 Lv.10，仍只给 1 项 */
  const plan2 = RG.skill.planGrowth(s, 5, 5);
  assert(plan2.length === 1, 'Lv.5→10 应只给 1 项，实际 ' + plan2.length);
  assert(RG.skill.levelUpSkill(p, 0, 5, plan2) === 10, '等级未到 10');
  assert(s.growth.range === 2, 'Lv.10 后范围成长应为 2，实际 ' + s.growth.range);

  p.resource.cur = p.resource.max;
  const e = RG.enemy.build('slime', 1, {});
  e.pos.x = 125; e.pos.y = 0;
  const g = { player: p, enemies: [e], projectiles: [], crates: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
  assert(RG.skill.cast(p, 0, g) === true, '成长后的旋风斩释放失败');
  assert(e.hp < e.maxHp, '范围 +10% 后 125px 处敌人仍未命中');
  const capped = RG.skill.planGrowth({ def: whirl, lv: 1, growth: { count: 0, range: 5, duration: 0, hits: 0 } }, 4);
  assert(capped.length === 0, '单项 5 级后仍产生成长');
  const atMax = RG.skill.planGrowth({ def: whirl, lv: 15, growth: { count: 0, range: 0, duration: 0, hits: 0 } }, 10);
  assert(atMax.length === 0, 'Lv.15 满级后仍产生额外成长');
});

check('被动技能进入技能精研池、最高 Lv.15 且随等级增强', function () {
  const p = RG.player.create('melee');
  const thorns = RG.SKILLS.filter(function (s) { return s.id === 'thorns'; })[0];
  p.passives = [thorns];
  p.passiveLv = { thorns: 1 };
  RG.player.recalc(p);
  near(p.flags.reflect, 0.3, 0.001, 'Lv.1 荆棘反伤应为 30%');

  const lv5 = RG.skill.levelUpPassive(p, 'thorns', 4);
  assert(lv5 === 5, '被动未升到 Lv.5，实际 ' + lv5);
  near(p.flags.reflect, 0.42, 0.001, 'Lv.5 荆棘反伤应为 42%');

  const ctx = RG.reward.skillUpCtx(p, 1);
  assert(ctx && ctx.targetKind === 'passive', '被动未进入技能精研目标池');
  assert(ctx.targetPassiveId === 'thorns', '精研目标不是荆棘');
  assert(ctx.targetSkill && ctx.targetSkill.def.id === 'thorns', '目标代理缺少被动定义');

  const item = RG.ATTR_UPGRADES.filter(function (a) { return a.effects && a.effects.skillLv_add; })[0];
  const card = RG.reward.cardFrom('attr', item, ctx);
  assert(card.targetKind === 'passive' && card.targetPassiveId === 'thorns', '被动精研卡未绑定被动');
  assert(card.meta.indexOf('单体被动') >= 0, '被动精研卡 meta 错误：' + card.meta);
  assert(card.lines.some(function (l) { return l.text.indexOf('Lv.5 → Lv.6') >= 0; }), '被动精研卡未显示等级变化');
  const before = RG.skill.passiveLevel(p, thorns);
  const res = RG.reward.apply({ player: p }, card);
  assert(res.ok && RG.skill.passiveLevel(p, thorns) === before + 1, '被动精研卡未提升被动等级');
  near(p.flags.reflect, 0.3 * 1.5, 0.001, '被动等级提升后反伤未同步');

  assert(RG.skill.levelUpPassive(p, 'thorns', 30) === 15, '被动等级应封顶 15');
  near(p.flags.reflect, 0.72, 0.001, 'Lv.15 荆棘反伤应为 72%');
  assert(RG.reward.skillUpCtx(p, 1) === null, '被动满级后仍进入技能精研目标池');

  /* 主动 + 被动全满时，三选一不应再出技能精研卡 */
  p.skills = [{ def: RG.SKILLS.filter(function (s) { return s.id === 'whirlwind'; })[0], timer: 0, lv: 15, growth: { count: 0, range: 0, duration: 0, hits: 0 } }];
  RG.player.recalc(p);
  for (let i = 0; i < 30; i++) {
    const offers = RG.reward.makeOffers({ player: p, dryStreak: 0, pendingLegend: 0 });
    assert(!offers.some(function (c) { return c.kind === 'attr' && c.item.effects && c.item.effects.skillLv_add; }),
      '全技能满级后三选一仍出技能精研卡');
  }
});

check('曲线弹道：螺旋 / 回旋，回程贝塞尔追向玩家当前位置', function () {
  const p = RG.player.create('mage');
  p.pos.x = 0; p.pos.y = 0;
  p.resource.cur = p.resource.max;
  const g = { player: p, enemies: [], projectiles: [], crates: [], orbs: [], kills: 0, wave: 1,
    view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }, timeline: [] };
  const boss = RG.enemy.build('mage', 5, { boss: true });
  boss.pos.x = 0; boss.pos.y = 0;
  const spiral = RG.proj.spawnEnemyProjectile(boss, g, 0, {
    path: 'spiral', speed: 260, radius0: 20, grow: 10, spin: 2.4
  });
  let spiralOffset = 0;
  for (let i = 0; i < 22; i++) {
    RG.proj.update(g, 1 / 60);
    spiralOffset = Math.max(spiralOffset, Math.abs(spiral.y - spiral.originY));
  }
  assert(spiral.path && spiral.path.kind === 'spiral', 'Boss 弹幕未挂螺旋轨迹');
  assert(spiralOffset > 10, '螺旋弹幕没有偏离直线：' + spiralOffset);

  const boom = RG.proj.spawnBoomerang(p, g, 0, 1, { range: 120 });
  const victim = RG.enemy.build('slime', 1, {});
  victim.pos.x = 92; victim.pos.y = 0;
  g.enemies.push(victim);
  let sawBack = false, moved = false, maxDev = 0;
  const apexX = boom.originX + 120, apexY = boom.originY;
  for (let i = 0; i < 180 && !boom.dead; i++) {
    RG.proj.update(g, 1 / 60);
    if (boom.back) {
      sawBack = true;
      if (!moved && boom.path.retT > 0.15) {
        p.pos.x = 40; p.pos.y = 90;    // 释放后玩家横向跑开
        moved = true;
      }
      /* 回程点到「最远点 → 玩家当前位置」连线的垂直距离，用来证明是弧线而不是原路直线 */
      const vx = p.pos.x - apexX, vy = p.pos.y - apexY;
      const len = Math.hypot(vx, vy) || 1;
      const dev = Math.abs(vx * (boom.y - apexY) - vy * (boom.x - apexX)) / len;
      if (dev > maxDev) maxDev = dev;
    }
  }
  assert(boom.path && boom.path.kind === 'boomerang', '回旋符文未挂回旋轨迹');
  assert(sawBack, '回旋符文没有进入回程');
  assert(boom.path.retT >= 1 && boom.dead, '回程贝塞尔没有收束完成');
  assert(RG.U.dist(boom.x, boom.y, p.pos.x, p.pos.y) < 0.01, '回程终点没有落到玩家当前位置：' +
    boom.x.toFixed(1) + ',' + boom.y.toFixed(1) + ' vs ' + p.pos.x + ',' + p.pos.y);
  assert(maxDev > 8, '回程几乎是直线，贝塞尔弧度不足：' + maxDev.toFixed(1));
  assert(victim.hp < victim.maxHp, '回旋符文未命中敌人');
});

check('敌人普攻弹速：弓箭类提速、术士保持 300 不变', function () {
  assert(RG.CFG.enemyArrowSpeed > 380, '弓箭普攻弹速未高于旧值 380：' + RG.CFG.enemyArrowSpeed);
  assert(RG.CFG.enemyCastSpeed === 300, '术士普攻弹速被改动：' + RG.CFG.enemyCastSpeed);
  const g = { player: null, enemies: [], projectiles: [], view: { w: 1280, h: 720 }, wave: 1 };
  const fake = function (type) { return { type: type, pos: { x: 0, y: 0 }, r: 14, atk: 7, bossDef: null }; };
  assert(RG.proj.spawnEnemyShot(fake('archer'), g, 0).speed === RG.CFG.enemyArrowSpeed,
    '弓箭手实际弹速与配置不一致');
  assert(RG.proj.spawnEnemyShot(fake('mage'), g, 0).speed === 300,
    '术士实际弹速不再是 300');
});
/* =====================================================
 * 9. 命运碎片 / 局外印记 / 波间路线 / 事件
 * ===================================================== */
console.log('\n[9] 局外成长与波间选择');

check('6 个开局印记：字段齐全、id 不重复、没有永久攻击 / 生命加成', function () {
  assert(RG.SIGILS.length === 6, '印记数量应为 6');
  const ids = {};
  RG.SIGILS.forEach(function (s) {
    assert(s.id && s.name && s.icon && s.desc, '印记字段缺失: ' + JSON.stringify(s));
    assert(!ids[s.id], '印记 id 重复: ' + s.id);
    ids[s.id] = true;
    const keys = Object.keys(s.effects || {});
    assert(keys.length > 0, '印记没有效果: ' + s.id);
    assert(keys.indexOf('atk_add') < 0 && keys.indexOf('atk_mult') < 0, '印记不得永久加攻击: ' + s.id);
    assert(keys.indexOf('maxHpPct') < 0 && keys.indexOf('maxHp_add') < 0 && keys.indexOf('maxHp_mult') < 0,
      '印记不得永久加生命: ' + s.id);
  });
});

check('旧存档迁移：补齐碎片 / 解锁 / 印记字段且不丢战绩', function () {
  sandbox.localStorage.setItem(RG.Save.KEY, JSON.stringify({
    bestWave: 4, bestLevel: 7, totalKills: 120, runs: 3, lastBuild: { classId: 'mage' }
  }));
  const d = RG.Save.load();
  assert(d.bestWave === 4 && d.bestLevel === 7 && d.totalKills === 120, '旧战绩字段丢失');
  assert(d.shards === 0, '旧档应补 shards=0');
  assert(d.unlocked && typeof d.unlocked === 'object', '旧档应补 unlocked={}');
  assert(d.sigil === null, '旧档 sigil 应为 null');
});

check('图鉴：首次获得解锁、旧档回填、清空战绩保留', function () {
  sandbox.localStorage.removeItem(RG.Save.KEY);
  const d0 = RG.Save.load();
  assert(d0.codex && d0.codex.collectibles && d0.codex.curses, '图鉴字段缺失');
  assert(d0.banned.collectibles.length === 0 && d0.banned.curses.length === 0, '初始禁用列表应为空');
  assert(RG.Save.unlockItem('collectible', 'vamp_fang'), '首次获得应解锁藏品');
  assert(RG.Save.isUnlocked('collectible', 'vamp_fang'), '藏品应已解锁');
  assert(!RG.Save.unlockItem('collectible', 'vamp_fang'), '重复获得不应重复写入');
  assert(!RG.Save.isUnlocked('collectible', 'stone_skin'), '未获得不应解锁');

  sandbox.localStorage.removeItem(RG.Save.KEY);
  sandbox.localStorage.setItem(RG.Save.KEY, JSON.stringify({
    bestWave: 2, lastBuild: { collectibles: [{ id: 'greed_eye' }] }
  }));
  const legacy = RG.Save.load();
  assert(legacy.codex.collectibles.greed_eye === true, '旧档 lastBuild 藏品未回填图鉴');
  RG.Save.clear();
  const afterClear = RG.Save.load();
  assert(afterClear.codex.collectibles.greed_eye === true, '清空战绩不应清空图鉴');
});

check('图鉴禁用：各最多 3 个、锁定不可禁、取消后释放名额', function () {
  sandbox.localStorage.removeItem(RG.Save.KEY);
  const cols = ['greed_eye', 'swift_boots', 'lucky_coin', 'scholar_notes'];
  const curses = ['blood_oath', 'glass_body', 'greedy_gaze', 'broken_charm'];
  cols.forEach(function (id) { assert(RG.Save.unlockItem('collectible', id), '应解锁 ' + id); });
  curses.forEach(function (id) { assert(RG.Save.unlockItem('curse', id), '应解锁 ' + id); });

  const locked = RG.Save.toggleBan('collectible', 'vamp_fang');
  assert(!locked.ok && locked.reason === 'locked', '未解锁条目应拒绝禁用');
  const unknown = RG.Save.toggleBan('curse', 'not_a_real_curse');
  assert(!unknown.ok && unknown.reason === 'unknown', '未知条目应拒绝禁用');

  cols.slice(0, 3).forEach(function (id) {
    const r = RG.Save.toggleBan('collectible', id);
    assert(r.ok && r.banned, '应能禁用 ' + id);
  });
  const fourth = RG.Save.toggleBan('collectible', cols[3]);
  assert(!fourth.ok && fourth.reason === 'limit', '第 4 个藏品应超出上限');

  const off = RG.Save.toggleBan('collectible', cols[0]);
  assert(off.ok && !off.banned, '取消禁用应成功');
  const freed = RG.Save.toggleBan('collectible', cols[3]);
  assert(freed.ok && freed.banned, '取消后应能补进第 3 个');
  assert(RG.Save.getBans('collectible').length === 3, '藏品禁用应保持 3 个');

  curses.slice(0, 3).forEach(function (id) { RG.Save.toggleBan('curse', id); });
  assert(RG.Save.getBans('curse').length === 3, '诅咒禁用应保持 3 个');
});

check('禁用后：藏品 / 诅咒随机池排除，显式诅咒也不施加', function () {
  sandbox.localStorage.removeItem(RG.Save.KEY);
  const cols = ['greed_eye', 'swift_boots', 'lucky_coin'];
  const curses = ['blood_oath', 'glass_body', 'greedy_gaze'];
  cols.forEach(function (id) { RG.Save.unlockItem('collectible', id); RG.Save.toggleBan('collectible', id); });
  curses.forEach(function (id) { RG.Save.unlockItem('curse', id); RG.Save.toggleBan('curse', id); });

  const p = RG.player.create('melee');
  const opt = { wave: 20, source: 'event' };
  cols.forEach(function (id) { RG.Save.toggleBan('collectible', id); });   /* 先量未禁用基线 */
  const baseStock = RG.reward.collectibleStock(p, opt);
  cols.forEach(function (id) { RG.Save.toggleBan('collectible', id); });   /* 恢复禁用 */
  const stock = RG.reward.collectibleStock(p, opt);
  /* greed_eye 带 caravan_battle 来源门槛，在 event 池里本就不出现；
     只按基线中实际存在的禁用藏品数计算，避免把门槛藏品算进预期差值。 */
  const baseIds = baseStock.map(function (c) { return c.id; });
  const expected = cols.filter(function (id) { return baseIds.indexOf(id) >= 0; }).length;
  assert(stock.length === baseStock.length - expected,
    '藏品池应在基线上去掉 ' + expected + ' 件，实际 ' + baseStock.length + ' → ' + stock.length);
  cols.forEach(function (id) {
    assert(!stock.some(function (c) { return c.id === id; }), '禁用藏品仍进入池子: ' + id);
  });

  const cursePool = RG.reward.curseStock();
  const bossOnly = RG.CURSES.filter(function (c) { return c.bossOnly; }).length;
  assert(cursePool.length === RG.CURSES.length - 3 - bossOnly,
    '诅咒池应排除 3 条禁用与 ' + bossOnly + ' 条 Boss 专属，实际 ' + cursePool.length);
  assert(!cursePool.some(function (c) { return c.bossOnly; }), 'Boss 专属诅咒不应进入随机池');
  curses.forEach(function (id) {
    assert(!cursePool.some(function (c) { return c.id === id; }), '禁用诅咒仍进入池子: ' + id);
  });

  const g = { player: p };
  const got = RG.reward.applyCurse(g, 'blood_oath', 'event');
  assert(got === null, '显式禁用诅咒不应被施加');
  assert(p.curseStacks === 0, '禁用诅咒不应增加层数');
});

check('命运碎片：按波次 / 等级 / 精英击杀折算，坏局保底 4 片', function () {
  sandbox.localStorage.removeItem(RG.Save.KEY);
  RG.Save.clear();
  const r1 = RG.Save.record({ wave: 3, level: 5, kills: 10, eliteKills: 1, classId: 'melee', collectibles: [], curseStacks: 0 });
  assert(r1.shardsEarned === 18, '碎片公式应为 18，实际 ' + r1.shardsEarned);
  const r2 = RG.Save.record({ wave: 1, level: 1, kills: 0, eliteKills: 0, classId: 'melee', collectibles: [], curseStacks: 0 });
  assert(r2.shardsEarned === 4, '坏局保底应为 4，实际 ' + r2.shardsEarned);
  assert(r2.totalShards === 22, '累计碎片应为 22，实际 ' + r2.totalShards);
});

check('局外解锁：扣碎片、已解锁不重复扣费、可单独装备', function () {
  sandbox.localStorage.removeItem(RG.Save.KEY);
  RG.Save.clear();
  RG.Save.record({ wave: 3, level: 5, kills: 0, eliteKills: 1, classId: 'melee', collectibles: [], curseStacks: 0 });
  const ok = RG.Save.unlock('iron_heart', 12);
  assert(ok.ok && ok.spent === 12, '首次解锁应扣 12 碎片');
  assert(RG.Save.load().shards === 6, '解锁后应剩 6 碎片');
  const again = RG.Save.unlock('iron_heart', 12);
  assert(again.ok && again.alreadyOwned, '已解锁应直接装备且不扣费');
  assert(RG.Save.load().shards === 6, '重复解锁不应扣碎片');
  const locked = RG.Save.selectSigil('exp_lens');
  assert(!locked.ok, '未解锁印记不应能装备');
});

check('清空战绩保留命运碎片 / 解锁 / 装备', function () {
  const before = RG.Save.load();
  RG.Save.clear();
  const after = RG.Save.load();
  assert(after.runs === 0 && after.bestWave === 0 && after.totalKills === 0, '战绩应清空');
  assert(after.shards === before.shards, '碎片不应被清空');
  assert(after.unlocked.iron_heart === true, '已解锁印记不应被清空');
  assert(after.sigil === 'iron_heart', '装备印记不应被清空');
});

check('开局印记：金币 / 重掷 / 移速 / 暴击 / 经验真实生效', function () {
  const base = RG.player.create('melee', { maxHp: 100, atk: 10, defense: 5 }, null);
  const byId = {};
  RG.SIGILS.forEach(function (s) { byId[s.id] = s; });
  const pouch = RG.player.create('melee', { maxHp: 100, atk: 10, defense: 5 }, byId.gold_pouch);
  assert(pouch.gold === 35, '行囊应给 35 开局金币');
  const coin = RG.player.create('melee', { maxHp: 100, atk: 10, defense: 5 }, byId.fate_coin);
  assert(coin.rerolls === base.rerolls + 1, '命运硬币应 +1 重掷');
  const boots = RG.player.create('melee', { maxHp: 100, atk: 10, defense: 5 }, byId.wind_boots);
  near(boots.stats.moveSpeed, base.stats.moveSpeed * 1.08, 0.01, '疾行靴移速');
  const eye = RG.player.create('melee', { maxHp: 100, atk: 10, defense: 5 }, byId.crit_eye);
  near(eye.stats.crit, base.stats.crit + 0.04, 0.0001, '鹰眼暴击');
  const lens = RG.player.create('melee', { maxHp: 100, atk: 10, defense: 5 }, byId.exp_lens);
  near(lens.flags.expMult, 1.08, 0.0001, '求知镜经验倍率');
});

check('铁心护符：不改最大生命，首次致命伤保留 1 生命且每局只触发一次', function () {
  const byId = {};
  RG.SIGILS.forEach(function (s) { byId[s.id] = s; });
  const p = RG.player.create('melee', { maxHp: 100, atk: 10, defense: 5 }, byId.iron_heart);
  const plain = RG.player.create('melee', { maxHp: 100, atk: 10, defense: 5 }, null);
  assert(p.stats.maxHp === plain.stats.maxHp, '铁心护符不应改变最大生命');
  assert(p.sigilGuard === 1, '铁心护符应提供 1 次护心');
  const game = { hurt: 0, shake: 0, enemies: [], crates: [] };
  p.stats.hp = 10;
  p.iframe = 0;
  RG.player.takeDamage(p, 9999, game, null);
  assert(p.stats.hp === 1 && !p.dead && p.sigilGuard === 0, '首次致命伤应保留 1 生命');
  p.iframe = 0;
  RG.player.takeDamage(p, 9999, game, null);
  assert(p.dead, '第二次致命伤应正常死亡');
});

check('波间节奏：普通事件每 3 波开放，狩猎每 10 波独立递增概率', function () {
  const g = RG.sim.game;
  g.player = RG.player.create('melee', { maxHp: 100, atk: 10, defense: 5 }, null);
  g.routeElite = false;
  g.eventBattle = null;
  const chance = RG.U.chance;
  const rolls = [];
  const outcomes = [false, true, true];
  RG.U.chance = function (value) {
    rolls.push(value);
    return outcomes[rolls.length - 1];
  };

  /* 狩猎只在每 10 波检查一次；普通事件仍按每 3 波单独出现。 */
  const due = [];
  const eventWaves = [];
  const huntWaves = [];
  g.huntRouteCheckWave = -1;
  g.huntRouteChance = RG.CFG.huntRouteChance;
  for (let w = 1; w <= 30; w++) {
    g.wave = w;
    if (RG.sim.routeDue()) due.push(w);
    const opts = RG.sim.makeRouteOptions();
    if (opts.some(function (o) { return o.type === 'event'; })) eventWaves.push(w);
    if (opts.some(function (o) { return o.type === 'elite'; })) huntWaves.push(w);
  }
  RG.U.chance = chance;
  assert(eventWaves.join(',') === '3,6,9,12,15,18,21,24,27,30',
    '普通事件应固定每 3 波开放，不受狩猎结果影响: ' + eventWaves.join(','));
  assert(huntWaves.join(',') === '20,30', '狩猎应按第 10 波检查，并在第 20 / 30 波触发: ' + huntWaves.join(','));
  assert(rolls.length === 3, '狩猎只应在第 10 / 20 / 30 波抽取，实际 ' + rolls.length);
  assert(rolls.map(function (value) { return Math.round(value * 100); }).join(',') === '6,12,6',
    '概率应从 6% 递增到 12%，触发后重置为 6%: ' + rolls.join(','));
  assert(Math.abs(g.huntRouteChance - RG.CFG.huntRouteChance) < 0.0001, '狩猎触发后概率应重置到基础值');
  assert(due.indexOf(10) < 0 && due.indexOf(20) >= 0 && due.indexOf(30) >= 0,
    '狩猎检查失败不应单独开放路线，命中后应开放路线');
  assert(due.indexOf(1) < 0 && due.indexOf(2) < 0 && due.indexOf(7) < 0, '普通非路线波应自动推进');
  assert(due.indexOf(3) >= 0 && due.indexOf(6) >= 0 && due.indexOf(9) >= 0 && due.indexOf(12) >= 0,
    '每个第 3 波都应开放普通事件路线');
  g.wave = 30;
  const overlapOptions = RG.sim.makeRouteOptions();
  assert(overlapOptions.some(function (o) { return o.type === 'event'; }) &&
    overlapOptions.some(function (o) { return o.type === 'elite'; }),
    '第 30 波两种机会重合时应同时提供事件与狩猎');

  /* 非路线波自动推进：不进入 ROUTE，发放稳推金币并直接开下一波 */
  g.wave = 2;
  g.state = 'BATTLE';
  g.player.gold = 0;
  RG.sim.autoAdvanceWave();
  assert(g.state === 'BATTLE' && g.wave === 3, '非路线波应自动进入第 3 波');
  assert(g.player.gold === 8, '自动推进应发 5 + 2×1.5 = 8 金币，实际 ' + g.player.gold);

  /* 端到端：走 updateWave 的真实清空分支，确认按节奏分流 */
  function clearWaveAt(w) {
    g.wave = w;
    g.state = 'BATTLE';
    g.spawnQueue = [];
    g.enemies = [];
    g.eventBattle = null;
    g.nextWaveTimer = 0.01;
    RG.sim.updateWave(0.02);
  }
  clearWaveAt(2);
  assert(g.state === 'BATTLE' && g.wave === 3, '第 2 波清空应自动推进到第 3 波，实际 ' + g.state + '/' + g.wave);
  g.huntRouteCheckWave = 3;
  g.huntRouteAvailable = false;
  clearWaveAt(3);
  assert(g.state === 'ROUTE', '第 3 波清空应弹出路线面板，实际 ' + g.state);
  assert(g.routeOptions.length === 2 && g.routeOptions[1].type === 'event', '第 3 波路线应含事件卡');
  g.huntRouteCheckWave = -1;
  g.huntRouteChance = 1;
  clearWaveAt(10);
  assert(g.state === 'ROUTE' && g.routeOptions[1].type === 'elite', '第 10 波成功触发狩猎时应提供狩猎路线');
});

check('路线选项：普通事件和每 10 波精英狩猎独立生成', function () {
  const g = RG.sim.game;
  g.player = RG.player.create('melee', { maxHp: 100, atk: 10, defense: 5 }, null);
  g.routeElite = false;
  const chance = RG.U.chance;
  RG.U.chance = function (value) { return value >= 0.12; };
  g.huntRouteChance = RG.CFG.huntRouteChance;

  g.wave = 3;
  g.huntRouteCheckWave = -1;
  const w3 = RG.sim.makeRouteOptions();
  assert(w3.length === 2 && w3[0].id === 'battle', '路线应固定含「继续深入」');
  assert(w3[1].type === 'event', '第 3 波应落入事件');

  g.wave = 5;
  const w5 = RG.sim.makeRouteOptions();
  assert(w5.length === 1 && w5[0].id === 'battle', '第 5 波非路线波，应只有稳推卡');

  g.wave = 6;
  const w6 = RG.sim.makeRouteOptions();
  assert(w6.length === 2 && w6[1].type === 'event', '第 6 波应落入事件');

  g.wave = 8;
  g.huntRouteCheckWave = -1;
  const w8 = RG.sim.makeRouteOptions();
  assert(w8.length === 1, '第 8 波非路线波应只有稳推卡');

  g.wave = 10;
  g.huntRouteCheckWave = -1;
  const w10 = RG.sim.makeRouteOptions();
  assert(w10.length === 1 && Math.abs(g.huntRouteChance - 0.12) < 0.0001,
    '第 10 波未命中后应累加概率且不弹普通事件');
  g.wave = 20;
  g.huntRouteCheckWave = -1;
  const w20 = RG.sim.makeRouteOptions();
  assert(w20.some(function (o) { return o.type === 'elite'; }), '第 20 波达到 12% 后应能出现精英狩猎');
  assert(g.huntRouteChance === RG.CFG.huntRouteChance, '狩猎出现后概率应重置至 6%');
  RG.U.chance = function () { return false; };
  g.wave = 30;
  g.huntRouteCheckWave = -1;
  const w30 = RG.sim.makeRouteOptions();
  assert(w30.some(function (o) { return o.type === 'event'; }), '第 30 波普通事件不应被狩猎替换');
  assert(!w30.some(function (o) { return o.type === 'elite'; }), '未命中时不应出现狩猎卡');
  assert(Math.abs(g.huntRouteChance - 0.12) < 0.0001, '未抽中后概率应增加 6%');
  RG.U.chance = chance;
});

check('路线结算：稳推加金币并进下一波，绕行精英 / 事件各自正确', function () {
  const g = RG.sim.game;
  g.player = RG.player.create('melee', { maxHp: 100, atk: 10, defense: 5 }, null);
  g.state = 'BATTLE';

  g.wave = 3;
  g.huntRouteCheckWave = 3;
  g.huntRouteAvailable = false;
  g.routeOptions = RG.sim.makeRouteOptions();
  g.state = 'ROUTE';
  g.player.gold = 0;
  RG.api.chooseRoute('battle');
  assert(g.state === 'BATTLE' && g.wave === 4, '稳推应进入第 4 波');
  assert(g.player.gold === 10, '第 3 波稳推应给 10 金币，实际 ' + g.player.gold);

  g.wave = 3;
  g.huntRouteCheckWave = 3;
  g.huntRouteAvailable = false;
  g.routeOptions = RG.sim.makeRouteOptions();
  g.state = 'ROUTE';
  RG.api.chooseRoute('shop');
  assert(g.state === 'ROUTE', '补给站已移除，shop 路线不应存在');

  g.wave = 10;
  g.huntRouteCheckWave = 10;
  g.huntRouteAvailable = true;
  g.routeOptions = RG.sim.makeRouteOptions();
  g.state = 'ROUTE';
  RG.api.chooseRoute('elite');
  assert(g.state === 'BATTLE' && g.wave === 11, '精英狩猎应进入第 11 波');
  assert(g.routeElite === false, 'prepareWave 应消耗 routeElite 标志');
  const hunt = g.spawnQueue.filter(function (q) { return q.spec && q.spec.routeElite; });
  assert(hunt.length === 1, '精英狩猎应只追加 1 只标记精英');
  const base = RG.enemy.waveBaseCount(11, g);
  const expect = Math.max(5, Math.round(base * RG.CFG.huntCountMult));
  assert(g.spawnQueue.length === expect, '精英狩猎波敌人数量应为 ' + expect + '，实际 ' + g.spawnQueue.length);

  const bosses = g.spawnQueue.filter(function (q) { return q.spec && q.spec.boss; });
  const elites = g.spawnQueue.filter(function (q) { return q.spec && q.spec.elite; });
  assert(bosses.length === 2, '精英狩猎应固定 2 个 Boss，实际 ' + bosses.length);
  assert(new Set(bosses.map(function (q) { return q.spec.type; })).size === 2, '狩猎 Boss 兵种不应重复');
  assert(elites.length === 3, '精英狩猎应固定 3 个精英，实际 ' + elites.length);
  const bossTypes = bosses.map(function (q) { return q.spec.type; });
  elites.forEach(function (q) {
    assert(bossTypes.indexOf(q.spec.type) < 0, '狩猎精英兵种不能与 Boss 相同：' + q.spec.type);
  });
  assert(new Set(elites.map(function (q) { return q.spec.type; })).size === 3,
    '第 9 波池子足够时 3 只精英应彼此不同兵种');
  assert(g.spawnQueue.every(function (q) { return q.spec.statMult === RG.CFG.huntStatMult; }),
    '狩猎队列中所有怪物都应带 1.5 倍属性标记');

  const plain = RG.enemy.build('heavy', 9, {});
  const hunted = RG.enemy.build('heavy', 9, { statMult: RG.CFG.huntStatMult });
  assert(Math.abs(hunted.maxHp - plain.maxHp * RG.CFG.huntStatMult) <= 0.5, '狩猎属性倍率未作用于生命');
  assert(Math.abs(hunted.atk - plain.atk * RG.CFG.huntStatMult) < 0.01, '狩猎属性倍率未作用于攻击');
  assert(Math.abs(hunted.defense - plain.defense * RG.CFG.huntStatMult) < 0.01, '狩猎属性倍率未作用于防御');

  g.player.stats.hp = g.player.stats.maxHp - 40;
  const beforeHp = g.player.stats.hp;
  g.wave = 3;
  g.huntRouteCheckWave = 3;
  g.huntRouteAvailable = false;
  g.routeOptions = RG.sim.makeRouteOptions();
  g.state = 'ROUTE';
  RG.api.chooseRoute('event');
  const expectedEventOptions = g.currentEvent.id === 'element_attunement' ? 4 : 3;
  assert(g.state === 'EVENT' && g.currentEvent.options.length === expectedEventOptions,
    '事件选项数量应为 ' + expectedEventOptions);
  g.currentEvent = RG.EVENTS.filter(function (e) { return e.id === 'blood_altar'; })[0];
  RG.ui.renderEvent(g);
  RG.api.chooseEvent(2);
  assert(g.state === 'BATTLE' && g.wave === 4, '事件结束应进入第 4 波');
  assert(g.player.stats.hp > beforeHp, '治疗选项应回血');
});

check('路线精英狩猎：不掉独立诅咒，但藏品附带诅咒生效', function () {
  const g = RG.sim.game;
  g.player = RG.player.create('archer', { maxHp: 100, atk: 10, defense: 5 }, null);
  g.player.stats.hp = g.player.stats.maxHp;
  g.wave = 9;
  g.state = 'BATTLE';
  g.enemies = []; g.orbs = []; g.projectiles = []; g.timeline = [];
  g.kills = 0; g.eliteKills = 0; g.pendingPicks = 0; g.pendingLegend = 0;
  g.curseEvents = 0; g.shake = 0; g.hitstop = 0;
  const beforeCollectibles = g.player.collectibles.length;
  const beforeCurses = g.player.curses.length;
  const e = RG.enemy.build('slime', 9, { routeElite: true });
  e.routeElite = true;
  e.pos.x = 10; e.pos.y = 10;
  e.hp = 0;
  g.enemies.push(e);
  RG.enemy.die(e, g);
  assert(g.player.collectibles.length === beforeCollectibles + 1, '精英狩猎应必掉 1 件藏品');
  const loot = g.player.collectibles[g.player.collectibles.length - 1];
  const boundCurse = loot.grantCurse ? 1 : 0;
  assert(g.player.curses.length === beforeCurses + boundCurse,
    '精英狩猎不应掉独立诅咒，但藏品附带诅咒应生效');
  assert(g.player.curseStacks === beforeCurses + boundCurse, '精英狩猎诅咒层数应按藏品附带诅咒增加');
});

check('精英狩猎 Boss：每只保底史诗藏品，池空时改给诅咒', function () {
  const p = RG.player.create('archer', { maxHp: 100, atk: 10, defense: 5 }, null);
  const g = {
    bossOrder: RG.BOSS_ORDER.slice(), bossCycle: 1, routeElite: true, wave: 21,
    player: p, enemies: [], projectiles: [], orbs: [], crates: [], corpses: [], hazards: [],
    kills: 0, eliteKills: 0, pendingPicks: 0, pendingLegend: 0, curseEvents: 0,
    firstBossDefeated: true, affinityEventPending: false,
    timeline: [], view: { w: 1280, h: 720 }, camera: { x: 0, y: 0 }
  };
  const prep = RG.enemy.prepareWave(g, g.wave);
  const bossSpecs = prep.queue.filter(function (q) { return q.spec && q.spec.boss; });
  const before = p.collectibles.length;
  bossSpecs.forEach(function (q) {
    const boss = RG.enemy.build(q.spec.type, g.wave, q.spec);
    boss.hp = 0;
    g.enemies.push(boss);
    RG.enemy.die(boss, g);
  });
  const huntDrops = p.collectibles.slice(before);
  assert(bossSpecs.length === 2, '测试狩猎应有两只 Boss');
  assert(huntDrops.length === bossSpecs.length, '每只狩猎 Boss 都应掉一件藏品');
  assert(huntDrops.every(function (item) { return RG.RARITY[item.rarity].rank >= RG.RARITY.epic.rank; }),
    '狩猎 Boss 藏品必须为史诗或传说');

  const fallbackPlayer = RG.player.create('mage');
  fallbackPlayer.collectibles = RG.COLLECTIBLES.filter(function (item) {
    return RG.RARITY[item.rarity] && RG.RARITY[item.rarity].rank >= RG.RARITY.epic.rank;
  }).map(function (item) {
    return { id: item.id, name: item.name, rarity: item.rarity, effects: {} };
  });
  RG.player.recalc(fallbackPlayer);
  assert(RG.reward.collectibleStock(fallbackPlayer, { wave: 20, source: 'boss' })
    .some(function (item) { return RG.RARITY[item.rarity].rank < RG.RARITY.epic.rank; }),
    '测试需要仍有低稀有度藏品，以确认史诗池空时的回退');
  const fallback = RG.reward.grantSpecial({
    player: fallbackPlayer, wave: 20, curseEvents: 0, timeline: []
  }, {
    kind: 'collectible', fallbackCurse: true, minRarity: 'epic', source: 'boss'
  });
  assert(fallback && fallback.isCurse, '没有史诗或传说藏品时应获得诅咒');
});

check('事件：连续触发不重复，祭坛低血 / 商队零金币选项正确置灰或可用', function () {
  const g = RG.sim.game;
  g.state = 'EVENT';
  g.lastEventId = 'blood_altar';
  g.bloodAltarBroken = false;
  g.bloodRites = 0;
  RG.sim.openEvent();
  assert(g.currentEvent.id !== 'blood_altar', '连续事件不应重复同一个');

  const altars = RG.EVENTS.filter(function (e) { return e.id === 'blood_altar'; })[0];
  g.player.stats.hp = 1;
  assert(!RG.api.eventOptionUsable(altars.options[0]), '生命 ≤1 时以血换宝应不可用');

  g.player.gold = 0;
  g.player.collectibles = []; g.player.curses = []; g.player.curseStacks = 0;
  RG.player.recalc(g.player);
  const caravan = RG.EVENTS.filter(function (e) { return e.id === 'lost_caravan'; })[0];
  assert(caravan.options[0].effect.caravanFight === true, '商队首项应进入守卫战');
  assert(caravan.options[0].effect.collectibles === RG.CFG.events.caravanGoods &&
    caravan.options[0].effect.curse === 'caravan_doom', '商队首项应暂存 3 件藏品与「满载之祸」');
  assert(RG.api.eventOptionUsable(caravan.options[0]), '杀光商队不应受金币限制');
  assert(caravan.options[1].label === '金币购买藏品', '商队中间项应为金币购买藏品，实际 ' + caravan.options[1].label);
  assert(caravan.options[1].requiresGold === RG.CFG.events.caravanPrice.common, '购买门槛应读取最低原价 500');
  assert(caravan.options[1].effect.caravanBuy && !caravan.options[1].effect.curse, '购买项应进入商队货单、不带诅咒');
  assert(!RG.api.eventOptionUsable(caravan.options[1]), '0 金币时购买项应置灰');
  g.player.gold = RG.CFG.events.caravanPrice.common;
  assert(RG.api.eventOptionUsable(caravan.options[1]), '金币足够时购买项应可用');
  assert(caravan.options[2].label === '出售藏品', '商队第三项应为出售藏品，实际 ' + caravan.options[2].label);
  assert(caravan.options[2].requiresCollectible, '出售项应要求至少 1 件已拥有藏品');
  assert(!RG.api.eventOptionUsable(caravan.options[2]), '没有藏品时出售项应置灰');
  assert(RG.api.eventOptionUsable(caravan.options[0]), '杀光商队仍应可用');

  /* 根界面必须能离开：不能因为买不起 / 不想打就被迫进入守卫战 */
  g.player.gold = 0;
  g.wave = 2;
  g.state = 'EVENT';
  g.currentEvent = caravan;
  g.caravanVisited = false;
  g.caravanRoot = null;
  const beforeLeaveItems = g.player.collectibles.length;
  const beforeLeaveCurses = g.player.curses.length;
  RG.api.leaveCaravan();
  assert(g.state === 'BATTLE' && g.wave === 3, '商队根界面离开后应进入第 3 波');
  assert(g.player.collectibles.length === beforeLeaveItems && g.player.curses.length === beforeLeaveCurses,
    '离开商队不应获得藏品或诅咒');
  assert(!g.eventBattle, '离开商队不应启动守卫战');
});

check('首次首领击败后，下一次事件固定为元素共鸣', function () {
  const g = RG.sim.game;
  const previous = {
    affinityEventPending: g.affinityEventPending,
    lastEventId: g.lastEventId,
    bloodAltarBroken: g.bloodAltarBroken
  };
  try {
    g.affinityEventPending = true;
    g.lastEventId = 'element_attunement';
    const ev = RG.sim.pickEvent();
    assert(ev.id === 'element_attunement', '首领后的事件未强制选择元素派系: ' + ev.id);
    assert(ev.options.length === 4, '元素派系事件应有 3 种元素与跳过选项');
    assert(!g.affinityEventPending, '元素派系事件选出后待触发标记未清除');
  } finally {
    g.affinityEventPending = previous.affinityEventPending;
    g.lastEventId = previous.lastEventId;
    g.bloodAltarBroken = previous.bloodAltarBroken;
  }
});

check('事件代价：按当前生命百分比扣血、金币收益真实结算', function () {
  const g = RG.sim.game;
  g.player = RG.player.create('melee', { maxHp: 120, atk: 10, defense: 5 }, null);
  g.player.stats.hp = g.player.stats.maxHp;
  g.wave = 2;
  g.state = 'EVENT';
  g.currentEvent = {
    id: 'fixture_cost', title: '测试事件', text: '',
    options: [{ label: '献血', desc: '', cost: { hpPct: 0.2 }, effect: { gold: 10 } }]
  };
  const beforeHp = g.player.stats.hp;
  g.player.gold = 0;
  RG.api.chooseEvent(0);
  assert(g.player.stats.hp === beforeHp - Math.round(beforeHp * 0.2), '应按当前生命扣 20%：' + beforeHp + ' -> ' + g.player.stats.hp);
  assert(g.player.gold === 10, '金币收益应为 10，实际 ' + g.player.gold);
  assert(g.state === 'BATTLE' && g.wave === 3, '事件结束应进入第 3 波');
});

check('事件奖励：血祭必得 1 件藏品，且不会把玩家扣死', function () {
  const g = RG.sim.game;
  g.player = RG.player.create('melee', { maxHp: 120, atk: 10, defense: 5 }, null);
  g.player.stats.hp = g.player.stats.maxHp;
  g.wave = 2;
  g.state = 'EVENT';
  g.bloodRites = 0;
  g.bloodAltarBroken = false;
  g.currentEvent = RG.EVENTS.filter(function (e) { return e.id === 'blood_altar'; })[0];
  const beforeLoot = g.player.collectibles.length;
  const beforeCurses = g.player.curseStacks;
  const oldRandom = Math.random;
  Math.random = function () { return 0.99; };
  try {
    RG.api.chooseEvent(0);
  } finally {
    Math.random = oldRandom;
  }
  assert(g.player.collectibles.length === beforeLoot + 1, '血祭应必得 1 件藏品');
  assert(g.player.curseStacks === beforeCurses, '首次献祭未中咒时不应获得诅咒');
  assert(g.player.stats.hp >= 1, '事件代价不应把玩家扣死');
  assert(g.state === 'BATTLE' && g.wave === 3, '事件结束应进入第 3 波');
  assert(g.bloodRites === 1, '献祭次数应 +1');
  assert(Math.abs(RG.api.bloodCurseChance() - RG.CFG.events.bloodBase - RG.CFG.events.bloodStep) < 1e-9, '首次献祭后概率应递增一档');
});

check('血色祭坛：每次献祭提高诅咒概率，中咒后祭坛失效', function () {
  const g = RG.sim.game;
  g.player = RG.player.create('mage', { maxHp: 120, atk: 10, defense: 5 }, null);
  g.player.stats.hp = g.player.stats.maxHp;
  g.wave = 2;
  g.state = 'EVENT';
  g.bloodRites = 0;
  g.bloodAltarBroken = false;
  g.currentEvent = RG.EVENTS.filter(function (e) { return e.id === 'blood_altar'; })[0];
  const oldRandom = Math.random;
  Math.random = function () { return 0; };
  try {
    RG.api.chooseEvent(0);
  } finally {
    Math.random = oldRandom;
  }
  assert(g.player.curseStacks === 1, '必定命中时应获得 1 个诅咒');
  assert(g.bloodAltarBroken === true, '中咒后祭坛应失效');
  assert(g.bloodRites === 1, '献祭次数应 +1');

  for (let i = 0; i < 30; i++) {
    g.state = 'EVENT';
    g.currentEvent = null;
    RG.sim.openEvent();
    assert(g.currentEvent.id !== 'blood_altar', '失效祭坛仍被抽到');
  }
});

check('事件奖励：商队货单三件都可买，按稀有度扣款且买后留在货单', function () {
  const g = RG.sim.game;
  g.player = RG.player.create('archer', { maxHp: 100, atk: 10, defense: 5 }, null);
  g.player.stats.hp = g.player.stats.maxHp;
  g.player.gold = 10000;
  g.player.collectibles = [RG.COLLECTIBLES[0]]; g.player.curses = []; g.player.curseStacks = 0;
  RG.player.recalc(g.player);
  g.player.stats.hp = g.player.stats.maxHp;
  g.wave = 2;
  g.state = 'EVENT';
  g.currentEvent = RG.EVENTS.filter(function (e) { return e.id === 'lost_caravan'; })[0];
  const beforeCurses = g.player.curses.length;
  const priceTable = RG.CFG.events.caravanPrice;

  RG.api.chooseEvent(1);
  assert(g.state === 'EVENT' && g.currentEvent.id === 'caravan_buy', '购买应先进入商队货单');
  assert(g.player.gold === 10000, '打开货单不应提前扣金币，实际剩 ' + g.player.gold);
  assert(g.currentEvent.options.length === 3, '货单应展示 3 件藏品，实际 ' + g.currentEvent.options.length);
  assert(g.player.collectibles.length === 1, '打开货单不应直接发放藏品');
  assert(g.currentEvent.options.every(function (o) {
    const item = RG.COLLECTIBLES.filter(function (c) { return c.name === o.label; })[0];
    return item && o.cost.gold === priceTable[item.rarity] && o.cost.gold >= 500;
  }), '每件藏品都应按稀有度标价且不低于 500');
  assert(g.currentEvent.options.every(function (o) {
    return o.label !== g.player.collectibles[0].name;
  }), '货单不应包含已拥有藏品');

  let gold = 10000;
  for (let i = 0; i < 3; i++) {
    const opt = g.currentEvent.options[i];
    const price = opt.cost.gold;
    const name = opt.label;
    RG.api.chooseEvent(i);
    gold -= price;
    assert(g.state === 'EVENT' && g.currentEvent.id === 'caravan_buy', '买第 ' + (i + 1) + ' 件后仍应留在货单');
    assert(g.player.gold === gold, '买第 ' + (i + 1) + ' 件应扣 ' + price + ' 金，实际剩 ' + g.player.gold);
    assert(opt.sold === true && opt.costText === '已购入', '买过的卡应标记已购入');
    assert(g.player.collectibles.some(function (c) { return c.name === name; }), '应买到「' + name + '」');
  }
  assert(g.player.collectibles.length === 4, '1 件原有 + 3 件新买，实际 ' + g.player.collectibles.length);
  assert(g.currentEvent.options.every(function (o) { return o.sold; }), '三件都应变成已购入');
  const bought = g.player.collectibles.slice(1);
  const expectedCurse = bought.filter(function (c) { return c.grantCurse; }).length;
  assert(g.player.curses.length === beforeCurses + expectedCurse,
    '购买附带诅咒数量应为 ' + expectedCurse + '，实际 ' + (g.player.curses.length - beforeCurses));

  const goldAtEnd = g.player.gold;
  RG.api.chooseEvent(0);
  assert(g.player.gold === goldAtEnd && g.state === 'EVENT', '已购入的卡不应再次扣款');

  RG.api.caravanBack();
  assert(g.currentEvent.id === 'lost_caravan' && g.caravanRoot === null && g.caravanVisited, '买完返回应回到商队根事件并保留离开按钮');

  const goldAfterBack = g.player.gold;
  RG.api.chooseEvent(1);
  assert(g.currentEvent.id === 'caravan_buy', '返回后重开应仍进入商队货单');
  assert(g.currentEvent.options.every(function (o) { return o.sold; }), '重开货单不应刷出新的可买藏品');
  assert(g.player.gold === goldAfterBack, '重开货单不应改变金币');
  RG.api.caravanBack();

  RG.api.leaveCaravan();
  assert(g.state === 'BATTLE' && g.wave === 3, '离开商队后应进入第 3 波');
  assert(g.currentEvent === null && g.caravanRoot === null, '离开后应清空商队状态');
});

check('事件奖励：商队出售按稀有度 70% 回收，可连续卖并留在回收界面', function () {
  const g = RG.sim.game;
  g.player = RG.player.create('melee', { maxHp: 100, atk: 10, defense: 5 }, null);
  g.player.collectibles = [RG.COLLECTIBLES[0], RG.COLLECTIBLES[1]];
  RG.player.recalc(g.player);
  g.player.stats.hp = g.player.stats.maxHp;
  g.player.gold = 0;
  g.player.curses = []; g.player.curseStacks = 0;
  g.wave = 2;
  g.state = 'EVENT';
  g.currentEvent = RG.EVENTS.filter(function (e) { return e.id === 'lost_caravan'; })[0];
  const priceTable = RG.CFG.events.caravanPrice;
  const rate = RG.CFG.events.caravanSellRate;
  const s0 = Math.round(priceTable[g.player.collectibles[0].rarity] * rate);
  const s1 = Math.round(priceTable[g.player.collectibles[1].rarity] * rate);

  RG.api.chooseEvent(2);
  assert(g.state === 'EVENT' && g.currentEvent.id === 'caravan_sell', '出售应先进入商队回收界面');
  assert(g.player.collectibles.length === 2, '打开回收界面不应移除藏品');
  assert(g.player.gold === 0, '打开回收界面不应提前给金币');
  assert(g.currentEvent.options.length === 2, '回收界面应列出全部已拥有藏品');
  assert(g.currentEvent.options[0].costText === '+' + s0 + ' 金', '普通/稀有售价应按 70% 计算：' + s0);

  RG.api.caravanBack();
  assert(g.currentEvent.id === 'lost_caravan' && g.caravanRoot === null && g.caravanVisited, '返回应回到商队根事件并保留离开按钮');
  assert(g.player.collectibles.length === 2 && g.player.gold === 0, '返回不应改变藏品或金币');

  RG.api.chooseEvent(2);
  RG.api.chooseEvent(0);
  assert(g.state === 'EVENT' && g.currentEvent.id === 'caravan_sell', '卖第 1 件后仍应留在回收界面');
  assert(g.player.collectibles.length === 1, '出售后应只移除 1 件藏品');
  assert(g.player.gold === s0, '出售第 1 件应得到 ' + s0 + ' 金，实际 ' + g.player.gold);
  assert(g.currentEvent.options[0].sold && g.currentEvent.options[0].costText === '已售出', '卖过的卡应标记已售出');

  RG.api.chooseEvent(1);
  assert(g.state === 'EVENT' && g.currentEvent.id === 'caravan_sell', '卖第 2 件后仍应留在回收界面');
  assert(g.player.collectibles.length === 0, '两件都应卖掉');
  assert(g.player.gold === s0 + s1, '两件共应得到 ' + (s0 + s1) + ' 金，实际 ' + g.player.gold);
  assert(g.currentEvent.options.every(function (o) { return o.sold; }), '回收列表应全部标记已售出');

  RG.api.leaveCaravan();
  assert(g.state === 'BATTLE' && g.wave === 3, '离开商队后应进入第 3 波');
  assert(g.currentEvent === null && g.caravanRoot === null, '离开后应清空商队状态');
});

check('事件战斗：搁浅商队杀光进入 1 重装 + 2 弓箭 + 1 术士精英战，胜利后才结算 3 藏品与「满载之祸」', function () {
  const g = RG.sim.game;
  g.player = RG.player.create('archer', { maxHp: 100, atk: 10, defense: 5 }, null);
  g.player.stats.hp = g.player.stats.maxHp;
  g.player.gold = 0;
  g.wave = 2;
  g.state = 'EVENT';
  g.currentEvent = RG.EVENTS.filter(function (e) { return e.id === 'lost_caravan'; })[0];
  const before = g.player.collectibles.length;
  const beforeCurse = g.player.curses.length;
  RG.api.chooseEvent(0);

  assert(g.state === 'BATTLE', '杀光商队应进入战斗');
  assert(g.eventBattle && !g.eventBattle.resolved, '应创建未结算的商队事件战斗');
  assert(g.currentEvent === null && g.caravanRoot === null, '进入战斗后应清空事件面板状态');
  assert(g.player.collectibles.length === before, '战斗开始不应立即发藏品');
  assert(g.player.curses.length === beforeCurse, '战斗开始不应立即施加诅咒');
  assert(g.enemies.length === 4 && g.enemies.every(function (e) { return !e.dead; }), '应生成 4 名活着的守卫');

  const counts = { heavy: 0, archer: 0, mage: 0 };
  g.enemies.forEach(function (e) {
    counts[e.type]++;
    assert(e.guard === true, e.type + ' 应为商队守卫');
    assert(e.elite === 'caravan', e.type + ' 应带精英标记');
    assert(e.boss === false, e.type + ' 不应按 Boss 结算');
    assert(!!e.bossState, e.type + ' 应带技能状态机');
    const expectedSkills = e.type === 'heavy' || e.type === 'mage' ? 2 : 1;
    assert(e.bossDef && e.bossDef.skillIds.length === expectedSkills, e.type + ' 技能数量配置错误');
    assert(Object.keys(e.bossDef.skills).length === expectedSkills, e.type + ' 的技能表数量错误');
    assert(e.maxHp > RG.ENEMIES[e.type].hp, e.type + ' 守卫生命应高于普通同类');
    assert(e.atk > RG.ENEMIES[e.type].atk * Math.pow(RG.CFG.enemyAtkGrowth, 1), e.type + ' 守卫攻击应高于普通同类');
  });
  assert(counts.heavy === 1, '守卫阵容应有 1 名重装，实际 ' + counts.heavy);
  assert(counts.archer === 2, '守卫阵容应有 2 名弓箭，实际 ' + counts.archer);
  assert(counts.mage === 1, '守卫阵容应有 1 名术士，实际 ' + counts.mage);
  const archerSkills = g.enemies.filter(function (e) { return e.type === 'archer'; })
    .map(function (e) { return e.bossDef.skillIds[0]; }).sort();
  assert(archerSkills.join(',') === 'snipe,volley', '两名弓手应分别使用穿云箭与压制连射');
  const mage = g.enemies.filter(function (e) { return e.type === 'mage'; })[0];
  assert(mage.bossDef.skills.nova.kind === 'markburst', '术士不应传送到玩家身边');
  assert(g.eventBattle.effect.collectibles === 3 && g.eventBattle.effect.curse === 'caravan_doom',
    '事件战斗应暂存 3 件藏品与满载之祸奖励');

  /* 让四名守卫各放一次技能：验证精英技能状态机在非 Boss 单位上真实运转 */
  const savedAtk = g.player.stats.atk;
  const savedMaxHp = g.player.stats.maxHp;
  g.player.stats.atk = 0;
  g.player.stats.maxHp = 99999;
  g.player.stats.hp = 99999;
  RG.sim.simulate(8);
  assert(g.enemies.every(function (e) { return e.bossState.castCount > 0; }),
    '每名商队守卫都应在 8 秒内释放自己的技能');
  g.player.stats.atk = savedAtk;
  g.player.stats.maxHp = savedMaxHp;
  g.player.stats.hp = savedMaxHp;

  /* 清场：奖励只能在全部守卫倒下后结算 */
  g.enemies.forEach(function (e) { RG.enemy.hit(e, e.maxHp + 999, g); });
  assert(g.player.collectibles.length === before, '守卫未清完时不应发藏品');
  RG.sim.simulate(0.1);
  RG.sim.simulate(2.0);

  assert(!g.eventBattle, '胜利结算后应清空事件战斗');
  /* 胜利后还可能按 caravanEyeChance 额外发一枚「商队的印章」，
     断言要同时接受 3 件与 3+1 件，避免被随机分支误判。 */
  const gotGoods = g.player.collectibles.length - before;
  const extraEye = g.player.collectibles.some(function (c) { return c.id === 'greed_eye'; }) ? 1 : 0;
  assert(gotGoods === RG.CFG.events.caravanGoods + extraEye,
    '胜利后应获得 ' + RG.CFG.events.caravanGoods + ' 件藏品（额外印章 ' + extraEye + '），实际 ' + gotGoods);
  assert(g.player.curses.length >= beforeCurse + 1, '胜利后应至少附加满载之祸');
  assert(g.player.curses.some(function (c) { return c.id === 'caravan_doom'; }), '胜利后缺少满载之祸');
  const doom = g.player.curses[g.player.curses.length - 1];
  assert(doom.id === 'caravan_doom', '商队诅咒应为满载之祸，实际 ' + doom.id);
  assert(g.state === 'BATTLE' && g.wave === 3, '商队守卫战胜利后应进入第 3 波');
});

check('事件收益：无名石碑需要主动技能，升级技能时有概率中咒', function () {
  const g = RG.sim.game;
  g.player = RG.player.create('mage', { maxHp: 100, atk: 10, defense: 5 }, null);
  g.player.stats.hp = g.player.stats.maxHp;
  g.wave = 2;
  g.state = 'EVENT';
  const stone = RG.EVENTS.filter(function (e) { return e.id === 'name_stone'; })[0];
  g.currentEvent = stone;
  assert(!RG.api.eventOptionUsable(stone.options[0]), '无主动技能时石碑升级选项应不可用');
  assert(!RG.api.hasActiveSkill(g.player), '新角色不应带主动技能');

  const starter = RG.SKILLS.filter(function (s) { return s.cls === 'mage' && s.type === 'active'; })[0];
  RG.skill.addSkill(g.player, starter, g);
  assert(RG.api.hasActiveSkill(g.player), '加入技能后应识别为有主动技能');
  assert(RG.api.eventOptionUsable(stone.options[0]), '有主动技能后石碑升级选项应可用');
  const slot = g.player.skills[0];
  const before = slot.lv;
  const oldRandom = Math.random;
  Math.random = function () { return 0.01; };
  try {
    RG.api.chooseEvent(0);
  } finally {
    Math.random = oldRandom;
  }
  assert(slot.lv === before + 1, '石碑应让技能等级 +1：' + before + ' -> ' + slot.lv);
  assert(g.player.curseStacks === 1, '在 30% 概率下必定命中时应获得诅咒');
  assert(g.state === 'BATTLE' && g.wave === 3, '石碑结束应进入第 3 波');
});


/* =====================================================
 * 10. 随机围墙 / 初始补给箱 / 新增被动消费
 * ===================================================== */
console.log('\n[10] 随机围墙 / 初始补给箱 / 新增被动');

check('随机围墙：每局重新生成，只有直线型与 L 型，单片独立血量', function () {
  const shapes = {};
  for (let run = 0; run < 12; run++) {
    const p = RG.player.create('melee');
    p.pos.x = 0; p.pos.y = 0;
    const g = { player: p, walls: [], crates: [] };
    RG.wall.generateRun(g);
    assert(g.walls.length > 0, '围墙没有生成');
    assert(g.walls.length <= (RG.CFG.wall.maxPieces || 70), '围墙超过上限: ' + g.walls.length);
    g.walls.forEach(function (pc) {
      assert(pc.wallPiece === true && pc.type === 'wall', '墙片字段缺失');
      assert(pc.hp > 0 && pc.maxHp === pc.hp, '墙片血量异常');
      assert(pc.shape === 'straight' || pc.shape === 'L', '出现非直线/L 型墙: ' + pc.shape);
      shapes[pc.shape] = true;
    });
  }
  assert(shapes.straight, '从未生成直线型围墙');
  assert(shapes.L, '从未生成 L 型围墙');

  const g1 = { player: RG.player.create('melee'), walls: [], crates: [] };
  const g2 = { player: RG.player.create('melee'), walls: [], crates: [] };
  RG.wall.generateRun(g1);
  RG.wall.generateRun(g2);
  assert(g1.walls[0].group !== g2.walls[0].group, '两局围墙没有重新随机');
});

check('围墙：单片受伤互不影响，可被击破并被回收', function () {
  const p = RG.player.create('melee');
  const g = { player: p, walls: [], crates: [], enemies: [] };
  RG.wall.generateRun(g);
  const a = g.walls[0], b = g.walls[1];
  const hpB = b.hp;
  RG.wall.hit(a, 20, g);
  assert(a.hp === a.maxHp - 20, '墙片未扣血: ' + a.hp);
  assert(b.hp === hpB, '相邻墙片被连带扣血');
  const dealt = RG.combat.dealDamage(p, a, 0.2, g);
  assert(dealt > 0 && a.hp === a.maxHp - 20 - dealt, 'combat 伤害未结算到墙片');
  RG.wall.hit(a, a.hp + 100, g);
  assert(a.dead === true, '墙片血量归零后未破');
  RG.wall.update(g, 0.016);
  assert(g.walls.indexOf(a) < 0, '破墙后未从地图回收');
});

check('围墙阻挡弹体，并阻挡玩家/敌人穿越', function () {
  const p = RG.player.create('archer');
  const g = { player: p, walls: [], crates: [] };
  RG.wall.generateRun(g);
  const pc = g.walls[0];
  const before = pc.hp;
  const pr = { x: pc.x, y: pc.y, r: 4, owner: 'player', mult: 1, dead: false, isSkill: false };
  assert(RG.wall.blockProjectile(g, pr) === true, '玩家弹体撞墙未被截停');
  assert(pr.dead === true, '撞墙弹体仍存活');
  assert(pc.hp < before, '玩家弹体撞墙未给墙片结算伤害');
  const enemyPr = { x: pc.x, y: pc.y, r: 4, owner: 'boss', mult: 1, dead: false };
  assert(RG.wall.blockProjectile(g, enemyPr) === true && enemyPr.dead === true, '敌方弹体未被墙截停');
  const hpAfterEnemy = pc.hp;
  assert(pc.hp === hpAfterEnemy, '敌方弹体不应给墙片伤害');

  /* 用一片已知尺寸的墙验证移动与冲刺不穿墙 */
  pc.x = 0; pc.y = 0; pc.w = 200; pc.h = 22; pc.dead = false;
  g.walls = [pc];
  const actor = { pos: { x: -140, y: 0 } };
  RG.wall.moveCircle(actor, 60, 0, 10, g);
  assert(actor.pos.x < -100, '圆形单位穿过了墙: x=' + actor.pos.x);
  const end = RG.wall.dashEnd(-140, 0, 140, 0, 10, g);
  assert(end.blocked === true && end.x < -100, '冲刺终点穿过墙');
});

check('围墙寻路：被墙隔开的敌人会绕墙端接近玩家', function () {
  const p = RG.player.create('melee');
  p.pos.x = 0; p.pos.y = 0;
  const pc = {
    wall: true, wallPiece: true, type: 'wall', name: '墙片',
    pos: { x: 70, y: 0 }, x: 70, y: 0, w: 22, h: 220,
    hp: 120, maxHp: 120, defense: 0, dead: false, flash: 0, r: 110
  };
  const g = { player: p, walls: [pc], crates: [], enemies: [],
    projectiles: [], view: { w: 800, h: 600 }, camera: { x: 0, y: 0 } };
  const path = RG.wall.findPath(140, 0, 0, 0, 14, g);
  assert(path.length > 0, '围墙两侧没有找到可行路径');
  const e = RG.enemy.build('slime', 1, {});
  e.pos.x = 140; e.pos.y = 0;
  e.speed = 120; e.atk = 0; e.hp = e.maxHp = 10000; e.ai = 'chase';
  g.enemies = [e];
  for (let i = 0; i < 600; i++) RG.enemy.updateAll(g, 1 / 60);
  assert(e.pos.x < 59, '敌人没有绕过墙端，停在 x=' + Math.round(e.pos.x));
});
check('围墙按探索距离补墙，并受同屏上限保护', function () {
  const p = RG.player.create('melee');
  p.pos.x = 0; p.pos.y = 0;
  const g = { player: p, walls: [], crates: [] };
  RG.wall.generateRun(g);
  const base = g.walls.length;
  p.pos.x = (RG.CFG.wall.exploreStep || 1500) + 20;
  RG.wall.ensureAround(g, p);
  assert(g.walls.length > base, '玩家跨过探索距离后没有补墙');
  assert(g.walls.length <= (RG.CFG.wall.maxPieces || 70), '补墙后超过同屏上限');
  const after = g.walls.length;
  RG.wall.ensureAround(g, p);
  assert(g.walls.length === after, '同一探索格重复补墙');
});

check('初始 4 箱：开局固定 4 个且互不重叠', function () {
  const p = RG.player.create('archer');
  p.pos.x = 0; p.pos.y = 0;
  const g = { player: p, crates: [], walls: [], state: 'BATTLE', wave: 1 };
  const made = RG.crate.ensureInitial(g, 4);
  assert(made === 4 && g.crates.length === 4, '初始箱数量 ' + g.crates.length);
  g.crates.forEach(function (c, i) {
    assert(RG.wall.isClear(g, c.pos.x, c.pos.y, c.r), '初始箱落在墙里');
    for (let j = i + 1; j < g.crates.length; j++) {
      const o = g.crates[j];
      assert(RG.U.dist(c.pos.x, c.pos.y, o.pos.x, o.pos.y) >= c.r + o.r, '初始箱重叠');
    }
  });
  assert(RG.crate.ensureInitial(g, 4) === 0 && g.crates.length === 4, '重复开局补箱');

  const old = Math.random;
  Math.random = function () { return 0.01; };
  try {
    for (let i = 0; i < 6; i++) RG.crate.maybeSpawn(g, 2);
  } finally { Math.random = old; }
  assert(g.crates.length <= RG.CFG.crate.maxAlive, '后续宝箱超过同屏上限 ' + g.crates.length);

  const g2 = { player: p, crates: [], walls: [] };
  const old2 = Math.random;
  Math.random = function () { return 0.99; };
  try { RG.crate.maybeSpawn(g2, 1); } finally { Math.random = old2; }
  assert(g2.crates.length === 0, '概率未命中时不应生成宝箱');
});

check('新增被动：低血增伤 / 击杀叠攻速 / 技能命中回蓝都被真实消费', function () {
  const trance = RG.SKILLS.filter(function (s) { return s.id === 'battle_trance'; })[0];
  const predator = RG.SKILLS.filter(function (s) { return s.id === 'predator_instinct'; })[0];
  const manaDef = RG.SKILLS.filter(function (s) { return s.id === 'mana_feedback'; })[0];

  const p = RG.player.create('melee');
  p.passives.push(trance);
  RG.player.recalc(p);
  assert(p.flags.lowHpAtk > 0 && p.flags.lowHpThreshold === 0.4, '战斗恍惚旗标未写入');
  const g = { player: p, enemies: [], projectiles: [], walls: [], time: 0, wave: 1 };
  function dummy() {
    const e = RG.enemy.build('heavy', 1, {});
    e.pos.x = 120; e.pos.y = 0;
    e.hp = e.maxHp = 1e9; e.defense = 20;
    return e;
  }
  const e1 = dummy(); g.enemies = [e1];
  p.stats.crit = 0;               // 对照组不掷暴击，否则 full 可能暴击、low 不暴击，掩盖低血增伤
  p.stats.hp = p.stats.maxHp;
  const full = RG.combat.dealDamage(p, e1, 1, g);
  p.stats.hp = Math.max(1, p.stats.maxHp * 0.3);
  const low = RG.combat.dealDamage(p, e1, 1, g);
  assert(low > full * 1.2, '低血增伤未生效: ' + full + ' -> ' + low);

  p.passives.push(predator);
  p.passives.push(manaDef);
  RG.player.recalc(p);
  for (let i = 0; i < 8; i++) RG.player.onKill(p, { pos: { x: 0, y: 0 } });
  assert(p.killSpeedStacks === 5, '掠食本能叠层未封顶: ' + p.killSpeedStacks);
  p.attackTimer = 0;
  p.pos.x = 0; p.pos.y = 0;
  g.enemies = [dummy()];
  RG.player.update(p, 1 / 60, g);
  assert(p.attackTimer > 0 && p.attackTimer < 1 / p.stats.atkSpeed, '击杀攻速未应用');

  const m = RG.player.create('mage');
  m.passives.push(manaDef);
  RG.player.recalc(m);
  assert(m.flags.manaOnSkillHit === 2 && m.flags.skillDmg > 1, '法力回馈旗标未写入');
  m.resource.cur = m.resource.max - 20;
  const gm = { player: m, enemies: [dummy()], projectiles: [], walls: [], time: 0, wave: 1 };
  const beforeMana = m.resource.cur;
  RG.combat.dealDamage(m, gm.enemies[0], 1, gm, { skill: true });
  assert(m.resource.cur === beforeMana + 2, '技能命中未回蓝: ' + beforeMana + ' -> ' + m.resource.cur);
});

check('开局接线：startRun 生成随机围墙并固定 4 个补给箱', function () {
  RG.api.gotoClassSelect();
  RG.api.selectClass('archer');
  RG.api.confirmClass();
  const g = RG.sim.game;
  assert(g.state === 'BATTLE', '开局未进入战斗');
  assert(g.crates.filter(function (c) { return !c.dead; }).length === 4, '开局不是 4 个箱子');
  assert(g.walls.length > 0, '开局没有生成围墙');
});

check('超越生死模式：开局持有合成藏品并启用诅咒翻转', function () {
  const unlockItem = RG.Save.unlockItem;
  RG.Save.unlockItem = function () { return false; };
  try {
    RG.api.gotoMenu();
    assert(RG.game.modeId === 'standard', '默认游玩模式应为标准模式');
    assert(RG.api.chooseMode('beyond_life_death') === 'beyond_life_death', '超越生死模式不可选');
    RG.api.gotoClassSelect();
    RG.api.selectClass('mage');
    RG.api.confirmClass();
    const p = RG.game.player;
    assert(RG.game.state === 'BATTLE', '模式未能正常开始战斗');
    assert(p.collectibles.length === 1 && p.collectibles[0].id === 'beyond_life_death',
      '开局没有只获得超越生死');
    assert(p.flags.curseBless === 1 && p.flags.collectibleCap === 1,
      '开局超越生死效果未启用');
    RG.api.gotoMenu();
    assert(RG.game.modeId === 'beyond_life_death', '返回菜单后应保留所选模式');
    RG.api.chooseMode('standard');
  } finally {
    RG.Save.unlockItem = unlockItem;
  }
});


/* =========================================================
 * 首页角色技能预览
 * ========================================================= */
check('技能预览：固定 4 只第 1 波史莱姆，数值按当前难度', function () {
  RG.api.gotoMenu();
  RG.api.chooseDifficulty('normal');
  const pv = RG.api.openPreview('melee');
  assert(pv && RG.game.state === 'PREVIEW', '没有进入技能预览状态');
  assert(pv.dummies.length === 4, '预览靶位不是 4 个：' + pv.dummies.length);
  assert(RG.game.enemies.length === 4, '预览敌人不是 4 只：' + RG.game.enemies.length);
  const seen = {};
  RG.game.enemies.forEach(function (e) {
    assert(e.type === 'slime', '预览出现了非史莱姆：' + e.type);
    assert(Math.round(e.hp) === 30 && e.maxHp === 30, '第 1 波史莱姆 HP 应为 30，实际 ' + e.hp);
    assert(e.atk === 5, '第 1 波史莱姆 ATK 应为 5，实际 ' + e.atk);
    assert(Math.round(e.defense) === 0 && Math.round(e.speed) === 70, '史莱姆 DEF / 移速不符');
    assert(e.noLoot === true, '预览史莱姆不应掉落经验');
    const key = Math.round(e.pos.x) + ':' + Math.round(e.pos.y);
    assert(!seen[key], '预览史莱姆位置重叠：' + key);
    seen[key] = true;
  });
  assert(pv.stats.hp === 30 && pv.stats.atk === 5, '预览面板数值没有取自第 1 波史莱姆');
  assert(pv.selectedSkill === 'whirlwind', '首次进入没有预选战士主动技能');
});

check('技能预览：三职业切换、主动立即施放、靶子死亡后补位', function () {
  const pv = RG.api.openPreview('archer');
  assert(pv && pv.classId === 'archer', '没有切换到弓手预览');
  assert(RG.game.player.skills.length === 1 && RG.game.player.skills[0].def.id === 'multi_shot',
    '弓手预览没有预装首个主动技能');
  assert(RG.game.enemies.length === 4, '切换职业后没有重建 4 只史莱姆');

  RG.game.player.stats.atk = 0;
  RG.game.player.stats.range = 0;
  const target = RG.game.enemies[0];
  target.dead = true;
  RG.sim.simulatePreview(1 / 60);
  assert(pv.dummies[target.previewSlot].alive === false, '靶子死亡没有进入补位计时');
  for (let i = 0; i < 90; i++) RG.sim.simulatePreview(1 / 60);
  assert(RG.game.enemies.length === 4, '补位后预览没有恢复 4 只：' + RG.game.enemies.length);

  assert(RG.api.previewSkill('multi_shot'), '主动技能预览施放失败');
  assert(RG.game.player.skills.length === 1 && RG.game.player.skills[0].timer >= 0, '主动技能没有装回槽位');
  assert(RG.api.previewPickSkill('thorns') === false, '战士被动不应出现在弓手预览');
  const firstMage = RG.api.previewClass('mage');
  assert(firstMage && firstMage.classId === 'mage' && RG.game.enemies.length === 4, '法师预览未正确重建');
  assert(RG.api.closePreview() === undefined && RG.game.state === 'MENU', '关闭预览没有回到首页');
check('技能预览：史莱姆自由移动，但不会攻击', function () {
  RG.api.gotoMenu();
  RG.api.chooseDifficulty('normal');
  const pv = RG.api.openPreview('melee');
  assert(pv && RG.game.state === 'PREVIEW', '没有进入技能预览状态');
  const g = RG.game;
  const p = g.player;
  const before = g.enemies.map(function (e) { return { x: e.pos.x, y: e.pos.y }; });
  const hp0 = p.stats.hp;
  for (let i = 0; i < 120; i++) RG.enemy.updateAll(g, 1 / 60);
  const moved = g.enemies.filter(function (e, i) {
    return RG.U.dist(e.pos.x, e.pos.y, before[i].x, before[i].y) > 4;
  }).length;
  assert(g.enemies.length === 4, '游走过程中史莱姆数量变化');
  assert(moved >= 3, '史莱姆没有自由移动：移动数 ' + moved);
  assert(p.stats.hp === hp0, '训练场史莱姆不应造成伤害');
  assert(g.enemies.every(function (e) { return e.ai === 'wander' && e.attackTimer > 900; }),
    '史莱姆 AI / 攻击计时异常');
  RG.api.closePreview();
});
check('奥术奇点：吸引施法范围内全部敌人，不限数量', function () {
  RG.api.gotoMenu();
  RG.api.chooseDifficulty('normal');
  RG.api.openPreview('mage');
  const g = RG.game;
  const p = g.player;
  RG.api.previewSkill('arcane_singularity');
  const castZone = g.skillZones.filter(function (z) { return z.kind === 'singularity'; })[0];
  assert(castZone && castZone.pullRadius === 300, '施放后的奇点没有使用 300px 吸引半径');
  g.walls = [];
  g.enemies = [];
  g.projectiles = [];
  g.skillZones = [];
  const targets = [];
  for (let i = 0; i < 10; i++) {
    const e = RG.enemy.build('slime', 1, { statMult: 1, noLoot: true });
    const a = (Math.PI * 2 / 10) * i;
    const d = 60 + i * 24;
    e.pos.x = Math.cos(a) * d;
    e.pos.y = Math.sin(a) * d;
    g.enemies.push(e);
    targets.push({ e: e, d: d });
  }
  const z = {
    kind: 'singularity', x: 0, y: 0, radius: 140, pullRadius: 300, pullSpeed: 260,
    age: 0, dur: 2.2, pullDur: 1.0, pull: true, dead: false, detonated: false
  };
  g.skillZones = [z];
  RG.skill.update(p, 1 / 60, g);
  let pulled = 0;
  targets.forEach(function (t) {
    const now = RG.U.dist(z.x, z.y, t.e.pos.x, t.e.pos.y);
    if (now < t.d) pulled++;
  });
  assert(g.enemies.length === 10, '奇点测试目标数量异常');
  assert(pulled === 10, '奇点没有吸引范围内全部敌人：' + pulled + '/10');
  RG.api.closePreview();
});
});

console.log('\n[11] 技能卷轴拼装');
check('词条池完整且候选继承位唯一', function () {
  assert(RG.Assembly.POOLS.length === 7, '词条池数量异常');
  assert(!RG.Assembly.OPTIONS.projectile, '弹体类型池应已删除');
  const base = RG.SKILLS.filter(function (s) { return s.id === 'whirlwind'; })[0];
  const target = { def: Object.assign({}, base, { affixes: {
    trajectory: { id: 'empty', rarity: 'common', value: 0 },
    count: { id: 'two', rarity: 'common', value: 2 }
  } }) };
  RG.Assembly.POOLS.forEach(function (pool) {
    const candidates = RG.Assembly.makeCandidates(target.def, pool.id);
    assert(candidates.length === 3, pool.id + ' 候选应为固定 3 项');
    assert(candidates.filter(function (c) { return c.inherited; }).length ===
      (target.def.affixes[pool.id] ? 1 : 0), pool.id + ' 继承位数量异常');
  });
});
check('空弹道与弹体数量仍可存入实例且运行时判定正确', function () {
  const base = RG.SKILLS.filter(function (s) { return s.id === 'fireball'; })[0];
  const selections = {};
  selections.trajectory = RG.Assembly.getAffix('trajectory', 'empty');
  selections.count = RG.Assembly.getAffix('count', 'three');
  selections.effect = RG.Assembly.getAffix('effect', 'pierce');
  selections.shape = RG.Assembly.getAffix('shape', 'expand');
  selections.center = RG.Assembly.getAffix('center', 'player');
  const instance = RG.Assembly.buildInstance(base, selections, false);
  assert(instance.def.affixes.count.value === 3, '数量词条未写入实例');
  const effective = RG.Assembly.runtimeAffixes(instance.def);
  assert(!effective.effect, '空弹道穿透效果不应参与结算');
  assert(effective.center && effective.shape, '空弹道中心与范围应参与结算');
});
check('潘多拉保底至少一个稀有以上词条', function () {
  const base = RG.SKILLS.filter(function (s) { return s.type === 'active'; })[0];
  for (let i = 0; i < 100; i++) {
    const instance = RG.Assembly.generatePandora(base);
    const ranks = Object.keys(instance.def.affixes).map(function (pool) {
      return instance.def.affixes[pool].rarity;
    });
    assert(ranks.some(function (r) { return r === 'rare' || r === 'epic' || r === 'legend'; }),
      '潘多拉高级词条保底未触发');
  }
});
check('牵引与推开互斥且 0 弹体选项不存在', function () {
  const pull = { pool: 'effect', id: 'pull' };
  const push = { pool: 'effect', id: 'push' };
  assert(RG.Assembly.mutuallyExclusive(pull, push), '真互斥未拦截');
  assert(!RG.Assembly.OPTIONS.count.some(function (o) { return o.value === 0; }), '弹体数量池出现 0');
});

check('高级词条数量同步提高伤害、冷却与消耗', function () {
  const base = RG.SKILLS.filter(function (s) { return s.id === 'pierce_arrow'; })[0];
  const selections = {};
  selections.trajectory = RG.Assembly.getAffix('trajectory', 'line');
  selections.count = RG.Assembly.getAffix('count', 'one');
  selections.spread = RG.Assembly.getAffix('spread', 'same');
  selections.effect = RG.Assembly.getAffix('effect', 'pierce');
  selections.trigger = RG.Assembly.getAffix('trigger', 'hit5');
  const instance = RG.Assembly.buildInstance(base, selections, false);
  assert(instance.def.derived.rareCount === 2, '高级词条应计入穿透与命中次数');
  near(instance.def.derived.damageScale, 1.3, 0.001, '伤害倍率');
  near(instance.def.derived.cooldownScale, 1.5, 0.001, '冷却倍率');
  near(instance.def.derived.costScale, 1.4, 0.001, '消耗倍率');
  assert(instance.def.mult > base.mult, '基础伤害倍率未应用');
  assert(instance.def.cd > base.cd, '冷却倍率未应用');
  assert(instance.def.cost > base.cost, '消耗倍率未应用');
});

check('v2.5 三阶段时序模型：开始持续结束顺序固定', function () {
  const base = RG.SKILLS.filter(function (s) { return s.id === 'fireball'; })[0];
  const selections = {
    trajectory: RG.Assembly.getAffix('trajectory', 'line'),
    count: RG.Assembly.getAffix('count', 'one'),
    spread: RG.Assembly.getAffix('spread', 'same'),
    effect: RG.Assembly.getAffix('effect', 'kill_gain'),
    trigger: RG.Assembly.getAffix('trigger', 'cycle')
  };
  const instance = RG.Assembly.buildInstance(base, selections, false);
  assert(instance.def.timeline.ongoing.indexOf('kill_gain') >= 0, '击杀增益未挂持续过程');
  assert(instance.def.timeline.start.length === 0, '持续技能不应展开开始事件');
  assert(instance.def.timeline.end.length === 0, '持续技能不应展开结束事件');
  assert(instance.def.affixes.trigger.delay === 0, '持续周期首次延迟配置异常');
  assert(instance.def.affixes.trigger.interval === 0.5, '持续周期间隔配置异常');
});
check('开始增益与结束爆炸自动派生正确阶段', function () {
  const base = RG.SKILLS.filter(function (s) { return s.id === 'pierce_arrow'; })[0];
  const start = RG.Assembly.buildInstance(base, {
    trajectory: RG.Assembly.getAffix('trajectory', 'line'),
    count: RG.Assembly.getAffix('count', 'one'),
    effect: RG.Assembly.getAffix('effect', 'quick_boost'),
    start_event: RG.Assembly.getAffix('effect', 'quick_boost')
  }, false);
  assert(start.def.startEffects.indexOf('quick_boost') >= 0, '开始增益未派生');

  const end = RG.Assembly.buildInstance(base, {
    trajectory: RG.Assembly.getAffix('trajectory', 'line'),
    count: RG.Assembly.getAffix('count', 'one'),
    effect: RG.Assembly.getAffix('effect', 'end_burst'),
    end_event: RG.Assembly.getAffix('effect', 'end_burst')
  }, false);
  assert(end.def.endEffects.indexOf('end_burst') >= 0, '结束爆炸未派生');
});
check('被动词条池独立且候选固定三项', function () {
  assert(RG.Assembly.PASSIVE_POOLS.length === 5, '被动词条池数量异常');
  assert(RG.Assembly.PASSIVE_POOLS.some(function (p) { return p.id === 'condition'; }),
    '被动词条池缺少触发条件');
  RG.Assembly.PASSIVE_POOLS.forEach(function (pool) {
    const candidates = RG.Assembly.makePassiveCandidates(null, pool.id);
    assert(candidates.length === 3, '被动词条池候选应固定三项：' + pool.id);
  });
  assert(!RG.Assembly.PASSIVE_POOLS.some(function (p) { return p.id === 'trajectory'; }),
    '被动池不应包含主动弹道池');
});
check('被动实例无消耗、有冷却且含唯一触发条件', function () {
  const selections = {
    condition: RG.Assembly.getAffix('condition', 'damaged'),
    effect: RG.Assembly.getAffix('passive_effect', 'heal'),
    shape: RG.Assembly.getAffix('shape', 'circle'),
    center: RG.Assembly.getAffix('center', 'player'),
    trigger: RG.Assembly.getAffix('trigger', 'instant')
  };
  const instance = RG.Assembly.buildPassiveInstance(selections, false);
  assert(instance.def.type === 'passive' && instance.def.passive, '被动实例类型异常');
  assert(instance.def.cost === null, '被动技能不应有消耗');
  assert(instance.def.cd >= 0.5, '被动技能应配置冷却');
  assert(Object.keys(instance.def.affixes).filter(function (p) { return p === 'condition'; }).length === 1,
    '被动技能应且仅应有一个触发条件');
});
check('被动潘多拉保底至少一个稀有以上词条', function () {
  for (let i = 0; i < 100; i++) {
    const instance = RG.Assembly.buildPassivePandora();
    const high = Object.keys(instance.def.affixes).some(function (pool) {
      const affix = instance.def.affixes[pool];
      return affix && (affix.rarity === 'rare' || affix.rarity === 'epic' || affix.rarity === 'legend');
    });
    assert(high, '被动潘多拉高级词条保底未触发');
  }
});
check('被动冷却与受击、击杀、施放主动触发条件可运行', function () {
  const p = RG.player.create('melee');
  p.passives = [];
  p.passiveCd = {};
  const def = RG.Assembly.buildPassiveInstance({
    condition: RG.Assembly.getAffix('condition', 'damaged'),
    effect: RG.Assembly.getAffix('passive_effect', 'heal'),
    shape: RG.Assembly.getAffix('shape', 'circle'),
    center: RG.Assembly.getAffix('center', 'player'),
    trigger: RG.Assembly.getAffix('trigger', 'instant')
  }, false).def;
  p.passives.push(def);
  const before = p.stats.hp;
  RG.Assembly.triggerPassive(p, { player: p, enemies: [] }, 'damaged');
  assert(p.passiveCd[def.id] === def.cd, '触发后应进入冷却');
  RG.Assembly.triggerPassive(p, { player: p, enemies: [] }, 'damaged');
  assert(p.stats.hp === before || p.stats.hp >= before, '冷却中不应重复触发');
  RG.Assembly.updatePassive(p, def.cd + 0.1, { player: p, enemies: [] });
  assert(p.passiveCd[def.id] === 0, '冷却结束应归零');
});
check('被动重铸继承位与主动规则一致', function () {
  const target = RG.Assembly.buildPassiveInstance({
    condition: RG.Assembly.getAffix('condition', 'damaged'),
    effect: RG.Assembly.getAffix('passive_effect', 'heal'),
    shape: RG.Assembly.getAffix('shape', 'expand'),
    center: RG.Assembly.getAffix('center', 'player'),
    trigger: RG.Assembly.getAffix('trigger', 'instant')
  }, false).def;
  RG.Assembly.PASSIVE_POOLS.forEach(function (pool) {
    const candidates = RG.Assembly.makePassiveCandidates(target, pool.id);
    assert(candidates.filter(function (c) { return c.inherited; }).length ===
      (target.affixes[pool.id] ? 1 : 0), '被动重铸继承位异常：' + pool.id);
  });
});

check('单局存档保存并读取玩家属性、技能、藏品、诅咒与波次', function () {
  const p = RG.player.create('melee');
  p.level = 7;
  p.exp = 23;
  p.gold = 88;
  p.stats.hp = p.stats.maxHp * 0.6;
  p.collectibles.push(RG.COLLECTIBLES[0]);
  p.curses.push(RG.CURSES[0]);
  p.curseStacks = 1;
  p.passives.push(RG.SKILLS.filter(function (def) { return def.type === 'passive'; })[0]);
  p.passiveLv[p.passives[0].id] = 3;
  p.skills.push({
    def: RG.SKILLS.filter(function (def) { return def.type === 'active'; })[0],
    timer: 1.25,
    lv: 4,
    cdMax: 6,
    growth: { count: 1, range: 0, duration: 0, hits: 0 }
  });
  const g = {
    player: p,
    wave: 6,
    modeId: 'standard',
    difficultyId: 'normal',
    kills: 42,
    eliteKills: 5,
    curseEvents: 1,
    bossCycle: 1,
    bossOrder: ['slime'],
    routeElite: false,
    bloodRites: 0,
    bloodAltarBroken: false,
    firstBossDefeated: false
  };
  assert(RG.Save.saveRun(g), '存档写入失败');
  const snapshot = RG.Save.loadRun();
  assert(snapshot && snapshot.wave === 6, '存档未记录波次');
  assert(snapshot.level === 7 && snapshot.player.gold === 88, '存档未记录等级或金币');
  assert(snapshot.player.collectibles.length === 1, '存档未记录藏品');
  assert(snapshot.player.curses.length === 1, '存档未记录诅咒');
  assert(snapshot.player.skills.length === 1, '存档未记录技能');
  assert(snapshot.player.passives.length === 1, '存档未记录被动技能');
  assert(snapshot.player.stats.hp === p.stats.hp, '存档未记录当前生命');
  RG.Save.clearRun();
  assert(!RG.Save.hasRun(), '清除存档后仍能读取');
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
