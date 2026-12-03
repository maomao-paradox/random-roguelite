/* =========================================================
 * crate.js — 场景补给箱：静止不动，玩家站在范围内持续 5 秒开启，离开即重置
 * 不进入 game.enemies，因此不追击、不给经验、不计击杀、不被敌人攻击，也不能被攻击。
 * ========================================================= */
window.RG = window.RG || {};

RG.crate = (function () {
  const U = RG.U;

  function cfg() { return RG.CFG.crate; }

  function build(wave) {
    const C = cfg();
    return {
      id: U.uid('crate'), crate: true, type: 'crate', name: RG.i18n && RG.i18n.lang === 'en' ? 'Supply Crate' : '补给箱',
      hp: 0, maxHp: 0, defense: 0, r: C.radius,
      pos: { x: 0, y: 0 }, vel: { x: 0, y: 0 },
      flash: 0, hitTimer: 0, spawnT: 0.4, dead: false,
      holdT: 0, openTime: C.openTime, inRange: false, hinted: false, justOpened: 0
    };
  }

  function alive(game) {
    return (game.crates || []).filter(function (c) { return !c.dead; });
  }

  /* 找一个不与墙体 / 其他箱子重叠的落点 */
  function findSpot(game, cx, cy, minD, maxD, r) {
    for (let i = 0; i < 24; i++) {
      const a = U.randFloat(0, Math.PI * 2);
      const d = U.randFloat(minD, maxD);
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d;
      if (RG.wall && !RG.wall.isClear(game, x, y, r + 10)) continue;
      const crates = game.crates || [];
      let blocked = false;
      for (let j = 0; j < crates.length; j++) {
        const c = crates[j];
        if (!c.dead && U.dist(x, y, c.pos.x, c.pos.y) < r + c.r + 54) { blocked = true; break; }
      }
      if (!blocked) return { x: x, y: y };
    }
    return null;
  }

  /* 开局固定生成 initial 个箱子；后续波次只补差额 */
  function ensureInitial(game, count) {
    const C = cfg();
    if (!game.crates) game.crates = [];
    const p = game.player;
    const need = Math.max(0, (count || C.initial || 4) - alive(game).length);
    if (need <= 0) return 0;
    let made = 0;
    for (let i = 0; i < need; i++) {
      const c = build(1);
      const baseA = Math.PI * 2 / need * i + U.randFloat(-0.22, 0.22);
      const baseD = U.randFloat(260, 470);
      const spot = findSpot(game, p ? p.pos.x : 0, p ? p.pos.y : 0, 230, 500, c.r) ||
        { x: (p ? p.pos.x : 0) + Math.cos(baseA) * baseD, y: (p ? p.pos.y : 0) + Math.sin(baseA) * baseD };
      c.pos.x = spot.x;
      c.pos.y = spot.y;
      c.spawnT = 0.5 + i * 0.12;
      game.crates.push(c);
      RG.fx.ring(c.pos.x, c.pos.y, c.r + 10, '#B4885A');
      made++;
    }
    if (made > 0) RG.ui.toast('初始补给箱 ×' + made + '：站进范围，连续驻留 5 秒开启');
    return made;
  }

  /* 每波开场调用：按概率刷 1 个，同屏数量受 maxAlive 限制 */
  function maybeSpawn(game, wave) {
    const C = cfg();
    if (!game.crates) game.crates = [];
    const p = game.player;
    /* 玩家跑远后，留在身后的箱子在新波次清掉，避免长期占住同屏名额 */
    if (p) {
      game.crates = game.crates.filter(function (c) {
        return !c.dead && U.dist(c.pos.x, c.pos.y, p.pos.x, p.pos.y) < C.despawnDist;
      });
    }
    if (alive(game).length >= C.maxAlive) return null;
    if (!U.chance(C.chance)) return null;

    const c = build(wave);
    const spot = findSpot(game, p ? p.pos.x : 0, p ? p.pos.y : 0, C.spawnMin, C.spawnMax, c.r);
    if (!spot) return null;
    c.pos.x = spot.x;
    c.pos.y = spot.y;
    game.crates.push(c);
    RG.fx.ring(c.pos.x, c.pos.y, c.r + 10, '#B4885A');
    RG.ui.toast('发现补给箱：站进范围，连续驻留 5 秒开启');
    return c;
  }

  /* 补给箱不再是攻击目标：保留空实现，避免旧调用点报错 */
  function nearest() { return null; }
  function hit() { return 0; }

  /* 开启：原地强制获得随机藏品 / 诅咒，没有三选一、不能跳过 */
  function open(game, c) {
    if (c.dead) return null;
    c.dead = true;
    c.justOpened = 1;
    c.holdT = c.openTime;
    RG.fx.burst(c.pos.x, c.pos.y, '#B4885A', 12, c.r);
    RG.fx.burst(c.pos.x, c.pos.y, '#F3E3C4', 6, c.r);
    RG.fx.ring(c.pos.x, c.pos.y, c.r + 16, RG.PAL.gold);
    RG.audio.play('open');
    game.shake = Math.max(game.shake || 0, 2);

    const p = game.player;
    if (!p) return null;

    const C = cfg();
    const loot = RG.reward.grantSpecial(game, { drop: C.drop, source: 'crate' });
    if (!loot) {
      RG.ui.toast('补给箱已空：能拿的藏品都已收集');
      return null;
    }

    if (loot.isCurse) {
      RG.ui.toast('箱子开启：强制获得诅咒「' + loot.item.name + '」· 当前 ' + p.curseStacks + ' 层');
      RG.fx.text(c.pos.x, c.pos.y - 30, (RG.i18n && RG.i18n.lang === 'en' ? 'Curse: ' : '诅咒：') + loot.item.name, RG.PAL.neg, 15, true);
    } else {
      RG.ui.toast('箱子开启：获得收藏品「' + loot.item.name + '」');
      RG.fx.text(c.pos.x, c.pos.y - 30, (RG.i18n && RG.i18n.lang === 'en' ? 'Collectible: ' : '藏品：') + loot.item.name, RG.PAL.gold, 15, true);
    }
    game.timeline.push({ level: p.level, text: RG.i18n && RG.i18n.lang === 'en' ? ((loot.isCurse ? '(Curse) ' : '') + 'Opened Supply Crate · Got "' + loot.item.name + '"') : ((loot.isCurse ? '（诅咒）' : '') + '开启补给箱 · 获得「' + loot.item.name + '」') });
    if (game.timeline.length > 60) game.timeline.shift();
    return loot;
  }

  /* 兼容旧接口：不再有击破，直接按开启结算 */
  function shatter(game, c) { return open(game, c); }

  function hitInRadius() { /* 箱子不可被范围伤害影响 */ }
  function hitInCone() { /* 箱子不可被扇形伤害影响 */ }

  function update(game, dt) {
    const list = game.crates || [];
    const p = game.player;
    const C = cfg();
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      if (c.dead) continue;
      if (c.flash > 0) c.flash = Math.max(0, c.flash - dt);
      if (c.justOpened > 0) c.justOpened = Math.max(0, c.justOpened - dt);
      if (c.spawnT > 0) c.spawnT = Math.max(0, c.spawnT - dt);
      if (!p || p.dead) { c.holdT = 0; c.inRange = false; continue; }

      const d = U.dist(p.pos.x, p.pos.y, c.pos.x, c.pos.y);
      c.inRange = d <= C.openRange + c.r;
      if (c.inRange) {
        if (!c.hinted) {
          c.hinted = true;
          RG.ui.toast('正在开启补给箱：保持驻留 ' + C.openTime + ' 秒');
        }
        c.holdT += dt;
        if (c.holdT >= C.openTime) {
          c.holdT = C.openTime;
          open(game, c);
        }
      } else {
        /* 离开范围（哪怕只离开一帧）立即清零 */
        c.holdT = 0;
        c.hinted = false;
      }
    }
    if (list.length && list.filter(function (c) { return !c.dead; }).length !== list.length) {
      game.crates = list.filter(function (c) { return !c.dead; });
    }
  }

  return {
    build: build, maybeSpawn: maybeSpawn, nearest: nearest, hit: hit, open: open, shatter: shatter,
    hitInRadius: hitInRadius, hitInCone: hitInCone, update: update, alive: alive,
    ensureInitial: ensureInitial
  };
})();
