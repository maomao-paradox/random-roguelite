/* =========================================================
 * player.js — 玩家、属性计算（15.5）、攻击与受伤结算（3.3 / 5.2）
 * ========================================================= */
window.RG = window.RG || {};

RG.player = (function () {
  const U = RG.U;

  /* 在区间内均匀 roll 职业基础值 */
  function roll(classId) {
    const cls = RG.CLASSES[classId];
    return {
      maxHp: U.randInt(cls.hp[0], cls.hp[1]),
      atk: U.randInt(cls.atk[0], cls.atk[1]),
      defense: U.randInt(cls.defense[0], cls.defense[1])
    };
  }

  function create(classId, rolled) {
    const cls = RG.CLASSES[classId];
    const base = rolled || roll(classId);
    const p = {
      classId: classId,
      cls: cls,
      level: 1,
      exp: 0,
      gold: 0,
      ceil: 0,                          // 本波已获得的经验（用于节奏观察）
      base: {
        maxHp: base.maxHp, atk: base.atk, defense: base.defense,
        atkSpeed: cls.atkSpeed, crit: cls.crit, critDmg: cls.critDmg,
        moveSpeed: cls.moveSpeed, range: cls.range
      },
      add: { maxHp: 0, atk: 0, defense: 0, crit: 0, critDmg: 0, atkSpeed: 0, moveSpeed: 0, range: 0, dodge: 0, lifesteal: 0, regen: 0, maxMana: 0 },
      mults: { maxHp: 1, atk: 1, moveSpeed: 1, atkSpeed: 1, range: 1, skillDmg: 1 },
      flags: { reflect: 0, revive: 0, execute: 0, onHitSlow: 0, goldMult: 1, expMult: 1, damageTaken: 1, manaRegen: 0, reroll: 0 },
      stats: {},
      levelHp: 0,
      shopMult: { atk: 1, maxHp: 1, moveSpeed: 1, atkSpeed: 1 },
      resource: { type: cls.resource.type, name: cls.resource.name, cur: cls.resource.max, max: cls.resource.max, color: cls.resource.color },
      skills: [],          // { def, cd, timer }
      passives: [],        // 被动技能定义
      collectibles: [],    // 收藏品定义
      curses: [],          // 诅咒定义（可重复）
      curseStacks: 0,
      rerolls: RG.CFG.rerolls,
      lockedCard: null,
      pos: { x: 0, y: 0 },
      vel: { x: 0, y: 0 },
      attackTimer: 0,
      iframe: 0,
      buff: { atkMult: 1, timer: 0 },
      comboTimer: 0,
      trail: [],
      hpFlash: 0,
      dead: false,
      revivesUsed: 0
    };
    recalc(p);
    p.stats.hp = p.stats.maxHp;
    return p;
  }

  /* ---------- 15.5 属性重算 ---------- */
  const ADD_KEYS = ['maxHp', 'atk', 'defense', 'crit', 'critDmg', 'atkSpeed', 'moveSpeed', 'range', 'dodge', 'lifesteal', 'regen', 'maxMana'];
  const MULT_KEYS = ['maxHp', 'atk', 'moveSpeed', 'atkSpeed', 'range', 'skillDmg'];
  const SPECIAL = {
    reflect: 'reflect', reflect_add: 'reflect', revive_once: 'revive',
    executeThreshold: 'execute', onHitSlow: 'onHitSlow', gold_mult: 'goldMult',
    exp_mult: 'expMult', damageTaken_mult: 'damageTaken', skillDmg_mult: 'skillDmg',
    manaRegen_add: 'manaRegen', reroll_add: 'reroll'
  };

  function recalc(p) {
    const oldMax = p.stats && p.stats.maxHp ? p.stats.maxHp : 0;
    const oldHp = p.stats && typeof p.stats.hp === 'number' ? p.stats.hp : 0;

    /* 起手加入来自升级奖励的持久加法加成（p.add） */
    const add = {};
    ADD_KEYS.forEach(function (k) { add[k] = p.add[k] || 0; });
    const mult = { maxHp: 1, atk: 1, moveSpeed: 1, atkSpeed: 1, range: 1 };
    const flags = { reflect: 0, revive: 0, execute: 0, onHitSlow: 0, goldMult: 1, expMult: 1, damageTaken: 1, manaRegen: 0, reroll: 0, skillDmg: 1 };

    function applyEffects(effects) {
      if (!effects) return;
      Object.keys(effects).forEach(function (k) {
        const v = effects[k];
        if (SPECIAL[k]) { flags[SPECIAL[k]] += v; return; }
        if (k.slice(-5) === '_mult') {
          const base = k.slice(0, -5);
          if (base === 'skillDmg') { flags.skillDmg *= v; return; }
          if (base in mult) mult[base] *= v;
          return;
        }
        if (k.slice(-4) === '_add') {
          const base = k.slice(0, -4);
          if (base in add) add[base] += v;
          else if (base === 'mana') add.maxMana += v;
        }
      });
    }

    p.collectibles.forEach(function (it) { applyEffects(it.effects); });
    p.curses.forEach(function (it) { applyEffects(it.effects); });
    p.passives.forEach(function (it) { applyEffects(it.effects); });
    /* 商店属性强化（乘法） */
    if (p.shopMult) {
      ['atk', 'maxHp', 'moveSpeed', 'atkSpeed'].forEach(function (k) {
        if (p.shopMult[k]) mult[k] *= p.shopMult[k];
      });
    }

    const C = RG.CFG.caps;
    const b = p.base;

    const maxHp = Math.max(1, U.round((b.maxHp + add.maxHp + p.levelHp) * mult.maxHp));
    const atk = Math.max(1, U.round((b.atk + add.atk) * mult.atk));
    const defense = Math.max(0, b.defense + add.defense);
    const atkSpeed = U.clamp((b.atkSpeed + add.atkSpeed) * mult.atkSpeed, 0.25, C.atkSpeed);
    const crit = U.clamp(b.crit + add.crit, 0, C.crit);
    const critDmg = Math.max(1.2, b.critDmg + add.critDmg);
    const moveSpeed = U.clamp((b.moveSpeed + add.moveSpeed) * mult.moveSpeed, 60, C.moveSpeed);
    const range = Math.max(50, U.round((b.range + add.range) * mult.range));
    const dodge = U.clamp(add.dodge, 0, C.dodge);
    const lifesteal = U.clamp(add.lifesteal, 0, C.lifesteal);
    const regen = add.regen;

    const oldStats = p.stats;
    p.stats = {
      maxHp: maxHp, atk: atk, defense: defense, atkSpeed: atkSpeed, crit: crit,
      critDmg: critDmg, moveSpeed: moveSpeed, range: range, dodge: dodge,
      lifesteal: lifesteal, regen: regen
    };
    p.mults = mult;
    p.flags = flags;

    /* 资源上限：maxMana_add 只对法师的法力生效（其余职业无对应资源） */
    const clsMax = p.cls.resource.max;
    const resourceMax = Math.max(1, clsMax + (p.classId === 'mage' ? add.maxMana : 0));
    p.resource.max = resourceMax;
    p.resource.cur = Math.min(p.resource.cur, resourceMax);

    /* 生命同步：上限变化时按比例换算（3.2） */
    if (!oldStats || oldStats.maxHp === undefined) {
      p.stats.hp = maxHp;
    } else {
      if (oldMax > 0 && maxHp !== oldMax) {
        p.stats.hp = Math.min(maxHp, Math.ceil((oldHp / oldMax) * maxHp));
      } else {
        p.stats.hp = Math.min(oldHp, maxHp);
      }
    }
    return p.stats;
  }

  /* ---------- 资源 ---------- */
  function addResource(p, kind, amount) {
    if (p.resource.type !== kind) return;
    p.resource.cur = U.clamp(p.resource.cur + amount, 0, p.resource.max);
  }

  function heal(p, amount) {
    const hp = Math.min(p.stats.maxHp, p.stats.hp + amount);
    const real = hp - p.stats.hp;
    p.stats.hp = hp;
    return real;
  }

  function isLowMana(p) {
    return p.resource.type === 'mana' && p.resource.cur < 20;
  }

  /* ---------- 移动 / 状态 ---------- */
  function update(p, dt, game) {
    /* 增益计时 */
    if (p.buff.timer > 0) {
      p.buff.timer -= dt;
      if (p.buff.timer <= 0) { p.buff.timer = 0; p.buff.atkMult = 1; }
    }
    if (p.iframe > 0) p.iframe = Math.max(0, p.iframe - dt);
    if (p.hpFlash > 0) p.hpFlash = Math.max(0, p.hpFlash - dt);

    /* 生命回复（负值即诅咒造成的流失） */
    if (p.stats.regen !== 0 && !p.dead) {
      p.stats.hp = p.stats.hp + p.stats.regen * dt;
      if (p.stats.hp > p.stats.maxHp) p.stats.hp = p.stats.maxHp;
    }

    /* 资源被动回复 */
    if (p.resource.type === 'mana') {
      addResource(p, 'mana', (6 + p.flags.manaRegen) * dt);
    }

    /* 连击衰减：2 秒未命中清零 */
    if (p.resource.type === 'combo' && p.resource.cur > 0) {
      p.comboTimer -= dt;
      if (p.comboTimer <= 0) p.resource.cur = 0;
    }

    /* 移动 */
    const axis = (RG.Input && RG.Input.axis) ? RG.Input.axis() : null;
    if (axis && axis.active) {
      p.vel.x = axis.x * p.stats.moveSpeed;
      p.vel.y = axis.y * p.stats.moveSpeed;
      p.pos.x += p.vel.x * dt;
      p.pos.y += p.vel.y * dt;
      if (p.trail.length === 0 || U.dist(p.trail[p.trail.length - 1].x, p.trail[p.trail.length - 1].y, p.pos.x, p.pos.y) > 14) {
        p.trail.push({ x: p.pos.x, y: p.pos.y, life: 0.35 });
        if (p.trail.length > 12) p.trail.shift();
      }
    } else {
      p.vel.x = 0; p.vel.y = 0;
    }
    p.trail.forEach(function (t) { t.life -= dt; });
    p.trail = p.trail.filter(function (t) { return t.life > 0; });

    /* 自动攻击 */
    p.attackTimer -= dt;
    if (p.attackTimer <= 0 && !p.dead) {
      const fired = autoAttack(p, game);
      p.attackTimer = fired ? (1 / p.stats.atkSpeed) : 0.08;
    }
  }

  function nearestEnemy(p, game, maxRange) {
    let best = null, bestD = maxRange * maxRange;
    for (let i = 0; i < game.enemies.length; i++) {
      const e = game.enemies[i];
      if (e.dead) continue;
      const d = U.dist2(p.pos.x, p.pos.y, e.pos.x, e.pos.y);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  function autoAttack(p, game) {
    const acquire = Math.max(RG.CFG.targetAcquireRange, p.stats.range);
    const target = nearestEnemy(p, game, acquire);
    if (!target) return false;
    const dir = U.angleTo(p.pos.x, p.pos.y, target.pos.x, target.pos.y);

    /* 弓箭满连击：本次必暴击并清空 */
    let forceCrit = false;
    if (p.resource.type === 'combo' && p.resource.cur >= RG.CFG.critComboFull) {
      forceCrit = true;
      p.resource.cur = 0;
    }

    if (p.classId === 'melee') {
      RG.audio.play('swing');
      meleeSwing(p, game, dir, p.stats.range, 1, forceCrit);
      const splash = p.resource.type === 'rage' && p.resource.cur >= RG.CFG.rageSplashAt;
      if (splash) {
        RG.fx.slash(p.pos.x, p.pos.y, dir, Math.PI / 4, p.stats.range, p.cls.color, true);
        game.enemies.forEach(function (e) {
          if (e.dead) return;
          const d = U.dist(p.pos.x, p.pos.y, e.pos.x, e.pos.y);
          if (d <= p.stats.range * 1.05 + RG.CFG.rageSplashRadius) {
            if (U.inCone(e.pos.x, e.pos.y, p.pos.x, p.pos.y, dir, Math.PI / 3, p.stats.range + RG.CFG.rageSplashRadius)) {
              RG.combat.dealDamage(p, e, 1, game, { splash: true, forceCrit: false, color: RG.PAL.rage });
            }
          }
        });
      }
      return true;
    }

    if (p.classId === 'archer') {
      RG.audio.play('bow');
      RG.proj.spawnArrow(p, game, dir, 1, { forceCrit: forceCrit });
      return true;
    }

    RG.audio.play('bolt');
    RG.proj.spawnBolt(p, game, dir, 1, { forceCrit: forceCrit });
    return true;
  }

  /* 近战扇形：命中范围内所有敌人 */
  function meleeSwing(p, game, dir, radius, mult, forceCrit) {
    RG.fx.slash(p.pos.x, p.pos.y, dir, Math.PI / 4, radius, p.cls.color, false);
    let hits = 0;
    game.enemies.forEach(function (e) {
      if (e.dead) return;
      if (U.inCone(e.pos.x, e.pos.y, p.pos.x, p.pos.y, dir, Math.PI / 4, radius + e.r)) {
        RG.combat.dealDamage(p, e, mult, game, { forceCrit: forceCrit });
        hits++;
      }
    });
    return hits;
  }

  /* ---------- 受伤（3.3） ---------- */
  function takeDamage(p, rawAtk, game, source) {
    if (p.dead || p.iframe > 0) return 0;

    /* 闪避判定在伤害前 */
    if (U.chance(p.stats.dodge)) {
      RG.fx.text(p.pos.x, p.pos.y - 24, 'MISS', RG.PAL.sub, 15, true);
      RG.audio.play('dodge');
      return 0;
    }

    const defReduce = p.stats.defense / (p.stats.defense + RG.CFG.defenseK);
    let dmg = Math.max(1, U.round(rawAtk * (1 - defReduce) * p.flags.damageTaken));

    p.stats.hp -= dmg;
    p.hpFlash = 0.2;
    game.hurt = 0.2;
    game.shake = Math.max(game.shake, 4);
    RG.audio.play('hurt');
    RG.fx.text(p.pos.x, p.pos.y - 26, '-' + dmg, RG.PAL.hp, 16);

    /* 受击获得怒气 */
    addResource(p, 'rage', 12);

    /* 反伤 */
    if (p.flags.reflect > 0 && source && !source.dead) {
      const back = Math.max(1, U.round(dmg * p.flags.reflect));
      RG.enemy.hit(source, back, game, { fromReflect: true });
    }

    if (p.stats.hp <= 0) {
      p.stats.hp = 0;
      p.dead = true;
    }
    return dmg;
  }

  return {
    roll: roll, create: create, recalc: recalc, update: update,
    autoAttack: autoAttack, meleeSwing: meleeSwing, nearestEnemy: nearestEnemy,
    takeDamage: takeDamage, heal: heal, addResource: addResource, isLowMana: isLowMana
  };
})();

/* ---------- 伤害结算 ---------- */
RG.combat = (function () {
  const U = RG.U;

  /* 返回实际造成的伤害；target 为敌人或玩家 */
  function dealDamage(p, target, mult, game, opts) {
    opts = opts || {};
    if (!target || target.dead) return 0;

    const isSkill = !!opts.skill;
    /* 全局增伤：战吼等增益；技能额外吃 skillDmg 与低法力惩罚 */
    let global = p.buff.timer > 0 ? p.buff.atkMult : 1;
    if (isSkill) {
      global *= p.flags.skillDmg;
      if (RG.player.isLowMana(p)) global *= 0.7;
    }

    const def = (target.defense || 0);
    const defReduce = def / (def + RG.CFG.defenseK);
    const crit = opts.forceCrit || U.chance(p.stats.crit);
    const critMul = crit ? p.stats.critDmg : 1;

    let dmg = Math.max(1, U.round(p.stats.atk * mult * (1 - defReduce) * critMul * global));

    /* 处刑：低血直接斩杀 */
    if (p.flags.execute > 0 && (target.hp / target.maxHp) < p.flags.execute) {
      dmg = Math.max(dmg, Math.ceil(target.hp));
      RG.fx.text(target.pos.x, target.pos.y - 30, '处决', RG.PAL.legend, 18, true);
    }

    /* 吸血 */
    if (p.stats.lifesteal > 0 && !opts.noLifesteal) {
      RG.player.heal(p, dmg * p.stats.lifesteal);
    }

    /* 弓箭连击层数 / 近战怒气 */
    if (p.resource.type === 'combo') { p.resource.cur = Math.min(p.resource.max, p.resource.cur + 1); p.comboTimer = RG.CFG.comboDecay; }
    if (p.resource.type === 'rage') RG.player.addResource(p, 'rage', 8);

    /* 命中减速（冰霜之心） */
    if (p.flags.onHitSlow > 0 && target.applySlow) target.applySlow(p.flags.onHitSlow, 1);

    RG.enemy.hit(target, dmg, game, {
      crit: crit, color: opts.color || (crit ? RG.PAL.gold : RG.PAL.text), silent: opts.silent
    });
    return dmg;
  }

  return { dealDamage: dealDamage };
})();
