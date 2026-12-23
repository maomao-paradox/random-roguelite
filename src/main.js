/* =========================================================
 * main.js — 状态机、主循环、输入、相机与实体渲染（15.4 / 14.2）
 * ========================================================= */
window.RG = window.RG || {};
(function () {
  const U = RG.U;
  const C = RG.CFG;

  /* =====================================================
   * 游戏状态
   * ===================================================== */
  const game = {
    state: 'MENU',       // MENU | CLASS_SELECT | BATTLE | LEVEL_UP | REPLACE | SHOP | ROUTE | EVENT | META | DEATH | RESULT | PAUSE | PREVIEW
    wave: 1, enemies: [], projectiles: [], orbs: [], crates: [], hazards: [], corpses: [],
    walls: [], skillZones: [], elementZones: [], wallGenCenter: null,
    time: 0, elapsed: 0, kills: 0, eliteKills: 0, curseEvents: 0,
    paused: true, dryStreak: 0, hitstop: 0, shake: 0, hurt: 0, curseFlash: 0, levelFlash: 0,
    camera: { x: 0, y: 0 }, view: { w: 1280, h: 720 },
    modeId: 'standard',
    player: null, preview: null, offers: null, pendingPicks: 0, pendingReplace: null,
    pendingOffers: 0, pendingLegend: 0, pendingCorrupt: false,
    skillPityPending: 0, currentOfferForceSkill: false,
    pendingScrolls: 0, pendingPassiveScrolls: 0, pendingPandoras: 0, pendingPassivePandoras: 0, pendingAssembly: null,
    bossOrder: [], bossCycle: 1,   // 本局 Boss 洗牌顺序；一轮用完后自动换新顺序
    spawnQueue: [], waveClock: 0, waveTotal: 0, waveSpawned: 0, nextWaveTimer: -1,
    shopOffers: [], timeline: [], recordInfo: null,
    routeOptions: [], routeElite: false, currentEvent: null, lastEventId: null,
    firstBossDefeated: false, affinityEventPending: false,
    huntRouteCheckWave: -1, huntRouteAvailable: false, huntRouteChance: C.huntRouteChance,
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
    if (RG.Assembly && RG.Assembly.triggerPassive) {
      RG.Assembly.triggerPassive(game.player, game, 'combat_start');
    }

    /* 补给箱：开局固定 4 个，之后每波按概率补充 */
    if (n === 1) RG.crate.ensureInitial(game, (C.crate && C.crate.initial) || 4);
    else RG.crate.maybeSpawn(game, n);
    if (RG.Save && RG.Save.saveRun) RG.Save.saveRun(game);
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

    /* 本波清空 → 每 eventEvery 波弹路线（战斗 / 事件 / 精英），其余波自动推进 */
    if (game.spawnQueue.length === 0 && game.state === 'BATTLE') {
      const alive = game.enemies.some(function (e) { return !e.dead; });
      if (!alive) {
        if (game.nextWaveTimer < 0) {
          game.nextWaveTimer = C.inviteGap;
          RG.ui.banner('第 ' + game.wave + ' 波清除', routeDue() ? '选择下一站' : '继续深入');
        } else {
          game.nextWaveTimer -= dt;
          if (game.nextWaveTimer <= 0) {
            game.nextWaveTimer = -1;
            if (routeDue()) openRoute();
            else autoAdvanceWave();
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
   * 普通事件按 eventEvery 开放；精英狩猎使用独立周期
   * ===================================================== */

  /* 每个狩猎检查点只抽一次，避免横幅和路线面板重复改变累积概率。 */
  function eliteRouteWave() {
    const next = game.wave + 1;
    if (game.wave % C.huntRouteEvery !== 0) return false;
    if (game.huntRouteCheckWave !== game.wave) {
      game.huntRouteCheckWave = game.wave;
      const chance = U.clamp(game.huntRouteChance, C.huntRouteChance, 1);
      game.huntRouteAvailable = U.chance(chance) && !RG.enemy.isBossWave(next);
      game.huntRouteChance = game.huntRouteAvailable
        ? C.huntRouteChance
        : Math.min(1, chance + C.huntRouteChanceStep);
    }
    return game.huntRouteAvailable && !RG.enemy.isBossWave(next);
  }

  /* 本波清空后是否弹出路线面板：普通事件波或命中的精英狩猎检查点。 */
  function routeDue() {
    return game.wave % C.eventEvery === 0 || eliteRouteWave();
  }

  function makeRouteOptions() {
    const next = game.wave + 1;
    const battleGold = Math.round(5 + game.wave * 1.5);
    const en = !!(RG.i18n && RG.i18n.lang === 'en');
    const eventAvailable = game.wave % C.eventEvery === 0;
    const huntAvailable = eliteRouteWave();
    const options = [{
      id: 'battle', type: 'battle', tag: en ? 'Safe' : '稳', title: en ? 'Keep Going' : '继续深入',
      desc: en ? 'Wave ' + next + ' arrives normally with no extra enemies.'
        : '第 ' + next + ' 波正常来袭，没有额外敌人。',
      deal: '+' + battleGold + (en ? ' Gold' : ' 金币'), gold: battleGold, accent: 'safe'
    }];

    /* 未命中任一路线机会时只保留稳推卡，避免内容与节奏脱节。 */
    if (!eventAvailable && !huntAvailable) return options;

    if (eventAvailable) {
      options.push({
        id: 'event', type: 'event', tag: en ? 'Unknown' : '未知', title: en ? 'Detour into the Unknown' : '绕行未知之地',
        desc: en ? 'Triggers a random event; it may grant treasure, or cost Health and Gold.'
          : '触发一次随机事件，可能得到宝物，也可能付出生命与金币。',
        deal: en ? 'Choose 1 of 3 event options' : '事件三选一', accent: 'mystery'
      });
    }
    if (huntAvailable) {
      options.push({
        id: 'elite', type: 'elite', tag: en ? 'Risk' : '风险', title: en ? 'Elite Hunt' : '精英狩猎',
        desc: en ? 'Wave ' + next + ' has 2 different Bosses + 3 non-Boss elites, with enemy count and stats ×1.5; marked elites drop 1 collectible.'
          : '第 ' + next + ' 波固定 2 个不同 Boss + 3 个非 Boss 精英，怪物数量与属性 ×1.5；标记精英必掉 1 件藏品。',
        deal: en ? 'Dual Boss · Count / Stats ×1.5' : '双 Boss · 数量 / 属性 ×1.5', accent: 'danger'
      });
    }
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

  /* 非路线波：不弹面板，自动发放稳推金币并推进，避免每波打断心流。
     enterNextWave 内的 startLoop 有 rafId 防重，循环已在跑时不会重复注册。 */
  function autoAdvanceWave() {
    if (!game.player || game.player.dead) return;
    const gold = Math.round(5 + game.wave * 1.5);
    game.player.gold += gold;
    RG.ui.toast('继续深入 · +' + gold + ' 金币');
    enterNextWave();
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

  function elementName(id) {
    const english = {
      fire: 'Fire', frost: 'Frost', lightning: 'Lightning',
      poison: 'Poison', wind: 'Wind', curse: 'Curse'
    };
    if (RG.i18n && RG.i18n.lang === 'en') return english[id] || id;
    return RG.ELEMENTS[id].name;
  }

  function pickEvent() {
    const forceAffinityEvent = !!game.affinityEventPending;
    const pool = RG.EVENTS.filter(function (ev) {
      if (ev.id === 'blood_altar' && game.bloodAltarBroken) return false;
      return ev.id !== game.lastEventId;
    });
    let source;
    if (forceAffinityEvent) {
      source = RG.EVENTS.filter(function (ev) { return ev.id === 'element_attunement'; })[0];
      if (!source) throw new Error('Missing element affinity event');
    } else {
      source = U.pick(pool.length ? pool : RG.EVENTS.filter(function (ev) {
        return !(ev.id === 'blood_altar' && game.bloodAltarBroken);
      }));
    }
    const ev = Object.assign({}, source, {
      options: (source.options || []).map(function (option) {
        return Object.assign({}, option);
      })
    });
    if (ev.id === 'element_attunement') {
      const options = U.shuffle(ev.options.slice()).slice(0, 3);
      options.forEach(function (option) {
        const element = RG.ELEMENTS[option.element];
        const en = !!(RG.i18n && RG.i18n.lang === 'en');
        option.label = en ? elementName(option.element) + ' Affinity' : element.name + '派系';
        option.desc = en
          ? 'Adds ' + elementName(option.element).toLowerCase() + ' effects to your attacks and skills.'
          : '使普通攻击与技能命中附带' + element.name + '派系效果。';
      });
      if (ev.skippable) {
        options.push({
          label: RG.i18n && RG.i18n.lang === 'en' ? 'Skip' : '跳过',
          desc: RG.i18n && RG.i18n.lang === 'en' ? 'Keep your current affinity unchanged.' : '保留当前派系，不作选择。',
          costText: RG.i18n && RG.i18n.lang === 'en' ? 'No change' : '无变化',
          effect: { skipEvent: true }
        });
      }
      ev.options = options;
    }
    if (canDestroyEvent(game.player, ev)) {
      const en = !!(RG.i18n && RG.i18n.lang === 'en');
      const target = ev.destructiveTarget;
      const englishTargets = {
        blood_altar: 'Blood Altar', name_stone: 'Nameless Stone', bone_altar: 'Bone Altar',
        gallow_grove: 'Gallows and Nooses', nameless_grave: 'Grave Mound and Slab',
        blood_moon_priest: 'Blood Moon Priest', plague_house: 'Plague House',
        spectral_ferry: 'Ferryman', still_chapel: 'Chapel Candelabra', moon_well: 'Moon Well',
        dawn_shrine: 'Dawn Shrine', quiet_spring: 'Whispering Spring', white_deer_grove: 'White Deer',
        hermit_hut: "Hermit's Book", forest_witch: 'Forest Witch', broken_statue: 'Broken Statue'
      };
      ev.options.push({
        label: (target.action === 'kill'
          ? (en ? 'Kill ' : '杀死')
          : (en ? 'Destroy ' : '破坏')) + (en ? englishTargets[ev.id] : target.label),
        desc: en
          ? 'Destroy this event target and gain a random Curse. This replaces all other rewards.'
          : '杀死或破坏该目标，随机获得一个诅咒；本事件的其他选项与奖励将失效。',
        risk: en ? 'The event ends immediately; other rewards are lost.' : '事件立即结束，其他奖励不再结算。',
        costText: en ? 'Gain 1 random Curse' : '获得 1 个随机诅咒',
        effect: { destroyEventTarget: true, grantRandomCurse: true }
      });
    }
    if (ev.id === 'lost_caravan') {
      const en = !!(RG.i18n && RG.i18n.lang === 'en');
      const buy = ev.options.filter(function (option) {
        return option.effect && option.effect.caravanBuy;
      })[0];
      const sell = ev.options.filter(function (option) {
        return option.effect && option.effect.caravanSell;
      })[0];
      const minimumBuy = caravanPrice({ rarity: 'common' });
      if (buy) {
        buy.requiresGold = minimumBuy;
        buy.costText = '-' + minimumBuy + (en ? ' Gold' : ' 金起');
        buy.desc = en
          ? 'Buy Collectibles from the manifest, starting at ' + minimumBuy + ' Gold; rarer items cost more. No Curse is attached.'
          : '从商队货单里买藏品，最低 ' + minimumBuy + ' 金起，越稀有越贵；不附带诅咒';
      }
      if (sell) {
        const minimumSale = caravanSalePrice({ rarity: 'common' });
        sell.costText = '+' + minimumSale + (en ? ' Gold onward' : ' 金起');
        sell.desc = en
          ? 'Sell owned Collectibles to the caravan for ' + caravanSellPercent() + '% of their original price; rarer items fetch more, and you can sell repeatedly.'
          : '把已拥有的藏品按原购买价的 ' + caravanSellPercent() + '% 卖给商队，稀有度越高回收越多；可连续出售';
      }
    }
    if (!ev.options.some(function (option) {
      return option.effect && option.effect.passiveScroll;
    }) && U.chance(0.12)) {
      const en = !!(RG.i18n && RG.i18n.lang === 'en');
      ev.options.push({
        label: en ? 'Passive Scroll' : '被动卷轴',
        desc: en
          ? 'Receive a passive scroll for the single passive skill slot.'
          : '获得一份被动卷轴，用于唯一的被动技能槽。',
        costText: en ? 'Low-probability reward' : '低概率事件奖励',
        effect: { passiveScroll: true }
      });
    }
    game.lastEventId = ev.id;
    if (forceAffinityEvent) game.affinityEventPending = false;
    return ev;
  }

  function canDestroyEvent(player, event) {
    return !!(player && event && game.modeId === 'beyond_life_death' &&
      player.flags && player.flags.curseBless &&
      (event.alignment === 'neutral' || event.alignment === 'friendly') &&
      event.destructiveTarget && RG.reward);
  }

  function eventOptionUsable(opt) {
    const p = game.player;
    if (!p || !opt) return false;
    if (opt.effect && opt.effect.destroyEventTarget) {
      return canDestroyEvent(p, game.currentEvent) && RG.reward.curseStock().length > 0;
    }
    if (opt.sold) return false;
    if (opt.requiresSkill && !hasActiveSkill(p)) return false;
    const cost = opt.cost || {};
    const requiresGold = opt.effect && opt.effect.caravanBuy
      ? caravanPrice({ rarity: 'common' }) : (opt.requiresGold || 0);
    const needGold = (cost.gold || 0) + requiresGold;
    if (needGold && p.gold < needGold) return false;
    if (cost.hpPct && p.stats.hp <= 1) return false;
    if (opt.requiresCollectible && (!p.collectibles || !p.collectibles.length)) return false;
    if (opt.requiresCurse && (!p.curses || !p.curses.length)) return false;
    if (opt.effect && opt.effect.caravanBuy) {
      const stock = RG.reward.collectibleStock(p, { wave: game.wave, source: 'caravan' });
      if (!stock.length) return false;
    }
    return true;
  }

  /* ---------- 商队交易：二级货单 / 回收 ---------- */
  function caravanBasePrice(item) {
    if (item && item.price) return item.price;
    const table = C.events.caravanPrice;
    return (item && table[item.rarity]) || table.common;
  }

  function caravanPrice(item) {
    const p = game.player;
    const discount = p && p.flags ? p.flags.caravanBuyMult : 1;
    return Math.max(1, Math.round(caravanBasePrice(item) * (discount || 1)));
  }

  function caravanSalePrice(item) {
    const p = game.player;
    const bonus = p && p.flags ? p.flags.caravanSellMult : 1;
    const price = caravanBasePrice(item) * C.events.caravanSellRate * (bonus || 1);
    return Math.max(1, Math.round(price + Number.EPSILON * Math.abs(price)));
  }

  function caravanSellPercent() {
    const p = game.player;
    const bonus = p && p.flags ? p.flags.caravanSellMult : 1;
    const percent = C.events.caravanSellRate * (bonus || 1) * 100;
    return Math.round(percent + Number.EPSILON * Math.abs(percent));
  }

  function collectibleEffectText(item, player) {
    const activeFate = !!(player && player.flags && player.flags.curseBless);
    const effects = RG.player.effectiveCollectibleEffects
      ? RG.player.effectiveCollectibleEffects(item, activeFate) : (item.effects || {});
    const out = [];
    Object.keys(effects).forEach(function (k) {
      const d = RG.describeEffect(k, effects[k]);
      out.push((d.sign ? (d.positive ? '+' : '-') : '') + d.text);
    });
    const en = !!(RG.i18n && RG.i18n.lang === 'en');
    if (item.storyOnly || (item.hidden && !activeFate)) out.push((en ? 'Story: ' : '故事：') + item.desc);
    if (RG.reward.gateText) {
      const gateLine = RG.reward.gateText(item);
      if (gateLine) out.push(gateLine);
    }
    return out.join(' · ');
  }

  function makeCaravanBuyEvent() {
    const p = game.player;
    const en = !!(RG.i18n && RG.i18n.lang === 'en');
    const stock = RG.reward.collectibleStock(p, { wave: game.wave, source: 'caravan' });
    const offers = RG.reward.pickCollectibles(stock, Math.min(C.events.caravanGoods, stock.length));
    if (!offers.length) return null;
    const options = offers.map(function (item) {
      const price = caravanPrice(item);
      return {
        label: item.name,
        desc: RG.RARITY[item.rarity].label + ' · ' + collectibleEffectText(item, p),
        costText: '-' + price + (en ? ' Gold' : ' 金'),
        cost: { gold: price },
        effect: { buyCollectible: item.id },
        sold: false
      };
    });
    return {
      id: 'caravan_buy', title: en ? 'Caravan Manifest' : '商队货单', icon: en ? '$' : '商',
      text: en ? 'The manifest lists ' + offers.length + ' unowned collectibles, starting at ' +
        caravanPrice({ rarity: 'common' }) + ' Gold; rarer items cost more. Everything listed can be bought.'
        : '货单上陈列 ' + offers.length + ' 件未拥有藏品，最低 ' +
        caravanPrice({ rarity: 'common' }) + ' 金起，越稀有越贵；货单上的藏品都能买下。',
      options: options
    };
  }

  function makeCaravanSellEvent() {
    const p = game.player;
    const en = !!(RG.i18n && RG.i18n.lang === 'en');
    const items = p.collectibles.slice();
    const options = items.map(function (item) {
      const sale = caravanSalePrice(item);
      return {
        label: item.name,
        desc: RG.RARITY[item.rarity].label + ' · ' + collectibleEffectText(item, p) +
          (en ? ' · Sells for ' + sale + ' Gold' : ' · 出售可得 ' + sale + ' 金'),
        costText: '+' + sale + (en ? ' Gold' : ' 金'),
        effect: { sellCollectible: item.id }
      };
    });
    return {
      id: 'caravan_sell', title: en ? 'Caravan Buyback' : '商队回收', icon: en ? '$' : '商',
      text: en ? 'You own ' + items.length + ' collectibles. The caravan buys back at ' +
        caravanSellPercent() + '% of the original price; rarer items are worth more. You can sell repeatedly.'
        : '已拥有 ' + items.length + ' 件藏品。商队按原购买价的 ' +
        caravanSellPercent() + '% 回收，稀有度越高越值钱；可以连续出售。',
      options: options
    };
  }

  function refreshCaravanText() {
    const ev = game.currentEvent;
    if (!ev || !ev.options) return;
    const en = !!(RG.i18n && RG.i18n.lang === 'en');
    const left = ev.options.filter(function (o) { return !o.sold; }).length;
    const processed = ev.options.length - left;
    if (ev.id === 'caravan_buy') {
      ev.text = left
        ? (en ? left + ' items remain for sale, starting at ' + caravanPrice({ rarity: 'common' }) + ' Gold; rarer items cost more.'
          : '货单上还有 ' + left + ' 件可买；最低 ' + caravanPrice({ rarity: 'common' }) + ' 金起，越稀有越贵。')
        : (en ? 'Everything on the manifest has been bought. Click "Leave Caravan" to continue.'
          : '货单上的藏品都已买下，点「离开商队」继续。');
    } else if (ev.id === 'caravan_sell') {
      ev.text = left
        ? (en ? 'Sold ' + processed + ' items; ' + left + ' more can be bought back at ' + caravanSellPercent() + '% of the original price.'
          : '已售出 ' + processed + ' 件，仍有 ' + left + ' 件可按原价 ' + caravanSellPercent() + '% 回收。')
        : (en ? 'Nothing left to sell. Click "Leave Caravan" to continue.'
          : '能卖的藏品都处理完了，点「离开商队」继续。');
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
    const eyeAvailable = RG.reward.collectibleStock(game.player, {
      wave: game.wave, source: 'caravan_battle'
    }).some(function (item) { return item.id === 'greed_eye'; });
    if (eyeAvailable && Math.random() < (C.events.caravanEyeChance || 0)) {
      const eye = RG.COLLECTIBLES.filter(function (item) { return item.id === 'greed_eye'; })[0];
      const result = RG.reward.apply(game, RG.reward.cardFrom('collectible', eye, { player: game.player }));
      if (result.ok) {
        got++;
        parts.push('藏品「' + eye.name + '」');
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

    /* 四名守卫围住营地：重装守正面，两名弓手一狙击一压制，术士居后 */
    const layout = [
      { type: 'heavy', dx: -150, dy: 20 },
      { type: 'archer', guardVariant: 'sniper', formationSide: -1, dx: 40, dy: -125 },
      { type: 'archer', guardVariant: 'suppressor', formationSide: 1, dx: 80, dy: 125 },
      { type: 'mage', dx: -255, dy: -20 }
    ];
    const guards = [];
    layout.forEach(function (spot) {
      const e = RG.enemy.spawn(game, { type: spot.type, guard: true, guardVariant: spot.guardVariant, formationSide: spot.formationSide });
      e.pos.x = p.pos.x + spot.dx;
      e.pos.y = p.pos.y + spot.dy;
      if (spot.type === 'heavy') e.guardAnchor = { x: e.pos.x, y: e.pos.y };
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
    RG.ui.banner('商队守卫战', '1 重装 · 2 弓箭 · 1 术士 · 全员精英');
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
    /* 按货单生成时的标价扣款：同一张货单里刚买到「商队的印章」不应让
       剩余商品临时改价，否则卡面价格与实际扣款会不一致。 */
    const ev = game.caravanBuyEvent;
    const listed = ev && ev.options.filter(function (o) {
      return o.effect && o.effect.buyCollectible === itemId;
    })[0];
    const price = listed ? listed.cost.gold : caravanPrice(item);
    if (p.gold < price) {
      RG.ui.toast('金币不足（需 ' + price + '）');
      RG.audio.play('deny');
      return;
    }
    const title = game.caravanRoot ? game.caravanRoot.title : '搁浅商队';
    p.gold -= price;
    const res = RG.reward.apply(game, RG.reward.cardFrom('collectible', item, { player: p }));
    if (!res.ok) {
      p.gold += price;
      RG.ui.toast('购买失败，金币已退回');
      RG.audio.play('deny');
      return;
    }
    markCaravanSold(item.id, RG.i18n && RG.i18n.lang === 'en' ? 'Purchased' : '已购入');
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
    markCaravanSold(item.id, RG.i18n && RG.i18n.lang === 'en' ? 'Sold' : '已售出');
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
    if (effect.skipEvent) {
      finishEvent(RG.i18n && RG.i18n.lang === 'en' ? 'Skipped the affinity choice' : '跳过派系选择', eventTitle);
      return;
    }
    if (effect.setElementAffinity) {
      const affinity = effect.setElementAffinity;
      if (RG.ELEMENT_AFFINITY_ORDER.indexOf(affinity) < 0) {
        RG.ui.toast(RG.i18n && RG.i18n.lang === 'en' ? 'Invalid affinity' : '无效的元素派系');
        RG.audio.play('deny');
        return;
      }
      const previous = p.elementAffinity && p.elementAffinity.id;
      p.elementAffinity = { id: affinity, source: 'event', acquiredWave: game.wave };
      p.elementWind = { timer: 0 };
      const name = elementName(affinity);
      const summary = previous && previous !== affinity
        ? (RG.i18n && RG.i18n.lang === 'en'
          ? 'Replaced ' + elementName(previous) + ' with ' + name + ' affinity'
          : '派系由「' + elementName(previous) + '」替换为「' + name + '」')
        : (RG.i18n && RG.i18n.lang === 'en' ? 'Gained ' + name + ' affinity' : '获得「' + name + '」派系');
      finishEvent(summary, eventTitle);
      return;
    }
    if (effect.passiveScroll) {
      game.pendingPassiveScrolls = (game.pendingPassiveScrolls || 0) + 1;
      finishEvent(RG.i18n && RG.i18n.lang === 'en'
        ? 'Gained 1 Passive Scroll'
        : '获得 1 个被动卷轴', eventTitle);
      return;
    }
    if (effect.destroyEventTarget) {
      if (!canDestroyEvent(p, game.currentEvent)) {
        RG.ui.toast(RG.i18n && RG.i18n.lang === 'en' ? 'This target cannot be destroyed' : '当前目标不可破坏');
        RG.audio.play('deny');
        return;
      }
      const curse = RG.reward.applyCurse(game, null, 'event');
      if (!curse) {
        RG.ui.toast(RG.i18n && RG.i18n.lang === 'en' ? 'No available Curse can be granted' : '没有可获得的诅咒');
        RG.audio.play('deny');
        return;
      }
      const target = game.currentEvent.destructiveTarget;
      const action = target.action === 'kill'
        ? (RG.i18n && RG.i18n.lang === 'en' ? 'Killed ' : '杀死')
        : (RG.i18n && RG.i18n.lang === 'en' ? 'Destroyed ' : '破坏');
      const englishTargets = {
        blood_altar: 'Blood Altar', name_stone: 'Nameless Stone', bone_altar: 'Bone Altar',
        gallow_grove: 'Gallows and Nooses', nameless_grave: 'Grave Mound and Slab',
        blood_moon_priest: 'Blood Moon Priest', plague_house: 'Plague House',
        spectral_ferry: 'Ferryman', still_chapel: 'Chapel Candelabra', moon_well: 'Moon Well',
        dawn_shrine: 'Dawn Shrine', quiet_spring: 'Whispering Spring', white_deer_grove: 'White Deer',
        hermit_hut: "Hermit's Book", forest_witch: 'Forest Witch', broken_statue: 'Broken Statue'
      };
      const summary = action + (RG.i18n && RG.i18n.lang === 'en' ? englishTargets[game.currentEvent.id] : target.label) + (RG.i18n && RG.i18n.lang === 'en'
        ? ' · gained Curse "' + curse.name + '"'
        : ' · 获得诅咒「' + curse.name + '」');
      finishEvent(summary, eventTitle);
      return;
    }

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

    /* 随机属性增减：药水类事件共用，概率与幅度由事件配置决定；颜色只是叙事包装。 */
    if (effect.randomStat) {
      const cfg = effect.randomStat;
      const keys = ['atk', 'maxHp', 'moveSpeed', 'atkSpeed'];
      const names = { atk: '攻击力', maxHp: '生命上限', moveSpeed: '移动速度', atkSpeed: '攻击速度' };
      const key = U.pick(keys);
      const up = U.chance(cfg.upChance === undefined ? 0.6 : cfg.upChance);
      const delta = up ? (cfg.up || 0.1) : -(cfg.down || 0.1);
      p.shopMult = p.shopMult || { atk: 1, maxHp: 1, moveSpeed: 1, atkSpeed: 1 };
      p.shopMult[key] = Math.max(0.1, (p.shopMult[key] || 1) * (1 + delta));
      RG.player.recalc(p);
      parts.push(names[key] + ' ' + (up ? '+' : '-') + Math.round(Math.abs(delta) * 100) + '%');
    }

    /* 破碎雕像：正面收益与陷阱诅咒互斥，概率由事件配置决定。 */
    if (effect.statueRepair) {
      const goodChance = effect.statueRepair.goodChance === undefined ? 0.7 : effect.statueRepair.goodChance;
      if (U.chance(goodChance)) {
        const loot = RG.reward.grantCollectible(game, 'event', { excludeCursed: true });
        if (loot) parts.push('藏品「' + loot.name + '」');
        else { p.gold += 60; parts.push('+60 金'); }
      } else {
        const curse = RG.reward.applyCurse(game, null, 'event');
        if (curse) parts.push('雕像陷阱：诅咒「' + curse.name + '」');
      }
    }

    /* 中立事件专用：走玩家净化统一入口，复用商店「移除诅咒」的结算与文案 */
    if (effect.cleanse) {
      const times = Math.min(3, Math.max(1, Number(effect.cleanse) || 1));
      for (let i = 0; i < times; i++) {
        const removed = RG.player.cleanseCurse(p);
        if (!removed) break;
        if (removed.healPct > 0) {
          parts.push('净化「' + removed.curse.name + '」 · 恢复 ' + Math.round(removed.healPct * 100) + '% 生命上限');
        } else {
          parts.push('净化「' + removed.curse.name + '」 · 诅咒层数 -1');
        }
      }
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
      if (p.level % 5 === 0) game.pendingScrolls = (game.pendingScrolls || 0) + 1;
      if (p.level % 15 === 0) {
        game.pendingPassiveScrolls = (game.pendingPassiveScrolls || 0) + 1;
      }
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
    if (game.pendingScrolls > 0) {
      openAssembly(false);
      return;
    }
    if (game.pendingPassiveScrolls > 0) {
      openAssembly(false, 'passive');
      return;
    }
    if (game.pendingPandoras > 0) {
      game.pendingPandoras -= 1;
      openAssembly(true);
      return;
    }
    if (game.pendingPassivePandoras > 0) {
      game.pendingPassivePandoras -= 1;
      openAssembly(true, 'passive');
      return;
    }
    game.state = 'BATTLE';
    RG.ui.showScreen(null);
    startLoop();
  }

  function openAssembly(pandora, targetType) {
    if (!game.player) return;
    if (targetType === 'passive') {
      game.pendingPassiveScrolls = Math.max(0, (game.pendingPassiveScrolls || 0) - (pandora ? 0 : 1));
    } else {
      game.pendingScrolls = Math.max(0, (game.pendingScrolls || 0) - (pandora ? 0 : 1));
    }
    const basePool = RG.SKILLS.filter(function (def) {
      return def.cls === game.player.classId && def.type === 'active';
    });
    const baseDef = U.pick(basePool.length ? basePool : RG.SKILLS);
    const ctx = { pandora: !!pandora, targetType: targetType === 'passive' ? 'passive' : 'active',
      baseDef: baseDef, targetSlot: -1, target: null, selections: {}, candidates: null,
      poolOrder: U.shuffle(RG.Assembly.POOLS.map(function (pool) { return pool.id; })),
      choiceIndex: 0, stage: 'choice', name: '' };
    if (ctx.targetType === 'passive') {
      if (pandora) {
        ctx.generated = RG.Assembly.buildPassivePandora
          ? RG.Assembly.buildPassivePandora(pandora)
          : RG.Assembly.buildPassiveInstance({}, true);
        ctx.selections = ctx.generated.affixes;
        ctx.stage = 'name';
      } else {
        ctx.candidates = {};
        RG.Assembly.PASSIVE_POOLS.forEach(function (pool) {
          ctx.candidates[pool.id] = RG.Assembly.makePassiveCandidates(null, pool.id);
        });
        ctx.selections = {};
        ctx.poolOrder = U.shuffle(RG.Assembly.PASSIVE_POOLS.map(function (pool) { return pool.id; }));
      }
    } else if (pandora) {
      const generated = RG.Assembly.generatePandora(baseDef);
      ctx.generated = generated;
      ctx.selections = generated.affixes;
      ctx.stage = 'name';
    } else {
      ctx.candidates = {};
      RG.Assembly.POOLS.forEach(function (pool) {
        ctx.candidates[pool.id] = RG.Assembly.makeCandidates(null, pool.id);
      });
      ctx.selections = {};
      ctx.candidates && Object.keys(ctx.candidates).forEach(function (pool) {
        ctx.selections[pool] = ctx.candidates[pool][0];
      });
    }
    game.pendingAssembly = ctx;
    if (RG.headless) {
      if (!ctx.pandora) {
        ctx.candidates = {};
        const pools = ctx.targetType === 'passive' ? RG.Assembly.PASSIVE_POOLS : RG.Assembly.POOLS;
        pools.forEach(function (pool) {
          ctx.candidates[pool.id] = ctx.targetType === 'passive'
            ? RG.Assembly.makePassiveCandidates(ctx.target && ctx.target.def, pool.id)
            : RG.Assembly.makeCandidates(ctx.target && ctx.target.def, pool.id);
        });
        ctx.poolOrder.forEach(function (poolId) {
          ctx.selections[poolId] = ctx.candidates[poolId][0];
        });
        ctx.choiceIndex = ctx.poolOrder.length;
        ctx.stage = ctx.target ? 'choice_done' : 'name';
        if (!ctx.target) ctx.name = ctx.targetType === 'passive' ? '拼装被动' : '拼装技能';
      }
      if (ctx.pandora) ctx.name = ctx.targetType === 'passive' ? '潘多拉被动' : '潘多拉技能';
      confirmAssembly();
      return;
    }
    game.state = 'ASSEMBLY';
    stopLoop();
    RG.ui.renderAssembly(game);
    RG.ui.showScreen('assembly');
    render();
  }

  function finishAssembly() {
    game.pendingAssembly = null;
    if (game.pendingPicks > 0) { openLevelUp(); return; }
    if (game.pendingScrolls > 0) { openAssembly(false); return; }
    if (game.pendingPassiveScrolls > 0) { openAssembly(false, 'passive'); return; }
    if (game.pendingPassivePandoras > 0) { openAssembly(true, 'passive'); return; }
    game.state = 'BATTLE';
    RG.ui.showScreen(null);
    startLoop();
  }

  function confirmAssembly() {
    const ctx = game.pendingAssembly;
    if (!ctx) return;
    if (ctx.stage === 'choice') {
      RG.ui.toast('请先完成当前词条选择');
      return;
    }
    let instance;
    if (ctx.pandora && ctx.generated) instance = ctx.generated;
    else if (ctx.targetType === 'passive') instance = RG.Assembly.buildPassiveInstance(ctx.selections, !!ctx.pandora);
    else instance = RG.Assembly.buildInstance(ctx.target ? ctx.target.def : ctx.baseDef, ctx.selections, false);
    const inputName = ctx.name && ctx.name.trim();
    if (ctx.targetType === 'active' && !ctx.target && !ctx.pandora && !inputName) {
      RG.ui.toast('请输入技能名称');
      return;
    }
    if (ctx.pandora && ctx.targetType === 'passive' && !inputName) {
      RG.ui.toast('请输入被动技能名称');
      return;
    }
    if (ctx.pandora && ctx.targetType === 'active' && !inputName) {
      RG.ui.toast('请输入技能名称');
      return;
    }
    if (ctx.target) {
      instance.def.name = ctx.target.def.name;
      instance.def.reforged = true;
    } else if (inputName) {
      instance.def.name = inputName.slice(0, 16);
    }
    if (ctx.targetType === 'passive') {
      if (ctx.targetSlot >= 0 && ctx.target) {
        game.player.passives[ctx.targetSlot] = instance.def;
        game.player.passiveLv = game.player.passiveLv || {};
        game.player.passiveLv[instance.def.id] = 1;
      } else if (game.player.passives.length >= 1) {
        RG.ui.toast('被动技能槽已满，请选择重铸');
        return;
      } else {
        game.player.passives.push(instance.def);
        game.player.passiveLv = game.player.passiveLv || {};
        game.player.passiveLv[instance.def.id] = 1;
      }
      if (RG.player && RG.player.recalc) RG.player.recalc(game.player);
      RG.ui.toast(ctx.pandora ? '潘多拉被动已生成' : '被动卷轴拼装完成');
      RG.audio.play('confirm');
      finishAssembly();
      return;
    }
    if (!ctx.target && game.player.skills.length >= 3) {
      RG.ui.toast('技能槽已满，请选择一个技能重铸');
      return;
    }
    if (ctx.targetSlot >= 0) RG.skill.replaceSkill(game.player, ctx.targetSlot, instance.def);
    else RG.skill.addSkill(game.player, instance.def, game);
    RG.ui.toast(ctx.pandora ? '潘多拉成品已生成' : '卷轴拼装完成');
    RG.audio.play('confirm');
    finishAssembly();
  }

  function chooseAssemblyCandidate(poolId, candidateId) {
    const ctx = game.pendingAssembly;
    if (!ctx || ctx.stage !== 'choice') return;
    const expected = ctx.poolOrder[ctx.choiceIndex];
    if (poolId !== expected) return;
    const candidate = ctx.candidates && ctx.candidates[poolId]
      ? ctx.candidates[poolId].filter(function (c) { return c.id === candidateId; })[0]
      : null;
    if (!candidate) return;
    ctx.selections[poolId] = candidate;
    ctx.choiceIndex += 1;
    if (poolId === 'effect') {
      const effect = candidate;
      if (effect.category === 'start') {
        ctx.candidates.start_event = [
          { pool: 'start_event', id: 'none', name: '无', rarity: 'common', value: 0, cost: 0 },
          { pool: 'start_event', id: 'quick_boost', name: '射出增益', rarity: 'rare', value: 0.25, cost: 25 },
          { pool: 'start_event', id: 'shield', name: '施放护盾', rarity: 'rare', value: 0.2, cost: 25 }
        ];
        const nextIndex = ctx.choiceIndex;
        ctx.poolOrder.splice(nextIndex, 0, 'start_event');
      }
      if (effect.category === 'end') {
        ctx.candidates.end_event = [
          { pool: 'end_event', id: 'none', name: '无', rarity: 'common', value: 0, cost: 0 },
          { pool: 'end_event', id: 'end_burst', name: '结束爆炸', rarity: 'epic', value: 1, cost: 50 }
        ];
        const nextIndex = ctx.choiceIndex;
        ctx.poolOrder.splice(nextIndex, 0, 'end_event');
      }
    }
    if (ctx.choiceIndex >= ctx.poolOrder.length) {
      ctx.stage = ctx.target ? 'choice_done' : 'name';
    }
    RG.ui.renderAssembly(game);
  }

  function cancelAssembly() {
    if (!game.pendingAssembly) return;
    if (game.pendingAssembly.pandora) {
      finishAssembly();
    } else {
      game.pendingAssembly = null;
      game.state = 'BATTLE';
      RG.ui.showScreen(null);
      startLoop();
    }
  }

  function discardAssembly() {
    if (!game.pendingAssembly) return;
    RG.ui.toast('卷轴已丢弃');
    finishAssembly();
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
      RG.fx.text(p.pos.x, p.pos.y - 50, '余温羽：复活', RG.PAL.legend, 18, true);
      RG.ui.toast('余温羽触发：以 30% 生命复活');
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
    if (!RG.effects.isBound()) RG.effects.bind({ ctx: ctx, game: game, worldToScreen: worldToScreen, vis: vis });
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
    RG.effects.drawSkillZones(sx, sy, left, top);
    drawOrbs(sx, sy, left, top);
    RG.effects.drawHazards(sx, sy, left, top);
    RG.effects.drawRings(sx, sy, left, top);
    RG.effects.drawBossWarnings(sx, sy, left, top);
    drawCrates(sx, sy, left, top);
    drawEnemies(sx, sy, left, top);
    RG.effects.drawBolts(sx, sy, left, top);
    drawPlayer(sx, sy, left, top);
    drawProjectiles(sx, sy, left, top);
    RG.effects.drawSlashes(sx, sy, left, top);
    RG.effects.drawBlasts(sx, sy, left, top);
    RG.effects.drawParticles(sx, sy, left, top);
    RG.effects.drawTexts(sx, sy, left, top);

    /* 全屏效果 */
    RG.effects.drawScreenEffects();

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
      ctx.fillText(c.inRange ? remain.toFixed(1) + 's' : (RG.i18n && RG.i18n.lang === 'en' ? 'Hold ' : '驻留 ') + c.openTime + 's', s.x, s.y - r - 18);
      ctx.textAlign = 'left';
    });
  }

  /* ---------- 屏幕边缘关键目标：Boss / 宝箱 ---------- */
  function edgeMarkerTargets() {
    const M = C.edgeMarkers;
    const out = [];
    (game.enemies || []).forEach(function (e) {
      if (e.boss && !e.dead) {
        out.push({ kind: 'boss', x: e.pos.x, y: e.pos.y, label: '首', color: RG.PAL.hp, r: M.bossRadius });
      }
    });
    (game.crates || []).forEach(function (c) {
      if (!c.dead) {
        out.push({ kind: 'crate', x: c.pos.x, y: c.pos.y, label: RG.i18n && RG.i18n.lang === 'en' ? 'C' : '箱', color: RG.PAL.gold, r: M.radius });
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
      if (e.weak && RG.ELEMENTS[e.weak]) {
        const ele = RG.ELEMENTS[e.weak];
        ctx.save();
        ctx.textAlign = 'left';
        ctx.font = '600 9px "JetBrains Mono", ui-monospace, monospace';
        ctx.fillStyle = ele.color;
        ctx.fillText(RG.i18n && RG.i18n.lang === 'en' ? ('Weak ' + ele.name) : ('弱' + ele.icon), s.x + bw / 2 + 4, s.y - r - 8);
        ctx.restore();
      }
      /* 血条左侧的异常标记：灼烧 / 霜缓 / 感电 / 中毒 */
      const st = [];
      if (e.burnTimer > 0) st.push({ t: '灼', c: RG.ELEMENTS.fire.color });
      if (e.freezeTimer > 0) st.push({ t: '缓', c: RG.ELEMENTS.frost.color });
      if (e.shockTimer > 0) st.push({ t: '电', c: RG.ELEMENTS.lightning.color });
      if (e.poisonTimer > 0) st.push({ t: '毒', c: RG.ELEMENTS.poison.color });
      if (st.length) {
        ctx.save();
        ctx.textAlign = 'left';
        ctx.font = '700 8px "JetBrains Mono", ui-monospace, monospace';
        let tx = s.x - bw / 2;
        st.forEach(function (v) {
          ctx.fillStyle = v.c;
          ctx.fillText(v.t, tx, s.y - r - 2);
          tx += 10;
        });
        ctx.restore();
      }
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
        ctx.fillText((RG.i18n && RG.i18n.lang === 'en' ? 'Bone Armor ' : '骨甲 ') + layers, s.x, s.y + r + 16);
      }
      if (e.airborne) {
        ctx.fillStyle = RG.PAL.mana;
        ctx.font = '600 10px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(RG.i18n && RG.i18n.lang === 'en' ? 'Airborne' : '升空', s.x, s.y - r - 24);
      }
      if (e.phantom || e.cloneOf) {
        ctx.fillStyle = RG.PAL.epic;
        ctx.font = '600 10px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(RG.i18n && RG.i18n.lang === 'en' ? (e.phantom ? 'Illusion' : 'Clone') : (e.phantom ? '幻象' : '分身'), s.x, s.y + r + 15);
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
        ctx.fillText(RG.i18n && RG.i18n.lang === 'en' ? 'Mark' : '印', s.x, s.y + r + 18);
      }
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

  function drawHuntingArrow(s, pr, sx, sy) {
    /* 高速拖尾：把轨迹点连成青色速度带，越靠近箭头越亮、越粗 */
    if (pr.trail.length > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 1; i < pr.trail.length; i++) {
        const a = worldToScreen(pr.trail[i - 1].x, pr.trail[i - 1].y, sx, sy);
        const b = worldToScreen(pr.trail[i].x, pr.trail[i].y, sx, sy);
        const aLife = Math.max(0, pr.trail[i].life / (pr.trailLife || 0.22));
        const k = i / pr.trail.length;
        ctx.globalAlpha = 0.10 + aLife * 0.66 * k;
        ctx.strokeStyle = pr.color || '#5EEAD4';
        ctx.lineWidth = 0.6 + 2.2 * k;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(pr.dir);

    /* 尾部速度线：只保留两根细线，避免体量像导弹 */
    ctx.strokeStyle = 'rgba(94,234,212,0.50)';
    ctx.lineWidth = 0.9;
    for (let k = -1; k <= 1; k += 2) {
      ctx.beginPath();
      ctx.moveTo(-18, k * 2.0);
      ctx.lineTo(-31, k * 3.4);
      ctx.stroke();
    }

    /* 轻微外发光，沿箭身拉长而不是做成粗椭圆 */
    ctx.fillStyle = 'rgba(34,211,238,0.13)';
    ctx.beginPath(); ctx.ellipse(-2, 0, 24, 4.2, 0, 0, Math.PI * 2); ctx.fill();

    /* 细长箭杆 + 小三角箭头，保留青色辨识度但不再是分叉大箭头 */
    ctx.shadowColor = '#22D3EE';
    ctx.shadowBlur = 6;
    ctx.strokeStyle = '#5EEAD4';
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(11, 0); ctx.stroke();

    ctx.fillStyle = '#5EEAD4';
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.lineTo(10, 4.2);
    ctx.lineTo(10, -4.2);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.strokeStyle = 'rgba(236,253,245,0.95)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.lineTo(10, 4.2);
    ctx.lineTo(10, -4.2);
    ctx.closePath();
    ctx.stroke();

    /* 尾羽：两片细小的斜羽，像箭而不是导弹尾翼 */
    ctx.strokeStyle = 'rgba(94,234,212,0.72)';
    ctx.lineWidth = 1.0;
    ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(-21, 4.4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(-21, -4.4); ctx.stroke();

    /* 箭身高光与箭尖 */
    ctx.strokeStyle = 'rgba(236,253,245,0.82)';
    ctx.lineWidth = 0.7;
    ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-12, 0); ctx.stroke();

    ctx.fillStyle = '#FDE68A';
    ctx.beginPath(); ctx.arc(23.2, 0, 1.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function drawProjectiles(sx, sy, left, top) {
    game.projectiles.forEach(function (pr) {
      if (!vis(pr.x, pr.y, left, top, 40)) return;
      const s = worldToScreen(pr.x, pr.y, sx, sy);

      if (pr.kind !== 'hunting') {
        pr.trail.forEach(function (t) {
          const ts = worldToScreen(t.x, t.y, sx, sy);
          ctx.globalAlpha = t.life * 2.2;
          ctx.fillStyle = pr.color || RG.PAL.text;
          ctx.beginPath(); ctx.arc(ts.x, ts.y, 2, 0, Math.PI * 2); ctx.fill();
        });
        ctx.globalAlpha = 1;
      }

      if (pr.kind === 'hunting') {
        drawHuntingArrow(s, pr, sx, sy);
      } else if (pr.kind === 'arrow') {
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
    else if (game.state === 'PREVIEW') simulatePreview(realDt);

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
    if (game.state === 'PREVIEW' && RG.ui.syncPreview) RG.ui.syncPreview(game);
    render();

    /* 只有战斗、训练场与菜单保持循环；任何弹窗态在打开时已 stopLoop，这里不再续帧 */
    if (game.state === 'BATTLE' || game.state === 'MENU' || game.state === 'PREVIEW') {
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
    game.elementZones = [];
    game.wallGenCenter = null;
    game.offers = null;
    game.shopOffers = [];
    game.pendingPicks = 0;
    game.pendingReplace = null;
    game.pendingLegend = 0;
    game.pendingCorrupt = false;
    game.skillPityPending = 0;
    game.currentOfferForceSkill = false;
    game.pendingScrolls = 0;
    game.pendingPassiveScrolls = 0;
    game.pendingPassivePandoras = 0;
    game.pendingPandoras = 0;
    game.pendingAssembly = null;
    game.timeline = [];
    game.routeOptions = [];
    game.routeElite = false;
    game.firstBossDefeated = false;
    game.affinityEventPending = false;
    game.huntRouteCheckWave = -1;
    game.huntRouteAvailable = false;
    game.huntRouteChance = C.huntRouteChance;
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
    game.preview = null;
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

  function chooseMode(id) {
    if (game.state !== 'MENU' || (id !== 'standard' && id !== 'beyond_life_death')) return null;
    game.modeId = id;
    RG.ui.renderMenu();
    RG.audio.play('tap');
    return id;
  }

  function startRun() {
    resetRun();
    const saveData = RG.Save.load();
    const sigil = saveData.sigil ? RG.SIGILS.filter(function (s) { return s.id === saveData.sigil; })[0] : null;
    const roll = game.classRolls[game.classSelected];
    const p = RG.player.create(game.classSelected, roll, sigil || null);
    let modeItem = null;
    if (game.modeId === 'beyond_life_death') {
      modeItem = RG.COLLECTIBLES.filter(function (item) { return item.id === 'beyond_life_death'; })[0];
      if (!modeItem) throw new Error('超越生死模式缺少开局藏品');
      p.collectibles.push(modeItem);
      RG.player.recalc(p);
      if (RG.Save && RG.Save.unlockItem) RG.Save.unlockItem('collectible', modeItem.id);
    }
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
    const enRun = !!(RG.i18n && RG.i18n.lang === 'en');
    RG.ui.toast(p.cls.name + ' · ' + p.stats.maxHp + (enRun ? ' Health / ' : ' 生命 / ') + p.stats.atk + (enRun ? ' Attack' : ' 攻击') +
      (sigil ? (enRun ? ' · Sigil "' + sigil.name + '"' : ' · 印记「' + sigil.name + '」') : '') +
      (modeItem ? (enRun ? ' · Beyond Life and Death Mode' : ' · 超越生死模式') : ''));
  }

  function saveRun() {
    if (!game.player || game.state === 'MENU' || game.state === 'CLASS_SELECT') {
      RG.ui.toast('当前没有可存档的战斗');
      RG.audio.play('deny');
      return false;
    }
    const ok = RG.Save.saveRun(game);
    RG.ui.toast(ok ? ('存档成功 · 第 ' + game.wave + ' 波') : '存档失败');
    RG.audio.play(ok ? 'confirm' : 'deny');
    return ok;
  }

  function loadRun() {
    if (!RG.Save || !RG.Save.loadRun) return false;
    const snapshot = RG.Save.loadRun();
    if (!snapshot) {
      RG.ui.toast('没有可读取的存档');
      RG.audio.play('deny');
      return false;
    }
    stopLoop();
    resetRun();

    game.modeId = snapshot.modeId === 'beyond_life_death' ? 'beyond_life_death' : 'standard';
    const diff = (RG.DIFFICULTIES || []).filter(function (item) {
      return item.id === snapshot.difficultyId;
    })[0];
    if (diff) {
      game.difficultyId = diff.id;
      game.difficulty = diff;
    } else if (game.difficulty) {
      game.difficultyId = game.difficulty.id;
    }
    game.wave = snapshot.wave;
    game.kills = snapshot.kills || 0;
    game.eliteKills = snapshot.eliteKills || 0;
    game.curseEvents = snapshot.curseEvents || 0;
    game.bossCycle = snapshot.bossCycle || 1;
    game.bossOrder = Array.isArray(snapshot.bossOrder) ? snapshot.bossOrder.slice() : RG.enemy.makeBossOrder();
    game.routeElite = !!snapshot.routeElite;
    game.lastEventId = snapshot.lastEventId || null;
    game.bloodRites = snapshot.bloodRites || 0;
    game.bloodAltarBroken = !!snapshot.bloodAltarBroken;
    game.firstBossDefeated = !!snapshot.firstBossDefeated;

    const ps = snapshot.player || {};
    const sigil = ps.sigilId ? (RG.SIGILS || []).filter(function (item) { return item.id === ps.sigilId; })[0] : null;
    const rolled = ps.base && ps.base.maxHp && ps.base.atk
      ? { maxHp: ps.base.maxHp, atk: ps.base.atk, defense: ps.base.defense || 0 }
      : RG.player.roll(snapshot.classId);
    const p = RG.player.create(snapshot.classId, rolled, sigil || null);
    p.level = snapshot.level || 1;
    p.exp = ps.exp || 0;
    p.gold = ps.gold || 0;
    p.ceil = ps.ceil || 0;
    p.levelHp = ps.levelHp || 0;
    p.eventMaxHp = ps.eventMaxHp || 0;
    p.base = Object.assign(p.base, ps.base || {});
    p.add = Object.assign(p.add, ps.add || {});
    p.mults = Object.assign(p.mults, ps.mults || {});
    p.flags = Object.assign(p.flags, ps.flags || {});
    p.shopMult = Object.assign(p.shopMult, ps.shopMult || {});
    p.rerolls = ps.rerolls || 0;
    p.resource = ps.resource ? Object.assign(p.resource, ps.resource) : p.resource;
    p.pos = ps.pos ? { x: ps.pos.x || 0, y: ps.pos.y || 0 } : { x: 0, y: 0 };
    p.facing = typeof ps.facing === 'number' ? ps.facing : -Math.PI / 2;
    p.elementAffinity = ps.elementAffinity ? Object.assign({}, ps.elementAffinity) : null;
    p.elementWind = ps.elementWind ? Object.assign({}, ps.elementWind) : { timer: 0 };
    p.curseStacks = ps.curseStacks || 0;
    p.passiveLv = Object.assign({}, ps.passiveLv || {});
    p.passiveCd = Object.assign({}, ps.passiveCd || {});
    p.passiveTimer = Object.assign({}, ps.passiveTimer || {});
    p.buff = ps.buff ? Object.assign({}, ps.buff) : { atkMult: 1, timer: 0 };
    p.guardTimer = ps.guardTimer || 0;
    p.guardPct = ps.guardPct || 0;
    p.slowTimer = ps.slowTimer || 0;
    p.slowPct = ps.slowPct || 0;
    p.suppress = ps.suppress ? Object.assign({}, ps.suppress) : null;
    p.killSpeedStacks = ps.killSpeedStacks || 0;
    p.killSpeedTimer = ps.killSpeedTimer || 0;
    p.killGrowth = Object.assign({}, ps.killGrowth || {});
    p.adrenalineTimer = ps.adrenalineTimer || 0;
    p.comboTimer = ps.comboTimer || 0;
    p.iframe = ps.iframe || 0;
    p.hpFlash = ps.hpFlash || 0;
    p.sigilGuard = ps.sigilGuard || 0;
    p.revivesUsed = ps.revivesUsed || 0;
    p.nextAttackCrit = !!ps.nextAttackCrit;
    p.attackTimer = ps.attackTimer || 0;

    p.collectibles = (ps.collectibles || []).map(function (id) {
      return (RG.COLLECTIBLES || []).filter(function (item) { return item.id === id; })[0];
    }).filter(function (item) { return !!item; });
    p.curses = (ps.curses || []).map(function (id) {
      return (RG.CURSES || []).filter(function (item) { return item.id === id; })[0];
    }).filter(function (item) { return !!item; });

    p.skills = [];
    (ps.skills || []).forEach(function (slotData) {
      let def = null;
      if (slotData.assembly) {
        const instance = RG.Assembly && RG.Assembly.deserialize
          ? RG.Assembly.deserialize(slotData.assembly)
          : null;
        def = instance && instance.def ? instance.def : null;
      }
      if (!def && slotData.defId) {
        def = (RG.SKILLS || []).filter(function (item) { return item.id === slotData.defId; })[0] || null;
      }
      if (!def) return;
      p.skills.push({
        def: def,
        timer: slotData.timer || 0,
        lv: slotData.lv || 1,
        cdMax: slotData.cdMax || 0,
        growth: Object.assign({ count: 0, range: 0, duration: 0, hits: 0 }, slotData.growth || {})
      });
    });

    p.passives = [];
    (ps.passives || []).forEach(function (passiveData) {
      let def = null;
      if (passiveData.passive && RG.Assembly && RG.Assembly.deserialize) {
        const instance = RG.Assembly.deserialize(passiveData);
        def = instance && instance.def ? instance.def : null;
      }
      if (!def && passiveData.defId) {
        def = (RG.SKILLS || []).filter(function (item) { return item.id === passiveData.defId; })[0] || null;
      }
      if (def) p.passives.push(def);
    });

    RG.player.recalc(p);
    if (ps.stats && typeof ps.stats.hp === 'number') {
      p.stats.hp = Math.max(0, Math.min(p.stats.maxHp, ps.stats.hp));
    }
    p.dead = p.stats.hp <= 0;
    game.player = p;
    game.camera.x = p.pos.x;
    game.camera.y = p.pos.y;

    RG.wall.generateRun(game);
    game.state = 'BATTLE';
    RG.ui.showScreen(null);
    startWave(snapshot.wave);
    RG.ui.syncHUD(game);
    RG.audio.play('confirm');
    startLoop();
    RG.ui.toast('存档读取成功 · 从第 ' + snapshot.wave + ' 波重新开始');
    return true;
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

  /* =====================================================
   * 首页：角色技能预览（训练场）
   * 4 只固定靶使用第 1 波史莱姆，数值随当前难度倍率；
   * 这里只展示技能，不结算经验、不刷波次、不触发死亡。
   * ===================================================== */
  function previewRoll(classId) {
    const cls = RG.CLASSES[classId];
    return {
      maxHp: Math.round((cls.hp[0] + cls.hp[1]) / 2),
      atk: Math.round((cls.atk[0] + cls.atk[1]) / 2),
      defense: Math.round((cls.defense[0] + cls.defense[1]) / 2)
    };
  }

  function previewSlots() {
    const radius = U.clamp((game.view && game.view.w ? game.view.w : 399) * 0.27, 92, 118);
    const a = Math.PI / 4;
    const x = Math.cos(a) * radius;
    const y = Math.sin(a) * radius * 0.82;
    return [
      { x: -x, y: -y }, { x: x, y: -y },
      { x: -x, y: y }, { x: x, y: y }
    ];
  }

  function spawnPreviewSlime(index) {
    const pv = game.preview;
    if (!pv || !pv.dummies || !pv.dummies[index]) return null;
    const slot = pv.dummies[index];
    const e = RG.enemy.build('slime', 1, {
      statMult: (game.difficulty && game.difficulty.statMult) || 1,
      noLoot: true
    });
    e.pos.x = slot.x;
    e.pos.y = slot.y;
    e.ai = 'wander';
    e.attackTimer = Number.POSITIVE_INFINITY;
    e.castTimer = Number.POSITIVE_INFINITY;
    e.spawnT = 0.2;
    e.previewSlot = index;
    e.homeX = slot.x;
    e.homeY = slot.y;
    e.wanderPhase = index * 1.7 + 0.4;
    game.enemies.push(e);
    slot.alive = true;
    slot.timer = 0;
    if (!pv.stats) {
      pv.stats = {
        hp: Math.round(e.hp), atk: e.atk,
        defense: Math.round(e.defense || 0), speed: Math.round(e.speed)
      };
    }
    return e;
  }

  function previewEquipSkill(id, castNow) {
    const pv = game.preview;
    const p = game.player;
    if (!pv || !p || pv.bossId) return false;
    const def = RG.SKILLS.filter(function (s) { return s.cls === pv.classId && s.id === id; })[0];
    if (!def) return false;
    pv.selectedSkill = def.id;
    p.elementAffinity = pv.elementId ? { id: pv.elementId } : null;
    if (def.type === 'passive') {
      p.skills = [];
      return true;
    }
    p.skills = [{ def: def, timer: 0, lv: 1, growth: { count: 0, range: 0, duration: 0, hits: 0 }, cdMax: 0 }];
    p.resource.cur = p.resource.max;
    p.stats.hp = p.stats.maxHp;
    p.dead = false;
    if (castNow) RG.skill.cast(p, 0, game);
    return true;
  }

  function previewAffinity(id) {
    const pv = game.preview;
    if (game.state !== 'PREVIEW' || !pv || pv.bossId) return false;
    if (id !== null && RG.ELEMENT_AFFINITY_ORDER.indexOf(id) < 0) return false;
    pv.elementId = id;
    if (game.player) game.player.elementAffinity = id ? { id: id } : null;
    const selected = RG.SKILLS.filter(function (s) {
      return s.cls === pv.classId && s.id === pv.selectedSkill;
    })[0];
    if (selected && selected.type === 'active') return previewEquipSkill(selected.id, true);
    return true;
  }

  /* ---------- Boss 技能演示：复用真实 Boss 状态机，只保留单个技能的形态 ---------- */
  /* 训练场只演示技能形态：去掉援军 / 分身 / 幻象，场上始终只有 4 只史莱姆靶子 + 1 个施法者 */
  function previewSkillCopy(sk) {
    const copy = Object.assign({}, sk, { rangePref: 'any' });
    delete copy.spawnOnLand;   /* 黏液跃击落地分裂 */
    delete copy.phantom;       /* 相位爆破幻象 */
    delete copy.houndLine;     /* 穿云狙击猎犬 */
    if (copy.kind === 'summon') {
      copy.count = 0;
      delete copy.raiseFromCorpses;
      delete copy.noCorpseBuff;
      delete copy.link;
      delete copy.armorLink;
      delete copy.grantArmor;
    }
    return copy;
  }

  function previewCasterDef(bossId, skillId) {
    const src = RG.BOSSES[bossId];
    if (!src || !src.skills[skillId]) return null;
    const skills = {};
    skills[skillId] = previewSkillCopy(src.skills[skillId]);
    return {
      name: src.name, title: src.title, color: src.color, type: src.type,
      radius: src.radius, speed: 0, expMult: 1, firstDelay: 0,
      skillIds: [skillId], utility: null, skills: skills,
      /* 关闭所有会往场上加实体的机制，保持靶子固定 */
      summon: { hpTriggers: [] },
      enrage: { hp: 0, cdScale: 1, attackScale: 1 },
      phaseSplit: null, swarm: null, boneArmor: null, resourceBurn: null
    };
  }

  function spawnPreviewCaster(bossId, skillId) {
    const pv = game.preview;
    const def = previewCasterDef(bossId, skillId);
    if (!pv || !game.player || !def) return null;
    /* 每次换技能都重建施法者，顺手清掉上一次残留的弹体与地面区 */
    game.enemies = game.enemies.filter(function (e) { return !e.previewCaster; });
    game.projectiles = [];
    game.hazards = [];
    const e = RG.enemy.build(bossId, 1, {
      boss: true, noLoot: true,
      statMult: (game.difficulty && game.difficulty.statMult) || 1
    });
    e.bossDef = def;
    e.bossTitle = def.title;
    e.name = def.name;
    e.color = def.color;
    e.speed = 0; e.speedBase = 0;              /* 待机不追人；冲锋 / 盾墙位移仍读技能配置 */
    e.ai = 'wander';
    e.attackTimer = Number.POSITIVE_INFINITY;  /* 不接触攻击玩家 */
    e.spawnT = 0;
    e.previewCaster = true;
    /* 放在玩家右上侧：锁定落点罩住中央靶群，圆形 AoE / 冲锋也能覆盖训练场 */
    const a = -Math.PI / 4;
    const dist = 190;
    e.pos.x = game.player.pos.x + Math.cos(a) * dist;
    e.pos.y = game.player.pos.y + Math.sin(a) * dist;
    e.homeX = e.pos.x; e.homeY = e.pos.y;
    const bst = e.bossState;
    bst.phase = 'idle';
    bst.cd = 0;                                /* 下一帧立即进入预警 */
    bst.castCount = 0;
    bst.lastSkill = null;
    bst.summoned = [];
    bst.enraged = false;
    bst.staggerTimer = 0;
    bst.followupTimer = 0;
    bst.cancelSkill = false;
    game.enemies.push(e);
    pv.caster = e;
    pv.casterBossId = bossId;
    pv.casterSkillId = skillId;
    return e;
  }

  function previewBossSkill(bossId, skillId) {
    if (game.state !== 'PREVIEW' || !game.preview) return false;
    const pv = game.preview;
    if (pv.bossId !== bossId || !RG.BOSSES[bossId] || !RG.BOSSES[bossId].skills[skillId]) return false;
    if (!spawnPreviewCaster(bossId, skillId)) return false;
    pv.selectedSkill = skillId;
    if (RG.ui.syncPreview) RG.ui.syncPreview(game);
    return true;
  }

  function startPreview(key) {
    const isBoss = typeof key === 'string' && key.indexOf('boss:') === 0;
    const bossId = isBoss ? key.slice(5) : null;
    if (isBoss && !RG.BOSSES[bossId]) return null;
    /* Boss 演示沿用当前职业的玩家作为锁定锚点；首次进入默认战士 */
    const classId = isBoss ? ((game.preview && game.preview.classId) || 'melee') : key;
    const cls = RG.CLASSES[classId];
    if (!cls) return null;
    stopLoop();
    resetRun();
    game.hazards = [];
    game.corpses = [];
    game.preview = {
      classId: classId,
      className: cls.name,
      sourceKey: key,
      bossId: bossId,
      caster: null, casterBossId: null, casterSkillId: null,
      diffName: (game.difficulty && game.difficulty.name) || '普通',
      dummies: [],
      stats: null,
      selectedSkill: null,
      elementId: null
    };
    const p = RG.player.create(classId, previewRoll(classId), null);
    p.pos.x = 0;
    p.pos.y = 0;
    p.skills = [];
    game.player = p;
    game.camera.x = 0;
    game.camera.y = 0;
    game.state = 'PREVIEW';

    game.preview.dummies = previewSlots().map(function (slot) {
      return { x: slot.x, y: slot.y, alive: false, timer: 0 };
    });
    for (let i = 0; i < game.preview.dummies.length; i++) spawnPreviewSlime(i);

    if (isBoss) {
      const firstSkill = RG.BOSSES[bossId].skillIds[0];
      spawnPreviewCaster(bossId, firstSkill);
      game.preview.selectedSkill = firstSkill;
    } else {
      const first = RG.SKILLS.filter(function (s) { return s.cls === classId && s.type === 'active'; })[0];
      if (first) previewEquipSkill(first.id, false);
    }

    RG.fx.reset();
    RG.ui.showScreen('preview');
    if (RG.ui.renderPreview) RG.ui.renderPreview(game);
    if (RG.ui.syncPreview) RG.ui.syncPreview(game);
    RG.audio.play('confirm');
    render();
    startLoop();
    return game.preview;
  }

  function closePreview() {
    if (game.state !== 'PREVIEW') return;
    stopLoop();
    game.state = 'MENU';
    game.player = null;
    game.enemies = [];
    game.projectiles = [];
    game.orbs = [];
    game.hazards = [];
    game.corpses = [];
    game.skillZones = [];
    game.elementZones = [];
    game.preview = null;
    RG.fx.reset();
    RG.ui.renderMenu();
    RG.ui.showScreen('menu');
    RG.audio.play('back');
    render();
    startLoop();
  }

  function simulatePreview(dt) {
    const p = game.player;
    const pv = game.preview;
    if (!p || !pv) return;

    game.time += dt;
    game.elapsed += dt;
    p.dead = false;
    p.resource.cur = p.resource.max;
    p.stats.hp = p.stats.maxHp;

    RG.player.update(p, dt, game);
    RG.skill.update(p, dt, game);
    if (p.dead) {
      p.dead = false;
      p.stats.hp = p.stats.maxHp;
      p.iframe = 0;
    }
    RG.enemy.updateAll(game, dt);
    /* Boss 技能演示会生成脉冲 / 酸池 / 箭雨 / 环带等地面区，训练场也要照常结算 */
    if (RG.enemy.updateHazards) RG.enemy.updateHazards(game, dt);
    RG.proj.update(game, dt);
    RG.fx.update(dt);
    game.orbs = [];

    if (game.enemies.some(function (e) { return e.dead; })) {
      game.enemies = game.enemies.filter(function (e) {
        if (e.dead) {
          const slot = pv.dummies[e.previewSlot];
          if (slot) { slot.alive = false; slot.timer = 1.25; }
          return false;
        }
        return true;
      });
    }
    if (pv.caster && pv.caster.dead) pv.caster = null;

    pv.dummies.forEach(function (d, i) {
      if (!d.alive) {
        d.timer -= dt;
        if (d.timer <= 0) spawnPreviewSlime(i);
      }
    });

    const cam = game.camera;
    const k = 1 - Math.pow(0.001, dt);
    cam.x += (p.pos.x - cam.x) * k;
    cam.y += (p.pos.y - cam.y) * k;
    if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 18);
    if (game.hurt > 0) game.hurt = Math.max(0, game.hurt - dt);
    if (game.curseFlash > 0) game.curseFlash = Math.max(0, game.curseFlash - dt);
    if (game.levelFlash > 0) game.levelFlash = Math.max(0, game.levelFlash - dt);
  }
  function openPreview(classId) {
    if (game.state !== 'MENU' && game.state !== 'PREVIEW') return null;
    return startPreview(classId);
  }

  function gotoMenu() {
    stopLoop();
    game.state = 'MENU';
    game.player = null;
    game.enemies = [];
    game.projectiles = [];
    game.orbs = [];
    game.hazards = [];
    game.corpses = [];
    game.skillZones = [];
    game.elementZones = [];
    game.preview = null;
    RG.ui.renderMenu();
    RG.ui.showScreen('menu');
    RG.audio.play('back');
    render();
    startLoop();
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

  /* =====================================================
   * 图鉴：开局禁用藏品 / 诅咒
   * ===================================================== */
  function openCodex() {
    if (game.state !== 'MENU' && game.state !== 'CODEX') return;
    stopLoop();
    game.state = 'CODEX';
    if (RG.ui.renderCodex) RG.ui.renderCodex('collectible');
    RG.ui.showScreen('codex');
    RG.audio.play('tap');
    render();
  }

  function closeCodex() {
    if (game.state !== 'CODEX') return;
    gotoMenu();
  }

  function toggleCodexBan(kind, id) {
    if (game.state !== 'MENU' && game.state !== 'CODEX') return null;
    const res = RG.Save.toggleBan(kind, id);
    if (!res.ok) {
      const msg = res.reason === 'locked' ? '未解锁条目不能禁用'
        : (res.reason === 'limit' ? '每类最多禁用 3 个' : '无法禁用该条目');
      RG.ui.toast(msg);
      RG.audio.play('deny');
      return res;
    }
    RG.ui.toast((res.banned ? '已禁用' : '已取消禁用') + '：' + (kind === 'curse' ? '诅咒' : '藏品'));
    RG.audio.play(res.banned ? 'cursePick' : 'tap');
    if (game.state === 'CODEX' && RG.ui.renderCodex) RG.ui.renderCodex();
    if (game.state === 'MENU') RG.ui.renderMenu();
    else if (RG.ui.renderCodexPreview) RG.ui.renderCodexPreview();
    return res;
  }
  function togglePause() {
    if (game.state === 'PREVIEW') { closePreview(); return; }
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
    openCodex: openCodex, closeCodex: closeCodex, toggleCodexBan: toggleCodexBan,
    unlockSigil: unlockSigil,
    selectClass: selectClass, rerollClass: rerollClass,
    confirmClass: startRun, startRun: startRun, chooseDifficulty: chooseDifficulty, chooseMode: chooseMode,
    chooseCard: chooseCard, rerollOffers: rerollOffers, skipOffer: skipOffer,
    lockCard: lockCard, replaceWith: replaceWith,
    buyShopItem: buyShopItem, closeShop: closeShop,
    chooseRoute: chooseRoute, chooseEvent: chooseEvent, eventOptionUsable: eventOptionUsable,
    caravanBack: caravanBack, leaveCaravan: leaveCaravan,
    bloodCurseChance: bloodCurseChance, hasActiveSkill: hasActiveSkill,
    openPreview: openPreview, closePreview: closePreview, previewClass: startPreview,
    previewSkill: function (id) { return previewEquipSkill(id, true); },
    previewPickSkill: function (id) { return previewEquipSkill(id, false); },
    previewAffinity: previewAffinity,
    previewBossSkill: previewBossSkill,
    togglePause: togglePause, resume: resume, castSkill: castSkill,
    saveRun: saveRun, loadRun: loadRun,
    openAssembly: openAssembly, confirmAssembly: confirmAssembly,
    cancelAssembly: cancelAssembly, discardAssembly: discardAssembly,
    chooseAssemblyCandidate: chooseAssemblyCandidate
  };

  /* 供测试使用的最小接口 */
  RG.sim = {
    game: game, simulate: simulate, startRun: startRun, startWave: startWave,
    openLevelUp: openLevelUp, checkLevelUp: checkLevelUp, finish: finish, render: render,
    simulatePreview: simulatePreview, preview: startPreview,
    resize: resize, rebindLoop: rebindLoop,
    openRoute: openRoute, makeRouteOptions: makeRouteOptions, openEvent: openEvent,
    pickEvent: pickEvent, canDestroyEvent: canDestroyEvent,
    routeDue: routeDue, autoAdvanceWave: autoAdvanceWave, updateWave: updateWave,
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
