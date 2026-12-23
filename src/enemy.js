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

  /* 普通怪的精英概率随波次线性增长，封顶在 CFG.eliteChanceMax；
     每波仍保底 1 只词缀精英，深波则由概率额外产出。 */
  function eliteChanceForWave(wave) {
    if (wave < C.eliteFromWave) return 0;
    return Math.min(C.eliteChanceMax,
      C.eliteChanceBase + (wave - C.eliteFromWave) * C.eliteChancePerWave);
  }

  /* 每局重新洗牌；新一轮的第一个不与上一轮末尾重复。
     没有洗牌结果时回退到固定 BOSS_ORDER，方便旧调用与无头测试。 */
  function makeBossOrder(prevLast) {
    const order = U.shuffle(RG.BOSS_ORDER);
    if (prevLast && order.length > 1 && order[0] === prevLast) {
      const j = 1 + Math.floor(Math.random() * (order.length - 1));
      const t = order[0]; order[0] = order[j]; order[j] = t;
    }
    return order;
  }

  /* 普通 Boss 波：每 25 波多 1 只 Boss，兵种在本波内不重复，最多覆盖 6 种原型 */
  function bossCountForWave(wave) {
    if (!isBossWave(wave)) return 0;
    const extra = Math.floor(wave / (C.bossExtraEvery || 25));
    return Math.min(RG.BOSS_ORDER.length, 1 + extra);
  }

  function bossTypesForWave(wave, game) {
    if (!isBossWave(wave)) return [];
    const idx = Math.max(0, Math.round(wave / C.bossEvery) - 1);
    let order = (game && game.bossOrder && game.bossOrder.length)
      ? game.bossOrder : RG.BOSS_ORDER;

    if (game && game.bossOrder && game.bossOrder.length) {
      /* 一轮 6 个用完后重新洗牌，跨轮不立刻重复 */
      const cycle = Math.floor(idx / order.length) + 1;
      game.bossCycle = game.bossCycle || 1;
      while (game.bossCycle < cycle) {
        const prevLast = order[order.length - 1];
        order = makeBossOrder(prevLast);
        game.bossOrder = order;
        game.bossCycle += 1;
      }
    }

    const count = bossCountForWave(wave);
    const start = idx % order.length;
    const out = [];
    for (let off = 0; off < order.length && out.length < count; off++) {
      const type = order[(start + off) % order.length];
      if (out.indexOf(type) < 0) out.push(type);
    }
    return out;
  }

  function bossTypeForWave(wave, game) {
    const list = bossTypesForWave(wave, game);
    return list.length ? list[0] : null;
  }

  /* 精英狩猎固定至少 2 个不同 Boss；随机从本局 Boss 顺序里抽，不消耗普通 Boss 波的顺序 */
  function huntBossTypes(game, n) {
    const base = (game && game.bossOrder && game.bossOrder.length)
      ? game.bossOrder.slice() : RG.BOSS_ORDER.slice();
    RG.BOSS_ORDER.forEach(function (t) { if (base.indexOf(t) < 0) base.push(t); });
    const shuffled = U.shuffle(base);
    const want = Math.max(2, Math.floor(n || C.huntBossCount || 2));
    const out = [];
    shuffled.forEach(function (t) {
      if (out.length < want && out.indexOf(t) < 0) out.push(t);
    });
    return out;
  }

  function difficultyOf(game) {
    const list = RG.DIFFICULTIES || [];
    let diff = null;
    if (game && game.difficultyId) {
      diff = list.filter(function (d) { return d.id === game.difficultyId; })[0] || null;
    }
    if (!diff && game && game.difficulty) diff = game.difficulty;
    if (!diff) diff = list[0] || null;
    return diff || {
      id: 'normal', name: '普通', baseCount: C.waveBaseCount,
      countCap: C.waveCountCap, statMult: 1
    };
  }

  function waveBaseCount(wave, game) {
    const diff = difficultyOf(game);
    const cap = diff.countCap || C.waveCountCap;
    return Math.min(cap,
      diff.baseCount + Math.floor(Math.max(0, wave - 1) * C.waveCountPer));
  }
  function build(type, wave, opts) {
    opts = opts || {};
    const def = RG.ENEMIES[type];
    const bossDef = opts.boss ? (RG.BOSSES[type] || RG.BOSSES.heavy) : null;
    let guardDef = opts.guard ? (RG.CARAVAN_GUARDS[type] || null) : null;
    if (guardDef && opts.guardVariant && RG.CARAVAN_GUARD_VARIANTS && RG.CARAVAN_GUARD_VARIANTS[opts.guardVariant]) {
      const variant = RG.CARAVAN_GUARD_VARIANTS[opts.guardVariant];
      guardDef = Object.assign({}, guardDef, variant);
      const selected = {};
      (variant.skillIds || guardDef.skillIds || []).forEach(function (id) {
        const sk = (variant.skills && variant.skills[id]) || (RG.CARAVAN_GUARDS[type].skills || {})[id];
        if (sk) selected[id] = sk;
      });
      guardDef.skills = selected;
    }
    const hpMul = Math.pow(C.enemyHpGrowth, wave - 1);
    const atkMul = Math.pow(C.enemyAtkGrowth, wave - 1);
    const lateWave = Math.max(0, wave - C.enemyLateFromWave);
    const lateHp = 1 + lateWave * C.enemyLateHpPerWave;
    const lateAtk = 1 + lateWave * C.enemyLateAtkPerWave;

    let hp = def.hp * hpMul * lateHp;
    let atk = def.atk * atkMul * lateAtk;
    let speed = def.speed;
    let r = def.radius;
    let defense = def.defense || 0;
    let attackInterval = C.enemyAttackInterval;

    if (opts.elite) {
      if (opts.elite === 'frenzy') attackInterval *= 0.67;   // 攻速 +50%
      if (opts.elite === 'tough') hp *= 2.5;
      if (opts.elite === 'swift') speed *= 1.6;
    }
    if (guardDef) {
      hp *= guardDef.hpMult;
      atk *= guardDef.atkMult;
      defense += guardDef.defense || 0;
      speed = guardDef.speed || speed;
      r = Math.max(r, guardDef.radius || r);
    }
    if (opts.boss && bossDef) {
      hp *= bossDef.hpMult;
      atk *= bossDef.atkMult;
      defense += bossDef.defense;
      speed = bossDef.speed;
      r = Math.max(r, bossDef.radius);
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

    /* 精英狩猎：所有怪物（含精英与 Boss）属性 x1.5 */
    if (opts.statMult) {
      hp *= opts.statMult;
      atk *= opts.statMult;
      defense *= opts.statMult;
    }

    const skillDef = bossDef || guardDef;
    const e = {
      id: U.uid('en'), type: type, name: skillDef ? skillDef.name : def.name,
      hp: Math.round(hp), maxHp: Math.round(hp), atk: atk,
      speed: speed, exp: def.exp * (skillDef ? skillDef.expMult || 1 : 1), r: r,
      color: skillDef ? skillDef.color : def.color, shape: def.shape,
      ai: def.ai, keep: (guardDef && guardDef.keep) || def.keep || 250, defense: defense,
      attackInterval: attackInterval,
      pos: { x: 0, y: 0 }, vel: { x: 0, y: 0 },
      weak: (skillDef && skillDef.weak) || def.weak || null,
      resist: (skillDef && skillDef.resist) || def.resist || null,
      flash: 0, slowPct: 0, slowTimer: 0, attackTimer: 0, castTimer: 0,
      burnTimer: 0, burnDps: 0, burnTick: 0, shockTimer: 0, shockAmt: 0,
      phase: Math.random() * Math.PI * 2, spawnT: 0.35,
      elite: opts.elite || (guardDef ? 'caravan' : null), boss: !!opts.boss, corrupt: !!opts.corrupt,
      routeElite: !!opts.routeElite, huntBoss: !!opts.huntBoss, guard: !!guardDef,
      dead: false, hitTimer: 0, markTimer: 0, markAmt: 0,
      bossDef: skillDef, bossTitle: bossDef ? bossDef.title : '',
      guardAnchor: null, formationSide: opts.formationSide || 0,
      atkBase: atk, speedBase: speed, hasteTimer: 0, hasteMult: 1,
      linkBossId: null, armorLayers: 0, armorTimer: 0, armorPlateHp: 0,
      raiseBuffTimer: 0, phantom: !!opts.phantom, cloneOf: opts.cloneOf || null,
      noLoot: !!opts.noLoot, rootTimer: 0, cageId: null, engulfDamage: 0
    };
    const boneArmor = bossDef && bossDef.boneArmor;
    if (boneArmor) {
      e.armorLayers = boneArmor.layers || 0;
      e.armorMaxLayers = boneArmor.maxLayers || boneArmor.layers || 4;
      e.armorDrPerLayer = boneArmor.drPerLayer || 0.1;
      e.armorPlatePct = boneArmor.plateHpPct || 0.14;
      e.armorPlateMax = e.maxHp * e.armorPlatePct;
      e.armorPlateHp = e.armorPlateMax;
      e.armorTimer = 0;
    }
    /* Boss 与商队精英共用技能状态机（预警 / 生效 / 冷却） */
    if ((opts.boss && bossDef) || guardDef) {
      e.bossState = {
        phase: 'idle', cur: null, timer: 0, total: 0,
        cd: skillDef.firstDelay || RG.CFG.bossSkills.firstDelay, dir: 0, travelled: 0, hitDone: false,
        summoned: [], enraged: false, fxTimer: 0,
        castCount: 0, lastSkill: null, targets: [], origin: { x: 0, y: 0 }, hits: 0
      };
    }
    return e;
  }

  /* ---------- 波次：生成队列（11.2 / 11.3 / 11.4） ---------- */
  function prepareWave(game, wave) {
    const diff = difficultyOf(game);
    const diffStat = diff.statMult || 1;
    const baseCount = waveBaseCount(wave, game);
    const pool = unlockedTypes(wave);
    const queue = [];
    const eliteChance = eliteChanceForWave(wave);
    let waveElites = 0;

    /* 路线「精英狩猎」：总数 = 普通波数量 x1.5，至少 2 个不同 Boss + 3 个非 Boss 兵种精英 */
    if (game && game.routeElite) {
      const total = Math.max(5, Math.round(baseCount * (C.huntCountMult || 1.5)));
      const bossCount = Math.max(2, Math.floor(C.huntBossCount || 2));
      const eliteCount = Math.max(3, Math.floor(C.huntEliteCount || 3));
      const normalCount = Math.max(1, total - bossCount - eliteCount);
      const bossTypes = huntBossTypes(game, bossCount);
      let elitePool = pool.filter(function (t) { return bossTypes.indexOf(t) < 0; });
      if (!elitePool.length) elitePool = pool.slice();
      const statMult = (C.huntStatMult || 1.5) * diffStat;

      for (let i = 0; i < normalCount; i++) {
        queue.push({ delay: i * C.spawnInterval, spec: { type: U.pick(pool), statMult: statMult } });
      }
      const eliteTypes = [];
      for (let i = 0; i < eliteCount; i++) {
        /* 优先让 3 只精英彼此不同兵种；低波池子不够时才允许重复 */
        let available = elitePool.filter(function (t) { return eliteTypes.indexOf(t) < 0; });
        const etype = U.pick(available.length ? available : elitePool);
        eliteTypes.push(etype);
        queue.push({
          delay: (normalCount + i) * C.spawnInterval,
          spec: {
            type: etype, elite: U.pick(RG.ELITES).id,
            routeElite: i === 0, statMult: statMult
          }
        });
      }
      for (let i = 0; i < bossCount; i++) {
        queue.push({
          delay: (normalCount + eliteCount + 1.5 + i * 1.5) * C.spawnInterval,
          spec: {
            type: bossTypes[i] || U.pick(RG.BOSS_ORDER),
            boss: true, huntBoss: true, statMult: statMult
          }
        });
      }
      game.routeElite = false;
      return {
        queue: queue, count: queue.length, boss: bossTypes[0] || null, bosses: bossTypes,
        baseCount: baseCount, waveElites: eliteCount, eliteChance: 0,
        hunt: true, huntTotal: total, huntStatMult: statMult,
        huntBossCount: bossCount, huntEliteCount: eliteCount, huntNormalCount: normalCount,
        difficulty: diff.id, statMult: statMult
      };
    }

    for (let i = 0; i < baseCount; i++) {
      const spec = { type: U.pick(pool), statMult: diffStat };
      /* 概率精英只加词缀，不额外占普通怪名额，避免高波数量失控 */
      if (eliteChance > 0 && U.chance(eliteChance)) {
        spec.elite = U.pick(RG.ELITES).id;
        spec.waveElite = true;
        waveElites++;
      }
      queue.push({ delay: i * C.spawnInterval, spec: spec });
    }

    /* 精英词缀：波次 ≥ 4 起每波保底 1 只；额外数量交给概率 */
    if (wave >= C.eliteFromWave) {
      const affix = U.pick(RG.ELITES).id;
      queue.push({ delay: (baseCount + 0.5) * C.spawnInterval, spec: { type: U.pick(pool), elite: affix, statMult: diffStat } });
    }

    /* Boss：普通 Boss 波按每 25 波 +1 只，兵种本波内不重复 */
    const bossTypes = bossTypesForWave(wave, game);
    bossTypes.forEach(function (type, i) {
      queue.push({
        delay: (baseCount + 1.5 + i * 1.5) * C.spawnInterval,
        spec: { type: type, boss: true, statMult: diffStat }
      });
    });


    /* 诅咒阈值触发的堕落精英 */
    let corrupt = null;
    if (game.pendingCorrupt) {
      corrupt = true;
      queue.push({ delay: (baseCount + 2.5) * C.spawnInterval, spec: { type: U.pick(pool), corrupt: true, statMult: diffStat } });
      game.pendingCorrupt = false;
    }

    return {
      queue: queue,
      count: queue.length,
      boss: bossTypes[0] || null,
      bosses: bossTypes,
      baseCount: baseCount,
      waveElites: waveElites,
      eliteChance: eliteChance,
      difficulty: diff.id,
      statMult: diffStat,
      hunt: false
    };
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
    const diff = difficultyOf(game);
    const waveMult = game.waveStatMult || diff.statMult || 1;
    const finalSpec = (spec && spec.statMult === undefined)
      ? Object.assign({}, spec, { statMult: waveMult }) : spec;
    const e = build(finalSpec.type, game.wave, finalSpec);
    const pos = edgeSpawn(game, game.camera);
    e.pos.x = pos.x;
    e.pos.y = pos.y;
    if (RG.wall) RG.wall.resolveCircle(e, e.r, game);
    game.enemies.push(e);
    RG.fx.ring(pos.x, pos.y, 26, RG.RARITY.rare.color);
    /* Boss 的音效由波次开场统一播，这里只给精英 / 堕落一个入场提示 */
    if (!e.boss && (e.corrupt || e.elite)) RG.audio.play('elite');
    return e;
  }

  /* ---------- 受击 ---------- */
  function hit(e, dmg, game, opts) {
    opts = opts || {};
    /* 补给箱不是敌人：走箱子的受击/击破分支，不计击杀、不掉经验 */
    if (e.crate) return RG.crate.hit(e, dmg, game, opts);
    if (e.dead) return 0;
    const hpBefore = Math.max(0, e.hp);
    /* 猎手印记：被标记的目标额外吃易伤 */
    if (e.markTimer > 0 && e.markAmt > 0) dmg = Math.round(dmg * (1 + e.markAmt));
    /* 感电：下一次受伤放大，雷元素命中后施加 */
    if (e.shockTimer > 0 && e.shockAmt > 0) dmg = Math.round(dmg * (1 + e.shockAmt));

    const st = e.bossState;
    if (st && st.airTimer > 0 && opts.melee) {
      RG.fx.text(e.pos.x, e.pos.y - e.r - 18, RG.i18n && RG.i18n.lang === 'en' ? 'Airborne Dodge' : '升空闪避', RG.PAL.mana, 13, true);
      return 0;
    }

    /* 铁壁：只挡正面扇区；累计打破阈值后破盾硬直 */
    if (st && st.phase === 'guard' && st.guardCfg) {
      const g = st.guardCfg;
      const from = (opts.fromX !== undefined && opts.fromY !== undefined)
        ? { x: opts.fromX, y: opts.fromY }
        : (game.player ? game.player.pos : e.pos);
      const fromDir = U.angleTo(e.pos.x, e.pos.y, from.x, from.y);
      const facing = U.angleTo(e.pos.x, e.pos.y,
        e.pos.x + Math.cos(st.dir || 0), e.pos.y + Math.sin(st.dir || 0));
      if (U.angleDiff(fromDir, facing) <= (g.frontArc || Math.PI) * 0.5) {
        const blocked = Math.max(0, Math.round(dmg * (g.frontReduction || 0.8)));
        dmg = Math.max(1, dmg - blocked);
        st.guardDamage = (st.guardDamage || 0) + blocked;
        RG.fx.text(e.pos.x, e.pos.y - e.r - 14, '格挡 ' + blocked, RG.PAL.mana, 13, true);
        if (st.guardDamage >= e.maxHp * (g.breakDamagePct || 0.2)) {
          endBossSkill(e, (g.cd || 12) * 0.6, 0.7);
          st.staggerTimer = 0.9;
          RG.ui.toast(e.name + ' 铁壁破碎，陷入硬直');
          RG.fx.ring(e.pos.x, e.pos.y, e.r + 26, RG.PAL.gold);
          RG.audio.play('crit');
        }
      }
    }

    /* 骨甲：按层数减伤，每层有独立护甲值；打空掉骨片 */
    if (e.armorLayers > 0 && e.armorPlateHp > 0) {
      const reduce = Math.min(0.65, e.armorLayers * (e.armorDrPerLayer || 0.12));
      const before = dmg;
      dmg = Math.max(1, Math.round(dmg * (1 - reduce)));
      e.armorPlateHp -= before;
      if (e.armorPlateHp <= 0) {
        e.armorLayers -= 1;
        e.armorPlateHp = e.maxHp * (e.armorPlatePct || 0.03);
        RG.fx.text(e.pos.x, e.pos.y - e.r - 20, RG.i18n && RG.i18n.lang === 'en' ? 'Bone Armor -1' : '骨甲 -1', RG.PAL.text, 13, true);
        if (e.armorLayers <= 0) {
          e.armorTimer = 0;
          RG.fx.ring(e.pos.x, e.pos.y, e.r + 20, RG.PAL.legend);
          const armorCfg = (e.bossDef && (e.bossDef.boneArmor || e.bossDef.armor)) || {};
          if (armorCfg.shardDrop) {
            spawnShard(e, game, armorCfg.shardDrop);
            RG.ui.toast(e.name + ' 骨甲尽碎，掉落骨片');
          }
        } else {
          spawnShard(e, game, 1);
        }
      }
    }

    /* 商队术士法阵联动：重装存活时获得少量减伤，重装倒下后立即失效 */
    if (e.guard && e.bossDef && e.bossDef.formationLink && game.enemies) {
      const link = e.bossDef.formationLink;
      const protectedBy = game.enemies.some(function (m) {
        return !m.dead && m.guard && m.type === link.sourceType;
      });
      if (protectedBy) dmg = Math.max(1, Math.round(dmg * (1 - (link.damageReduction || 0))));
    }

    /* 盾兵链接：只要还有活着的盾兵，Boss 本体减伤 */
    if (st && defOf(e).summon && defOf(e).summon.link && game.enemies) {
      let living = 0;
      for (let i = 0; i < game.enemies.length; i++) {
        const m = game.enemies[i];
        if (!m.dead && m.linkBossId === e.id) living++;
      }
      if (living > 0) {
        const dr = defOf(e).summon.link.bossDamageReduction || 0;
        dmg = Math.max(1, Math.round(dmg * (1 - dr)));
      }
    }

    /* 红线锁定：预警期间吃够伤害会打断本次狙击 */
    if (st && st.phase === 'telegraph') {
      const sk = (defOf(e).skills || {})[st.cur] || {};
      if (sk.interruptDamagePct) {
        st.interruptDamage = (st.interruptDamage || 0) + dmg;
        if (st.interruptDamage >= e.maxHp * sk.interruptDamagePct) {
          st.cancelSkill = true;
          RG.fx.text(e.pos.x, e.pos.y - e.r - 20, '狙击被打断', RG.PAL.gold, 14, true);
        }
      }
    }
    if (st && st.phase === 'engulf') e.engulfDamage = (e.engulfDamage || 0) + dmg;
    e.hp -= dmg;
    e.flash = 0.06;
    e.hitTimer = 0.1;
    if (!opts.silent) {
      RG.fx.text(e.pos.x + U.randFloat(-6, 6), e.pos.y - e.r - (opts.bonusHit ? 24 : 6),
        String(Math.round(dmg)), opts.color || RG.PAL.text,
        opts.crit ? 24 : 18, opts.crit);
      if (!opts.bonusHit) RG.audio.play(opts.crit ? 'crit' : 'hit');
    }
    if (opts.crit && !opts.bonusHit) RG.fx.shakeHit(3);
    /* 顿帧；持续中毒伤害不打断节奏 */
    if (!opts.fromReflect && !opts.fromPoison && !opts.fromBurn) game.hitstop = C.hitStop;

    const applied = Math.max(0, Math.min(dmg, hpBefore));
    if (e.hp <= 0) {
      die(e, game);
    } else if (applied > 0 && !opts.silent && opts.element && opts.attacker && opts.attacker === game.player) {
      applyElementStatus(e, opts.element, opts.statusPower || opts.skillPower || 1, game);
    }
    return applied;
  }

  function die(e, game) {
    if (e.dead) return;
    e.dead = true;
    if (e.noLoot) {
      RG.fx.burst(e.pos.x, e.pos.y, e.color, 10, e.r);
      if (game.player && game.player.cageId && e.cageBoneId === game.player.cageId) {
        game.player.cageId = null;
        game.player.cageLock = false;
      }
      return;
    }
    game.kills++;
    game.eliteKills = (game.eliteKills || 0) + (e.elite || e.corrupt || e.boss ? 1 : 0);
    /* 掠食本能：实际击杀后叠攻速 */
    if (game.player && RG.player.onKill) RG.player.onKill(game.player, e);
    /* 尸体：骷髅 Boss 的「亡者起身」会优先从这些位置召唤 */
    if (!e.boss && !e.phantom) {
      game.corpses = game.corpses || [];
      game.corpses.push({ x: e.pos.x, y: e.pos.y, type: e.type, life: 14 });
      if (game.corpses.length > 40) game.corpses.shift();
    }
    /* Boss 死亡后，它留下的牢笼 / 酸池 / 节点一并失效，避免残留锁死玩家 */
    if (e.boss) clearBossHazards(game, e.id);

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
        const child = build(e.type, game.wave, {
          small: true, statMult: game.waveStatMult || difficultyOf(game).statMult || 1
        });
        child.pos.x = e.pos.x + U.randFloat(-18, 18);
        child.pos.y = e.pos.y + U.randFloat(-18, 18);
        game.enemies.push(child);
      }
    }

    /* 路线「精英狩猎」：标记精英只掉藏品，不再附带诅咒 */
    if (e.routeElite) {
      const huntLoot = RG.reward.grantCollectible(game, 'routeElite');
      if (huntLoot) {
        RG.ui.toast('精英狩猎战利品：藏品「' + huntLoot.name + '」');
        RG.fx.text(e.pos.x, e.pos.y - e.r - 40, '藏品：' + huntLoot.name, RG.PAL.gold, 15, true);
        if (game.timeline) {
          game.timeline.push({
            level: game.player ? game.player.level : 1,
            text: '精英狩猎 · 获得藏品「' + huntLoot.name + '」'
          });
          if (game.timeline.length > 60) game.timeline.shift();
        }
      } else {
        RG.ui.toast('精英狩猎战利品：藏品已全部收集');
      }
    }

    /* Boss：额外一次三选一 + 强制掉落一份随机藏品 / 诅咒 */
    if (e.boss) {
      if (!game.firstBossDefeated) {
        game.firstBossDefeated = true;
        game.affinityEventPending = true;
        game.pendingPandoras = (game.pendingPandoras || 0) + 1;
        game.pendingPassivePandoras = (game.pendingPassivePandoras || 0) + 1;
      }
      game.pendingPicks += 1;
      RG.ui.toast('Boss 击破：额外一次三选一');
      RG.fx.ring(e.pos.x, e.pos.y, 90, RG.PAL.legend);

      const loot = e.huntBoss
        ? RG.reward.grantSpecial(game, {
          kind: 'collectible', fallbackCurse: true, minRarity: 'epic', source: 'boss'
        })
        : RG.reward.grantSpecial(game, { drop: C.bossDrop, source: 'boss' });
      if (loot) {
        const tag = loot.isCurse ? '诅咒' : '藏品';
        RG.ui.toast((e.huntBoss ? '精英狩猎 Boss 战利品：' : 'Boss 战利品：') +
          tag + '「' + loot.item.name + '」');
        RG.fx.text(e.pos.x, e.pos.y - e.r - 40, tag + '：' + loot.item.name,
          loot.isCurse ? RG.PAL.neg : RG.PAL.gold, 15, true);
        if (game.timeline) {
          game.timeline.push({
            level: game.player ? game.player.level : 1,
            text: 'Boss 击破 · ' + (loot.isCurse ? '（诅咒）' : '') + '获得「' + loot.item.name + '」'
          });
          if (game.timeline.length > 60) game.timeline.shift();
        }
      }

      /* 每种 Boss 击败后叠加专属诅咒，无视图鉴禁用。 */
      const bossCurseId = RG.BOSS_CURSES && RG.BOSS_CURSES[e.type];
      if (bossCurseId) {
        const bossCurse = RG.reward.applyCurse(game, bossCurseId, 'boss', true);
        if (bossCurse) {
          RG.ui.toast('Boss 诅咒叠加：' + bossCurse.name + '（第 ' +
            (game.player ? game.player.curseStacks : 1) + ' 层）');
          RG.fx.text(e.pos.x, e.pos.y - e.r - 66, '诅咒：' + bossCurse.name, RG.PAL.neg, 14, true);
        }
      }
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
    if (e.crate) return;
    if (pct > e.slowPct) { e.slowPct = pct; }
    e.slowTimer = Math.max(e.slowTimer, dur);
  }

  function applyArmorBreak(e, pct, dur) {
    if (!e || e.crate || e.dead) return;
    e.armorBreakPct = Math.max(e.armorBreakPct || 0, Math.min(0.9, pct || 0));
    e.armorBreakTimer = Math.max(e.armorBreakTimer || 0, dur || 4);
  }

  function applyPoison(e, dps, dur) {
    if (!e || e.crate || e.dead) return;
    e.poisonDps = Math.max(e.poisonDps || 0, dps || 0);
    e.poisonTimer = Math.max(e.poisonTimer || 0, dur || 5);
    e.poisonTick = Math.min(e.poisonTick || 0.5, 0.5);
  }

  function applyFreeze(e, dur, bonus) {
    if (!e || e.crate || e.dead) return;
    e.freezeTimer = Math.max(e.freezeTimer || 0, dur || 1.5);
    e.freezeDamageBonus = Math.max(e.freezeDamageBonus || 0, bonus || 0.15);
  }

  function applyBurn(e, dps, dur) {
    if (!e || e.crate || e.dead) return;
    e.burnDps = Math.max(e.burnDps || 0, dps || 0);
    e.burnTimer = Math.max(e.burnTimer || 0, dur || 3);
    e.burnTick = Math.min(e.burnTick || 0.5, 0.5);
  }

  function applyShock(e, pct, dur) {
    if (!e || e.crate || e.dead) return;
    e.shockAmt = Math.max(e.shockAmt || 0, pct || 0);
    e.shockTimer = Math.max(e.shockTimer || 0, dur || 3);
  }

  function applyElementStatus(e, element, skillPower, game) {
    const rules = RG.ELEMENT_RULES && RG.ELEMENT_RULES.status;
    const st = rules && rules[element];
    if (!st || !game || !game.player) return;
    const p = game.player;
    const atk = Math.max(1, p.stats.atk || 1);
    const power = Math.max(0.5, Math.min(3, skillPower || 1));
    if (element === 'fire') {
      applyBurn(e, Math.max(1, Math.round(atk * st.burnPct * power)), st.burnDur);
    } else if (element === 'frost') {
      applySlow(e, st.slowPct, st.slowDur);
    } else if (element === 'lightning') {
      applyShock(e, st.shockPct, st.shockDur);
    } else if (element === 'poison') {
      applyPoison(e, Math.max(1, Math.round(atk * st.poisonPct * power)), st.poisonDur);
    }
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
    const prevX = e.pos.x, prevY = e.pos.y;
    if (e.flash > 0) e.flash -= dt;
    if (e.hitTimer > 0) e.hitTimer -= dt;
    if (e.spawnT > 0) e.spawnT -= dt;
    if (e.attackTimer > 0) e.attackTimer -= dt;
    if (e.castTimer > 0) e.castTimer -= dt;
    if (e.slowTimer > 0) {
      e.slowTimer -= dt;
      if (e.slowTimer <= 0) e.slowPct = 0;
    }
    if (e.markTimer > 0) e.markTimer = Math.max(0, e.markTimer - dt);
    if (e.armorBreakTimer > 0) e.armorBreakTimer = Math.max(0, e.armorBreakTimer - dt);
    /* 灼烧：火元素施加，每秒结算一次持续伤害 */
    if (e.burnTimer > 0) {
      e.burnTimer = Math.max(0, e.burnTimer - dt);
      e.burnTick = (e.burnTick || 0.5) - dt;
      if (e.burnTick <= 0) {
        e.burnTick = 1;
        if (!e.dead) hit(e, e.burnDps || 0, game, { silent: true, fromBurn: true, color: RG.ELEMENTS.fire.color });
      }
      if (e.burnTimer <= 0) { e.burnDps = 0; }
    }
    /* 中毒：每秒结算一次持续伤害，不触发顿帧 */
    if (e.poisonTimer > 0) {
      e.poisonTimer = Math.max(0, e.poisonTimer - dt);
      e.poisonTick = (e.poisonTick || 0.5) - dt;
      if (e.poisonTick <= 0) {
        e.poisonTick = 1;
        if (!e.dead) hit(e, e.poisonDps || 0, game, { silent: true, fromPoison: true, color: RG.PAL.pos });
      }
      if (e.poisonTimer <= 0) { e.poisonDps = 0; }
    }
    /* 感电：易伤计时 */
    if (e.shockTimer > 0) {
      e.shockTimer = Math.max(0, e.shockTimer - dt);
      if (e.shockTimer <= 0) e.shockAmt = 0;
    }
    if (e.freezeTimer > 0) {
      e.freezeTimer = Math.max(0, e.freezeTimer - dt);
      if (e.freezeTimer <= 0) e.freezeDamageBonus = 0;
      return;
    }
    if (e.phantomTimer > 0) {
      e.phantomTimer -= dt;
      if (e.phantomTimer <= 0) { die(e, game); return; }
    }

    /* Boss 与商队精英走自己的技能循环 */
    if (e.bossState) {
      updateBoss(e, game, p, dt);
      const bdx = e.pos.x - prevX, bdy = e.pos.y - prevY;
      e.pos.x = prevX; e.pos.y = prevY;
      if (RG.wall) RG.wall.moveCircle(e, bdx, bdy, e.r, game);
      else { e.pos.x += bdx; e.pos.y += bdy; }
      return;
    }

    const dx = p.pos.x - e.pos.x;
    const dy = p.pos.y - e.pos.y;
    const d = Math.hypot(dx, dy) || 1;
    const nx = dx / d, ny = dy / d;
    const speed = e.speed * (1 - e.slowPct);

    /* 直线被围墙挡住时，改走 A* 给出的下一个绕行路点 */
    let mx = p.pos.x, my = p.pos.y;
    let navWp = null;
    if (RG.wall && RG.wall.navigate) {
      const wp = RG.wall.navigate(e, p.pos.x, p.pos.y, e.r || 14, game, dt);
      if (wp) { mx = wp.x; my = wp.y; navWp = wp; }
    }
    const mdx = mx - e.pos.x, mdy = my - e.pos.y;
    const md = Math.hypot(mdx, mdy) || 1;
    const mnx = mdx / md, mny = mdy / md;

    if (e.ai === 'wander') {
      /* 训练场史莱姆：绕出生点缓慢游走，不追击、不攻击 */
      e.wanderPhase = (e.wanderPhase || 0) + dt * 0.95;
      const hx = (typeof e.homeX === 'number') ? e.homeX : e.pos.x;
      const hy = (typeof e.homeY === 'number') ? e.homeY : e.pos.y;
      const wx = hx + Math.cos(e.wanderPhase) * 58;
      const wy = hy + Math.sin(e.wanderPhase * 1.25) * 38;
      const follow = Math.min(1, dt * 3.6);
      e.pos.x += (wx - e.pos.x) * follow;
      e.pos.y += (wy - e.pos.y) * follow;
    } else if (e.ai === 'chase') {
      e.pos.x += mnx * speed * dt;
      e.pos.y += mny * speed * dt;
    } else if (e.ai === 'weave') {
      e.phase += dt * 3.2;
      const px = -mny, py = mnx;
      const weaveK = navWp ? 0.2 : 0.65;
      e.pos.x += (mnx * 0.75 + px * Math.sin(e.phase) * weaveK) * speed * dt;
      e.pos.y += (mny * 0.75 + py * Math.sin(e.phase) * weaveK) * speed * dt;
    } else if (e.ai === 'kite') {
      const keep = e.keep;
      if (navWp) {
        /* 直线被墙挡住时，远程怪也先沿路点绕出去，不能原地隔墙保持射程 */
        e.pos.x += mnx * speed * dt;
        e.pos.y += mny * speed * dt;
      } else if (d < keep - 40) {
        e.pos.x -= mnx * speed * dt;
        e.pos.y -= mny * speed * dt;
      } else if (d > keep + 40) {
        e.pos.x += mnx * speed * dt;
        e.pos.y += mny * speed * dt;
      } else {
        e.phase += dt * 2;
        e.pos.x += -mny * Math.sin(e.phase) * speed * 0.5 * dt;
        e.pos.y += mnx * Math.sin(e.phase) * speed * 0.5 * dt;
      }
      /* 远程攻击 */
      if (d < game.view.h * 0.9 && e.castTimer <= 0) {
        const cd = (e.type === 'mage' ? 2 : 1.6) * (e.attackInterval / C.enemyAttackInterval);
        e.castTimer = cd;
        RG.audio.play('enemyShot');
        RG.proj.spawnEnemyShot(e, game, Math.atan2(dy, dx));
      }
    }

    const ndx = e.pos.x - prevX, ndy = e.pos.y - prevY;
    e.pos.x = prevX; e.pos.y = prevY;
    if (RG.wall) RG.wall.moveCircle(e, ndx, ndy, e.r, game);
    else { e.pos.x += ndx; e.pos.y += ndy; }
    /* 接触攻击 */
    contactAttack(e, game, p, nx, ny, d, dt, speed);
  }

  /* 贴脸伤害 + 互相挤开，Boss 与普通敌人共用 */
  function contactAttack(e, game, p, nx, ny, d, dt, speed) {
    if (d < e.r + RG.CFG.playerRadius + 2) {
      if (e.attackTimer <= 0) {
        const st = e.bossState;
        const enrage = e.bossDef ? (e.bossDef.enrage || RG.CFG.bossSkills.enrage) : RG.CFG.bossSkills.enrage;
        e.attackTimer = (e.attackInterval || RG.CFG.enemyAttackInterval) *
          (st && st.enraged ? enrage.attackScale : 1);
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

  /* ---------- Boss 技能 ---------- */
  function defOf(e) {
    return e.bossDef || RG.BOSSES.heavy;
  }

  function nearestGuardHeavy(e, game) {
    if (!game || !game.enemies) return null;
    let best = null, bestD = Infinity;
    for (let i = 0; i < game.enemies.length; i++) {
      const m = game.enemies[i];
      if (m.dead || !m.guard || m.type !== 'heavy') continue;
      const d = U.dist(e.pos.x, e.pos.y, m.pos.x, m.pos.y);
      if (d < bestD) { best = m; bestD = d; }
    }
    return best;
  }

  function guardFormationPos(e, game, p) {
    const heavy = nearestGuardHeavy(e, game);
    const cfg = e.bossDef && e.bossDef.formation;
    if (!heavy || !cfg) return null;
    const away = U.norm(heavy.pos.x - p.pos.x, heavy.pos.y - p.pos.y);
    const side = e.formationSide || 1;
    return {
      x: heavy.pos.x + away.x * (cfg.radius || 150) - away.y * (cfg.side || 70) * side,
      y: heavy.pos.y + away.y * (cfg.radius || 150) + away.x * (cfg.side || 70) * side
    };
  }

  function retreatTarget(e, game, p, sk) {
    const away = U.norm(e.pos.x - p.pos.x, e.pos.y - p.pos.y);
    let target = { x: e.pos.x + away.x * (sk.distance || 220), y: e.pos.y + away.y * (sk.distance || 220) };
    if (sk.preferAlly) {
      const heavy = nearestGuardHeavy(e, game);
      if (heavy) {
        const ha = U.norm(heavy.pos.x - p.pos.x, heavy.pos.y - p.pos.y);
        const allyPos = { x: heavy.pos.x + ha.x * 105, y: heavy.pos.y + ha.y * 105 };
        if (U.dist(e.pos.x, e.pos.y, allyPos.x, allyPos.y) <= (sk.distance || 220) * 1.35) target = allyPos;
      }
    }
    return target;
  }

  /* 远距 / 中距 / 近身三档：近 ≤230，中 230–430，远 >430；每第 3 次固定放机制技 */
  function pickBossSkill(e, def, d) {
    const st = e.bossState;
    if (def.utility && st.castCount % 3 === 2) return def.utility;
    let ids = def.skillIds.filter(function (id) {
      const sk = def.skills[id];
      if (!sk || !sk.rangePref || sk.rangePref === 'any') return true;
      if (sk.rangePref === 'far') return d > 430;
      if (sk.rangePref === 'mid') return d > 230 && d <= 430;
      if (sk.rangePref === 'near') return d <= 230;
      return true;
    });
    if (!ids.length) {
      /* 没有精确档位时退化为最近档位，避免 Boss 一直不放技能 */
      ids = def.skillIds.filter(function (id) {
        const sk = def.skills[id];
        return sk && (sk.rangePref === (d <= 230 ? 'near' : (d <= 430 ? 'mid' : 'far')) || sk.rangePref === 'any');
      });
    }
    if (!ids.length) ids = def.skillIds.slice();
    let id = U.pick(ids);
    if (ids.length > 1 && id === st.lastSkill) {
      id = ids[(ids.indexOf(id) + 1) % ids.length];
    }
    return id;
  }

  function makeBossTargets(e, game, p, sk) {
    if (sk.kind === 'retreat') return [retreatTarget(e, game, p, sk)];
    if (sk.warn === 'multi' || sk.kind === 'rain' || sk.kind === 'acid') {
      const n = sk.circles || 3;
      const out = [];
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const rr = U.randFloat(0, sk.spread || 80);
        out.push({ x: p.pos.x + Math.cos(a) * rr, y: p.pos.y + Math.sin(a) * rr });
      }
      return out;
    }
    if (sk.warn === 'targetCircle' || sk.kind === 'leap' || sk.kind === 'cage' || sk.kind === 'caltrops' || sk.kind === 'blink') {
      return [{ x: p.pos.x, y: p.pos.y }];
    }
    return [{ x: e.pos.x, y: e.pos.y }];
  }

  function updateBoss(e, game, p, dt) {
    const def = defOf(e);
    const st = e.bossState;
    const hpPct = e.hp / e.maxHp;
    const summonCfg = def.summon || RG.CFG.bossSkills.summon;
    const enrage = def.enrage || RG.CFG.bossSkills.enrage;

    /* 硬直：破盾 / 盾兵全灭 / 骨甲碎裂时短暂停手 */
    if (st.staggerTimer > 0) {
      st.staggerTimer -= dt;
      e.attackTimer = Math.max(e.attackTimer, 0.1);
      st.followupTimer = 0;
      return;
    }

    /* 重力锁链命中后的追冲锋：短暂停顿后沿锁定方向再次压迫 */
    if (st.followupTimer > 0) {
      st.followupTimer -= dt;
      if (st.followupTimer <= 0) {
        const follow = st.followupCfg || {};
        st.cur = 'charge';
        st.phase = 'telegraph';
        st.total = follow.telegraph || 0.28;
        st.timer = st.total;
        st.origin.x = e.pos.x; st.origin.y = e.pos.y;
        st.hitDone = false;
        st.isFollowup = true;
        st.castCount++;
        RG.fx.text(e.pos.x, e.pos.y - e.r - 26, '锁链追冲', def.color, 15, true);
        RG.audio.play('cry');
      }
      return;
    }

    /* 骨甲持续时间与攻击力回复；有活着的持链召唤物时暂停骨甲倒计时 */
    if (e.armorTimer > 0) {
      let armorLinked = false;
      if (e.armorLink && game.enemies) {
        for (let i = 0; i < game.enemies.length; i++) {
          const m = game.enemies[i];
          if (!m.dead && m.armorLinkBoss === e.id) { armorLinked = true; break; }
        }
      }
      if (!armorLinked) {
        e.armorTimer -= dt;
        if (e.armorTimer <= 0) {
          e.armorLayers = 0;
          e.armorPlateHp = 0;
        }
      }
    }
    if (e.raiseBuffTimer > 0) {
      e.raiseBuffTimer -= dt;
      e.atk = e.atkBase * (e.raiseBuffTimer > 0 ? (e.raiseBuffMult || 1.2) : 1);
    }
    if (e.hasteTimer > 0) e.hasteTimer -= dt;

    /* 血量阈值召唤援军（每个 Boss 的兵种不同） */
    (summonCfg.hpTriggers || []).forEach(function (th, i) {
      if (!st.summoned[i] && hpPct <= th) {
        st.summoned[i] = true;
        summonMinions(e, game, summonCfg);
      }
    });
    /* 史莱姆 50% 强制分裂：只触发一次，分身继承部分血量与伤害 */
    if (def.phaseSplit && !st.phaseSplitDone && !e.phantom && hpPct <= def.phaseSplit.hp) {
      st.phaseSplitDone = true;
      const ps = def.phaseSplit;
      const n = ps.count || 2;
      for (let i = 0; i < n; i++) {
        const a = (Math.PI * 2 / n) * i + U.randFloat(-0.25, 0.25);
        const child = spawnBossClone(e, game, {
          hpPct: ps.hpPct, damagePct: ps.damagePct, radiusScale: 0.85,
          noLoot: true, offset: (ps.radius || 110) + U.randFloat(-12, 18), angle: a,
          summon: { hpTriggers: [] }, phaseSplit: false
        });
        child.name = e.name + '·分裂体';
      }
      RG.ui.toast(e.name + ' 强制分裂：半血分身 ×' + n);
      RG.fx.ring(e.pos.x, e.pos.y, e.r + 40, def.color);
      RG.audio.play('elite');
    }
    /* 盾兵链接：全部阵亡后 Boss 硬直 */
    if (summonCfg.link && st.linkedSpawned > 0 && !st.linkRewardDone) {
      let living = 0;
      for (let i = 0; i < game.enemies.length; i++) {
        const m = game.enemies[i];
        if (!m.dead && m.linkBossId === e.id) living++;
      }
      if (living <= 0) {
        st.linkRewardDone = true;
        st.staggerTimer = (summonCfg.link.onAllDead && summonCfg.link.onAllDead.stagger) || 1.5;
        RG.ui.toast('盾兵全灭：' + e.name + ' 铁壁失衡，陷入硬直');
        RG.fx.ring(e.pos.x, e.pos.y, e.r + 30, RG.PAL.gold);
        RG.audio.play('crit');
      }
    }
    /* 蝠群场域：环绕 Boss 的活体弹幕，不占召唤位 */
    if (def.swarm) updateSwarm(e, game, p, dt);

    /* 低血狂暴：攻速与技能节奏一起加快 */
    if (!st.enraged && hpPct <= enrage.hp) {
      st.enraged = true;
      RG.ui.toast(e.name + ' 狂暴：攻速与技能节奏加快');
      RG.audio.play('elite');
      RG.fx.ring(e.pos.x, e.pos.y, e.r + 30, RG.PAL.hp);
      RG.fx.curseFlash();
    }

    if (st.phase === 'telegraph') {
      if (st.cancelSkill) {
        st.cancelSkill = false;
        const sk = def.skills[st.cur] || {};
        RG.ui.toast(e.name + ' 的锁定被打破，技能中断');
        endBossSkill(e, (sk.cd || 8) * 1.15, 0.7);
        return;
      }
      st.timer -= dt;
      if (st.timer <= 0) beginBossSkill(e, game, p);
      return;
    }

    /* 盾墙推进：方向锁定，持续向玩家所在侧压进；结束后盾击收尾 */
    if (st.phase === 'guard') {
      const g = st.guardCfg || {};
      st.guardTimer -= dt;
      if (g.advanceSpeed) {
        const ox = e.pos.x, oy = e.pos.y;
        const step = g.advanceSpeed * dt;
        const dx = Math.cos(st.dir) * step, dy = Math.sin(st.dir) * step;
        if (RG.wall) RG.wall.moveCircle(e, dx, dy, e.r, game);
        else { e.pos.x += dx; e.pos.y += dy; }
        st.guardMoved = (st.guardMoved || 0) + U.dist(ox, oy, e.pos.x, e.pos.y);
        if (st.guardMoved >= (g.advanceDistance || 99999)) st.guardTimer = Math.min(st.guardTimer, 0.05);
      }
      if (st.guardTimer <= 0) {
        if (g.bash && !e.dead) {
          bossAreaHit(e, game, p, e.pos.x, e.pos.y, g.bash.radius || g.radius || 160,
            Object.assign({}, g, g.bash), { color: def.color });
          RG.audio.play('hit');
          game.shake = Math.max(game.shake, 6);
        }
        endBossSkill(e, g.cd || 10, 0.6);
      }
      return;
    }

    /* 吸附：把玩家往 Boss 拉，持续掉血；移动距离或打掉 12% 最大生命可挣脱 */
    if (st.phase === 'engulf') {
      st.engulfTimer -= dt;
      const d = U.dist(e.pos.x, e.pos.y, p.pos.x, p.pos.y);
      if (d > e.r + 18) {
        const nx = (e.pos.x - p.pos.x) / (d || 1);
        const ny = (e.pos.y - p.pos.y) / (d || 1);
        const pull = Math.min(Math.max(0, d - (e.r + 18)), (st.engulfCfg.pullSpeed || 110) * dt);
        p.pos.x += nx * pull;
        p.pos.y += ny * pull;
      }
      st.engulfTick -= dt;
      if (st.engulfTick <= 0) {
        st.engulfTick = st.engulfCfg.tick || 0.45;
        RG.player.takeDamage(p, e.atk * (st.engulfCfg.mult || 0.3), game, e);
        RG.fx.ring(p.pos.x, p.pos.y, 24, def.color);
      }
      /* 只累计玩家主动移动；Boss 的拉拽不算挣脱进度 */
      const axis = (RG.Input && RG.Input.axis) ? RG.Input.axis() : null;
      if (axis && axis.active) st.engulfMoved = (st.engulfMoved || 0) + p.stats.moveSpeed * dt;
      if (st.engulfMoved >= (st.engulfCfg.breakMove || 110) ||
          e.engulfDamage >= e.maxHp * (st.engulfCfg.breakDamagePct || 0.12) ||
          st.engulfTimer <= 0) {
        endBossSkill(e, (st.engulfCfg.cd || 10) * 0.8, 0.5);
        p.slowPct = 0;
        p.slowTimer = 0;
        RG.ui.toast(e.name + ' 吸附被挣脱');
        RG.fx.ring(e.pos.x, e.pos.y, e.r + 22, RG.PAL.gold);
      }
      return;
    }

    /* 密集弹幕的连续轮次：每轮错位填缝，最后一轮结束才进入冷却 */
    if (st.phase === 'channel') {
      st.timer -= dt;
      if (st.timer <= 0) {
        const sk = def.skills[st.cur] || {};
        st.volleyIndex += 1;
        fireBossBarrage(e, game, sk, st.volleyIndex);
        if (st.volleyIndex >= st.volleyCount - 1) {
          if (sk.reflect && !st.reflectDone) {
            st.reflectDone = true;
            fireReflectBarrage(e, game, sk);
          }
          endBossSkill(e, sk.cd, 0.7);
        } else st.timer = sk.volleyInterval || 0.16;
      }
      return;
    }

    if (st.phase === 'charge') {
      const baseSk = def.skills[st.cur] || RG.CFG.bossSkills.charge;
      const sk = st.isFollowup ? Object.assign({}, baseSk, st.followupCfg || {}) : baseSk;
      /* 升空阶段：蝙蝠 Boss 停在原地，近战无法命中，远程仍可打 */
      if (st.airTimer > 0) {
        st.airTimer -= dt;
        e.airborne = true;
        if (st.airTimer > 0) return;
        e.airborne = false;
        st.dir = U.angleTo(e.pos.x, e.pos.y, p.pos.x, p.pos.y);
      }
      const haste = e.hasteTimer > 0 ? (e.hasteMult || 1) : 1;
      const step = (sk.speed || 720) * haste * dt;
      const cx1 = e.pos.x, cy1 = e.pos.y;
      const cx2 = cx1 + Math.cos(st.dir) * step, cy2 = cy1 + Math.sin(st.dir) * step;
      if (RG.wall) {
        const end = RG.wall.dashEnd(cx1, cy1, cx2, cy2, e.r, game);
        if (end.blocked) {
          e.pos.x = end.x; e.pos.y = end.y;
          e.airborne = false;
          RG.fx.text(e.pos.x, e.pos.y - e.r - 16, '撞墙', RG.PAL.gold, 14, true);
          endBossSkill(e, (sk.cd || 7) * 1.15, sk.whiffRecover || 0.9);
          st.isFollowup = false;
          return;
        }
      }
      e.pos.x = cx2;
      e.pos.y = cy2;
      st.travelled += step;
      st.fxTimer -= dt;
      if (st.fxTimer <= 0) {
        st.fxTimer = 0.05;
        RG.fx.burst(e.pos.x, e.pos.y, def.color, 2, e.r);
      }
      /* 冲锋裂痕：按间隔在走过的地方留下减速区 */
      if (sk.trail) {
        st.trailTimer = (st.trailTimer || 0) - dt;
        if (st.trailTimer <= 0) {
          st.trailTimer = sk.trail.interval || 0.12;
          spawnZone(game, e, e.pos.x, e.pos.y, sk.trail);
        }
      }
      /* 冲锋只判定一次，避免多帧连续伤害 */
      if (!st.hitDone && U.dist(p.pos.x, p.pos.y, e.pos.x, e.pos.y) <= e.r + RG.CFG.playerRadius + 6) {
        st.hitDone = true;
        RG.player.takeDamage(p, e.atk * (sk.mult || 1.3), game, e);
        p.pos.x += Math.cos(st.dir) * (sk.knock || 24);
        p.pos.y += Math.sin(st.dir) * (sk.knock || 24);
        game.shake = Math.max(game.shake, 9);
      }
      if (st.travelled >= (sk.dash || 420)) {
        e.airborne = false;
        endBossSkill(e, sk.cd || 7, st.hitDone ? (sk.hitRecover || 0.55) : (sk.whiffRecover || 0.9));
        st.isFollowup = false;
        st.followupTimer = 0;
      }
      return;
    }

    if (st.phase === 'recover') {
      st.timer -= dt;
      if (st.timer <= 0) st.phase = 'idle';
      return;
    }

    /* idle：缓慢追击 + 接触攻击，同时攒技能冷却 */
    const dx = p.pos.x - e.pos.x;
    const dy = p.pos.y - e.pos.y;
    const d = Math.hypot(dx, dy) || 1;
    const nx = dx / d, ny = dy / d;
    const speed = e.speed * (e.hasteTimer > 0 ? (e.hasteMult || 1) : 1) * (1 - e.slowPct);
    /* Boss 待机追击同样绕墙，技能阶段（冲锋/传送）仍走原有逻辑 */
    let mx = p.pos.x, my = p.pos.y;
    let navWp = null;
    if (RG.wall && RG.wall.navigate) {
      const wp = RG.wall.navigate(e, p.pos.x, p.pos.y, e.r || 14, game, dt);
      if (wp) { mx = wp.x; my = wp.y; navWp = wp; }
    }
    const mdx = mx - e.pos.x, mdy = my - e.pos.y;
    const md = Math.hypot(mdx, mdy) || 1;
    const mnx = mdx / md, mny = mdy / md;
    if (e.guard && e.type === 'heavy' && e.guardAnchor) {
      /* 商队重装守营地：玩家过远时回位，不追出整个战场 */
      const anchor = e.guardAnchor;
      const leash = (e.bossDef && e.bossDef.guardAnchor && e.bossDef.guardAnchor.leash) || 300;
      const anchorD = U.dist(e.pos.x, e.pos.y, anchor.x, anchor.y);
      if (d > leash || anchorD > leash * 0.85) {
        const ax = anchor.x - e.pos.x, ay = anchor.y - e.pos.y;
        const ad = Math.hypot(ax, ay) || 1;
        e.pos.x += ax / ad * speed * dt;
        e.pos.y += ay / ad * speed * dt;
      } else {
        e.pos.x += mnx * speed * 0.72 * dt;
        e.pos.y += mny * speed * 0.72 * dt;
      }
    } else if (e.guard && e.bossDef && e.bossDef.formation && nearestGuardHeavy(e, game)) {
      /* 弓手 / 术士沿重装背侧重新选位，重装倒下后恢复普通风筝 */
      const fp = guardFormationPos(e, game, p);
      const fdx = fp.x - e.pos.x, fdy = fp.y - e.pos.y;
      const fd = Math.hypot(fdx, fdy) || 1;
      if (fd > 24) {
        const fs = Math.min(speed, fd * 2.2);
        e.pos.x += fdx / fd * fs * dt;
        e.pos.y += fdy / fd * fs * dt;
      }
    } else if (e.guard && e.ai === 'kite') {
      /* 重装已倒：远程守卫保持射程，不贴脸 */
      if (navWp) {
        e.pos.x += mnx * speed * dt;
        e.pos.y += mny * speed * dt;
      } else if (d < e.keep - 40) {
        e.pos.x -= mnx * speed * dt;
        e.pos.y -= mny * speed * dt;
      } else if (d > e.keep + 40) {
        e.pos.x += mnx * speed * dt;
        e.pos.y += mny * speed * dt;
      } else {
        e.phase += dt * 2;
        e.pos.x += -mny * Math.sin(e.phase) * speed * 0.5 * dt;
        e.pos.y += mnx * Math.sin(e.phase) * speed * 0.5 * dt;
      }
    } else {
      e.pos.x += mnx * speed * dt;
      e.pos.y += mny * speed * dt;
    }
    contactAttack(e, game, p, nx, ny, d, dt, speed);

    st.cd -= dt * (st.enraged ? 1 / enrage.cdScale : 1);
    if (st.cd <= 0) startBossSkill(e, game, p);
  }

  function startBossSkill(e, game, p) {
    const def = defOf(e);
    const st = e.bossState;
    const d = U.dist(e.pos.x, e.pos.y, p.pos.x, p.pos.y);
    const id = pickBossSkill(e, def, d);
    const sk = def.skills[id];
    if (!sk) { st.cd = 2; return; }

    st.cur = id;
    st.phase = 'telegraph';
    st.total = sk.telegraph || 0.7;
    st.timer = st.total;
    st.dir = U.angleTo(e.pos.x, e.pos.y, p.pos.x, p.pos.y);
    st.origin.x = e.pos.x;
    st.origin.y = e.pos.y;
    st.targets = makeBossTargets(e, game, p, sk);
    st.hits = 0;
    st.interruptDamage = 0;
    st.cancelSkill = false;
    st.isFollowup = false;
    st.followupCfg = null;
    st.followupTimer = 0;
    st.castCount++;
    st.lastSkill = id;

    RG.audio.play(sk.kind === 'summon' ? 'elite' : (sk.kind === 'charge' ? 'elite' : 'cry'));
    RG.fx.text(e.pos.x, e.pos.y - e.r - 26, sk.label + (RG.i18n && RG.i18n.lang === 'en' ? ' warning' : '预警'), def.color, 15, true);
  }

  /* 对一个圆形区域结算 Boss 技能伤害 */
  function bossAreaHit(e, game, p, x, y, radius, sk, opts) {
    opts = opts || {};
    RG.fx.ring(x, y, radius, opts.color || defOf(e).color);
    if (U.dist(x, y, p.pos.x, p.pos.y) <= radius + RG.CFG.playerRadius) {
      const dmg = RG.player.takeDamage(p, e.atk * (sk.mult || 1), game, e);
      if (dmg > 0) {
        if (sk.knock) {
          const n = U.norm(p.pos.x - x, p.pos.y - y);
          p.pos.x += n.x * sk.knock;
          p.pos.y += n.y * sk.knock;
        }
        if (sk.slow) RG.player.applySlow(p, sk.slow, sk.slowDur || 2);
      }
      return dmg > 0;
    }
    return false;
  }

  /* 沿锁定方向判定一条长走廊（狙击 / 冲撞预警共用） */
  function bossLineHit(e, game, p, ox, oy, dir, len, width, sk) {
    const dx = Math.cos(dir), dy = Math.sin(dir);
    /* 地面箱子挡线：狙击不能隔箱命中玩家 */
    if (sk && sk.blockedByCrate && game.crates) {
      for (let i = 0; i < game.crates.length; i++) {
        const c = game.crates[i];
        if (!c || c.dead) continue;
        const vx = c.pos.x - ox, vy = c.pos.y - oy;
        const proj0 = vx * dx + vy * dy;
        const perp0 = Math.abs(vx * dy - vy * dx);
        if (proj0 > 0 && proj0 < len && perp0 <= (c.r || 20) + width * 0.5) {
          RG.fx.text(ox + dx * proj0, oy + dy * proj0, '箱子挡线', RG.PAL.gold, 14, true);
          RG.audio.play('hit');
          return false;
        }
      }
    }
    const px = p.pos.x - ox, py = p.pos.y - oy;
    const proj = px * dx + py * dy;
    const perp = Math.abs(px * dy - py * dx);
    if (proj >= 0 && proj <= len && perp <= width * 0.5 + RG.CFG.playerRadius) {
      const dmg = RG.player.takeDamage(p, e.atk * (sk.mult || 1), game, e);
      if (dmg > 0 && sk.knock) {
        p.pos.x += dx * sk.knock;
        p.pos.y += dy * sk.knock;
      }
      return dmg > 0;
    }
    return false;
  }

  /* 法师「奥术弹幕」：同一扇形内连发多轮，偶数轮错开半个弹距填缝，形成密集弹幕墙 */
  function fireBossBarrage(e, game, sk, volley) {
    const st = e.bossState;
    const color = defOf(e).color;
    const n = sk.count || 5;
    const spread = sk.spread || 0.4;
    const step = n > 1 ? spread / (n - 1) : 0;
    const shift = volley % 2 === 1 ? step * 0.5 : 0;
    const ranks = Math.max(1, sk.ranks || 1);
    const rankGap = sk.rankGap || 30;
    for (let r = 0; r < ranks; r++) {
      for (let i = 0; i < n; i++) {
        const base = n > 1 ? (i / (n - 1) - 0.5) * spread + shift : 0;
        const jitter = step * 0.8;
        const off = base + U.randFloat(-jitter, jitter);
        RG.proj.spawnEnemyProjectile(e, game, st.dir + off, {
          speed: (sk.speed || 430) * U.randFloat(0.82, 1.18), mult: sk.mult || 0.5, color: color, r: 7,
          homing: !!sk.homing, turnRate: 3.2, life: sk.path ? 3.6 : 3.2,
          path: sk.path, amp: sk.amp, wavelength: sk.wavelength,
          radius0: sk.radius0, grow: sk.grow, spin: sk.spin,
          offset: r * rankGap + U.randFloat(-8, 8),
          phase: n > 1 ? (i / n) * Math.PI * 2 + volley * 1.3 + r * 0.7 + U.randFloat(0, 1.4) : volley * 0.9 + U.randFloat(0, 1.4)
        });
      }
    }
    RG.audio.play('enemyShot');
  }
  function beginBossSkill(e, game, p) {
    const def = defOf(e);
    const st = e.bossState;
    const sk = def.skills[st.cur];
    if (!sk) { endBossSkill(e, 2, 0.5); return; }
    const color = def.color;

    if (sk.kind === 'charge') {
      const chargeSk = st.isFollowup ? Object.assign({}, sk, st.followupCfg || {}) : sk;
      st.phase = 'charge';
      st.travelled = 0;
      st.hitDone = false;
      st.fxTimer = 0;
      st.trailTimer = 0;
      st.airTimer = sk.airTime || 0;
      e.airborne = st.airTimer > 0;
      if (st.airTimer > 0) {
        RG.ui.toast(e.name + ' 升空：近战暂时打不到');
        RG.fx.ring(e.pos.x, e.pos.y, e.r + 18, RG.PAL.mana);
      }
      RG.audio.play('dash');
      game.shake = Math.max(game.shake, 4);
      return;
    }

    if (sk.kind === 'slam') {
      if (sk.pulses && sk.pulses.length) {
        sk.pulses.forEach(function (pulse) {
          spawnPulse(e, game, pulse, color);
        });
        RG.fx.burst(e.pos.x, e.pos.y, RG.PAL.rage, 14, (sk.radius || 220) * 0.4);
        RG.audio.play('explode');
        game.shake = Math.max(game.shake, 12);
        endBossSkill(e, sk.cd, 0.8);
        return;
      }
      bossAreaHit(e, game, p, e.pos.x, e.pos.y, sk.radius || 220, sk, { color: color });
      RG.fx.burst(e.pos.x, e.pos.y, RG.PAL.rage, 14, (sk.radius || 220) * 0.4);
      RG.audio.play('explode');
      game.shake = Math.max(game.shake, 10);
      endBossSkill(e, sk.cd, 0.7);
      return;
    }

    if (sk.kind === 'gravity') {
      const ox = st.origin.x, oy = st.origin.y;
      const len = sk.length || 560;
      const ex = ox + Math.cos(st.dir) * len;
      const ey = oy + Math.sin(st.dir) * len;
      RG.fx.bolt(ox, oy, ex, ey, color, 0.4);
      const hit = bossLineHit(e, game, p, ox, oy, st.dir, len, sk.width || 78, sk);
      if (hit) {
        /* 锁链命中：把玩家往 Boss 方向拽，打断风筝距离；拉拽受墙体阻挡 */
        const d = U.dist(e.pos.x, e.pos.y, p.pos.x, p.pos.y) || 1;
        const pull = Math.min(sk.pull || 150, Math.max(0, d - (e.r + RG.CFG.playerRadius + 8)));
        if (pull > 0.5) {
          const dx = (e.pos.x - p.pos.x) / d * pull;
          const dy = (e.pos.y - p.pos.y) / d * pull;
          if (RG.wall && game.walls) RG.wall.moveCircle(p, dx, dy, RG.CFG.playerRadius, game);
          else { p.pos.x += dx; p.pos.y += dy; }
        }
        RG.player.applySuppression(p, sk.debuff, e.name);
        const db = sk.debuff || {};
        RG.fx.ring(p.pos.x, p.pos.y, 46, color);
        RG.fx.text(p.pos.x, p.pos.y - 40, '重力压制', color, 15, true);
        RG.ui.toast('重力压制：攻速 -' + Math.round((db.attackSpeedPct || 0) * 100) +
          '% / 移速 -' + Math.round((db.moveSpeedPct || 0) * 100) +
          '% / 暴击 -' + Math.round((db.critFlat || 0) * 100) +
          '%，持续 ' + (db.duration || 5) + ' 秒');
      } else {
        RG.fx.text(ox + Math.cos(st.dir) * 90, oy + Math.sin(st.dir) * 90, '锁链落空', RG.PAL.sub, 13, false);
      }
      RG.audio.play(hit ? 'hit' : 'cry');
      game.shake = Math.max(game.shake, hit ? 8 : 4);
      if (hit && sk.followup) {
        st.followupCfg = sk.followup;
        st.followupTimer = sk.followup.delay || 0.42;
        endBossSkill(e, sk.cd || 7.5, 0.18);
      } else {
        endBossSkill(e, sk.cd || 7.5, 0.6);
      }
      return;
    }

    if (sk.kind === 'leap' || sk.kind === 'blink') {
      const t = st.targets[0] || { x: p.pos.x, y: p.pos.y };
      RG.fx.burst(e.pos.x, e.pos.y, color, 10, e.r);
      e.pos.x = t.x;
      e.pos.y = t.y;
      bossAreaHit(e, game, p, e.pos.x, e.pos.y, sk.radius || 145, sk, { color: color });
      if (sk.spawnOnLand) {
        summonMinions(e, game, Object.assign({}, sk.spawnOnLand, {
          summonRadius: sk.spawnOnLand.radius || 100
        }));
      }
      if (sk.phantom) spawnPhantom(e, game, sk.phantom);
      RG.fx.burst(e.pos.x, e.pos.y, color, 12, e.r);
      RG.audio.play(sk.kind === 'blink' ? 'bolt' : 'explode');
      game.shake = Math.max(game.shake, 7);
      endBossSkill(e, sk.cd, 0.55);
      return;
    }

    if (sk.kind === 'guard') {
      st.phase = 'guard';
      st.guardCfg = sk;
      st.guardTimer = sk.dur || 3;
      st.guardDamage = 0;
      st.guardMoved = 0;
      st.dir = U.angleTo(e.pos.x, e.pos.y, p.pos.x, p.pos.y);
      RG.fx.ring(e.pos.x, e.pos.y, sk.radius || 160, color);
      RG.ui.toast(e.name + ' 架起铁壁：绕后或打破正面');
      RG.audio.play('elite');
      return;
    }

    if (sk.kind === 'engulf') {
      st.phase = 'engulf';
      st.engulfCfg = sk;
      st.engulfTimer = sk.dur || 2.4;
      st.engulfTick = 0;
      st.engulfMoved = 0;
      e.engulfDamage = 0;
      st.lastPlayerPos = { x: p.pos.x, y: p.pos.y };
      RG.player.applySlow(p, sk.slow || 0.5, sk.dur || 2.4);
      RG.fx.ring(e.pos.x, e.pos.y, (sk.radius || 150), color);
      RG.ui.toast(e.name + ' 吸附：持续移动或打痛它才能挣脱');
      RG.audio.play('cry');
      return;
    }

    if (sk.kind === 'markburst') {
      spawnMark(e, game, p, sk, color);
      RG.audio.play('cry');
      RG.fx.text(p.pos.x, p.pos.y - 30, sk.markLabel || '音爆标记', RG.PAL.hp, 14, true);
      game.shake = Math.max(game.shake, 4);
      endBossSkill(e, sk.cd || 7, 0.55);
      return;
    }

    if (sk.kind === 'retreat') {
      const t = (st.targets && st.targets[0]) || retreatTarget(e, game, p, sk);
      const ox = e.pos.x, oy = e.pos.y;
      if (RG.wall && game.walls) RG.wall.moveCircle(e, t.x - ox, t.y - oy, e.r, game);
      else { e.pos.x = t.x; e.pos.y = t.y; }
      RG.fx.burst(ox, oy, color, 8, e.r);
      RG.fx.burst(e.pos.x, e.pos.y, color, 8, e.r);
      RG.audio.play('dash');
      endBossSkill(e, sk.cd || 6, 0.45);
      return;
    }

    if (sk.kind === 'armor') {
      grantArmor(e, game, sk.armor || sk);
      RG.fx.ring(e.pos.x, e.pos.y, e.r + 26, color);
      RG.audio.play('elite');
      endBossSkill(e, sk.cd || 10, 0.5);
      return;
    }

    if (sk.kind === 'ring') {
      spawnRingWave(e, game, sk, color);
      RG.audio.play('explode');
      game.shake = Math.max(game.shake, 6);
      endBossSkill(e, sk.cd, 0.6);
      return;
    }

    if (sk.kind === 'acid' || sk.kind === 'rain') {
      if (sk.kind === 'rain' && (sk.expand || sk.grow)) {
        (st.targets || []).forEach(function (t) {
          spawnRain(e, game, t.x, t.y, sk, color);
        });
        RG.audio.play('bow');
        game.shake = Math.max(game.shake, 5);
        endBossSkill(e, sk.cd, 0.65);
        return;
      }
      let hits = 0;
      (st.targets || []).forEach(function (t) {
        if (hits >= (sk.maxHits || 2)) return;
        if (bossAreaHit(e, game, p, t.x, t.y, sk.radius || 90, sk, { color: color })) hits++;
        if (sk.pool) spawnZone(game, e, t.x, t.y, Object.assign({}, sk.pool, {
          kind: 'pool', radius: sk.pool.radius || sk.radius || 90,
          mult: sk.pool.mult || 0.2, tick: sk.pool.tick || 0.5
        }));
      });
      if (sk.pool) RG.fx.burst(e.pos.x, e.pos.y, color, 8, 30);
      RG.audio.play('explode');
      game.shake = Math.max(game.shake, 5);
      endBossSkill(e, sk.cd, 0.6);
      return;
    }

    if (sk.kind === 'cage' || sk.kind === 'caltrops') {
      const t = st.targets[0] || { x: p.pos.x, y: p.pos.y };
      if (sk.kind === 'cage') {
        bossAreaHit(e, game, p, t.x, t.y, sk.radius || 120, sk, { color: color });
        spawnCage(e, game, p, t.x, t.y, sk, color);
        if (sk.armor) grantArmor(e, game, sk.armor);
      } else {
        spawnCaltrops(e, game, t.x, t.y, sk, color);
        if (sk.trapLine) spawnTrapLine(e, game, p, sk.trapLine);
        bossAreaHit(e, game, p, t.x, t.y, sk.radius || 120, sk, { color: color });
      }
      RG.audio.play(sk.kind === 'cage' ? 'cry' : 'hit');
      endBossSkill(e, sk.cd, 0.55);
      return;
    }

    if (sk.kind === 'snipe') {
      if (sk.houndLine && !st.houndOnce) {
        st.houndOnce = true;
        summonMinions(e, game, Object.assign({}, sk.houndLine, {
          summonRadius: sk.houndLine.summonRadius || 90
        }));
        RG.ui.toast(e.name + ' 放出猎犬');
      }
      const ox = st.origin.x, oy = st.origin.y;
      const len = sk.length || 900;
      const ex = ox + Math.cos(st.dir) * len;
      const ey = oy + Math.sin(st.dir) * len;
      RG.fx.bolt(ox, oy, ex, ey, color, 0.35);
      bossLineHit(e, game, p, ox, oy, st.dir, len, sk.width || 30, sk);
      RG.audio.play('bow');
      game.shake = Math.max(game.shake, 6);
      endBossSkill(e, sk.cd, 0.65);
      return;
    }

    if (sk.kind === 'volley') {
      const n = sk.count || 5;
      for (let i = 0; i < n; i++) {
        const off = n > 1 ? (i / (n - 1) - 0.5) * (sk.spread || 0.6) : 0;
        RG.proj.spawnEnemyProjectile(e, game, st.dir + off, {
          speed: sk.speed || 430, mult: sk.mult || 0.55, color: color, r: 5, life: sk.path ? 3.0 : 2.8,
          path: sk.path, amp: sk.amp, wavelength: sk.wavelength, phase: i * 0.35
        });
      }
      if (sk.spike) {
        for (let i = 0; i < (sk.spike.count || 3); i++) {
          const dist = e.r + 40 + i * (sk.spike.spacing || 64);
          spawnZone(game, e, e.pos.x + Math.cos(st.dir) * dist, e.pos.y + Math.sin(st.dir) * dist, {
            kind: 'zone', radius: sk.spike.radius || 55, dur: sk.spike.dur || 2.4,
            mult: sk.spike.mult || 0.6, slow: sk.spike.slow || 0.35,
            slowDur: sk.spike.slowDur || 1.4, color: color
          });
        }
        RG.fx.burst(e.pos.x + Math.cos(st.dir) * 80, e.pos.y + Math.sin(st.dir) * 80, RG.PAL.text, 8, 40);
      }
      RG.audio.play('enemyShot');
      endBossSkill(e, sk.cd, 0.6);
      return;
    }

    if (sk.kind === 'barrage') {
      st.phase = 'channel';
      st.volleyCount = Math.max(1, sk.volleys || 1);
      st.volleyIndex = 0;
      st.reflectDone = false;
      fireBossBarrage(e, game, sk, 0);
      if (st.volleyCount <= 1) {
        if (sk.reflect && !st.reflectDone) {
          st.reflectDone = true;
          fireReflectBarrage(e, game, sk);
        }
        endBossSkill(e, sk.cd, 0.7);
      } else st.timer = sk.volleyInterval || 0.16;
      return;
    }

    if (sk.kind === 'summon') {
      summonMinions(e, game, sk);
      if (sk.grantArmor) grantArmor(e, game, sk.grantArmor);
      RG.fx.ring(e.pos.x, e.pos.y, e.r + 34, color);
      endBossSkill(e, sk.cd, 0.55);
      return;
    }

    endBossSkill(e, 2, 0.5);
  }

  function endBossSkill(e, cd, recover) {
    const st = e.bossState;
    st.phase = 'recover';
    st.timer = recover;
    st.cd = cd;
    st.cur = null;
  }

  function summonMinions(e, game, cfg) {
    cfg = cfg || defOf(e).summon || RG.CFG.bossSkills.summon;
    const n = cfg.count || 1;
    const types = cfg.types || ['slime'];
    game.corpses = game.corpses || [];
    const def = defOf(e);

    /* 半血分身：直接复制 Boss 的部分属性，并只保留一个指定技能 */
    if (cfg.copy) {
      for (let i = 0; i < n; i++) {
        const a = (Math.PI * 2 / n) * i + U.randFloat(-0.2, 0.2);
        const child = spawnBossClone(e, game, {
          hpPct: cfg.copy.hpPct, damagePct: cfg.copy.damagePct,
          radiusScale: cfg.copy.radiusScale || 0.85, noLoot: true,
          offset: (cfg.summonRadius || e.r + 70) + U.randFloat(-12, 18), angle: a,
          skill: cfg.copy.skill, summon: { hpTriggers: [] }, phaseSplit: false
        });
        child.name = e.name + (RG.i18n && RG.i18n.lang === 'en' ? ' · Clone' : '·分身');
      }
      RG.ui.toast(e.name + ' 召唤半血分身 ×' + n);
      RG.audio.play('elite');
      return;
    }

    /* 亡者起身：优先消耗战场尸体；没有尸体则短暂强化自身 */
    if (cfg.raiseFromCorpses) {
      const alive = game.corpses.filter(function (c) { return c.life > 0; });
      if (!alive.length) {
        const buff = cfg.noCorpseBuff || {};
        e.raiseBuffTimer = buff.dur || 5;
        e.raiseBuffMult = buff.atkMult || 1.2;
        e.atk = e.atkBase * e.raiseBuffMult;
        RG.ui.toast(e.name + ' 无尸可起：自身攻击强化 ' + Math.round(((buff.atkMult || 1.2) - 1) * 100) + '%');
        RG.fx.ring(e.pos.x, e.pos.y, e.r + 24, RG.PAL.hp);
        return;
      }
      for (let i = 0; i < n && game.corpses.length; i++) {
        let best = -1, bestD = 1e9;
        for (let j = 0; j < game.corpses.length; j++) {
          const c = game.corpses[j];
          if (c.life <= 0) continue;
          const d = U.dist(e.pos.x, e.pos.y, c.x, c.y);
          if (d < bestD) { bestD = d; best = j; }
        }
        if (best < 0) break;
        const c = game.corpses[best];
        const child = build(U.pick(cfg.types || [c.type]), game.wave, {
          small: !!cfg.small, statMult: game.waveStatMult || difficultyOf(game).statMult || 1
        });
        child.pos.x = c.x;
        child.pos.y = c.y;
        if (cfg.link) child.linkBossId = e.id;
        if (cfg.armorLink) child.armorLinkBoss = e.id;
        game.enemies.push(child);
        RG.fx.ring(c.x, c.y, 24, RG.PAL.hp);
        game.corpses.splice(best, 1);
      }
      if (cfg.link) e.bossState.linkedSpawned = (e.bossState.linkedSpawned || 0) + Math.min(n, alive.length);
      if (cfg.armorLink) e.armorLink = true;
      RG.ui.toast(e.name + ' 亡者起身 ×' + Math.min(n, alive.length));
      RG.audio.play('elite');
      return;
    }

    for (let i = 0; i < n; i++) {
      const child = build(U.pick(types), game.wave, {
        small: !!cfg.small, statMult: game.waveStatMult || difficultyOf(game).statMult || 1
      });
      if (cfg.hpPct) child.hp = child.maxHp = Math.max(1, Math.round(child.maxHp * cfg.hpPct));
      if (cfg.damagePct) {
        child.atkBase = child.atk * cfg.damagePct;
        child.atk = child.atkBase;
      }
      if (cfg.link) child.linkBossId = e.id;
      if (cfg.armorLink) child.armorLinkBoss = e.id;
      const a = (Math.PI * 2 / n) * i + U.randFloat(-0.2, 0.2);
      const dist = (cfg.summonRadius ? cfg.summonRadius + U.randFloat(-18, 24) : e.r + U.randFloat(50, 90));
      child.pos.x = e.pos.x + Math.cos(a) * dist;
      child.pos.y = e.pos.y + Math.sin(a) * dist;
      game.enemies.push(child);
      RG.fx.ring(child.pos.x, child.pos.y, 26, RG.PAL.hp);
    }
    if (cfg.link) e.bossState.linkedSpawned = (e.bossState.linkedSpawned || 0) + n;
    if (cfg.armorLink) e.armorLink = true;
    RG.ui.toast('BOSS 召唤援军 ×' + n);
    RG.audio.play('elite');
  }

  /* ---------- 通用地面区 / 延迟结算 / 召唤分身 ---------- */
  function ensureGameState(game) {
    game.hazards = game.hazards || [];
    game.corpses = game.corpses || [];
    return game;
  }

  function addHazard(game, h) {
    ensureGameState(game);
    h.id = h.id || U.uid('hz');
    h.age = 0;
    h.tickTimer = h.tickTimer || 0;
    game.hazards.push(h);
    if (game.hazards.length > 140) {
      const old = game.hazards.shift();
      if (old && old.kind === 'cage' && game.player && game.player.cageId === old.id) {
        game.player.cageId = null;
        game.player.cageLock = false;
      }
    }
    return h;
  }

  /* 持续地面区：冲锋裂痕 / 酸池，统一按 0.5 秒一跳结算 */
  function spawnZone(game, owner, x, y, cfg) {
    cfg = cfg || {};
    return addHazard(game, {
      kind: cfg.kind || 'zone', x: x, y: y, radius: cfg.radius || 70,
      life: cfg.dur || 2, tick: cfg.tick || 0.5, tickTimer: 0,
      mult: cfg.mult || 0.3, slow: cfg.slow || 0, slowDur: cfg.slowDur || 1.4,
      owner: owner, color: cfg.color || (owner && defOf(owner).color) || RG.PAL.rage,
      label: cfg.label || ''
    });
  }

  /* 延迟脉冲：震地三段 / 骨刺；ring 用 inner/outer，circle 用 radius */
  function spawnPulse(owner, game, cfg, color) {
    return addHazard(game, {
      kind: 'pulse', shape: cfg.kind || 'circle', owner: owner,
      x: owner.pos.x, y: owner.pos.y, radius: cfg.radius || 120,
      inner: cfg.inner || 0, outer: cfg.outer || cfg.radius || 160,
      delay: cfg.delay || 0, timer: 0, mult: cfg.mult || 1,
      knock: cfg.knock || 0, slow: cfg.slow || 0, slowDur: cfg.slowDur || 1.5,
      shake: cfg.shake || 0, color: color || defOf(owner).color, life: 0.2
    });
  }

  /* 奥术新星：从内圈向外扩张的环带，留 3 个缺口 */
  function spawnRingWave(owner, game, sk, color) {
    const ring = sk.ring || {};
    const start = ring.startRadius || 100;
    const end = ring.endRadius || sk.radius || 300;
    const speed = ring.speed || 240;
    return addHazard(game, {
      kind: 'ringwave', owner: owner, x: owner.pos.x, y: owner.pos.y,
      radius: start, startRadius: start, endRadius: end, inner: start, speed: speed,
      gapCount: ring.gapCount || 3, gapAngle: ring.gapAngle || 0.42,
      gapBase: U.angleTo(owner.pos.x, owner.pos.y, game.player.pos.x, game.player.pos.y) + Math.PI + U.randFloat(-0.35, 0.35),
      mult: ring.mult || sk.mult || 1.2, knock: ring.knock || sk.knock || 20,
      slow: sk.slow || 0, slowDur: sk.slowDur || 1.5,
      color: color || defOf(owner).color, life: (end - start) / speed + 0.2,
      hitTimer: 0
    });
  }

  /* 猎场箭雨：落点逐渐扩大，按 tick 结算，不是一次性圆圈 */
  function spawnRain(owner, game, x, y, sk, color) {
    const ex = sk.expand || {};
    const startR = ex.startRadius || sk.startRadius || 26;
    const endR = ex.endRadius || sk.endRadius || sk.radius || 90;
    const growTime = ex.growTime || sk.growTime || 1.6;
    return addHazard(game, {
      kind: 'rain', owner: owner, x: x, y: y,
      radius: startR, startRadius: startR,
      endRadius: endR,
      growTime: growTime, life: growTime + 1.2,
      tick: sk.tick || 0.5, tickTimer: 0, mult: sk.mult || 0.45,
      slow: sk.slow || 0, slowDur: sk.slowDur || 1.2,
      color: color || defOf(owner).color, label: sk.label || '箭雨'
    });
  }

  /* 白骨牢笼：定身，玩家每次攻击打碎一根骨头；全部打碎才脱出 */
  function spawnCage(owner, game, p, x, y, sk, color) {
    const old = game.hazards && game.hazards.filter(function (h) {
      return h.kind === 'cage' && h.owner && h.owner.id === owner.id;
    })[0];
    if (old) { old.dead = true; unlockCage(game, old); }
    const h = addHazard(game, {
      kind: 'cage', owner: owner, x: x, y: y, radius: sk.radius || 120,
      segments: sk.segments || 8, segMax: sk.segments || 8,
      life: sk.dur || 4.5, color: color || RG.PAL.text,
      label: sk.label || '白骨牢笼'
    });
    p.cageLock = true;
    p.cageId = h.id;
    p.cageHazard = h;
    return h;
  }

  function unlockCage(game, h) {
    const p = game.player;
    if (p && p.cageId === h.id) {
      p.cageLock = false;
      p.cageId = null;
      p.cageHazard = null;
    }
  }

  /* 铁蒺藜：地面减速区；不秒杀，只让追击更紧 */
  function spawnCaltrops(owner, game, x, y, sk, color) {
    return addHazard(game, {
      kind: 'caltrop', owner: owner, x: x, y: y,
      radius: sk.radius || 100, life: sk.dur || 4, slow: sk.slow || 0.5,
      slowDur: sk.slowDur || 1.4, mult: sk.mult || 0.4,
      color: color || defOf(owner).color, label: sk.label || '铁蒺藜'
    });
  }

  /* 落点印记：默认可被打碎（蝙蝠音爆标记）；breakable:false 的印记必定引爆。
   * 同时存一份施法者攻击力快照，让已放出的印记在施法者阵亡后仍能结算。 */
  function spawnMark(owner, game, p, sk, color) {
    const breakable = sk.breakable !== false;
    const nodeHp = breakable ? (sk.nodeHp || Math.round(owner.maxHp * (sk.nodeHpPct || 0.05))) : 0;
    addHazard(game, {
      kind: 'mark', owner: owner, x: p.pos.x, y: p.pos.y, radius: sk.radius || 110,
      delay: sk.markDelay || 1.4, mult: sk.mult || 1.4,
      nodeHp: nodeHp, breakable: breakable, atk: owner.atk,
      slow: sk.slow || 0, slowDur: sk.slowDur || 1.5,
      life: (sk.markDelay || 1.4) + 0.1, color: color || defOf(owner).color,
      label: sk.markLabel || sk.label || '音爆标记'
    });
  }

  /* 补骨甲：叠加层数、刷新每层护甲值；dur=0 表示不自然衰减 */
  function grantArmor(owner, game, cfg) {
    cfg = cfg || {};
    const add = cfg.layers || 1;
    owner.armorLayers = Math.min(owner.armorMaxLayers || 6, (owner.armorLayers || 0) + add);
    owner.armorDrPerLayer = cfg.drPerLayer || owner.armorDrPerLayer || 0.1;
    owner.armorPlatePct = cfg.plateHpPct || owner.armorPlatePct || 0.12;
    owner.armorPlateMax = owner.maxHp * owner.armorPlatePct;
    owner.armorPlateHp = owner.armorPlateMax;
    owner.armorTimer = cfg.dur || 0;
    owner.bossDef = owner.bossDef || {};
    owner.bossDef.boneArmor = owner.bossDef.boneArmor || { shardDrop: cfg.shardDrop || 1 };
    RG.fx.text(owner.pos.x, owner.pos.y - owner.r - 24, (RG.i18n && RG.i18n.lang === 'en' ? 'Bone Armor +' : '骨甲 +') + add, RG.PAL.text, 14, true);
    RG.fx.ring(owner.pos.x, owner.pos.y, owner.r + 16, RG.PAL.legend);
  }

  /* 捕兽夹：在 Boss 与玩家连线上布 3 个延迟生效的夹子 */
  function spawnTrapLine(owner, game, p, cfg) {
    const n = cfg.count || 3;
    for (let i = 0; i < n; i++) {
      const k = (i + 1) / (n + 1);
      const jitter = cfg.spread ? U.randFloat(-cfg.spread, cfg.spread) : 0;
      const x = owner.pos.x + (p.pos.x - owner.pos.x) * k + jitter;
      const y = owner.pos.y + (p.pos.y - owner.pos.y) * k + jitter;
      addHazard(game, {
        kind: 'trap', owner: owner, x: x, y: y, radius: 26,
        delay: cfg.armDelay || 0.5, rootDur: cfg.rootDur || 1.0,
        hasteDur: cfg.hasteDur || 1.5, hasteMult: cfg.hasteMult || 1.35,
        life: 9, color: RG.PAL.gold, label: '捕兽夹'
      });
    }
  }

  /* 骨片：骨甲碎裂时掉落，可回收少量生命 */
  function spawnShard(owner, game, count) {
    const n = Math.max(1, count || 1);
    for (let i = 0; i < n; i++) {
      addHazard(game, {
        kind: 'shard', x: owner.pos.x + U.randFloat(-26, 26),
        y: owner.pos.y + U.randFloat(-26, 26), radius: 12,
        life: 9, amount: Math.round(owner.maxHp * 0.03), color: RG.PAL.text
      });
    }
  }

  /* Boss 的半血分身 / 奥术幻象：只保留一个技能，避免复制整套技能组 */
  function spawnBossClone(parent, game, opts) {
    opts = opts || {};
    const clone = build(parent.type, game.wave, {
      boss: true, statMult: game.waveStatMult || difficultyOf(game).statMult || 1
    });
    const bd = Object.assign({}, parent.bossDef || {});
    const skillId = opts.skill || (bd.skillIds && bd.skillIds[0]) || 'slam';
    bd.skillIds = [skillId];
    bd.skills = {};
    if (parent.bossDef && parent.bossDef.skills && parent.bossDef.skills[skillId]) {
      bd.skills[skillId] = parent.bossDef.skills[skillId];
    } else {
      bd.skills[skillId] = { kind: 'slam', warn: 'circle', label: '幻象冲击', telegraph: 0.6, cd: 5, radius: 160, mult: 1.1 };
    }
    bd.summon = opts.summon || { hpTriggers: [] };
    bd.phaseSplit = null;
    bd.enrage = { hp: 0.3, cdScale: 0.8, attackScale: 0.8 };
    clone.bossDef = bd;
    clone.name = opts.name || (parent.name + '·幻象');
    clone.bossTitle = RG.i18n && RG.i18n.lang === 'en' ? 'Illusion' : '幻象';
    clone.boss = false;
    clone.phantom = !!opts.phantom;
    clone.noLoot = opts.noLoot !== false;
    clone.cloneOf = parent.id;
    clone.phantomTimer = opts.dur || 0;
    clone.maxHp = Math.max(1, Math.round(parent.maxHp * (opts.hpPct || 0.3)));
    clone.hp = clone.maxHp;
    clone.atkBase = parent.atkBase * (opts.damagePct || 0.6);
    clone.atk = clone.atkBase;
    clone.r = Math.max(14, parent.r * (opts.radiusScale || 0.82));
    clone.speed = parent.speed;
    clone.speedBase = clone.speed;
    clone.color = parent.color;
    clone.shape = parent.shape;
    clone.bossState.cd = 0.32;
    clone.bossState.summoned = [];
    clone.bossState.linkedSpawned = 0;
    clone.bossState.phaseSplitDone = true;
    clone.bossState.enraged = !!parent.bossState.enraged;
    const angle = opts.angle !== undefined ? opts.angle : Math.random() * Math.PI * 2;
    const offset = opts.offset || parent.r + 60;
    clone.pos.x = parent.pos.x + Math.cos(angle) * offset;
    clone.pos.y = parent.pos.y + Math.sin(angle) * offset;
    game.enemies.push(clone);
    RG.fx.ring(clone.pos.x, clone.pos.y, clone.r + 18, parent.color);
    return clone;
  }

  function spawnPhantom(e, game, cfg) {
    cfg = cfg || {};
    const clone = spawnBossClone(e, game, {
      hpPct: cfg.hpPct || 0.18, damagePct: cfg.damagePct || 0.5,
      radiusScale: cfg.radiusScale || 0.82, noLoot: true, phantom: true,
      skill: cfg.skill || 'barrage', dur: cfg.dur || 4.5, offset: e.r + 52
    });
    clone.name = RG.i18n && RG.i18n.lang === 'en' ? 'Arcane Illusion' : '奥术幻象';
    RG.ui.toast('奥术幻象出现：会复读一次弹幕');
    return clone;
  }

  /* 反射弹幕：从侧翼再打一轮少量回响弹，方向绕当前玩家方向镜像 */
  function fireReflectBarrage(e, game, sk) {
    const cfg = sk.reflect || {};
    const n = Math.max(2, Math.round((sk.count || 10) * (cfg.countPct || 0.25)));
    const color = defOf(e).color;
    const base = U.angleTo(e.pos.x, e.pos.y, game.player.pos.x, game.player.pos.y);
    for (let i = 0; i < n; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const off = (cfg.angle || 0.85) * side + U.randFloat(-0.08, 0.08);
      RG.proj.spawnEnemyProjectile(e, game, base + off, {
        speed: (cfg.speed || 480) * U.randFloat(0.9, 1.1),
        mult: cfg.mult || sk.mult || 0.07, color: color, r: 7,
        life: 2.0, path: 'sine', amp: 10, wavelength: 120
      });
    }
    RG.fx.ring(e.pos.x, e.pos.y, e.r + 26, color);
    RG.audio.play('enemyShot');
  }

  /* 蝠群：环绕 Boss 的活体弹幕，接触才掉血；不是独立敌人 */
  function updateSwarm(e, game, p, dt) {
    const cfg = defOf(e).swarm;
    if (!cfg) return;
    const st = e.bossState;
    st.swarmAngle = (st.swarmAngle || 0) + (cfg.rotateSpeed || 1.5) * dt;
    st.swarmTick = (st.swarmTick || 0) - dt;
    const count = cfg.count || 6;
    const radius = cfg.radius || 90;
    if (st.swarmTick <= 0) {
      st.swarmTick = cfg.tick || 0.5;
      for (let i = 0; i < count; i++) {
        const a = st.swarmAngle + Math.PI * 2 * i / count;
        const bx = e.pos.x + Math.cos(a) * radius;
        const by = e.pos.y + Math.sin(a) * radius;
        if (U.dist(bx, by, p.pos.x, p.pos.y) <= (cfg.contactRadius || 14) + RG.CFG.playerRadius) {
          RG.player.takeDamage(p, e.atk * (cfg.contactMult || 0.25), game, e);
          const nx = (p.pos.x - bx) / (U.dist(bx, by, p.pos.x, p.pos.y) || 1);
          const ny = (p.pos.y - by) / (U.dist(bx, by, p.pos.x, p.pos.y) || 1);
          p.pos.x += nx * 6;
          p.pos.y += ny * 6;
          break;
        }
      }
    }
  }

  /* 统一的地面区更新：延迟脉冲、环带、酸池、牢笼、陷阱、骨片、箭雨 */
  function updateHazards(game, dt) {
    ensureGameState(game);
    const p = game.player;
    game.corpses.forEach(function (c) { c.life -= dt; });
    game.corpses = game.corpses.filter(function (c) { return c.life > 0; });

    for (let i = 0; i < game.hazards.length; i++) {
      const h = game.hazards[i];
      if (h.dead) continue;
      h.age += dt;
      if (h.kind === 'pulse') {
        h.delay -= dt;
        if (h.delay <= 0) {
          pulseHit(h, game, p);
          h.dead = true;
        }
        continue;
      }
      if (h.kind === 'ringwave') {
        h.radius += (h.speed || 240) * dt;
        h.hitTimer = Math.max(0, (h.hitTimer || 0) - dt);
        if (p && !p.dead && h.hitTimer <= 0 && inRing(h, p.pos.x, p.pos.y) && !inRingGap(h, p.pos.x, p.pos.y)) {
          h.hitTimer = 0.28;
          bossHazardHit(h, game, p, h.mult, { knock: h.knock, slow: h.slow, slowDur: h.slowDur });
        }
        if (h.radius >= h.endRadius) h.dead = true;
        continue;
      }
      if (h.kind === 'rain') {
        const t = Math.min(1, h.age / (h.growTime || 1.6));
        h.radius = h.startRadius + (h.endRadius - h.startRadius) * t;
        h.tickTimer -= dt;
        if (p && !p.dead && h.tickTimer <= 0 && U.dist(h.x, h.y, p.pos.x, p.pos.y) <= h.radius + RG.CFG.playerRadius) {
          h.tickTimer = h.tick || 0.5;
          bossHazardHit(h, game, p, h.mult, { slow: h.slow, slowDur: h.slowDur });
        }
        if (h.age >= h.life) h.dead = true;
        continue;
      }
      if (h.kind === 'zone' || h.kind === 'pool') {
        h.tickTimer -= dt;
        if (p && !p.dead && h.tickTimer <= 0 && U.dist(h.x, h.y, p.pos.x, p.pos.y) <= h.radius + RG.CFG.playerRadius) {
          h.tickTimer = h.tick || 0.5;
          bossHazardHit(h, game, p, h.mult, { slow: h.slow, slowDur: h.slowDur });
        }
        if (h.age >= h.life) h.dead = true;
        continue;
      }
      if (h.kind === 'cage') {
        if (!p || p.dead) { h.dead = true; continue; }
        p.cageLock = true;
        p.cageId = h.id;
        p.cageHazard = h;
        if (h.segments <= 0 || h.age >= h.life) {
          h.dead = true;
          unlockCage(game, h);
          RG.ui.toast('白骨牢笼已破');
          RG.fx.burst(h.x, h.y, h.color, 10, h.radius);
        }
        continue;
      }
      if (h.kind === 'caltrop') {
        h.tickTimer -= dt;
        if (p && !p.dead && h.tickTimer <= 0 && U.dist(h.x, h.y, p.pos.x, p.pos.y) <= h.radius + RG.CFG.playerRadius) {
          h.tickTimer = 0.4;
          RG.player.applySlow(p, h.slow || 0.5, h.slowDur || 1.2);
        }
        if (h.age >= h.life) h.dead = true;
        continue;
      }
      if (h.kind === 'trap') {
        h.delay -= dt;
        if (h.delay <= 0 && p && !p.dead && U.dist(h.x, h.y, p.pos.x, p.pos.y) <= h.radius + RG.CFG.playerRadius) {
          p.rootTimer = Math.max(p.rootTimer || 0, h.rootDur || 0.55);
          RG.player.applySlow(p, 0.7, h.rootDur || 0.55);
          if (h.owner && !h.owner.dead) {
            h.owner.hasteTimer = h.hasteDur || 2;
            h.owner.hasteMult = h.hasteMult || 1.35;
          }
          RG.fx.ring(h.x, h.y, h.radius, RG.PAL.gold);
          RG.ui.toast('捕兽夹触发：短暂定身');
          h.dead = true;
        }
        continue;
      }
      if (h.kind === 'mark') {
        h.delay -= dt;
        if (h.delay <= 0) {
          /* 可打碎节点被击破则取消；不可打碎的落点印记必定引爆 */
          if (h.breakable === false || h.nodeHp > 0) {
            RG.fx.ring(h.x, h.y, h.radius, RG.PAL.hp);
            /* 只结算预警圈内的玩家：跑出圈就该躲掉，不能全屏命中 */
            if (p && !p.dead && U.dist(h.x, h.y, p.pos.x, p.pos.y) <= h.radius + RG.CFG.playerRadius) {
              bossHazardHit(h, game, p, h.mult, { slow: h.slow, slowDur: h.slowDur });
            }
          }
          h.dead = true;
        }
        continue;
      }
      if (h.kind === 'shard') {
        if (p && !p.dead && U.dist(h.x, h.y, p.pos.x, p.pos.y) <= 28) {
          /* 碎片回血走统一治疗入口，受「诅咒侵蚀」的回复降低影响 */
          const healed = RG.player.heal(p, h.amount || 10);
          if (healed > 0) {
            RG.fx.text(p.pos.x, p.pos.y - 24, '+' + healed, RG.PAL.hp, 14);
          }
          h.dead = true;
        }
        if (h.age >= h.life) h.dead = true;
        continue;
      }
      if (h.age >= (h.life || 99)) h.dead = true;
    }
    game.hazards = game.hazards.filter(function (h) { return !h.dead; });
  }

  function inRing(h, x, y) {
    const d = U.dist(h.x, h.y, x, y);
    return d >= (h.inner || 0) - RG.CFG.playerRadius && d <= (h.outer || h.radius) + RG.CFG.playerRadius;
  }
  function inRingGap(h, x, y) {
    if (!h.gapCount || !h.gapAngle) return false;
    const a = U.angleTo(h.x, h.y, x, y);
    for (let i = 0; i < h.gapCount; i++) {
      const ga = h.gapBase + Math.PI * 2 * i / h.gapCount;
      if (U.angleDiff(a, ga) <= h.gapAngle * 0.5) return true;
    }
    return false;
  }
  function pulseHit(h, game, p) {
    if (!p || p.dead) return;
    const owner = h.owner;
    if (!owner || owner.dead) return;
    if (h.shape === 'ring') {
      if (!inRing(h, p.pos.x, p.pos.y)) return;
    } else if (U.dist(h.x, h.y, p.pos.x, p.pos.y) > h.radius + RG.CFG.playerRadius) {
      return;
    }
    bossHazardHit(h, game, p, h.mult, { knock: h.knock, slow: h.slow, slowDur: h.slowDur, fromX: h.x, fromY: h.y });
    if (h.shake) game.shake = Math.max(game.shake, h.shake);
  }
  function bossHazardHit(h, game, p, mult, opts) {
    opts = opts || {};
    const owner = h.owner;
    if (!owner) return 0;
    /* 落点印记带 atk 快照：施法者先死也不取消已放出的爆炸；其它 hazard 保持原行为 */
    if (owner.dead && h.atk == null) return 0;
    const atk = h.atk != null ? h.atk : owner.atk;
    const dmg = RG.player.takeDamage(p, atk * (mult || 1), game, owner);
    if (dmg > 0) {
      if (opts.knock) {
        const n = U.norm(p.pos.x - h.x, p.pos.y - h.y);
        p.pos.x += n.x * opts.knock;
        p.pos.y += n.y * opts.knock;
      }
      if (opts.slow) RG.player.applySlow(p, opts.slow, opts.slowDur || 1.5);
    }
    return dmg;
  }

  /* 玩家攻击会顺带打碎牢笼骨头 / 击破标记节点 */
  function damageHazards(game, p, dmg) {
    if (!game || !game.hazards || !game.hazards.length || !p) return;
    for (let i = 0; i < game.hazards.length; i++) {
      const h = game.hazards[i];
      if (h.dead) continue;
      if (h.kind === 'cage' && p.cageId === h.id) {
        if (h.lastHit && h.lastHit > 0.2) { h.lastHit -= 0.016; continue; }
        h.segments -= 1;
        h.lastHit = 0;
        RG.fx.text(h.x + U.randFloat(-20, 20), h.y + U.randFloat(-20, 20), '骨裂 ' + h.segments + '/' + h.segMax, RG.PAL.text, 12);
        if (h.segments <= 0) {
          h.dead = true;
          unlockCage(game, h);
          RG.ui.toast('白骨牢笼已破：一根骨头被打碎');
          RG.fx.burst(h.x, h.y, h.color, 10, h.radius);
        }
      } else if (h.kind === 'mark' && h.breakable !== false && h.nodeHp > 0 &&
                 U.dist(h.x, h.y, p.pos.x, p.pos.y) <= 120) {
        h.nodeHp -= Math.max(1, dmg || 1);
        if (h.nodeHp <= 0) {
          h.dead = true;
          RG.fx.burst(h.x, h.y, RG.PAL.gold, 10, 30);
          RG.fx.text(h.x, h.y - 12, '节点已碎', RG.PAL.gold, 14);
        }
      }
    }
    game.hazards = game.hazards.filter(function (h) { return !h.dead; });
  }

  function clearBossHazards(game, bossId) {
    if (!game || !game.hazards) return;
    game.hazards.forEach(function (h) {
      if (h.owner && h.owner.id === bossId) {
        if (h.kind === 'cage') unlockCage(game, h);
        h.dead = true;
      }
    });
    game.hazards = game.hazards.filter(function (h) { return !h.dead; });
  }



  return {
    build: build, prepareWave: prepareWave, eliteChanceForWave: eliteChanceForWave,
    spawn: spawn, hit: hit, die: die,
    updateAll: updateAll, updateHazards: updateHazards, damageHazards: damageHazards,
    clearBossHazards: clearBossHazards,
    applySlow: applySlow, applyArmorBreak: applyArmorBreak, applyPoison: applyPoison, applyBurn: applyBurn, applyShock: applyShock,
    applyFreeze: applyFreeze, unlockedTypes: unlockedTypes, isBossWave: isBossWave,
    bossTypeForWave: bossTypeForWave, bossTypesForWave: bossTypesForWave, bossCountForWave: bossCountForWave, huntBossTypes: huntBossTypes, waveBaseCount: waveBaseCount, difficultyOf: difficultyOf, makeBossOrder: makeBossOrder
  };

})();
