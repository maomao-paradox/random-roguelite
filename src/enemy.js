/* =========================================================
 * enemy.js — 敌人实体、波次生成、AI 与受击（第 11 节）
 * ========================================================= */
window.RG = window.RG || {};

RG.enemy = (function () {
  const U = RG.U;
  const C = RG.CFG;

  function unlockedTypes(wave) {
    const idx = Math.min(wave, RG.ENEMY_UNLOCK.length - 1);
    return RG.ENEMY_UNLOCK[Math.max(1, idx)] || ['slime'];
  }

  function isBossWave(wave) { return wave % C.bossEvery === 0; }

  function build(type, wave, opts) {
    opts = opts || {};
    const def = RG.ENEMIES[type];
    const hpMul = Math.pow(C.enemyHpGrowth, wave - 1);
    const atkMul = Math.pow(C.enemyAtkGrowth, wave - 1);

    let hp = def.hp * hpMul;
    let atk = def.atk * atkMul;
    let speed = def.speed;
    let r = def.radius;
    let defense = def.defense || 0;

    if (opts.elite) {
      if (opts.elite === 'frenzy') speed *= 1.0;
      if (opts.elite === 'tough') hp *= 2.5;
      if (opts.elite === 'swift') speed *= 1.6;
    }
    if (opts.boss) {
      hp *= C.bossHpMult;
      atk *= C.bossAtkMult;
      r = Math.max(r, 40);
    }
    if (opts.corrupt) {
      hp *= C.curseEliteMult;
      atk *= C.curseEliteMult;
      r = Math.max(r, def.radius * 1.25);
    }
    if (opts.small) {
      hp *= 0.35;
      atk *= 0.7;
      r = Math.max(9, r * 0.65);
    }

    const e = {
      id: U.uid('en'), type: type, name: def.name,
      hp: Math.round(hp), maxHp: Math.round(hp), atk: atk,
      speed: speed, exp: def.exp, r: r, color: def.color, shape: def.shape,
      ai: def.ai, keep: def.keep || 250, defense: defense,
      pos: { x: 0, y: 0 }, vel: { x: 0, y: 0 },
      flash: 0, slowPct: 0, slowTimer: 0, attackTimer: 0, castTimer: 0,
      phase: Math.random() * Math.PI * 2, spawnT: 0.35,
      elite: opts.elite || null, boss: !!opts.boss, corrupt: !!opts.corrupt,
      dead: false, hitTimer: 0
    };
    return e;
  }

  /* ---------- 波次：生成队列（11.2 / 11.3 / 11.4） ---------- */
  function prepareWave(game, wave) {
    const count = C.waveBaseCount + Math.floor(wave * C.waveCountPer);
    const pool = unlockedTypes(wave);
    const queue = [];

    for (let i = 0; i < count; i++) {
      const type = U.pick(pool);
      queue.push({ delay: i * C.spawnInterval, spec: { type: type } });
    }

    /* 精英词缀：波次 ≥ 4 起每波 1 只 */
    if (wave >= C.eliteFromWave) {
      const affix = U.pick(RG.ELITES).id;
      queue.push({ delay: (count + 0.5) * C.spawnInterval, spec: { type: U.pick(pool), elite: affix } });
    }

    /* Boss：每 5 波 */
    let boss = null;
    if (isBossWave(wave)) {
      boss = true;
      queue.push({ delay: (count + 1.5) * C.spawnInterval, spec: { type: 'heavy', boss: true } });
    }

    /* 诅咒阈值触发的堕落精英 */
    let corrupt = null;
    if (game.pendingCorrupt) {
      corrupt = true;
      queue.push({ delay: (count + 2.5) * C.spawnInterval, spec: { type: U.pick(pool), corrupt: true } });
      game.pendingCorrupt = false;
    }

    return { queue: queue, count: count + (boss ? 1 : 0) + (corrupt ? 1 : 0) + (wave >= C.eliteFromWave ? 1 : 0) };
  }

  function edgeSpawn(game, cam) {
    const v = game.view || { w: 1280, h: 720 };
    const margin = 70;
    const side = U.randInt(0, 3);
    const halfW = v.w / 2 + margin;
    const halfH = v.h / 2 + margin;
    let x = 0, y = 0;
    if (side === 0) { x = U.randFloat(-halfW, halfW); y = -halfH; }
    else if (side === 1) { x = halfW; y = U.randFloat(-halfH, halfH); }
    else if (side === 2) { x = U.randFloat(-halfW, halfW); y = halfH; }
    else { x = -halfW; y = U.randFloat(-halfH, halfH); }
    return { x: cam.x + x, y: cam.y + y };
  }

  function spawn(game, spec) {
    const e = build(spec.type, game.wave, spec);
    const pos = edgeSpawn(game, game.camera);
    e.pos.x = pos.x;
    e.pos.y = pos.y;
    game.enemies.push(e);
    RG.fx.ring(pos.x, pos.y, 26, RG.RARITY.rare.color);
    /* Boss 的音效由波次开场统一播，这里只给精英 / 堕落一个入场提示 */
    if (!e.boss && (e.corrupt || e.elite)) RG.audio.play('elite');
    return e;
  }

  /* ---------- 受击 ---------- */
  function hit(e, dmg, game, opts) {
    opts = opts || {};
    if (e.dead) return;
    e.hp -= dmg;
    e.flash = 0.06;
    e.hitTimer = 0.1;
    if (!opts.silent) {
      RG.fx.text(e.pos.x + U.randFloat(-6, 6), e.pos.y - e.r - 6,
        String(Math.round(dmg)), opts.crit ? RG.PAL.gold : (opts.color || RG.PAL.text),
        opts.crit ? 24 : 18, opts.crit);
      RG.audio.play(opts.crit ? 'crit' : 'hit');
    }
    if (opts.crit) RG.fx.shakeHit(3);
    /* 顿帧 */
    if (!opts.fromReflect) game.hitstop = C.hitStop;

    if (e.hp <= 0) die(e, game);
  }

  function die(e, game) {
    if (e.dead) return;
    e.dead = true;
    game.kills++;
    game.eliteKills = (game.eliteKills || 0) + (e.elite || e.corrupt || e.boss ? 1 : 0);

    /* 金币 */
    const gold = Math.round(U.randInt(C.goldPerKill[0], C.goldPerKill[1]) * (e.boss ? 12 : 1) *
      (game.player ? game.player.flags.goldMult : 1));
    if (game.player) game.player.gold += gold;
    if (gold > 0) RG.fx.text(e.pos.x, e.pos.y - e.r - 22, '+' + gold + ' 金', RG.PAL.gold, 13);

    /* 经验球 */
    const expValue = Math.round(e.exp * (1 + C.expPerWaveBonus * game.wave) *
      (e.boss ? 6 : 1) * (game.player ? game.player.flags.expMult : 1));
    game.orbs.push({
      x: e.pos.x, y: e.pos.y, vx: U.randFloat(-40, 40), vy: U.randFloat(-40, 40),
      value: expValue, life: 16, r: 4
    });

    /* 粒子 */
    RG.fx.burst(e.pos.x, e.pos.y, e.color, e.boss ? 18 : 9, e.r);
    RG.audio.play(e.boss ? 'bossDown' : 'kill');

    /* 分裂词缀 */
    if (e.elite === 'split' && !e.boss) {
      for (let i = 0; i < 2; i++) {
        const child = build(e.type, game.wave, { small: true });
        child.pos.x = e.pos.x + U.randFloat(-18, 18);
        child.pos.y = e.pos.y + U.randFloat(-18, 18);
        game.enemies.push(child);
      }
    }

    /* Boss：额外一次三选一 */
    if (e.boss) {
      game.pendingPicks += 1;
      RG.ui.toast('Boss 击破：额外一次三选一');
      RG.fx.ring(e.pos.x, e.pos.y, 90, RG.PAL.legend);
    }

    /* 堕落精英：传说保底 */
    if (e.corrupt) {
      game.pendingLegend += 1;
      RG.ui.toast('堕落精英已陨落：下次三选一保底传说');
      RG.fx.ring(e.pos.x, e.pos.y, 70, RG.PAL.legend);
      RG.fx.curseFlash();
    }
  }

  function applySlow(e, pct, dur) {
    if (pct > e.slowPct) { e.slowPct = pct; }
    e.slowTimer = Math.max(e.slowTimer, dur);
  }

  /* ---------- AI ---------- */
  function updateAll(game, dt) {
    const p = game.player;
    for (let i = 0; i < game.enemies.length; i++) {
      const e = game.enemies[i];
      if (e.dead) continue;
      updateOne(e, game, p, dt);
    }
  }

  function updateOne(e, game, p, dt) {
    if (e.flash > 0) e.flash -= dt;
    if (e.hitTimer > 0) e.hitTimer -= dt;
    if (e.spawnT > 0) e.spawnT -= dt;
    if (e.attackTimer > 0) e.attackTimer -= dt;
    if (e.castTimer > 0) e.castTimer -= dt;
    if (e.slowTimer > 0) {
      e.slowTimer -= dt;
      if (e.slowTimer <= 0) e.slowPct = 0;
    }

    const dx = p.pos.x - e.pos.x;
    const dy = p.pos.y - e.pos.y;
    const d = Math.hypot(dx, dy) || 1;
    const nx = dx / d, ny = dy / d;
    const speed = e.speed * (1 - e.slowPct);

    if (e.ai === 'chase') {
      e.pos.x += nx * speed * dt;
      e.pos.y += ny * speed * dt;
    } else if (e.ai === 'weave') {
      e.phase += dt * 3.2;
      const px = -ny, py = nx;
      e.pos.x += (nx * 0.75 + px * Math.sin(e.phase) * 0.65) * speed * dt;
      e.pos.y += (ny * 0.75 + py * Math.sin(e.phase) * 0.65) * speed * dt;
    } else if (e.ai === 'kite') {
      const keep = e.keep;
      if (d < keep - 40) {
        e.pos.x -= nx * speed * dt;
        e.pos.y -= ny * speed * dt;
      } else if (d > keep + 40) {
        e.pos.x += nx * speed * dt;
        e.pos.y += ny * speed * dt;
      } else {
        e.phase += dt * 2;
        e.pos.x += -ny * Math.sin(e.phase) * speed * 0.5 * dt;
        e.pos.y += nx * Math.sin(e.phase) * speed * 0.5 * dt;
      }
      /* 远程攻击 */
      if (d < game.view.h * 0.9 && e.castTimer <= 0) {
        const cd = e.type === 'mage' ? 2 : 1.6;
        e.castTimer = cd;
        RG.audio.play('enemyShot');
        RG.proj.spawnEnemyShot(e, game, Math.atan2(dy, dx));
      }
    }

    /* 接触攻击 */
    if (d < e.r + RG.CFG.playerRadius + 2) {
      if (e.attackTimer <= 0) {
        e.attackTimer = RG.CFG.enemyAttackInterval;
        RG.player.takeDamage(p, e.atk, game, e);
        /* 轻微击退玩家，避免贴脸卡死 */
        p.pos.x -= nx * 6;
        p.pos.y -= ny * 6;
      }
      if (e.ai !== 'kite') {
        e.pos.x -= nx * speed * 0.6 * dt;
        e.pos.y -= ny * speed * 0.6 * dt;
      }
    }
  }

  return {
    build: build, prepareWave: prepareWave, spawn: spawn, hit: hit, die: die,
    updateAll: updateAll, applySlow: applySlow, unlockedTypes: unlockedTypes, isBossWave: isBossWave
  };
})();
