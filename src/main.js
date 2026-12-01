/* =========================================================
 * main.js — 状态机、主循环、输入、相机、特效与渲染（15.4 / 14.2）
 * ========================================================= */
window.RG = window.RG || {};
(function () {
  const U = RG.U;
  const C = RG.CFG;

  /* =====================================================
   * 特效层
   * ===================================================== */
  RG.fx = (function () {
    const texts = [];
    const parts = [];
    const rings = [];
    const blasts = [];
    const slashes = [];
    const bolts = [];

    function text(x, y, str, color, size, big) {
      texts.push({ x: x, y: y, text: str, color: color || RG.PAL.text, size: size || 18, life: 0.85, max: 0.85, big: !!big, vy: -26 });
    }
    function burst(x, y, color, n, r) {
      for (let i = 0; i < (n || 8); i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = U.randFloat(60, 220);
        parts.push({
          x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
          life: U.randFloat(0.3, 0.7), max: 0.7, color: color, s: U.randFloat(2, 4) + (r ? r * 0.06 : 0)
        });
      }
    }
    function ring(x, y, r, color) {
      rings.push({ x: x, y: y, r: r, color: color || RG.PAL.text, life: 0.4, max: 0.4 });
    }
    /* 范围爆炸标注：固定显示真实伤害半径，不随扩散动画改变大小 */
    function blast(x, y, r, color, label) {
      blasts.push({
        x: x, y: y, r: r, color: color || RG.PAL.rage,
        label: label || ('爆炸半径 ' + Math.round(r)),
        life: 0.65, max: 0.65
      });
    }
    function slash(x, y, dir, half, r, color, splash) {
      slashes.push({ x: x, y: y, dir: dir, half: half, r: r, color: color, life: 0.22, max: 0.22, splash: !!splash });
    }
    /* 折线闪电：连锁闪电用，两端点之间生成几段抖动 */
    function bolt(x1, y1, x2, y2, color, life) {
      const segs = [];
      const n = 4;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        segs.push({
          x: x1 + (x2 - x1) * t + (i === 0 || i === n ? 0 : U.randFloat(-9, 9)),
          y: y1 + (y2 - y1) * t + (i === 0 || i === n ? 0 : U.randFloat(-9, 9))
        });
      }
      bolts.push({ segs: segs, color: color || RG.PAL.mana, life: life || 0.18, max: life || 0.18 });
    }
    function shakeHit(v) {
      if (!RG.game) return;
      RG.game.shake = Math.max(RG.game.shake || 0, v || 3);
    }
    function curseFlash() {
      if (!RG.game) return;
      RG.game.curseFlash = 0.9;
    }
    function update(dt) {
      for (let i = texts.length - 1; i >= 0; i--) {
        const t = texts[i];
        t.life -= dt;
        t.y += t.vy * dt;
        t.vy *= 0.94;
        if (t.life <= 0) texts.splice(i, 1);
      }
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life -= dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= 0.92; p.vy *= 0.92;
        if (p.life <= 0) parts.splice(i, 1);
      }
      for (let i = rings.length - 1; i >= 0; i--) {
        const r = rings[i];
        r.life -= dt;
        if (r.life <= 0) rings.splice(i, 1);
      }
      for (let i = blasts.length - 1; i >= 0; i--) {
        const b = blasts[i];
        b.life -= dt;
        if (b.life <= 0) blasts.splice(i, 1);
      }
      for (let i = slashes.length - 1; i >= 0; i--) {
        const s = slashes[i];
        s.life -= dt;
        if (s.life <= 0) slashes.splice(i, 1);
      }
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        b.life -= dt;
        if (b.life <= 0) bolts.splice(i, 1);
      }
    }
    function reset() { texts.length = 0; parts.length = 0; rings.length = 0; blasts.length = 0; slashes.length = 0; bolts.length = 0; }

    return {
      text: text, burst: burst, ring: ring, blast: blast, slash: slash, bolt: bolt, shakeHit: shakeHit,
      curseFlash: curseFlash, update: update, reset: reset,
      lists: { texts: texts, parts: parts, rings: rings, blasts: blasts, slashes: slashes, bolts: bolts }
    };
  })();

  /* =====================================================
   * 游戏状态
   * ===================================================== */
  const game = {
    state: 'MENU',       // MENU | CLASS_SELECT | BATTLE | LEVEL_UP | REPLACE | SHOP | ROUTE | EVENT | META | DEATH | RESULT | PAUSE
    wave: 1, enemies: [], projectiles: [], orbs: [], crates: [], hazards: [], corpses: [],
    walls: [], skillZones: [], wallGenCenter: null,
    time: 0, elapsed: 0, kills: 0, eliteKills: 0, curseEvents: 0,
    paused: true, dryStreak: 0, hitstop: 0, shake: 0, hurt: 0, curseFlash: 0, levelFlash: 0,
    camera: { x: 0, y: 0 }, view: { w: 1280, h: 720 },
    player: null, offers: null, pendingPicks: 0, pendingReplace: null,
    pendingOffers: 0, pendingLegend: 0, pendingCorrupt: false,
    skillPityPending: 0, currentOfferForceSkill: false,
    bossOrder: [], bossCycle: 1,   // 本局 Boss 洗牌顺序；一轮用完后自动换新顺序
    spawnQueue: [], waveClock: 0, waveTotal: 0, waveSpawned: 0, nextWaveTimer: -1,
    shopOffers: [], timeline: [], recordInfo: null,
    routeOptions: [], routeElite: false, currentEvent: null, lastEventId: null,
    caravanRoot: null, caravanVisited: false, caravanBuyEvent: null,
    eventBattle: null,
    bloodRites: 0, bloodAltarBroken: false,
    difficultyId: 'normal',
    difficulty: (RG.DIFFICULTIES && RG.DIFFICULTIES[0]) || null,
    waveStatMult: 1,
    classRolls: null, classRerolls: 1, classSelected: 'melee'
  };
  RG.game = game;

  /* =====================================================
   * 输入
   * ===================================================== */
  RG.Input = (function () {
    const keys = {};
    const touch = { active: false, x: 0, y: 0, originX: 0, originY: 0 };
    const attached = [];

    function axis() {
      let x = 0, y = 0;
      if (keys['a'] || keys['arrowleft']) x -= 1;
      if (keys['d'] || keys['arrowright']) x += 1;
      if (keys['w'] || keys['arrowup']) y -= 1;
      if (keys['s'] || keys['arrowdown']) y += 1;
      if (x !== 0 || y !== 0) {
        const n = U.norm(x, y);
        return { x: n.x, y: n.y, active: true };
      }
      if (touch.active) {
        const n = U.norm(touch.x, touch.y);
        return { x: n.x, y: n.y, active: true };
      }
      return { x: 0, y: 0, active: false };
    }

    function onKeyDown(ev) {
      const k = ev.key.toLowerCase();
      if (k === 'escape') { ev.preventDefault(); RG.api.togglePause(); return; }
      if (['j', 'k', 'l', ' '].indexOf(k) >= 0) {
        ev.preventDefault();
        if (game.state === 'BATTLE') {
          const slot = k === 'j' || k === ' ' ? 0 : (k === 'k' ? 1 : 2);
          RG.api.castSkill(slot);
        }
        return;
      }
      keys[k] = true;
    }
    function onKeyUp(ev) { keys[ev.key.toLowerCase()] = false; }
    function onBlur() { clearKeys(); }

    function clearKeys() {
      Object.keys(keys).forEach(function (k) { keys[k] = false; });
      touch.active = false;
      touch.x = 0; touch.y = 0;
    }

    /* 主窗口与小窗各挂一份：小窗里的键盘事件不会冒泡回主窗口 */
    function attach(host) {
      if (!host || attached.indexOf(host) >= 0) return;
      attached.push(host);
      host.addEventListener('keydown', onKeyDown);
      host.addEventListener('keyup', onKeyUp);
      host.addEventListener('blur', onBlur);
    }

    function init(canvas) {
      attach(window);

      /* 触屏拖动：任意位置按下并拖动即视为方向输入 */
      canvas.addEventListener('pointerdown', function (ev) {
        if (ev.pointerType === 'mouse') return;
        touch.active = true;
        touch.originX = ev.clientX; touch.originY = ev.clientY;
        touch.x = 0; touch.y = 0;
      });
      canvas.addEventListener('pointermove', function (ev) {
        if (ev.pointerType === 'mouse' || !touch.active) return;
        const dx = ev.clientX - touch.originX;
        const dy = ev.clientY - touch.originY;
        touch.x = dx; touch.y = dy;
      });
      function end() { touch.active = false; touch.x = 0; touch.y = 0; }
      canvas.addEventListener('pointerup', end);
      canvas.addEventListener('pointercancel', end);
      canvas.addEventListener('pointerleave', end);
    }

    return { init: init, axis: axis, keys: keys, attach: attach, clear: clearKeys };
  })();

  /* =====================================================
   * 波次 / 商店 / 升级
   * ===================================================== */
  function startWave(n) {
    game.wave = n;
    const routeHunt = !!game.routeElite;
    const prep = RG.enemy.prepareWave(game, n);
    game.waveStatMult = prep.statMult || (game.difficulty && game.difficulty.statMult) || 1;
    game.spawnQueue = prep.queue;
    game.waveClock = 0;
    game.waveTotal = prep.count;
    game.waveSpawned = 0;
    game.nextWaveTimer = -1;

    const sub = [];
    const bossList = prep.bosses || (prep.boss ? [prep.boss] : []);
    if (bossList.length) {
      const names = bossList.map(function (t) {
        const bdef = RG.BOSSES[t] || RG.BOSSES.heavy;
        return bdef.name;
      }).join(' / ');
      sub.push((bossList.length > 1 ? 'BOSS ×' + bossList.length : 'BOSS') + ' · ' + names);
    }
    if (!routeHunt && n >= C.eliteFromWave) sub.push('精英率 ' + Math.round(RG.enemy.eliteChanceForWave(n) * 100) + '%');
    if (routeHunt) sub.push('精英狩猎 · 数量 / 属性 ×1.5');
    if (!routeHunt && game.pendingCorrupt) sub.push('堕落精英将至');
    RG.ui.banner('第 ' + n + ' 波', sub.join(' · '));
    RG.ui.toast('第 ' + n + ' 波开始 · 敌人 ' + prep.count + ' 只');
    RG.audio.play(bossList.length ? 'boss' : 'wave');

    /* 补给箱：开局固定 4 个，之后每波按概率补充 */
    if (n === 1) RG.crate.ensureInitial(game, (C.crate && C.crate.initial) || 4);
    else RG.crate.maybeSpawn(game, n);
  }

  function updateEventBattle(dt) {
    const ev = game.eventBattle;
    if (!ev || ev.resolved || game.state !== 'BATTLE') return;
    const alive = game.enemies.some(function (e) { return !e.dead; });
    if (alive) return;
    if (game.nextWaveTimer < 0) {
      game.nextWaveTimer = C.inviteGap;
      RG.ui.banner('商队守卫全灭', '收取货物 · 准备进入下一波');
      RG.ui.toast('4 名守卫倒下，商队货物已无主');
    } else {
      game.nextWaveTimer -= dt;
      if (game.nextWaveTimer <= 0) resolveCaravanBattle();
    }
  }

  function updateWave(dt) {
    /* 事件战斗：清场后在原地结算奖励并进入下一波，不打开路线面板 */
    if (game.eventBattle) {
      updateEventBattle(dt);
      return;
    }

    /* 逐个出场 */
    game.waveClock += dt;
    while (game.spawnQueue.length && game.spawnQueue[0].delay <= game.waveClock) {
      const item = game.spawnQueue.shift();
      RG.enemy.spawn(game, item.spec);
      game.waveSpawned++;
    }

    /* 本波清空 → 路线选择（战斗 / 事件 / 商店 / 精英） */
    if (game.spawnQueue.length === 0 && game.state === 'BATTLE') {
      const alive = game.enemies.some(function (e) { return !e.dead; });
      if (!alive) {
        if (game.nextWaveTimer < 0) {
          game.nextWaveTimer = C.inviteGap;
          RG.ui.banner('第 ' + game.wave + ' 波清除', '选择下一站');
        } else {
          game.nextWaveTimer -= dt;
          if (game.nextWaveTimer <= 0) {
            game.nextWaveTimer = -1;
            openRoute();
          }
        }
      }
    }
  }

  function openShop() {
    game.state = 'SHOP';
    stopLoop();
    const stock = U.shuffle(RG.SHOP).slice(0, 3).map(function (s) {
      return Object.assign({}, s, { sold: false });
    });
    game.shopOffers = stock;
    RG.ui.renderShop(game);
    RG.ui.showScreen('shop');
    RG.audio.play('shop');
    render();
  }

  function closeShop() {
    if (game.state !== 'SHOP') return;
    RG.audio.play('confirm');
    enterNextWave();
  }

  /* =====================================================
   * 波间路线：每波清空后二选一，保留“稳推 / 绕路”的风险回报判断
   * ===================================================== */
  function makeRouteOptions() {
    const next = game.wave + 1;
    const battleGold = Math.round(5 + game.wave * 1.5);
    const options = [{
      id: 'battle', type: 'battle', tag: '稳', title: '继续深入',
      desc: '第 ' + next + ' 波正常来袭，没有额外敌人。',
      deal: '+' + battleGold + ' 金币', gold: battleGold, accent: 'safe'
    }];

    let detour;
    if (game.wave % C.shopInterval === 0) {
      detour = {
        id: 'shop', type: 'shop', tag: '补给', title: '绕行补给站',
        desc: '用金币换战力。离开商店后直接进入第 ' + next + ' 波。',
        deal: '3 件随机商品', accent: 'shop'
      };
    } else if (next >= C.eliteFromWave && game.wave % 4 === 0 && !RG.enemy.isBossWave(next)) {
      detour = {
        id: 'elite', type: 'elite', tag: '风险', title: '精英狩猎',
        desc: '第 ' + next + ' 波固定 2 个不同 Boss + 3 个非 Boss 精英，怪物数量与属性 ×1.5；标记精英必掉 1 件藏品。',
        deal: '双 Boss · 数量 / 属性 ×1.5', accent: 'danger'
      };
    } else {
      detour = {
        id: 'event', type: 'event', tag: '未知', title: '绕行未知之地',
        desc: '触发一次随机事件，可能得到宝物，也可能付出生命与金币。',
        deal: '事件三选一', accent: 'mystery'
      };
    }
    options.push(detour);
    return options;
  }

  function openRoute() {
    if (game.state !== 'BATTLE') return;
    game.state = 'ROUTE';
    stopLoop();
    game.routeOptions = makeRouteOptions();
    RG.ui.renderRoute(game);
    RG.ui.showScreen('route');
    RG.audio.play('tap');
    render();
  }

  function chooseRoute(id) {
    if (game.state !== 'ROUTE') return;
    const opt = (game.routeOptions || []).filter(function (o) { return o.id === id; })[0];
    if (!opt) return;
    game.routeOptions = [];
    if (opt.type === 'battle') {
      game.player.gold += opt.gold || 0;
      RG.ui.toast('继续深入 · +' + (opt.gold || 0) + ' 金币');
      RG.audio.play('confirm');
      enterNextWave();
    } else if (opt.type === 'shop') {
      openShop();
    } else if (opt.type === 'elite') {
      game.routeElite = true;
      RG.ui.toast('精英狩猎 · 下一波额外精英，击杀必掉藏品');
      RG.audio.play('elite');
      enterNextWave();
    } else if (opt.type === 'event') {
      openEvent();
    }
  }

  function enterNextWave() {
    if (!game.player || game.player.dead) return;
    game.state = 'BATTLE';
    RG.ui.showScreen(null);
    startWave(game.wave + 1);
    startLoop();
  }

  /* =====================================================
   * 随机事件：三选一，代价先结算，收益后结算
   * ===================================================== */
  function hasActiveSkill(p) {
    return !!(p && p.skills && p.skills.some(function (s) { return s.def && s.def.type === 'active'; }));
  }

  /* 血色祭坛：第一次 15%，每次献祭 +15%，上限 75% */
  function bloodCurseChance() {
    const e = C.events;
    const rites = game.bloodRites || 0;
    return Math.min(e.bloodMax, e.bloodBase + e.bloodStep * rites);
  }

  function pickEvent() {
    const pool = RG.EVENTS.filter(function (ev) {
      if (ev.id === 'blood_altar' && game.bloodAltarBroken) return false;
      return ev.id !== game.lastEventId;
    });
    const ev = U.pick(pool.length ? pool : RG.EVENTS.filter(function (ev) {
      return !(ev.id === 'blood_altar' && game.bloodAltarBroken);
    }));
    game.lastEventId = ev.id;
    return ev;
  }

  function eventOptionUsable(opt) {
    const p = game.player;
    if (!p || !opt) return false;
    if (opt.sold) return false;
    if (opt.requiresSkill && !hasActiveSkill(p)) return false;
    const cost = opt.cost || {};
    const needGold = (cost.gold || 0) + (opt.requiresGold || 0);
    if (needGold && p.gold < needGold) return false;
    if (cost.hpPct && p.stats.hp <= 1) return false;
    if (opt.requiresCollectible && (!p.collectibles || !p.collectibles.length)) return false;
    if (opt.effect && opt.effect.caravanBuy && p.collectibles.length >= RG.COLLECTIBLES.length) return false;
    return true;
  }

  /* ---------- 商队交易：二级货单 / 回收 ---------- */
  function caravanPrice(item) {
    if (item && item.price) return item.price;
    const table = C.events.caravanPrice;
    return (item && table[item.rarity]) || table.common;
  }

  function caravanSalePrice(item) {
    return Math.max(1, Math.round(caravanPrice(item) * C.events.caravanSellRate));
  }

  function collectibleEffectText(item) {
    const out = [];
    Object.keys(item.effects || {}).forEach(function (k) {
      const d = RG.describeEffect(k, item.effects[k]);
      out.push((d.sign ? (d.positive ? '+' : '-') : '') + d.text);
    });
    return out.join(' · ');
  }

  function makeCaravanBuyEvent() {
    const p = game.player;
    const stock = RG.reward.collectibleStock(p);
    const offers = U.shuffle(stock).slice(0, Math.min(C.events.caravanGoods, stock.length));
    if (!offers.length) return null;
    const options = offers.map(function (item) {
      const price = caravanPrice(item);
      return {
        label: item.name,
        desc: RG.RARITY[item.rarity].label + ' · ' + collectibleEffectText(item),
        costText: '-' + price + ' 金',
        cost: { gold: price },
        effect: { buyCollectible: item.id },
        sold: false
      };
    });
    return {
      id: 'caravan_buy', title: '商队货单', icon: '商',
      text: '货单上陈列 ' + offers.length + ' 件未拥有藏品，最低 ' +
        C.events.caravanPrice.common + ' 金起，越稀有越贵；货单上的藏品都能买下。',
      options: options
    };
  }

  function makeCaravanSellEvent() {
    const p = game.player;
    const items = p.collectibles.slice();
    const options = items.map(function (item) {
      const sale = caravanSalePrice(item);
      return {
        label: item.name,
        desc: RG.RARITY[item.rarity].label + ' · ' + collectibleEffectText(item) + ' · 出售可得 ' + sale + ' 金',
        costText: '+' + sale + ' 金',
        effect: { sellCollectible: item.id }
      };
    });
    return {
      id: 'caravan_sell', title: '商队回收', icon: '商',
      text: '已拥有 ' + items.length + ' 件藏品。商队按原购买价的 ' +
        Math.round(C.events.caravanSellRate * 100) + '% 回收，稀有度越高越值钱；可以连续出售。',
      options: options
    };
  }

  function refreshCaravanText() {
    const ev = game.currentEvent;
    if (!ev || !ev.options) return;
    const left = ev.options.filter(function (o) { return !o.sold; }).length;
    const processed = ev.options.length - left;
    if (ev.id === 'caravan_buy') {
      ev.text = left
        ? '货单上还有 ' + left + ' 件可买；最低 ' + C.events.caravanPrice.common + ' 金起，越稀有越贵。'
        : '货单上的藏品都已买下，点「离开商队」继续。';
    } else if (ev.id === 'caravan_sell') {
      ev.text = left
        ? '已售出 ' + processed + ' 件，仍有 ' + left + ' 件可按原价 70% 回收。'
        : '能卖的藏品都处理完了，点「离开商队」继续。';
    }
  }

  function markCaravanSold(itemId, soldText) {
    const ev = game.currentEvent;
    if (!ev || !ev.options) return;
    ev.options.forEach(function (o) {
      if (!o.effect) return;
      if (o.effect.buyCollectible === itemId || o.effect.sellCollectible === itemId) {
        o.sold = true;
        o.soldText = soldText;
        o.costText = soldText;
      }
    });
    refreshCaravanText();
  }

  function openCaravanBuy() {
    let ev = game.caravanBuyEvent;
    if (!ev) {
      ev = makeCaravanBuyEvent();
      if (ev) game.caravanBuyEvent = ev;
    }
    if (!ev) {
      RG.ui.toast('商队没有你未拥有的藏品了');
      RG.audio.play('deny');
      return;
    }
    game.caravanRoot = game.currentEvent;
    game.caravanVisited = true;
    game.currentEvent = ev;
    RG.ui.renderEvent(game);
    RG.ui.showScreen('event');
    RG.audio.play('shop');
  }

  function openCaravanSell() {
    if (!game.player.collectibles.length) {
      RG.ui.toast('身上没有可出售的藏品');
      RG.audio.play('deny');
      return;
    }
    game.caravanRoot = game.currentEvent;
    game.caravanVisited = true;
    game.currentEvent = makeCaravanSellEvent();
    RG.ui.renderEvent(game);
    RG.ui.showScreen('event');
    RG.audio.play('shop');
  }

  function caravanBack() {
    if (!game.caravanRoot) return;
    game.currentEvent = game.caravanRoot;
    game.caravanRoot = null;
    RG.ui.renderEvent(game);
    RG.ui.showScreen('event');
    RG.audio.play('back');
  }

  function resolveCaravanBattle() {
    const ev = game.eventBattle;
    if (!ev || ev.resolved) return;
    ev.resolved = true;
    game.nextWaveTimer = -1;
    const effect = ev.effect || {};
    const parts = ['击败 4 名商队守卫'];
    const goods = effect.collectibles || C.events.caravanGoods;
    let got = 0;
    for (let i = 0; i < goods; i++) {
      const loot = RG.reward.grantCollectible(game, 'event');
      if (loot) {
        got++;
        parts.push('藏品「' + loot.name + '」');
      }
    }
    if (got === 0) parts.push('藏品已全部收集');
    if (effect.curse) {
      const curse = RG.reward.applyCurse(game, effect.curse, 'event');
      if (curse) parts.push('诅咒「' + curse.name + '」');
    }
    game.eventBattle = null;
    finishEvent(parts.join(' · '), ev.title);
  }

  function startCaravanBattle(eventTitle, effect) {
    const p = game.player;
    if (!p) return;
    const reward = {
      collectibles: (effect && effect.collectibles) || C.events.caravanGoods,
      curse: (effect && effect.curse) || 'caravan_doom'
    };
    RG.fx.reset();
    game.enemies = [];
    game.projectiles = [];
    game.orbs = [];
    game.crates = [];
    game.hazards = [];
    game.corpses = [];
    game.spawnQueue = [];
    game.nextWaveTimer = -1;
    game.currentEvent = null;
    game.caravanRoot = null;
    game.caravanVisited = false;
    game.caravanBuyEvent = null;
    game.eventBattle = { title: eventTitle || '搁浅商队', effect: reward, resolved: false };
    game.state = 'BATTLE';
    game.paused = false;
    game.waveClock = 0;

    /* 四名守卫围住营地：1 重装 / 2 弓箭 / 1 法师，全部为带技能的精英 */
    const layout = [
      { type: 'heavy', dx: -190, dy: 30 },
      { type: 'archer', dx: 150, dy: -70 },
      { type: 'archer', dx: 170, dy: 105 },
      { type: 'mage', dx: -110, dy: -85 }
    ];
    const guards = [];
    layout.forEach(function (spot) {
      const e = RG.enemy.spawn(game, { type: spot.type, guard: true });
      e.pos.x = p.pos.x + spot.dx;
      e.pos.y = p.pos.y + spot.dy;
      e.spawnT = 0.55;
      guards.push(e);
    });
    game.waveTotal = guards.length;
    game.waveSpawned = guards.length;
    game.waveClock = 0;
    game.camera.x = p.pos.x;
    game.camera.y = p.pos.y;

    RG.ui.showScreen(null);
    RG.ui.syncHUD(game);
    RG.ui.banner('商队守卫战', '1 重装 · 2 弓箭 · 1 法师 · 全员精英');
    RG.ui.toast('杀光商队：4 名精英守卫已围上来，胜利后才能拿走货物');
    RG.audio.play('boss');
    render();
    startLoop();
  }

  function finishEvent(summary, eventTitle) {
    const p = game.player;
    game.timeline.push({ level: p.level, text: '事件「' + eventTitle + '」· ' + summary });
    if (game.timeline.length > 60) game.timeline.shift();
    RG.ui.toast(eventTitle + '：' + summary);
    game.currentEvent = null;
    game.caravanRoot = null;
    game.caravanVisited = false;
    game.caravanBuyEvent = null;
    game.eventBattle = null;
    game.nextWaveTimer = -1;
    RG.audio.play('confirm');
    enterNextWave();
  }

  function leaveCaravan() {
    const rootCaravan = !!(game.currentEvent && game.currentEvent.id === 'lost_caravan');
    if (!game.caravanVisited && !rootCaravan) return;
    const title = game.caravanRoot ? game.caravanRoot.title
      : (game.currentEvent ? game.currentEvent.title : '搁浅商队');
    finishEvent(rootCaravan && !game.caravanVisited ? '不碰商队货物，转身离开' : '结束交易，离开商队', title);
  }

  function buyCaravanItem(itemId) {
    const p = game.player;
    const item = RG.COLLECTIBLES.filter(function (c) { return c.id === itemId; })[0];
    if (!item || p.collectibles.some(function (c) { return c.id === itemId; })) {
      RG.ui.toast('这件藏品已经不在货单上');
      RG.audio.play('deny');
      return;
    }
    const price = caravanPrice(item);
    if (p.gold < price) {
      RG.ui.toast('金币不足（需 ' + price + '）');
      RG.audio.play('deny');
      return;
    }
    const title = game.caravanRoot ? game.caravanRoot.title : '搁浅商队';
    p.gold -= price;
    const res = RG.reward.apply(game, RG.reward.cardFrom('collectible', item));
    if (!res.ok) {
      p.gold += price;
      RG.ui.toast('购买失败，金币已退回');
      RG.audio.play('deny');
      return;
    }
    markCaravanSold(item.id, '已购入');
    RG.ui.renderEvent(game);
    RG.ui.showScreen('event');
    RG.ui.toast(title + '：花费 ' + price + ' 金，买下藏品「' + item.name + '」');
    RG.audio.play('buy');
  }

  function sellCaravanItem(itemId) {
    const p = game.player;
    const idx = p.collectibles.findIndex(function (c) { return c.id === itemId; });
    if (idx < 0) {
      RG.ui.toast('这件藏品已经不在身上');
      RG.audio.play('deny');
      return;
    }
    const item = p.collectibles[idx];
    const sale = caravanSalePrice(item);
    const title = game.caravanRoot ? game.caravanRoot.title : '搁浅商队';
    p.collectibles.splice(idx, 1);
    RG.player.recalc(p);
    p.gold += sale;
    markCaravanSold(item.id, '已售出');
    RG.ui.renderEvent(game);
    RG.ui.showScreen('event');
    RG.ui.toast(title + '：卖出藏品「' + item.name + '」，+' + sale + ' 金');
    RG.audio.play('buy');
  }

  function openEvent() {
    game.state = 'EVENT';
    stopLoop();
    game.caravanRoot = null;
    game.caravanVisited = false;
    game.caravanBuyEvent = null;
    game.eventBattle = null;
    game.currentEvent = pickEvent();
    RG.ui.renderEvent(game);
    RG.ui.showScreen('event');
    RG.audio.play('cursePick');
    render();
  }

  function chooseEvent(index) {
    if (game.state !== 'EVENT' || !game.currentEvent) return;
    const opt = (game.currentEvent.options || [])[index];
    if (!opt || !eventOptionUsable(opt)) {
      RG.ui.toast(opt ? '条件或资源不足，无法选择' : '无此选项');
      RG.audio.play('deny');
      return;
    }
    const eventTitle = game.currentEvent.title;
    const p = game.player;
    const cost = opt.cost || {};
    const effect = opt.effect || {};
    const parts = [];

    if (effect.caravanFight) { startCaravanBattle(eventTitle, effect); return; }
    if (effect.caravanBuy) { openCaravanBuy(); return; }
    if (effect.caravanSell) { openCaravanSell(); return; }
    if (effect.buyCollectible) { buyCaravanItem(effect.buyCollectible); return; }
    if (effect.sellCollectible) { sellCaravanItem(effect.sellCollectible); return; }

    if (cost.gold) {
      p.gold -= cost.gold;
      parts.push('-' + cost.gold + ' 金');
    }
    if (cost.hpPct) {
      const loss = Math.max(1, Math.round(p.stats.hp * cost.hpPct));
      p.stats.hp = Math.max(1, p.stats.hp - loss);
      game.hurt = Math.max(game.hurt, 0.35);
      game.shake = Math.max(game.shake, 4);
      parts.push('-' + loss + ' 生命');
    }
    if (effect.gold) {
      p.gold += effect.gold;
      parts.push('+' + effect.gold + ' 金');
    }
    if (effect.healPct) {
      const healed = RG.player.heal(p, p.stats.maxHp * effect.healPct);
      parts.push('+' + Math.round(healed) + ' 生命');
    }

    const goods = (effect.collectibles || 0) + (effect.collectible || 0);
    for (let i = 0; i < goods; i++) {
      const loot = RG.reward.grantCollectible(game, 'event');
      if (loot) parts.push('藏品「' + loot.name + '」');
    }

    if (effect.skillLv) {
      const active = p.skills.filter(function (s) {
        return s.def && s.def.type === 'active' && (s.lv || 1) < RG.skill.MAX_LV;
      });
      const target = U.pick(active);
      if (target) {
        const slot = p.skills.indexOf(target);
        const lv = RG.skill.levelUpSkill(p, slot, effect.skillLv);
        parts.push('「' + target.name + '」Lv.' + lv);
      }
    }

    if (effect.altarRite) {
      const chance = bloodCurseChance();
      game.bloodRites = (game.bloodRites || 0) + 1;
      if (U.chance(chance)) {
        const curse = RG.reward.applyCurse(game, null, 'blood_altar');
        if (curse) parts.push('祭坛反噬：诅咒「' + curse.name + '」（祭坛已失效）');
        game.bloodAltarBroken = true;
      } else {
        parts.push('祭坛沉默 · 下次献祭诅咒概率 ' + Math.round(bloodCurseChance() * 100) + '%');
      }
    }

    if (effect.curse) {
      const curse = RG.reward.applyCurse(game, effect.curse, 'event');
      if (curse) parts.push('诅咒「' + curse.name + '」');
    }

    if (effect.curseChance && U.chance(effect.curseChance)) {
      const curse = RG.reward.applyCurse(game, null, 'event');
      if (curse) parts.push('石碑低语：诅咒「' + curse.name + '」');
    }

    const summary = parts.length ? parts.join(' · ') : '什么也没有发生';
    finishEvent(summary, eventTitle);
  }

  function buyShopItem(idx) {
    const p = game.player;
    const item = game.shopOffers[idx];
    if (!item || item.sold || p.gold < item.price) {
      RG.audio.play('deny');
      return;
    }
    p.gold -= item.price;
    item.sold = true;
    RG.audio.play('buy');

    if (item.id === 'potion') {
      const healed = RG.player.heal(p, p.stats.maxHp * 0.4);
      RG.ui.toast('回复 ' + Math.round(healed) + ' 生命');
    } else if (item.id === 'statup') {
      const keys = ['atk', 'maxHp', 'moveSpeed', 'atkSpeed'];
      const key = U.pick(keys);
      p.shopMult = p.shopMult || { atk: 1, maxHp: 1, moveSpeed: 1, atkSpeed: 1 };
      p.shopMult[key] = (p.shopMult[key] || 1) * 1.1;
      RG.player.recalc(p);
      const names = { atk: '攻击力', maxHp: '生命上限', moveSpeed: '移动速度', atkSpeed: '攻击速度' };
      RG.ui.toast(names[key] + ' +10%');
    } else if (item.id === 'reroll') {
      p.rerolls += 1;
      RG.ui.toast('重掷次数 +1');
    } else if (item.id === 'curseoff') {
      const removed = RG.player.cleanseCurse(p);
      if (removed) {
        if (removed.healPct > 0) {
          RG.ui.toast('净化「' + removed.curse.name + '」 · 恢复 ' + Math.round(removed.healPct * 100) + '% 生命上限');
        } else {
          RG.ui.toast('净化「' + removed.curse.name + '」 · 诅咒层数 -1');
        }
      } else {
        RG.ui.toast('当前没有诅咒');
      }
    }
    RG.ui.renderShop(game);
  }

  function checkLevelUp() {
    const p = game.player;
    let guard = 0;
    const before = game.pendingPicks;
    while (p.exp >= U.expNeed(p.level) && guard < 20) {
      guard++;
      p.exp -= U.expNeed(p.level);
      p.level += 1;
      if (p.level % 3 === 0) game.skillPityPending = (game.skillPityPending || 0) + 1;
      p.levelHp += C.levelHpGain;
      RG.player.recalc(p);
      RG.player.heal(p, p.stats.maxHp * C.levelHealPct);
      game.pendingPicks += 1;
      game.levelFlash = 0.3;
      RG.fx.text(p.pos.x, p.pos.y - 40, 'LEVEL ' + p.level, RG.PAL.gold, 20, true);
      RG.fx.ring(p.pos.x, p.pos.y, 60, RG.PAL.gold);
    }
    if (game.pendingPicks > before) RG.audio.play('levelup');
    if (game.pendingPicks > 0 && game.state === 'BATTLE') openLevelUp();
  }

  function openLevelUp() {
    if (game.pendingPicks <= 0) return;
    game.pendingPicks -= 1;
    game.state = 'LEVEL_UP';
    game.currentOfferForceSkill = (game.skillPityPending || 0) > 0;
    if (game.currentOfferForceSkill) game.skillPityPending -= 1;
    stopLoop();
    RG.reward.makeOffers(game);
    RG.ui.renderOffers(game);
    RG.ui.showScreen('levelup');
    render();
  }

  function afterPick() {
    if (game.pendingReplace) {
      game.state = 'REPLACE';
      RG.ui.renderReplace(game);
      RG.ui.showScreen('replace');
      render();
      return;
    }
    if (game.pendingPicks > 0) {
      openLevelUp();
      return;
    }
    game.state = 'BATTLE';
    RG.ui.showScreen(null);
    startLoop();
  }

  function chooseCard(uid) {
    if (game.state !== 'LEVEL_UP') return;
    const card = (game.offers || []).filter(function (c) { return c.uid === uid; })[0];
    if (!card) return;

    const res = RG.reward.apply(game, card);
    if (res.ok) {
      game.currentOfferForceSkill = false;
      recordDecision(card);
      if (card.kind === 'curse') RG.audio.play('cursePick');
      else if (card.rarity === 'legend') RG.audio.play('legendPick');
      else if (card.rarity === 'epic') RG.audio.play('epicPick');
      else if (card.rarity === 'rare') RG.audio.play('rarePick');
      else RG.audio.play('pick');
    } else {
      RG.audio.play('deny');
    }
    if (res.needReplace) {
      afterPick();
      return;
    }
    game.offers = null;
    afterPick();
  }

  function recordDecision(card) {
    const p = game.player;
    const label = card.kind === 'curse' ? '（诅咒）' : '';
    game.timeline.push({ level: p.level, text: label + '选择「' + card.name + '」· ' + (card.meta || '') });
    if (game.timeline.length > 60) game.timeline.shift();
  }

  function rerollOffers() {
    if (game.state !== 'LEVEL_UP') return;
    if (RG.reward.reroll(game)) {
      RG.ui.renderOffers(game);
      RG.audio.play('reroll');
    } else {
      RG.ui.toast('重掷次数已用尽');
      RG.audio.play('deny');
    }
  }

  function skipOffer() {
    if (game.state !== 'LEVEL_UP') return;
    const gain = RG.reward.skip(game);
    game.currentOfferForceSkill = false;
    game.timeline.push({ level: game.player.level, text: '跳过奖励，换取 ' + gain + ' 金' });
    game.offers = null;
    RG.audio.play('skip');
    afterPick();
  }

  function lockCard(uid) {
    if (game.state !== 'LEVEL_UP') return;
    if (RG.reward.toggleLock(game, uid)) {
      RG.ui.renderOffers(game);
      RG.audio.play('lock');
    } else {
      RG.ui.toast('无法锁定：重掷次数不足或该卡不可锁');
      RG.audio.play('deny');
    }
  }

  function replaceWith(slot) {
    if (game.state !== 'REPLACE') return;
    RG.reward.confirmReplace(game, slot);
    RG.audio.play('confirm');
    game.state = 'LEVEL_UP';
    afterPick();
  }

  /* =====================================================
   * 死亡与结算
   * ===================================================== */
  function checkDeath() {
    const p = game.player;
    if (!p || !p.dead) return;
    if (p.flags.revive > p.revivesUsed) {
      p.revivesUsed += 1;
      p.dead = false;
      p.stats.hp = Math.round(p.stats.maxHp * 0.3);
      p.iframe = 1.5;
      RG.fx.ring(p.pos.x, p.pos.y, 90, RG.PAL.legend);
      RG.fx.text(p.pos.x, p.pos.y - 50, '凤凰羽：复活', RG.PAL.legend, 18, true);
      RG.ui.toast('凤凰羽触发：以 30% 生命复活');
      RG.audio.play('revive');
      return;
    }
    finish();
  }

  function finish() {
    game.state = 'DEATH';
    stopLoop();
    const p = game.player;
    const run = {
      classId: p.classId, level: p.level, wave: game.wave,
      kills: game.kills, eliteKills: game.eliteKills || 0,
      collectibles: p.collectibles.map(function (c) { return c.id; }),
      curseStacks: p.curseStacks
    };
    game.recordInfo = RG.Save.record(run);
    game.state = 'RESULT';
    RG.ui.renderResult(game);
    RG.ui.showScreen('result');
    RG.audio.play('death');
    RG.fx.burst(p.pos.x, p.pos.y, p.cls.color, 26, 30);
    render();
  }

  /* =====================================================
   * 单帧模拟
   * ===================================================== */
  function simulate(realDt) {
    let dt = realDt;
    if (game.hitstop > 0) {
      game.hitstop -= realDt;
      dt = realDt * 0.25;
    }
    game.time += dt;
    game.elapsed += realDt;

    const p = game.player;
    RG.player.update(p, dt, game);
    RG.skill.update(p, dt, game);

    if (!p.dead) {
      if (RG.wall) {
        RG.wall.update(game, dt);
        RG.wall.ensureAround(game, p);
      }
      RG.enemy.updateAll(game, dt);
      if (RG.enemy.updateHazards) RG.enemy.updateHazards(game, dt);
      RG.crate.update(game, dt);
      RG.proj.update(game, dt);
      updateOrbs(dt);
      updateWave(dt);
    }
    RG.fx.update(dt);

    /* 清理死亡敌人 */
    if (game.enemies.length && game.enemies.filter(function (e) { return !e.dead; }).length !== game.enemies.length) {
      game.enemies = game.enemies.filter(function (e) { return !e.dead; });
    }

    /* 相机跟随 */
    const cam = game.camera;
    const k = 1 - Math.pow(0.001, dt);
    cam.x += (p.pos.x - cam.x) * k;
    cam.y += (p.pos.y - cam.y) * k;

    if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 18);
    if (game.hurt > 0) game.hurt = Math.max(0, game.hurt - dt);
    if (game.curseFlash > 0) game.curseFlash = Math.max(0, game.curseFlash - dt);
    if (game.levelFlash > 0) game.levelFlash = Math.max(0, game.levelFlash - dt);

    checkLevelUp();
    checkDeath();
  }

  function updateOrbs(dt) {
    const p = game.player;
    for (let i = game.orbs.length - 1; i >= 0; i--) {
      const o = game.orbs[i];
      o.life -= dt;
      const d = U.dist(o.x, o.y, p.pos.x, p.pos.y);
      if (d < C.orbAttract) {
        const n = U.norm(p.pos.x - o.x, p.pos.y - o.y);
        const speed = 120 + (C.orbAttract - d) * 2.2;
        o.x += n.x * speed * dt;
        o.y += n.y * speed * dt;
      } else {
        o.x += o.vx * dt; o.y += o.vy * dt;
        o.vx *= 0.95; o.vy *= 0.95;
      }
      if (d < 22 || o.life <= 0) {
        p.exp += o.value;
        game.ceil += o.value;
        const manaBack = RG.player.onGainExp(p, o.value);
        RG.audio.play('orb');
        RG.fx.text(p.pos.x, p.pos.y - 18, '+' + o.value + ' EXP' + (manaBack > 0 ? ' · +' + Math.round(manaBack) + ' 法力' : ''), RG.PAL.exp, 12);
        game.orbs.splice(i, 1);
      }
    }
  }

  /* =====================================================
   * 渲染
   * ===================================================== */
  let canvas = null;
  let ctx = null;
  let dpr = 1;

  function resize() {
    if (!canvas) return;
    const hostDpr = (RG.pip && RG.pip.dpr) ? RG.pip.dpr() : (window.devicePixelRatio || 1);
    dpr = Math.min(hostDpr || 1, 2);
    const vp = (RG.pip && RG.pip.viewport) ? RG.pip.viewport() : { w: window.innerWidth, h: window.innerHeight };
    const w = canvas.clientWidth || vp.w;
    const h = canvas.clientHeight || vp.h;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    game.view.w = w;
    game.view.h = h;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function worldToScreen(x, y, shakeX, shakeY) {
    return {
      x: x - game.camera.x + game.view.w / 2 + shakeX,
      y: y - game.camera.y + game.view.h / 2 + shakeY
    };
  }

  function render() {
    if (!ctx) return;
    const w = game.view.w, h = game.view.h;
    const shake = game.shake > 0 ? game.shake : 0;
    const sx = (Math.random() - 0.5) * shake * 2;
    const sy = (Math.random() - 0.5) * shake * 2;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    /* 背景 */
    ctx.fillStyle = RG.PAL.bg;
    ctx.fillRect(0, 0, w, h);

    const cam = game.camera;
    const left = cam.x - w / 2 - sx, top = cam.y - h / 2 - sy;

    /* 网格 */
    ctx.strokeStyle = 'rgba(156,163,175,0.07)';
    ctx.lineWidth = 1;
    const grid = 96;
    let gx = Math.floor(left / grid) * grid;
    for (; gx < left + w + grid; gx += grid) {
      const px = gx - left;
      ctx.beginPath(); ctx.moveTo(px, 0); ctx.lineTo(px, h); ctx.stroke();
    }
    let gy = Math.floor(top / grid) * grid;
    for (; gy < top + h + grid; gy += grid) {
      const py = gy - top;
      ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(w, py); ctx.stroke();
    }

    /* 地面装饰：玩家脚下圈 */
    if (game.player) {
      const p0 = worldToScreen(game.player.pos.x, game.player.pos.y, sx, sy);
      ctx.strokeStyle = 'rgba(243,244,246,0.12)';
      ctx.beginPath(); ctx.arc(p0.x, p0.y, 26, 0, Math.PI * 2); ctx.stroke();
    }

    drawWalls(sx, sy, left, top);
    drawSkillZones(sx, sy, left, top);
    drawOrbs(sx, sy, left, top);
    drawHazards(sx, sy, left, top);
    drawRings(sx, sy, left, top);
    drawBossWarnings(sx, sy, left, top);
    drawCrates(sx, sy, left, top);
    drawEnemies(sx, sy, left, top);
    drawBolts(sx, sy, left, top);
    drawPlayer(sx, sy, left, top);
    drawProjectiles(sx, sy, left, top);
    drawSlashes(sx, sy, left, top);
    drawBlasts(sx, sy, left, top);
    drawParticles(sx, sy, left, top);
    drawTexts(sx, sy, left, top);

    /* 全屏效果 */
    if (game.hurt > 0) {
      const a = Math.min(0.5, game.hurt * 1.6);
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.max(w, h) * 0.72);
      g.addColorStop(0, 'rgba(229,72,77,0)');
      g.addColorStop(1, 'rgba(229,72,77,' + a + ')');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    if (game.player && game.player.stats.hp / game.player.stats.maxHp < C.lowHpPulse) {
      const pulse = 0.10 + Math.sin(game.time * 5) * 0.06;
      const g2 = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.7);
      g2.addColorStop(0, 'rgba(229,72,77,0)');
      g2.addColorStop(1, 'rgba(229,72,77,' + pulse + ')');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, w, h);
    }
    if (game.curseFlash > 0) {
      const a2 = game.curseFlash * 0.35;
      const g3 = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.68);
      g3.addColorStop(0, 'rgba(127,29,29,0)');
      g3.addColorStop(1, 'rgba(127,29,29,' + a2 + ')');
      ctx.fillStyle = g3;
      ctx.fillRect(0, 0, w, h);
    }
    if (game.levelFlash > 0) {
      const a3 = Math.min(0.28, game.levelFlash);
      ctx.fillStyle = 'rgba(245,158,11,' + a3 + ')';
      ctx.fillRect(0, 0, w, h);
    }

    drawEdgeMarkers();
  }

  function vis(x, y, left, top, pad) {
    pad = pad || 80;
    return x > left - pad && x < left + game.view.w + pad && y > top - pad && y < top + game.view.h + pad;
  }

  function drawOrbs(sx, sy, left, top) {
    const p = game.player;
    game.orbs.forEach(function (o) {
      if (!vis(o.x, o.y, left, top)) return;
      const s = worldToScreen(o.x, o.y, sx, sy);
      ctx.fillStyle = RG.PAL.exp;
      ctx.beginPath(); ctx.arc(s.x, s.y, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(34,197,94,0.35)';
      ctx.beginPath(); ctx.arc(s.x, s.y, 9, 0, Math.PI * 2); ctx.stroke();
    });
  }

  function drawRings(sx, sy, left, top) {
    RG.fx.lists.rings.forEach(function (r) {
      if (!vis(r.x, r.y, left, top)) return;
      const s = worldToScreen(r.x, r.y, sx, sy);
      const t = 1 - r.life / r.max;
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = Math.max(0, 1 - t) * 0.85;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(s.x, s.y, r.r * (0.35 + t * 0.75), 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 1;
    });
  }

  function drawBlasts(sx, sy, left, top) {
    RG.fx.lists.blasts.forEach(function (b) {
      if (!vis(b.x, b.y, left, top, b.r + 40)) return;
      const s = worldToScreen(b.x, b.y, sx, sy);
      const fade = U.clamp(b.life / b.max, 0, 1);
      ctx.save();
      /* 淡填充：明确告诉玩家这一圈都会吃到溅射 */
      ctx.globalAlpha = 0.035 + fade * 0.055;
      ctx.fillStyle = b.color;
      ctx.beginPath(); ctx.arc(s.x, s.y, b.r, 0, Math.PI * 2); ctx.fill();
      /* 实线外圈 = 真实命中边界 */
      ctx.globalAlpha = 0.35 + fade * 0.55;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(s.x, s.y, b.r, 0, Math.PI * 2); ctx.stroke();
      /* 内虚线示意爆心 */
      ctx.globalAlpha = 0.26 + fade * 0.34;
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(s.x, s.y, Math.max(6, b.r - 5), 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      /* 半径文字：只标数值，避免挡住战斗 */
      ctx.globalAlpha = 0.55 + fade * 0.35;
      ctx.fillStyle = RG.PAL.text;
      ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(b.label, s.x, s.y - b.r - 3);
      ctx.restore();
    });
  }

  function drawBossWarnings(sx, sy, left, top) {
    game.enemies.forEach(function (e) {
      const st = e.bossState;
      if (!st || st.phase !== 'telegraph' || !st.cur) return;
      const def = e.bossDef || RG.BOSSES.heavy;
      const sk = def.skills[st.cur];
      if (!sk) return;
      if (!vis(e.pos.x, e.pos.y, left, top, 620)) return;
      const s = worldToScreen(e.pos.x, e.pos.y, sx, sy);
      const t = U.clamp(1 - st.timer / st.total, 0, 1);
      const color = def.color || RG.PAL.hp;

      function circleAt(wx, wy, radius) {
        const c = worldToScreen(wx, wy, sx, sy);
        ctx.save();
        ctx.globalAlpha = 0.10 + t * 0.22;
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(c.x, c.y, radius, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.55 + t * 0.4;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(c.x, c.y, radius, 0, Math.PI * 2); ctx.stroke();
        ctx.strokeStyle = 'rgba(250,204,21,0.85)';
        ctx.globalAlpha = 1;
        ctx.beginPath(); ctx.arc(c.x, c.y, radius * (0.14 + (1 - t) * 0.86), 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }

      if (sk.warn === 'line') {
        const w = sk.width || 80;
        const len = sk.dash || sk.length || 420;
        ctx.save();
        if (sk.lineLock && st.origin) {
          const o = worldToScreen(st.origin.x, st.origin.y, sx, sy);
          ctx.translate(o.x, o.y);
        } else {
          ctx.translate(s.x, s.y);
        }
        ctx.rotate(st.dir);
        ctx.globalAlpha = 0.12 + t * 0.24;
        ctx.fillStyle = color;
        ctx.fillRect(e.r, -w / 2, len, w);
        ctx.globalAlpha = 0.6 + t * 0.35;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.strokeRect(e.r, -w / 2, len, w);
        /* 冲锋 / 狙击终点箭头 */
        ctx.beginPath();
        ctx.moveTo(e.r + len - 18, -w / 2);
        ctx.lineTo(e.r + len, 0);
        ctx.lineTo(e.r + len - 18, w / 2);
        ctx.stroke();
        ctx.restore();
      } else if (sk.warn === 'circle') {
        circleAt(e.pos.x, e.pos.y, sk.radius || 150);
      } else if (sk.warn === 'targetCircle') {
        const tg = (st.targets && st.targets[0]) || { x: e.pos.x, y: e.pos.y };
        circleAt(tg.x, tg.y, sk.radius || 120);
        /* Boss 到落点的提示线 */
        const c = worldToScreen(tg.x, tg.y, sx, sy);
        ctx.save();
        ctx.globalAlpha = 0.45;
        ctx.strokeStyle = color;
        ctx.setLineDash([6, 8]);
        ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(c.x, c.y); ctx.stroke();
        ctx.restore();
      } else if (sk.warn === 'multi') {
        (st.targets || []).forEach(function (tg) {
          circleAt(tg.x, tg.y, sk.radius || 90);
        });
      } else if (sk.warn === 'ring') {
        const ring = sk.ring || {};
        const outer = ring.endRadius || sk.radius || 300;
        const inner = ring.startRadius || 90;
        const gaps = ring.gapCount || 3;
        const gapA = ring.gapAngle || 0.42;
        const gapBase = st.dir + Math.PI;
        ctx.save();
        ctx.globalAlpha = 0.10 + t * 0.18;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(s.x, s.y, outer, 0, Math.PI * 2);
        ctx.arc(s.x, s.y, inner, 0, Math.PI * 2, true);
        ctx.fill();
        ctx.globalAlpha = 0.65;
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        for (let gi = 0; gi < gaps; gi++) {
          const a0 = gapBase + Math.PI * 2 * gi / gaps + gapA * 0.5;
          const a1 = gapBase + Math.PI * 2 * (gi + 1) / gaps - gapA * 0.5;
          ctx.beginPath(); ctx.arc(s.x, s.y, outer, a0, a1); ctx.stroke();
          ctx.beginPath(); ctx.arc(s.x, s.y, inner, a0, a1); ctx.stroke();
        }
        ctx.restore();
      } else if (sk.warn === 'cone') {
        const len = sk.range || 460;
        const half = (sk.spread || 0.7) / 2;
        ctx.save();
        ctx.globalAlpha = 0.10 + t * 0.20;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.arc(s.x, s.y, len, st.dir - half, st.dir + half);
        ctx.lineTo(s.x, s.y);
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 0.60 + t * 0.35;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(s.x, s.y, len, st.dir - half, st.dir + half);
        ctx.stroke();
        ctx.restore();
      } else {
        circleAt(e.pos.x, e.pos.y, sk.radius || 140);
      }

      ctx.fillStyle = color;
      ctx.font = '600 13px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(sk.label + '预警', s.x, s.y - e.r - 44);
      ctx.textAlign = 'left';
    });
  }

  /* ---------- 地面机关：裂痕 / 酸池 / 环带 / 箭雨 / 牢笼 / 陷阱 / 骨片 ---------- */
  function drawWalls(sx, sy, left, top) {
    const walls = game.walls || [];
    for (let i = 0; i < walls.length; i++) {
      const pc = walls[i];
      if (pc.dead) continue;
      if (!vis(pc.x, pc.y, left, top, Math.max(pc.w, pc.h) + 30)) continue;
      const s = worldToScreen(pc.x, pc.y, sx, sy);
      const x = s.x - pc.w / 2, y = s.y - pc.h / 2;
      const dmg = 1 - Math.max(0, pc.hp) / Math.max(1, pc.maxHp);
      ctx.fillStyle = pc.flash > 0 ? RG.PAL.wallFlash : RG.PAL.wall;
      ctx.fillRect(x, y, pc.w, pc.h);
      ctx.strokeStyle = RG.PAL.wallEdge;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, pc.w - 1, pc.h - 1);
      /* 单片接缝与裂纹：每片独立显示受损程度 */
      if (pc.w > pc.h) {
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(x + pc.w - 2, y, 1, pc.h);
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.18)';
        ctx.fillRect(x, y + pc.h - 2, pc.w, 1);
      }
      if (dmg > 0.15) {
        const seed = parseInt(String(pc.id).replace(/[^0-9]/g, ''), 10) || 7;
        ctx.strokeStyle = 'rgba(35,28,22,0.75)';
        ctx.beginPath();
        const n = dmg > 0.55 ? 3 : 1;
        for (let k = 0; k < n; k++) {
          const ax = x + 4 + ((seed * (k + 3)) % Math.max(6, pc.w - 8));
          const ay = y + 3 + ((seed * (k + 5)) % Math.max(5, pc.h - 6));
          ctx.moveTo(ax, ay);
          ctx.lineTo(ax + 4, ay + 5);
          ctx.lineTo(ax + 2, ay + 10);
        }
        ctx.stroke();
      }
      if (pc.hp < pc.maxHp) {
        const pct = Math.max(0, pc.hp / pc.maxHp);
        ctx.fillStyle = 'rgba(0,0,0,0.5)';
        ctx.fillRect(x, y - 6, pc.w, 3);
        ctx.fillStyle = pct > 0.5 ? RG.PAL.gold : RG.PAL.hp;
        ctx.fillRect(x, y - 6, pc.w * pct, 3);
      }
    }
  }

  function drawSkillZones(sx, sy, left, top) {
    const zones = game.skillZones || [];
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (z.dead || !vis(z.x, z.y, left, top, (z.radius || 80) + 30)) continue;
      const s = worldToScreen(z.x, z.y, sx, sy);
      if (z.kind === 'trap') {
        ctx.strokeStyle = z.arm > 0 ? 'rgba(250,204,21,0.55)' : 'rgba(250,204,21,0.9)';
        ctx.setLineDash([5, 5]);
        ctx.beginPath(); ctx.arc(s.x, s.y, z.radius, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = 'rgba(250,204,21,0.12)';
        ctx.beginPath(); ctx.arc(s.x, s.y, z.radius, 0, Math.PI * 2); ctx.fill();
        for (let k = 0; k < 8; k++) {
          const a = Math.PI * 2 / 8 * k;
          ctx.strokeStyle = RG.PAL.combo;
          ctx.beginPath();
          ctx.moveTo(s.x + Math.cos(a) * (z.radius - 8), s.y + Math.sin(a) * (z.radius - 8));
          ctx.lineTo(s.x + Math.cos(a) * z.radius, s.y + Math.sin(a) * z.radius);
          ctx.stroke();
        }
      } else if (z.kind === 'singularity') {
        const grow = Math.min(1, (z.age || 0) / Math.max(0.01, z.pullDur || 1));
        ctx.fillStyle = 'rgba(88,28,135,' + (0.10 + grow * 0.18) + ')';
        ctx.beginPath(); ctx.arc(s.x, s.y, z.radius * (0.35 + grow * 0.65), 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = RG.PAL.epic;
        ctx.beginPath(); ctx.arc(s.x, s.y, z.radius * (0.35 + grow * 0.65), 0, Math.PI * 2); ctx.stroke();
        for (let k = 0; k < 4; k++) {
          const a = (z.age || 0) * 2.2 + k * Math.PI / 2;
          ctx.beginPath();
          ctx.moveTo(s.x + Math.cos(a) * (z.radius * 0.2), s.y + Math.sin(a) * (z.radius * 0.2));
          ctx.lineTo(s.x + Math.cos(a + 1.2) * (z.radius * 0.6), s.y + Math.sin(a + 1.2) * (z.radius * 0.6));
          ctx.stroke();
        }
      }
    }
  }

  function drawHazards(sx, sy, left, top) {
    (game.hazards || []).forEach(function (h) {
      if (!vis(h.x, h.y, left, top, 420)) return;
      const s = worldToScreen(h.x, h.y, sx, sy);
      const color = h.color || RG.PAL.rage;
      ctx.save();
      if (h.kind === 'zone' || h.kind === 'pool') {
        const pct = U.clamp(1 - h.age / h.life, 0, 1);
        ctx.globalAlpha = 0.10 + pct * 0.12;
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.35 + pct * 0.25;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.stroke();
      } else if (h.kind === 'pulse') {
        const t = U.clamp(1 - Math.max(0, h.delay) / 1.2, 0, 1);
        ctx.globalAlpha = 0.10 + t * 0.18;
        ctx.fillStyle = color;
        if (h.shape === 'ring') {
          ctx.beginPath(); ctx.arc(s.x, s.y, h.outer, 0, Math.PI * 2); ctx.arc(s.x, s.y, h.inner, 0, Math.PI * 2, true); ctx.fill();
          ctx.globalAlpha = 0.6; ctx.strokeStyle = color; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(s.x, s.y, h.outer, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.arc(s.x, s.y, h.inner, 0, Math.PI * 2); ctx.stroke();
        } else {
          ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.fill();
          ctx.globalAlpha = 0.6; ctx.strokeStyle = color; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.stroke();
        }
      } else if (h.kind === 'ringwave') {
        const gaps = h.gapCount || 3;
        const gapA = h.gapAngle || 0.42;
        ctx.globalAlpha = 0.7;
        ctx.strokeStyle = color;
        ctx.lineWidth = 9;
        for (let gi = 0; gi < gaps; gi++) {
          const a0 = h.gapBase + Math.PI * 2 * gi / gaps + gapA * 0.5;
          const a1 = h.gapBase + Math.PI * 2 * (gi + 1) / gaps - gapA * 0.5;
          ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, a0, a1); ctx.stroke();
        }
        ctx.globalAlpha = 0.18;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.stroke();
      } else if (h.kind === 'rain') {
        const t = U.clamp(h.age / (h.growTime || 1.6), 0, 1);
        ctx.globalAlpha = 0.10 + t * 0.14;
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.65;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = RG.PAL.combo;
        for (let i = 0; i < 5; i++) {
          const a = i * 1.3 + h.age * 4;
          const rr = h.radius * U.clamp((i + 1) / 6, 0.15, 1);
          ctx.fillRect(s.x + Math.cos(a) * rr, s.y + Math.sin(a) * rr, 2, 5);
        }
      } else if (h.kind === 'cage') {
        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = h.color || RG.PAL.text;
        ctx.lineWidth = 4;
        for (let i = 0; i < (h.segMax || 8); i++) {
          const a = Math.PI * 2 * i / (h.segMax || 8) + game.time * 0.15;
          if (i >= h.segments) continue;
          const bx = s.x + Math.cos(a) * h.radius;
          const by = s.y + Math.sin(a) * h.radius;
          ctx.beginPath(); ctx.moveTo(bx - Math.cos(a) * 9, by - Math.sin(a) * 9); ctx.lineTo(bx + Math.cos(a) * 9, by + Math.sin(a) * 9); ctx.stroke();
        }
        ctx.globalAlpha = 0.25;
        ctx.setLineDash([6, 7]);
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = h.color || RG.PAL.text;
        ctx.font = '600 11px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('牢笼 ' + h.segments + '/' + (h.segMax || 8), s.x, s.y - h.radius - 8);
      } else if (h.kind === 'caltrop') {
        ctx.globalAlpha = 0.12;
        ctx.fillStyle = color;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.75;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        for (let i = 0; i < 8; i++) {
          const a = i * 0.785 + 0.4;
          const rr = h.radius * (0.25 + (i % 3) * 0.3);
          const bx = s.x + Math.cos(a) * rr;
          const by = s.y + Math.sin(a) * rr;
          ctx.beginPath(); ctx.moveTo(bx - 4, by - 4); ctx.lineTo(bx + 4, by + 4); ctx.moveTo(bx + 4, by - 4); ctx.lineTo(bx - 4, by + 4); ctx.stroke();
        }
      } else if (h.kind === 'trap') {
        const armed = h.delay <= 0;
        ctx.globalAlpha = armed ? 0.85 : 0.35;
        ctx.strokeStyle = armed ? RG.PAL.gold : color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(s.x - 12, s.y + 10);
        ctx.lineTo(s.x - 5, s.y - 10);
        ctx.lineTo(s.x + 5, s.y + 2);
        ctx.lineTo(s.x + 12, s.y - 10);
        ctx.stroke();
        if (!armed) {
          ctx.globalAlpha = 0.5;
          ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.stroke();
        }
      } else if (h.kind === 'mark') {
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = RG.PAL.hp;
        ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 0.8;
        ctx.strokeStyle = RG.PAL.hp;
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath(); ctx.arc(s.x, s.y, h.radius, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = RG.PAL.gold;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y - 12); ctx.lineTo(s.x + 12, s.y); ctx.lineTo(s.x, s.y + 12); ctx.lineTo(s.x - 12, s.y); ctx.closePath(); ctx.fill();
        if (h.nodeHp > 0) {
          ctx.fillStyle = RG.PAL.text;
          ctx.font = '600 10px "JetBrains Mono", monospace';
          ctx.textAlign = 'center';
          ctx.fillText('节点 ' + Math.max(0, Math.round(h.nodeHp)), s.x, s.y - 18);
        }
      } else if (h.kind === 'shard') {
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = RG.PAL.text;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y - 8); ctx.lineTo(s.x + 5, s.y); ctx.lineTo(s.x, s.y + 8); ctx.lineTo(s.x - 5, s.y);
        ctx.closePath(); ctx.fill();
        ctx.strokeStyle = RG.PAL.gold; ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.restore();
    });

    /* 蝠群场域：只属于蝙蝠 Boss，不生成真实敌人 */
    (game.enemies || []).forEach(function (e) {
      if (!e.boss || e.dead) return;
      const swarm = e.bossDef && e.bossDef.swarm;
      if (!swarm) return;
      const s = worldToScreen(e.pos.x, e.pos.y, sx, sy);
      const st = e.bossState || {};
      const count = swarm.count || 6;
      const radius = swarm.radius || 90;
      ctx.save();
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = RG.PAL.epic || '#C4B5FD';
      for (let i = 0; i < count; i++) {
        const a = (st.swarmAngle || 0) + Math.PI * 2 * i / count;
        ctx.beginPath();
        ctx.arc(s.x + Math.cos(a) * radius, s.y + Math.sin(a) * radius, 4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 0.18;
      ctx.strokeStyle = RG.PAL.epic;
      ctx.beginPath(); ctx.arc(s.x, s.y, radius, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    });
  }

  function drawCrates(sx, sy, left, top) {
    (game.crates || []).forEach(function (c) {
      if (!vis(c.pos.x, c.pos.y, left, top)) return;
      const s = worldToScreen(c.pos.x, c.pos.y, sx, sy);
      const r = c.r;
      ctx.save();
      if (c.spawnT > 0) ctx.globalAlpha = 0.35 + (1 - c.spawnT / 0.4) * 0.65;

      /* 影子 */
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.ellipse(s.x, s.y + r * 0.85, r * 0.95, r * 0.32, 0, 0, Math.PI * 2);
      ctx.fill();

      const flash = c.inRange;
      /* 箱体 */
      ctx.fillStyle = flash ? '#C08C56' : '#6B4B2F';
      ctx.strokeStyle = flash ? '#FFFFFF' : '#C79A63';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.rect(s.x - r, s.y - r * 0.82, r * 2, r * 1.64);
      ctx.fill();
      ctx.stroke();

      /* 箱盖 + 木条 + 四角铆钉 */
      ctx.fillStyle = flash ? '#D7AC7C' : '#7C5837';
      ctx.fillRect(s.x - r + 2, s.y - r * 0.82 + 2, r * 2 - 4, r * 0.46);
      ctx.strokeStyle = 'rgba(199,154,99,0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(s.x - r * 0.34, s.y - r * 0.82 + 2);
      ctx.lineTo(s.x - r * 0.34, s.y + r * 0.82 - 2);
      ctx.moveTo(s.x + r * 0.34, s.y - r * 0.82 + 2);
      ctx.lineTo(s.x + r * 0.34, s.y + r * 0.82 - 2);
      ctx.moveTo(s.x - r, s.y + r * 0.26);
      ctx.lineTo(s.x + r, s.y + r * 0.26);
      ctx.stroke();
      ctx.fillStyle = '#D9B27C';
      [[-0.72, -0.62], [0.72, -0.62], [-0.72, 0.62], [0.72, 0.62]].forEach(function (p) {
        ctx.beginPath();
        ctx.arc(s.x + p[0] * r, s.y + p[1] * r, 1.8, 0, Math.PI * 2);
        ctx.fill();
      });
      /* 锁扣 */
      ctx.fillStyle = flash ? '#FFF3E0' : '#E8C99A';
      ctx.fillRect(s.x - 4, s.y + r * 0.06, 8, 8);
      ctx.strokeStyle = 'rgba(15,17,21,0.6)';
      ctx.lineWidth = 1;
      ctx.strokeRect(s.x - 4, s.y + r * 0.06, 8, 8);
      ctx.restore();

      /* 开启进度：站在范围内才填充，离开立即清零 */
      const openPct = U.clamp(c.holdT / Math.max(1, c.openTime), 0, 1);
      const ringR = r + 9;
      ctx.strokeStyle = c.inRange ? 'rgba(245,158,11,0.28)' : 'rgba(156,163,175,0.18)';
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(s.x, s.y, ringR, 0, Math.PI * 2); ctx.stroke();
      if (openPct > 0) {
        ctx.strokeStyle = c.inRange ? RG.PAL.gold : '#B4885A';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(s.x, s.y, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * openPct);
        ctx.stroke();
      }
      ctx.fillStyle = c.inRange ? RG.PAL.gold : 'rgba(243,244,246,0.55)';
      ctx.font = '600 10px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      const remain = Math.max(0, c.openTime - c.holdT);
      ctx.fillText(c.inRange ? remain.toFixed(1) + 's' : '驻留 ' + c.openTime + 's', s.x, s.y - r - 18);
      ctx.textAlign = 'left';
    });
  }

  /* ---------- 屏幕边缘关键目标：Boss / 宝箱 ---------- */
  function edgeMarkerTargets() {
    const M = C.edgeMarkers;
    const out = [];
    (game.enemies || []).forEach(function (e) {
      if (e.boss && !e.dead) {
        out.push({ kind: 'boss', x: e.pos.x, y: e.pos.y, label: '王', color: RG.PAL.hp, r: M.bossRadius });
      }
    });
    (game.crates || []).forEach(function (c) {
      if (!c.dead) {
        out.push({ kind: 'crate', x: c.pos.x, y: c.pos.y, label: '箱', color: RG.PAL.gold, r: M.radius });
      }
    });
    return out;
  }

  function clampMarkerToEdge(sx, sy, w, h, M) {
    const cx = w / 2, cy = h / 2;
    const l = M.insetX, r = w - M.insetX, t = M.insetTop, b = h - M.insetBottom;
    const dx = sx - cx, dy = sy - cy;
    const kx = Math.abs(dx) < 1e-6 ? Infinity : (dx > 0 ? (r - cx) : (l - cx)) / dx;
    const ky = Math.abs(dy) < 1e-6 ? Infinity : (dy > 0 ? (b - cy) : (t - cy)) / dy;
    const k = Math.min(kx, ky);
    if (!isFinite(k)) return { x: cx, y: t };
    return {
      x: U.clamp(cx + dx * k, l, r),
      y: U.clamp(cy + dy * k, t, b)
    };
  }

  /* 同一侧的两个目标可能落在同一点：沿贴边方向错开，避免图标完全重叠 */
  function separateEdgeMarkers(list, w, h, M) {
    const placed = [];
    const gap = M.gap || 6;
    list.forEach(function (m) {
      let x = m.x, y = m.y;
      for (let tries = 0; tries < 8; tries++) {
        let hit = null;
        for (let i = 0; i < placed.length; i++) {
          const p = placed[i];
          if (U.dist(x, y, p.x, p.y) < m.r + p.r + gap) { hit = p; break; }
        }
        if (!hit) break;
        const step = hit.r + m.r + gap + 2;
        if (Math.abs(y - M.insetTop) < 1.5 || Math.abs(y - (h - M.insetBottom)) < 1.5) {
          x += (tries % 2 === 0 ? -1 : 1) * step;
        } else {
          y += (tries % 2 === 0 ? -1 : 1) * step;
        }
        x = U.clamp(x, M.insetX, w - M.insetX);
        y = U.clamp(y, M.insetTop, h - M.insetBottom);
      }
      placed.push({ kind: m.kind, x: x, y: y, r: m.r, label: m.label, color: m.color });
    });
    return placed;
  }

  function collectEdgeMarkers() {
    const M = C.edgeMarkers;
    if (!M || !M.enabled || !game.player || game.player.dead || game.state !== 'BATTLE') return [];
    const w = game.view.w, h = game.view.h;
    if (!w || !h) return [];

    const out = [];
    edgeMarkerTargets().forEach(function (t) {
      const s = worldToScreen(t.x, t.y, 0, 0);
      /* 已在视野内就不额外贴边，避免和本体 / 血条重复 */
      if (s.x > t.r && s.x < w - t.r && s.y > t.r && s.y < h - t.r) return;
      const pt = clampMarkerToEdge(s.x, s.y, w, h, M);
      out.push({ kind: t.kind, x: pt.x, y: pt.y, r: t.r, label: t.label, color: t.color });
    });
    return separateEdgeMarkers(out, w, h, M).slice(0, M.max || 8);
  }

  function drawEdgeMarkers() {
    const marks = collectEdgeMarkers();
    marks.forEach(function (m) {
      const isBoss = m.kind === 'boss';
      const pulse = isBoss ? 0.72 + Math.sin(game.time * 4) * 0.22 : 0.92;
      ctx.save();
      ctx.globalAlpha = pulse;
      if (isBoss) {
        ctx.strokeStyle = 'rgba(251,113,133,0.42)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r + 4 + Math.sin(game.time * 4) * 1.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.shadowColor = m.color;
      ctx.shadowBlur = isBoss ? 10 : 6;
      ctx.fillStyle = 'rgba(15,17,21,0.88)';
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = m.color;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = m.color;
      ctx.font = '700 ' + (isBoss ? 13 : 11) + 'px "Noto Sans SC","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(m.label, m.x, m.y + 0.5);
      ctx.restore();
    });
  }

  function drawEnemies(sx, sy, left, top) {
    game.enemies.forEach(function (e) {
      if (!vis(e.pos.x, e.pos.y, left, top)) return;
      const s = worldToScreen(e.pos.x, e.pos.y, sx, sy);
      const r = e.r;
      const color = e.flash > 0 ? '#FFFFFF' : e.color;

      ctx.save();
      if (e.spawnT > 0) {
        ctx.globalAlpha = 0.35 + (1 - e.spawnT / 0.35) * 0.65;
      }

      /* 精英 / 堕落 / Boss 光环 */
      if (e.elite || e.corrupt || e.boss) {
        let ringColor = e.boss ? RG.PAL.legend : (e.corrupt ? RG.PAL.curseEdge : RG.RARITY.rare.color);
        if (e.guard) ringColor = e.color;
        else if (e.elite) {
          const af = RG.ELITES.filter(function (a) { return a.id === e.elite; })[0];
          if (af) ringColor = af.color;
        }
        ctx.strokeStyle = ringColor;
        ctx.globalAlpha = 0.75;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(s.x, s.y, r + 7 + Math.sin(game.time * 4) * 2, 0, Math.PI * 2); ctx.stroke();
        ctx.globalAlpha = 1;
      }

      drawEnemyShape(ctx, e, s.x, s.y, r, color);
      ctx.restore();

      /* 血条 */
      const hpPct = U.clamp(e.hp / e.maxHp, 0, 1);
      const bw = Math.max(26, r * 2.2);
      ctx.fillStyle = 'rgba(15,17,21,0.85)';
      ctx.fillRect(s.x - bw / 2, s.y - r - 12, bw, 4);
      ctx.fillStyle = e.boss || e.guard ? e.color : (e.elite || e.corrupt ? RG.RARITY.epic.color : RG.PAL.hp);
      ctx.fillRect(s.x - bw / 2, s.y - r - 12, bw * hpPct, 4);
      if (e.boss || e.guard) {
        ctx.fillStyle = e.color;
        ctx.font = '600 11px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText((e.boss ? 'BOSS · ' : '') + e.name, s.x, s.y - r - 18);
        if (e.bossTitle) {
          ctx.fillStyle = 'rgba(243,244,246,0.55)';
          ctx.font = '500 9px "Noto Sans SC", sans-serif';
          ctx.fillText(e.bossTitle, s.x, s.y + r + 16);
        }
      }
      /* 猎手印记：目标脚下画一圈虚线 + 「印」标 */
      if (e.armorLayers > 0) {
        const layers = e.armorLayers;
        const rr = r + 7;
        ctx.strokeStyle = RG.PAL.legend;
        ctx.lineWidth = 2;
        for (let i = 0; i < layers; i++) {
          const a = -Math.PI / 2 + Math.PI * 2 * i / Math.max(3, layers);
          ctx.beginPath();
          ctx.arc(s.x, s.y, rr, a - 0.13, a + 0.13);
          ctx.stroke();
        }
        ctx.fillStyle = RG.PAL.legend;
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText('骨甲 ' + layers, s.x, s.y + r + 16);
      }
      if (e.airborne) {
        ctx.fillStyle = RG.PAL.mana;
        ctx.font = '600 10px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('升空', s.x, s.y - r - 24);
      }
      if (e.phantom || e.cloneOf) {
        ctx.fillStyle = RG.PAL.epic;
        ctx.font = '600 10px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(e.phantom ? '幻象' : '分身', s.x, s.y + r + 15);
      }
      if (e.markTimer > 0) {
        ctx.strokeStyle = 'rgba(250,204,21,0.85)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.arc(s.x, s.y, r + 10, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = RG.PAL.combo;
        ctx.font = '700 11px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('印', s.x, s.y + r + 18);
      }
    });
  }

  function drawBolts(sx, sy, left, top) {
    RG.fx.lists.bolts.forEach(function (b) {
      const p0 = b.segs[0];
      if (!vis(p0.x, p0.y, left, top, 260)) return;
      const alpha = Math.max(0, b.life / b.max);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      b.segs.forEach(function (pt, i) {
        const s = worldToScreen(pt.x, pt.y, sx, sy);
        if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
      });
      ctx.stroke();
      ctx.globalAlpha = alpha * 0.5;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.globalAlpha = 1;
    });
  }

  function drawEnemyShape(c, e, x, y, r, color) {
    c.lineWidth = 2;
    c.strokeStyle = color;
    c.fillStyle = 'rgba(26,29,36,0.92)';

    if (e.shape === 'slime') {
      c.beginPath();
      c.ellipse(x, y + r * 0.15, r, r * 0.86, 0, 0, Math.PI * 2);
      c.fill(); c.stroke();
      c.fillStyle = color;
      c.globalAlpha = 0.22;
      c.beginPath(); c.arc(x - r * 0.3, y - r * 0.25, r * 0.32, 0, Math.PI * 2); c.fill();
      c.globalAlpha = 1;
    } else if (e.shape === 'bat') {
      c.beginPath(); c.arc(x, y, r * 0.72, 0, Math.PI * 2); c.fill(); c.stroke();
      const flap = Math.sin(game.time * 14 + e.phase) * r * 0.5;
      c.beginPath();
      c.moveTo(x, y); c.lineTo(x - r * 1.9, y - flap); c.lineTo(x - r * 0.9, y + r * 0.4); c.closePath();
      c.moveTo(x, y); c.lineTo(x + r * 1.9, y - flap); c.lineTo(x + r * 0.9, y + r * 0.4); c.closePath();
      c.stroke();
    } else if (e.shape === 'hound') {
      c.beginPath(); c.ellipse(x, y, r * 1.15, r * 0.68, 0, 0, Math.PI * 2); c.fill(); c.stroke();
      c.beginPath(); c.arc(x + r * 0.9, y - r * 0.35, r * 0.45, 0, Math.PI * 2); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(x - r * 1.1, y); c.lineTo(x - r * 1.7, y - r * 0.55); c.stroke();
      c.fillStyle = color;
      c.beginPath(); c.arc(x + r * 1.05, y - r * 0.45, 1.8, 0, Math.PI * 2); c.fill();
    } else if (e.shape === 'bone') {
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.stroke();
      c.strokeStyle = color;
      c.globalAlpha = 0.5;
      for (let i = -1; i <= 1; i++) {
        c.beginPath(); c.moveTo(x - r * 0.55, y + i * r * 0.34); c.lineTo(x + r * 0.55, y + i * r * 0.34); c.stroke();
      }
      c.globalAlpha = 1;
    } else if (e.shape === 'archer') {
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.stroke();
      c.beginPath(); c.arc(x + r * 0.2, y, r * 0.95, -Math.PI * 0.45, Math.PI * 0.45); c.stroke();
    } else if (e.shape === 'cast') {
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.stroke();
      c.beginPath(); c.arc(x, y, r * 0.45, 0, Math.PI * 2); c.stroke();
      const t = game.time * 2 + e.phase;
      for (let i = 0; i < 3; i++) {
        const a = t + i * Math.PI * 2 / 3;
        c.beginPath(); c.arc(x + Math.cos(a) * r * 0.75, y + Math.sin(a) * r * 0.75, 2.4, 0, Math.PI * 2); c.fillStyle = color; c.fill();
      }
    } else if (e.shape === 'heavy') {
      c.beginPath(); c.rect(x - r, y - r, r * 2, r * 2); c.fill(); c.stroke();
      c.globalAlpha = 0.35;
      c.beginPath(); c.moveTo(x - r * 0.6, y - r); c.lineTo(x - r * 0.6, y + r); c.stroke();
      c.globalAlpha = 1;
    } else {
      c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill(); c.stroke();
    }

    if (e.slowPct > 0) {
      c.strokeStyle = 'rgba(59,130,246,0.75)';
      c.beginPath(); c.arc(x, y, r + 4, 0, Math.PI * 2); c.stroke();
    }
    if (e.boss) {
      c.strokeStyle = 'rgba(245,158,11,0.5)';
      c.beginPath(); c.arc(x, y, r + 12, 0, Math.PI * 2); c.stroke();
    }
  }

  function drawPlayer(sx, sy, left, top) {
    const p = game.player;
    if (!p) return;
    const s = worldToScreen(p.pos.x, p.pos.y, sx, sy);

    /* 残影 */
    p.trail.forEach(function (t) {
      const ts = worldToScreen(t.x, t.y, sx, sy);
      ctx.globalAlpha = t.life * 1.4;
      ctx.fillStyle = p.cls.color;
      ctx.beginPath(); ctx.arc(ts.x, ts.y, RG.CFG.playerRadius * 0.8, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;

    /* 无敌闪烁 */
    if (p.iframe > 0 && Math.floor(game.time * 12) % 2 === 0) ctx.globalAlpha = 0.45;

    ctx.fillStyle = '#1A1D24';
    ctx.strokeStyle = p.cls.color;
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(s.x, s.y, RG.CFG.playerRadius, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();

    /* 冲撞前摇：脚下蓄力圈 + 前方红色走廊，越接近释放越亮 */
    if (p.windup) {
      const t = 1 - U.clamp(p.windup.timer / p.windup.total, 0, 1);
      const def = p.windup.def;
      const len = def.dash || 260;
      const wd = def.width || 90;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(p.windup.dir);
      ctx.fillStyle = 'rgba(249,115,22,' + (0.08 + t * 0.16) + ')';
      ctx.fillRect(RG.CFG.playerRadius, -wd / 2, len, wd);
      ctx.strokeStyle = 'rgba(249,115,22,' + (0.5 + t * 0.4) + ')';
      ctx.lineWidth = 2;
      ctx.strokeRect(RG.CFG.playerRadius, -wd / 2, len, wd);
      ctx.restore();
      ctx.strokeStyle = RG.PAL.rage;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(s.x, s.y, RG.CFG.playerRadius + 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * t);
      ctx.stroke();
    }

    /* 法力护盾：外圈蓝色护罩 + 剩余时间刻度 */
    if (p.guardTimer > 0) {
      const gAlpha = 0.35 + Math.min(0.4, p.guardTimer * 0.05);
      ctx.strokeStyle = 'rgba(59,130,246,' + gAlpha + ')';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(s.x, s.y, RG.CFG.playerRadius + 6, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(59,130,246,0.9)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(s.x, s.y, RG.CFG.playerRadius + 6, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, p.guardTimer / 6));
      ctx.stroke();
    }

    /* 被酸液 / 牢笼减速：外圈青蓝色，转完即减速结束 */
    if (p.slowTimer > 0) {
      ctx.strokeStyle = 'rgba(125,211,252,0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(s.x, s.y, RG.CFG.playerRadius + 7, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(56,189,248,0.95)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(s.x, s.y, RG.CFG.playerRadius + 10, -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * Math.min(1, p.slowTimer / 3));
      ctx.stroke();
    }

    /* 环绕彗星：橙核 + 拖尾，绕着玩家转 */
    if (p.comet) {
      const cx = p.comet.x !== undefined ? p.comet.x : p.pos.x + Math.cos(p.comet.angle) * 68;
      const cy = p.comet.y !== undefined ? p.comet.y : p.pos.y + Math.sin(p.comet.angle) * 68;
      const cs = worldToScreen(cx, cy, sx, sy);
      for (let i = 3; i >= 1; i--) {
        const a = p.comet.angle - i * 0.22;
        const ts = worldToScreen(p.pos.x + Math.cos(a) * 68, p.pos.y + Math.sin(a) * 68, sx, sy);
        ctx.globalAlpha = 0.5 - i * 0.12;
        ctx.fillStyle = RG.PAL.rage;
        ctx.beginPath(); ctx.arc(ts.x, ts.y, 6 - i * 1.2, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = RG.PAL.rage;
      ctx.beginPath(); ctx.arc(cs.x, cs.y, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = RG.PAL.gold;
      ctx.beginPath(); ctx.arc(cs.x, cs.y, 3.4, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(249,115,22,0.5)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(cs.x, cs.y, 11, 0, Math.PI * 2); ctx.stroke();
    }

    /* 朝向 / 武器指示 */
    const face = (typeof p.facing === 'number') ? p.facing : -Math.PI / 2;
    ctx.strokeStyle = p.cls.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(s.x + Math.cos(face) * (RG.CFG.playerRadius - 2), s.y + Math.sin(face) * (RG.CFG.playerRadius - 2));
    ctx.lineTo(s.x + Math.cos(face) * (RG.CFG.playerRadius + 9), s.y + Math.sin(face) * (RG.CFG.playerRadius + 9));
    ctx.stroke();

    /* 头顶血量 */
    const hpPct = U.clamp(p.stats.hp / p.stats.maxHp, 0, 1);
    const bw = 44;
    ctx.fillStyle = 'rgba(15,17,21,0.85)';
    ctx.fillRect(s.x - bw / 2, s.y - RG.CFG.playerRadius - 14, bw, 4);
    ctx.fillStyle = hpPct < C.lowHpPulse ? RG.PAL.hp : RG.PAL.exp;
    ctx.fillRect(s.x - bw / 2, s.y - RG.CFG.playerRadius - 14, bw * hpPct, 4);

    ctx.globalAlpha = 1;
  }

  function drawProjectiles(sx, sy, left, top) {
    game.projectiles.forEach(function (pr) {
      if (!vis(pr.x, pr.y, left, top, 40)) return;
      const s = worldToScreen(pr.x, pr.y, sx, sy);

      pr.trail.forEach(function (t) {
        const ts = worldToScreen(t.x, t.y, sx, sy);
        ctx.globalAlpha = t.life * 2.2;
        ctx.fillStyle = pr.color || RG.PAL.text;
        ctx.beginPath(); ctx.arc(ts.x, ts.y, 2, 0, Math.PI * 2); ctx.fill();
      });
      ctx.globalAlpha = 1;

      if (pr.kind === 'arrow') {
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(pr.dir);
        ctx.fillStyle = pr.color || RG.PAL.text;
        ctx.fillRect(-(pr.len || 20) / 2, -1.4, pr.len || 20, 2.8);
        ctx.restore();
      } else if (pr.kind === 'fire') {
        ctx.fillStyle = RG.PAL.rage;
        ctx.beginPath(); ctx.arc(s.x, s.y, pr.r, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(250,204,21,0.9)';
        ctx.beginPath(); ctx.arc(s.x, s.y, pr.r * 0.5, 0, Math.PI * 2); ctx.fill();
      } else if (pr.kind === 'wave' || pr.kind === 'boomer') {
        /* 曲线弹：用菱形 / 回旋双刃体现轨迹方向 */
        ctx.save();
        ctx.translate(s.x, s.y);
        ctx.rotate(pr.dir);
        ctx.fillStyle = pr.color || RG.PAL.mana;
        if (pr.kind === 'wave') {
          ctx.beginPath();
          ctx.moveTo(pr.r, 0); ctx.lineTo(0, pr.r * 0.7);
          ctx.lineTo(-pr.r, 0); ctx.lineTo(0, -pr.r * 0.7);
          ctx.closePath(); ctx.fill();
        } else {
          ctx.fillRect(-pr.r, -2, pr.r * 2, 4);
          ctx.fillRect(-2, -pr.r, 4, pr.r * 2);
        }
        ctx.restore();
        ctx.strokeStyle = 'rgba(243,244,246,0.4)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(s.x, s.y, pr.r + 3, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.fillStyle = pr.color || RG.PAL.mana;
        ctx.beginPath(); ctx.arc(s.x, s.y, pr.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(243,244,246,0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(s.x, s.y, pr.r + 2, 0, Math.PI * 2); ctx.stroke();
      }
    });
  }

  function drawSlashes(sx, sy, left, top) {
    RG.fx.lists.slashes.forEach(function (sl) {
      if (!vis(sl.x, sl.y, left, top)) return;
      const s = worldToScreen(sl.x, sl.y, sx, sy);
      const t = 1 - sl.life / sl.max;
      /* 怒气溅射只画外沿细弧，不再铺满整个扇面；主挥砍才画实心扇形 */
      if (sl.splash) {
        ctx.globalAlpha = (1 - t) * 0.62;
        ctx.strokeStyle = sl.color;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([9, 6]);
        ctx.beginPath();
        ctx.arc(s.x, s.y, sl.r, sl.dir - sl.half, sl.dir + sl.half);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = (1 - t) * 0.15;
        ctx.beginPath();
        ctx.arc(s.x, s.y, sl.r * 0.82, sl.dir - sl.half, sl.dir + sl.half);
        ctx.stroke();
        ctx.globalAlpha = 1;
        return;
      }
      ctx.globalAlpha = (1 - t) * 0.55;
      ctx.fillStyle = sl.color;
      ctx.beginPath();
      ctx.arc(s.x, s.y, sl.r, sl.dir - sl.half, sl.dir + sl.half);
      ctx.arc(s.x, s.y, sl.r * 0.25, sl.dir + sl.half, sl.dir - sl.half, true);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 1;
    });
  }

  function drawParticles(sx, sy, left, top) {
    RG.fx.lists.parts.forEach(function (pt) {
      if (!vis(pt.x, pt.y, left, top)) return;
      const s = worldToScreen(pt.x, pt.y, sx, sy);
      ctx.globalAlpha = Math.max(0, pt.life / pt.max);
      ctx.fillStyle = pt.color;
      ctx.fillRect(s.x - pt.s / 2, s.y - pt.s / 2, pt.s, pt.s);
      ctx.globalAlpha = 1;
    });
  }

  function drawTexts(sx, sy, left, top) {
    RG.fx.lists.texts.forEach(function (t) {
      if (!vis(t.x, t.y, left, top)) return;
      const s = worldToScreen(t.x, t.y, sx, sy);
      const alpha = Math.min(1, t.life / (t.max * 0.6));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = t.color;
      ctx.font = (t.big ? '700 ' : '600 ') + Math.round(t.size) + 'px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(t.text, s.x, s.y);
      ctx.globalAlpha = 1;
    });
  }

  /* =====================================================
   * 主循环（暂停时真正 cancelAnimationFrame）
   * 小窗模式下改用小窗的 rAF：主标签页被切到后台也不会停帧
   * ===================================================== */
  let rafId = null;
  let rafHost = null;
  let lastTs = 0;

  function frameHost() {
    return (RG.pip && RG.pip.rafHost) ? RG.pip.rafHost() : window;
  }

  function scheduleFrame() {
    rafHost = frameHost();
    return rafHost.requestAnimationFrame(loop);
  }

  function loop(ts) {
    if (!lastTs) lastTs = ts;
    let realDt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (realDt > 0.05) realDt = 0.05;
    if (realDt < 0) realDt = 0;

    if (game.state === 'BATTLE') simulate(realDt);

    /* 低血心跳：仅在真实战斗帧里按间隔播放，给一个可听的血量预警 */
    if (game.state === 'BATTLE' && game.player && !game.player.dead) {
      const p = game.player;
      const low = p.stats.hp / p.stats.maxHp < C.lowHpPulse;
      game.heartTimer = (game.heartTimer || 0) - realDt;
      if (low && game.heartTimer <= 0) {
        game.heartTimer = RG.CFG.audio.lowHpBeat;
        RG.audio.play('heartbeat');
      } else if (!low) {
        game.heartTimer = 0.4;
      }
    }

    RG.ui.syncHUD(game);
    render();

    /* 只有战斗与菜单保持循环；任何弹窗态在打开时已 stopLoop，这里不再续帧 */
    if (game.state === 'BATTLE' || game.state === 'MENU') {
      rafId = scheduleFrame();
    } else {
      rafId = null;
    }
  }

  function startLoop() {
    if (rafId !== null) return;
    lastTs = 0;
    rafId = scheduleFrame();
  }

  function stopLoop() {
    if (rafId !== null) {
      const host = rafHost || window;
      try { host.cancelAnimationFrame(rafId); } catch (e) { /* 窗口已关闭时忽略 */ }
    }
    rafId = null;
    rafHost = null;
  }

  /* 切换 rAF 宿主（主窗口 <-> 小窗）时保持「原来是否在跑」 */
  function rebindLoop() {
    const running = rafId !== null;
    stopLoop();
    if (running) startLoop();
  }

  /* =====================================================
   * 对外 API
   * ===================================================== */
  function resetRun() {
    const diffs = RG.DIFFICULTIES || [];
    const diff = diffs.filter(function (d) { return d.id === game.difficultyId; })[0] || diffs[0] || null;
    if (diff) {
      game.difficulty = diff;
      game.difficultyId = diff.id;
    }
    game.waveStatMult = 1;
    RG.fx.reset();
    game.enemies = [];
    game.projectiles = [];
    game.orbs = [];
    game.crates = [];
    game.walls = [];
    game.skillZones = [];
    game.wallGenCenter = null;
    game.offers = null;
    game.shopOffers = [];
    game.pendingPicks = 0;
    game.pendingReplace = null;
    game.pendingLegend = 0;
    game.pendingCorrupt = false;
    game.skillPityPending = 0;
    game.currentOfferForceSkill = false;
    game.timeline = [];
    game.routeOptions = [];
    game.routeElite = false;
    game.currentEvent = null;
    game.caravanRoot = null;
    game.caravanVisited = false;
    game.caravanBuyEvent = null;
    game.eventBattle = null;
    game.lastEventId = null;
    game.bloodRites = 0;
    game.bloodAltarBroken = false;
    game.kills = 0;
    game.eliteKills = 0;
    game.curseEvents = 0;
    game.dryStreak = 0;
    game.spawnQueue = [];
    game.nextWaveTimer = -1;
    game.wave = 1;
    game.time = 0;
    game.elapsed = 0;
    game.hitstop = 0;
    game.shake = 0;
    game.hurt = 0;
    game.curseFlash = 0;
    game.levelFlash = 0;
    game.recordInfo = null;
    game.heartTimer = 0;
    game.bossOrder = RG.enemy.makeBossOrder();
    game.bossCycle = 1;
    game.paused = false;
  }

  function chooseDifficulty(id) {
    const diff = (RG.DIFFICULTIES || []).filter(function (d) { return d.id === id; })[0];
    if (!diff) return null;
    game.difficulty = diff;
    game.difficultyId = diff.id;
    RG.ui.renderMenu();
    RG.audio.play('tap');
    return diff;
  }

  function startRun() {
    resetRun();
    const saveData = RG.Save.load();
    const sigil = saveData.sigil ? RG.SIGILS.filter(function (s) { return s.id === saveData.sigil; })[0] : null;
    const roll = game.classRolls[game.classSelected];
    const p = RG.player.create(game.classSelected, roll, sigil || null);
    game.player = p;
    p.pos.x = 0; p.pos.y = 0;
    game.camera.x = 0; game.camera.y = 0;
    /* 每局重新随机围墙，再开始第 1 波 */
    RG.wall.generateRun(game);
    game.state = 'BATTLE';
    RG.ui.showScreen(null);
    startWave(1);
    RG.ui.syncHUD(game);
    RG.audio.play('confirm');
    startLoop();
    RG.ui.toast(p.cls.name + ' · ' + p.stats.maxHp + ' 生命 / ' + p.stats.atk + ' 攻击' +
      (sigil ? ' · 印记「' + sigil.name + '」' : ''));
  }

  function gotoClassSelect(fromResult) {
    stopLoop();
    game.state = 'CLASS_SELECT';
    game.player = null;
    game.classRerolls = 1;
    game.classSelected = 'melee';
    game.classRolls = {
      melee: RG.player.roll('melee'),
      archer: RG.player.roll('archer'),
      mage: RG.player.roll('mage')
    };
    RG.ui.renderClassSelect(game.classRolls, game.classSelected, game.classRerolls);
    RG.ui.showScreen('klass');
    RG.audio.play(fromResult ? 'confirm' : 'tap');
    render();
  }

  function selectClass(id) {
    game.classSelected = id;
    RG.audio.play('tap');
    RG.ui.renderClassSelect(game.classRolls, game.classSelected, game.classRerolls);
  }

  function rerollClass() {
    if (game.classRerolls <= 0) {
      RG.audio.play('deny');
      return;
    }
    game.classRerolls -= 1;
    game.classRolls = {
      melee: RG.player.roll('melee'),
      archer: RG.player.roll('archer'),
      mage: RG.player.roll('mage')
    };
    RG.audio.play('reroll');
    RG.ui.renderClassSelect(game.classRolls, game.classSelected, game.classRerolls);
  }

  function gotoMenu() {
    stopLoop();
    game.state = 'MENU';
    game.player = null;
    game.enemies = [];
    RG.ui.renderMenu();
    RG.ui.showScreen('menu');
    RG.audio.play('back');
    render();
  }

  /* =====================================================
   * 命运殿堂：用结算碎片解锁 / 装备开局印记
   * ===================================================== */
  function gotoMeta() {
    stopLoop();
    game.state = 'META';
    RG.ui.renderMeta();
    RG.ui.showScreen('meta');
    RG.audio.play('tap');
    render();
  }

  function closeMeta() {
    if (game.state !== 'META') return;
    gotoMenu();
  }

  function unlockSigil(id) {
    if (game.state !== 'META') return;
    const def = RG.SIGILS.filter(function (s) { return s.id === id; })[0];
    if (!def) return;
    const res = RG.Save.unlock(id, def.cost);
    if (!res.ok) {
      RG.ui.toast(res.reason === 'shards' ? '命运碎片不足：需要 ' + def.cost : '无法解锁');
      RG.audio.play('deny');
      RG.ui.renderMeta();
      return;
    }
    RG.ui.toast(res.alreadyOwned ? '已装备「' + def.name + '」' : '解锁并装备「' + def.name + '」');
    RG.audio.play(res.alreadyOwned ? 'tap' : 'confirm');
    RG.ui.renderMeta();
  }

  function togglePause() {
    if (game.state === 'BATTLE') {
      game.state = 'PAUSE';
      stopLoop();
      if (RG.ui.renderPause) RG.ui.renderPause(game);   /* 无头测试里 UI 可能被换成桩 */
      RG.ui.showScreen('pause');
      RG.audio.play('pause');
      render();
    } else if (game.state === 'PAUSE') {
      resume();
    }
  }

  function resume() {
    if (game.state !== 'PAUSE') return;
    game.state = 'BATTLE';
    RG.ui.showScreen(null);
    RG.audio.play('resume');
    startLoop();
  }

  function castSkill(slot) {
    if (game.state !== 'BATTLE' || !game.player) return;
    RG.skill.cast(game.player, slot, game);
  }

  RG.api = {
    gotoClassSelect: gotoClassSelect, gotoMenu: gotoMenu, gotoMeta: gotoMeta, closeMeta: closeMeta,
    unlockSigil: unlockSigil,
    selectClass: selectClass, rerollClass: rerollClass,
    confirmClass: startRun, startRun: startRun, chooseDifficulty: chooseDifficulty,
    chooseCard: chooseCard, rerollOffers: rerollOffers, skipOffer: skipOffer,
    lockCard: lockCard, replaceWith: replaceWith,
    buyShopItem: buyShopItem, closeShop: closeShop,
    chooseRoute: chooseRoute, chooseEvent: chooseEvent, eventOptionUsable: eventOptionUsable,
    caravanBack: caravanBack, leaveCaravan: leaveCaravan,
    bloodCurseChance: bloodCurseChance, hasActiveSkill: hasActiveSkill,
    togglePause: togglePause, resume: resume, castSkill: castSkill
  };

  /* 供测试使用的最小接口 */
  RG.sim = {
    game: game, simulate: simulate, startRun: startRun, startWave: startWave,
    openLevelUp: openLevelUp, checkLevelUp: checkLevelUp, finish: finish, render: render,
    resize: resize, rebindLoop: rebindLoop,
    openRoute: openRoute, makeRouteOptions: makeRouteOptions, openEvent: openEvent,
    edgeMarkers: collectEdgeMarkers
  };

  /* =====================================================
   * 启动
   * ===================================================== */
  function boot() {
    canvas = document.getElementById('stage');
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    resize();
    window.addEventListener('resize', resize);
    RG.ui.init();
    RG.Input.init(canvas);
    if (RG.pip && RG.pip.init) RG.pip.init();
    RG.ui.showScreen('menu');
    RG.ui.renderMenu();

    document.addEventListener('visibilitychange', function () {
      /* 小窗还开着时，主标签页被切走不算“离开”：游戏继续在小窗跑 */
      if (document.hidden && game.state === 'BATTLE' && !(RG.pip && RG.pip.isActive())) togglePause();
    });

    /* 菜单态也跑渲染，让背景有呼吸感 */
    startLoop();
  }

  if (!RG.headless) {
    if (document.readyState === 'loading') {
      window.addEventListener('DOMContentLoaded', boot);
    } else {
      boot();
    }
  }
})();
