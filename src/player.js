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

  function create(classId, rolled, sigil) {
    const cls = RG.CLASSES[classId];
    const base = rolled || roll(classId);
    const p = {
      classId: classId,
      cls: cls,
      sigil: sigil || null,          // 局外命运印记：只在开局时注入，不进入本局奖励池
      sigilGuard: 0,                 // 铁心护符：本局还能挡下的致命伤次数
      level: 1,
      exp: 0,
      gold: 0,
      ceil: 0,                          // 本波已获得的经验（用于节奏观察）
      base: {
        maxHp: base.maxHp, atk: base.atk, defense: base.defense,
        atkSpeed: cls.atkSpeed, crit: cls.crit, critDmg: cls.critDmg,
        moveSpeed: cls.moveSpeed, range: cls.range
      },
      add: { maxHp: 0, atk: 0, defense: 0, crit: 0, critDmg: 0, atkSpeed: 0, moveSpeed: 0, range: 0, dodge: 0, lifesteal: 0, regen: 0, regenPct: 0, maxMana: 0, cdr: 0 },
      mults: { maxHp: 1, atk: 1, moveSpeed: 1, atkSpeed: 1, range: 1, skillDmg: 1 },
      flags: { reflect: 0, revive: 0, execute: 0, onHitSlow: 0, goldMult: 1, expMult: 1, damageTaken: 1, manaRegen: 0, reroll: 0, shieldBlock: 0, shieldArc: 0, doubleShot: 0, arcaneEcho: 0, atkPerCurse: 0, cleanseHealPct: 0, goldPerCurse: 0, maxHpPerCurse: 0, curseVeil: 0, lowHpAtk: 0, lowHpThreshold: 0.4, killAtkSpeed: 0, killAtkDuration: 4, killStackMax: 5, manaOnSkillHit: 0 },
      stats: {},
      levelHp: 0,
      eventMaxHp: 0,
      shopMult: { atk: 1, maxHp: 1, moveSpeed: 1, atkSpeed: 1 },
      resource: { type: cls.resource.type, name: cls.resource.name, cur: cls.resource.max, max: cls.resource.max, color: cls.resource.color },
      skills: [],          // { def, timer, lv, cdMax }：等级属于单个技能槽，不共享
      passives: [],        // 被动技能定义
      passiveLv: {},       // 被动技能等级表：id -> Lv，默认 1
      collectibles: [],    // 收藏品定义
      curses: [],          // 诅咒定义（可重复）
      curseStacks: 0,
      rerolls: RG.CFG.rerolls,
      lockedCard: null,
      pos: { x: 0, y: 0 },
      vel: { x: 0, y: 0 },
      facing: -Math.PI / 2,   // 最近一次移动 / 攻击朝向；战士盾牌格挡按它判断正面
      attackTimer: 0,
      iframe: 0,
      buff: { atkMult: 1, timer: 0 },
      guardTimer: 0,
      guardPct: 0,
      slowTimer: 0,        // 被 Boss 酸液 / 牢笼 / 铁蒺藜减速的剩余时间
      slowPct: 0,
      killSpeedStacks: 0,  // 掠食本能：击杀叠层
      killSpeedTimer: 0,   // 掠食本能：叠层剩余时间
      windup: null,        // { timer, total, id, dir }：冲撞类技能的前摇
      comet: null,         // { timer, angle, cd, x, y }：环绕彗星
      comboTimer: 0,
      trail: [],
      hpFlash: 0,
      dead: false,
      revivesUsed: 0
    };
    recalc(p);
    p.stats.hp = p.stats.maxHp;
    /* 局外命运印记的开局资源：金币 / 重掷 / 铁心护符次数，都不参与属性重算 */
    if (p.sigil && p.sigil.effects) {
      p.gold += p.sigil.effects.startGold || 0;
      p.rerolls += p.sigil.effects.rerolls || 0;
      p.sigilGuard = Math.max(0, p.sigil.effects.lastStand || 0);
    }
    return p;
  }

  /* ---------- 15.5 属性重算 ---------- */
  const ADD_KEYS = ['maxHp', 'atk', 'defense', 'crit', 'critDmg', 'atkSpeed', 'moveSpeed', 'range', 'dodge', 'lifesteal', 'regen', 'regenPct', 'maxMana', 'cdr'];
  const MULT_KEYS = ['maxHp', 'atk', 'moveSpeed', 'atkSpeed', 'range', 'skillDmg'];
  const SPECIAL = {
    reflect: 'reflect', reflect_add: 'reflect', revive_once: 'revive',
    executeThreshold: 'execute', onHitSlow: 'onHitSlow',
    manaRegen_add: 'manaRegen', reroll_add: 'reroll',
    shieldBlock: 'shieldBlock', shieldArc: 'shieldArc',
    doubleShot: 'doubleShot', arcaneEcho: 'arcaneEcho',
    atkPerCurse: 'atkPerCurse', cleanseHealPct: 'cleanseHealPct',
    goldPerCurse: 'goldPerCurse', maxHpPerCurse: 'maxHpPerCurse',
    lowHpAtk: 'lowHpAtk', lowHpThreshold: 'lowHpThreshold',
    killAtkSpeed: 'killAtkSpeed', killAtkDuration: 'killAtkDuration', killStackMax: 'killStackMax',
    manaOnSkillHit: 'manaOnSkillHit'
  };
  /* 这几个是“阈值 / 上限”类配置，被动效果应覆盖默认值，不能累加 */
  const SPECIAL_SET = {
    lowHpThreshold: 'lowHpThreshold', killAtkDuration: 'killAtkDuration',
    killStackMax: 'killStackMax', shieldArc: 'shieldArc'
  };
  /* 这几个旗标本身是倍率，必须乘算，不能当成加法字段 */
  const SPECIAL_MULT = {
    damageTaken_mult: 'damageTaken', skillDmg_mult: 'skillDmg',
    exp_mult: 'expMult', gold_mult: 'goldMult'
  };

  function clampPassiveLv(lv) {
    return Math.max(1, Math.min(RG.CFG.skillMaxLv || 15, Math.floor(lv || 1)));
  }

  function passiveLevel(p, def) {
    if (!def || !def.id) return 1;
    return clampPassiveLv(p && p.passiveLv ? p.passiveLv[def.id] : 1);
  }

  /* 被动与主动共用同一套等级强度：Lv.1 ×1，每级 +10% 效果 */
  function passivePower(lv) {
    return 1 + (clampPassiveLv(lv) - 1) * 0.10;
  }

  /* 被动效果随等级缩放：
     _add / 概率类按倍率增长，_mult 围绕 1 增长，几何角度 shieldArc 保持不变。 */
  function effectivePassiveEffects(def, lv) {
    if (!def || !def.effects) return null;
    const power = passivePower(lv);
    const out = {};
    Object.keys(def.effects).forEach(function (k) {
      const v = def.effects[k];
      if (k === 'shieldArc') { out[k] = v; return; }
      if (k === 'lowHpThreshold' || k === 'killAtkDuration' || k === 'killStackMax') { out[k] = v; return; }
      if (k === 'lowHpAtk' || k === 'killAtkSpeed' || k === 'manaOnSkillHit') { out[k] = v * power; return; }
      if (k === 'shieldBlock') { out[k] = Math.min(0.70, v * power); return; }
      if (k === 'doubleShot') { out[k] = Math.min(0.50, v * power); return; }
      if (k === 'arcaneEcho') { out[k] = v * power; return; }
      if (k.slice(-5) === '_mult') { out[k] = 1 + (v - 1) * power; return; }
      if (k.slice(-4) === '_add') { out[k] = v * power; return; }
      out[k] = v;
    });
    return out;
  }

  function recalc(p) {
    const oldMax = p.stats && p.stats.maxHp ? p.stats.maxHp : 0;
    const oldHp = p.stats && typeof p.stats.hp === 'number' ? p.stats.hp : 0;

    /* 起手加入来自升级奖励的持久加法加成（p.add） */
    const add = {};
    ADD_KEYS.forEach(function (k) { add[k] = p.add[k] || 0; });
    const mult = { maxHp: 1, atk: 1, defense: 1, moveSpeed: 1, atkSpeed: 1, range: 1 };
    const flags = { reflect: 0, revive: 0, execute: 0, onHitSlow: 0, goldMult: 1, expMult: 1, damageTaken: 1, manaRegen: 0, reroll: 0, skillDmg: 1, curseBless: 0, shieldBlock: 0, shieldArc: 0, doubleShot: 0, arcaneEcho: 0, atkPerCurse: 0, cleanseHealPct: 0, goldPerCurse: 0, maxHpPerCurse: 0, curseVeil: 0, lowHpAtk: 0, lowHpThreshold: 0.4, killAtkSpeed: 0, killAtkDuration: 4, killStackMax: 5, manaOnSkillHit: 0 };

    function applyEffects(effects) {
      if (!effects) return;
      Object.keys(effects).forEach(function (k) {
        const v = effects[k];
        if (SPECIAL_MULT[k]) { flags[SPECIAL_MULT[k]] *= v; return; }
        if (SPECIAL_SET[k]) { flags[SPECIAL_SET[k]] = v; return; }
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

    const curseBless = p.collectibles.some(function (it) {
      return it.effects && it.effects.curseBless;
    });
    const curseVeil = p.collectibles.some(function (it) {
      return it.effects && it.effects.curseVeil;
    });
    p.collectibles.forEach(function (it) { applyEffects(it.effects); });
    p.curses.forEach(function (it) { applyEffects(effectiveCurseEffects(it, curseBless, curseVeil)); });
    p.passives.forEach(function (it) { applyEffects(effectivePassiveEffects(it, passiveLevel(p, it))); });
    flags.curseBless = curseBless ? 1 : 0;
    flags.curseVeil = curseVeil ? 1 : 0;
    /* 正负交换可能把反伤加成翻成负值；反伤最低为 0，避免出现负反伤 */
    flags.reflect = Math.max(0, flags.reflect);
    /* 商店属性强化（乘法） */
    if (p.shopMult) {
      ['atk', 'maxHp', 'moveSpeed', 'atkSpeed'].forEach(function (k) {
        if (p.shopMult[k]) mult[k] *= p.shopMult[k];
      });
    }
    /* 局外命运印记：只做横向修正，不提供永久攻击 / 生命数值 */
    if (p.sigil && p.sigil.effects) {
      const se = p.sigil.effects;
      if (se.moveSpeedPct) mult.moveSpeed *= (1 + se.moveSpeedPct);
      if (se.crit) add.crit += se.crit;
      if (se.expPct) flags.expMult *= (1 + se.expPct);
    }
    /* 咒力王冠：每拥有一层诅咒，攻击力乘区增加；诅咒净化后即时回落 */
    if (flags.atkPerCurse && p.curses && p.curses.length) {
      mult.atk *= (1 + flags.atkPerCurse * p.curses.length);
    }

    const C = RG.CFG.caps;
    const b = p.base;

    const maxHp = Math.max(1, U.round((b.maxHp + add.maxHp + p.levelHp + (p.eventMaxHp || 0)) * mult.maxHp));
    const atk = Math.max(1, U.round((b.atk + add.atk) * mult.atk));
    const defense = Math.max(0, U.round((b.defense + add.defense) * mult.defense));
    const atkSpeed = U.clamp((b.atkSpeed + add.atkSpeed) * mult.atkSpeed, 0.25, C.atkSpeed);
    const crit = U.clamp(b.crit + add.crit, 0, C.crit);
    const critDmg = Math.max(1.2, b.critDmg + add.critDmg);
    const moveSpeed = U.clamp((b.moveSpeed + add.moveSpeed) * mult.moveSpeed, 60, C.moveSpeed);
    const range = Math.max(50, U.round((b.range + add.range) * mult.range));
    const dodge = U.clamp(add.dodge, 0, C.dodge);
    const lifesteal = U.clamp(add.lifesteal, 0, C.lifesteal);
    const cdr = U.clamp(add.cdr, 0, C.cdr);
    /* 基础 / 升级再生是固定数值；诅咒的持续流失与藏品再生走最大生命百分比 */
    const regen = Math.max(0, add.regen);
    const regenPct = U.clamp(add.regenPct, -C.drainPct, C.regenPct);

    const oldStats = p.stats;
    p.stats = {
      maxHp: maxHp, atk: atk, defense: defense, atkSpeed: atkSpeed, crit: crit,
      critDmg: critDmg, moveSpeed: moveSpeed, range: range, dodge: dodge,
      lifesteal: lifesteal, cdr: cdr, regen: regen, regenPct: regenPct
    };
    p.mults = mult;
    p.flags = flags;

    /* 冷却缩减提高时，把正在转的 CD 与 HUD 基准一起按比例缩短，避免面板与实际不一致 */
    if (oldStats && typeof oldStats.cdr === 'number' && cdr > oldStats.cdr && p.skills) {
      const ratio = (1 - cdr) / (1 - oldStats.cdr);
      p.skills.forEach(function (s) {
        if (s.timer > 0) s.timer *= ratio;
        if (s.cdMax > 0) s.cdMax *= ratio;
      });
    }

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

  /* 单条诅咒效果的原始正负：1 正 / -1 负 / 0 中立 */
  function curseEffectPolarity(k, v) {
    if (k === 'curseBless') return 0;
    if (k.slice(-5) === '_mult') {
      if (k === 'damageTaken_mult') return v < 1 ? 1 : (v > 1 ? -1 : 0);
      return v > 1 ? 1 : (v < 1 ? -1 : 0);
    }
    if (k.slice(-4) === '_add') return v > 0 ? 1 : (v < 0 ? -1 : 0);
    return 0;
  }

  function invertCurseEffect(k, v) {
    if (k.slice(-5) === '_mult') return 1 / v;
    if (k.slice(-4) === '_add') return -v;
    return v;
  }

  /* 命运反转：不再区分正负面，所有诅咒都参与整条效果交换 */
  function curseSwapEnabled(item) {
    return !!(item && item.effects);
  }

  /* 命运反转：所有诅咒的全部效果做正负交换，纯负面也参与。
     无咒面纱：单独存在时丢掉原始负面；与命运反转同时存在时，
     丢掉「原始正面翻转后变成负面」的那些效果，只保留原始负面翻转后的收益。 */
  function effectiveCurseEffects(item, blessed, veil) {
    if (!item || !item.effects) return null;
    const swap = !!blessed;
    const ignore = !!veil;
    if (!swap && !ignore) return item.effects;
    const out = {};
    Object.keys(item.effects).forEach(function (k) {
      if (k === 'curseBless') return;
      const v = item.effects[k];
      const polarity = curseEffectPolarity(k, v);
      if (ignore && !swap) {
        if (polarity < 0) return;          // 单独面纱：原始负面无效
        out[k] = v;
        return;
      }
      if (swap && !ignore) {
        out[k] = invertCurseEffect(k, v);  // 只反转：整条反极性
        return;
      }
      /* 反转 + 面纱：原始正面翻转后的负面被无视，原始负面翻转后保留 */
      if (polarity > 0) return;
      out[k] = invertCurseEffect(k, v);
    });
    return out;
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

  /* 获得诅咒：统一入口，负责诅咒层数、厄运钱袋的金币与生命上限奖励 */
  function gainCurse(p, curse) {
    if (!p || !curse) return null;
    p.curses.push(curse);
    p.curseStacks = Math.max(0, (p.curseStacks || 0) + 1);
    const goldGain = Math.max(0, (p.flags && p.flags.goldPerCurse) || 0);
    const hpGain = Math.max(0, (p.flags && p.flags.maxHpPerCurse) || 0);
    if (goldGain) p.gold = (p.gold || 0) + goldGain;
    if (hpGain) p.eventMaxHp = (p.eventMaxHp || 0) + hpGain;
    recalc(p);
    return { curse: curse, goldGain: goldGain, hpGain: hpGain };
  }

  /* 净化诅咒：统一入口，负责层数与净化之泪的百分比回血 */
  function cleanseCurse(p) {
    if (!p || !p.curses || !p.curses.length) return null;
    const cursed = p.curses.pop();
    p.curseStacks = Math.max(0, (p.curseStacks || 0) - 1);
    recalc(p);
    const healPct = Math.max(0, (p.flags && p.flags.cleanseHealPct) || 0);
    const healed = healPct > 0 ? heal(p, p.stats.maxHp * healPct) : 0;
    return { curse: cursed, healPct: healPct, healed: healed };
  }

  function isLowMana(p) {
    return p.resource.type === 'mana' && p.resource.cur < 20;
  }

  /* 被动「奥术回响」：每颗经验球回复 2 点法力，返回实际回复量 */
  function onGainExp(p) {
    if (!p || p.dead || p.classId !== 'mage' || !p.flags || !p.flags.arcaneEcho) return 0;
    const before = p.resource.cur;
    addResource(p, 'mana', p.flags.arcaneEcho);
    return p.resource.cur - before;
  }

  /* 被动「掠食本能」：击杀后短时间叠加攻速，最多 5 层 */
  function onKill(p, enemy) {
    if (!p || p.dead || !p.flags || !p.flags.killAtkSpeed) return 0;
    p.killSpeedStacks = Math.min(p.flags.killStackMax || 5, (p.killSpeedStacks || 0) + 1);
    p.killSpeedTimer = p.flags.killAtkDuration || 4;
    if (p.killSpeedStacks >= (p.flags.killStackMax || 5)) {
      RG.fx.text(p.pos.x, p.pos.y - 42, '掠食 ' + p.killSpeedStacks + ' 层', RG.PAL.rage, 13, true);
    }
    return p.killSpeedStacks;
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
    if (p.killSpeedTimer > 0) {
      p.killSpeedTimer = Math.max(0, p.killSpeedTimer - dt);
      if (p.killSpeedTimer === 0) { p.killSpeedStacks = 0; }
    }
    if (p.guardTimer > 0) {
      p.guardTimer = Math.max(0, p.guardTimer - dt);
      if (p.guardTimer === 0) p.guardPct = 0;
    }
    if (p.slowTimer > 0) {
      p.slowTimer = Math.max(0, p.slowTimer - dt);
      if (p.slowTimer === 0) p.slowPct = 0;
    }

    /* 生命变化：固定再生 + 最大生命百分比（负值为持续流失） */
    if (!p.dead && (p.stats.regen !== 0 || p.stats.regenPct !== 0)) {
      const change = p.stats.regen * dt + p.stats.maxHp * p.stats.regenPct * dt;
      p.stats.hp += change;
      if (p.stats.hp > p.stats.maxHp) {
        p.stats.hp = p.stats.maxHp;
      } else if (p.stats.hp <= 0) {
        if ((p.sigilGuard || 0) > 0) {
          p.sigilGuard -= 1;
          p.stats.hp = 1;
          p.iframe = Math.max(p.iframe, 1.2);
          RG.fx.text(p.pos.x, p.pos.y - 36, '铁心护符 · 不倒', RG.PAL.legend, 16, true);
          RG.fx.ring(p.pos.x, p.pos.y, 72, RG.PAL.legend);
          RG.ui.toast('铁心护符：以 1 点生命撑住');
          RG.audio.play('revive');
        } else {
          p.stats.hp = 0;
          p.dead = true;
        }
      }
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
    if (p.rootTimer > 0) p.rootTimer = Math.max(0, p.rootTimer - dt);
    const axis = (RG.Input && RG.Input.axis) ? RG.Input.axis() : null;
    if (p.cageLock) {
      /* 白骨牢笼：定身，但仍可用普攻打碎骨头 */
      p.vel.x = 0; p.vel.y = 0;
      if (axis && axis.active) p.facing = Math.atan2(axis.y, axis.x);
    } else if (p.rootTimer > 0) {
      /* 捕兽夹：短暂定身 */
      p.vel.x = 0; p.vel.y = 0;
    } else if (axis && axis.active) {
      const move = p.stats.moveSpeed * (p.slowTimer > 0 ? Math.max(0.1, 1 - p.slowPct) : 1);
      p.vel.x = axis.x * move;
      p.vel.y = axis.y * move;
      if (RG.wall) RG.wall.moveCircle(p, p.vel.x * dt, p.vel.y * dt, RG.CFG.playerRadius, game);
      else { p.pos.x += p.vel.x * dt; p.pos.y += p.vel.y * dt; }
      p.facing = Math.atan2(axis.y, axis.x);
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
      const killSpeed = 1 + (p.killSpeedStacks || 0) * (p.flags.killAtkSpeed || 0);
      p.attackTimer = fired ? (1 / (p.stats.atkSpeed * killSpeed)) : 0.08;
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
    let target = nearestEnemy(p, game, acquire);
    /* 场上没有敌人时把补给箱当目标，远程职业也能主动打箱；
     * 围墙不参与自动索敌：只有扇形/爆炸等范围伤害扫到墙片时才被动受击。 */
    if (!target && game.crates && RG.crate) target = RG.crate.nearest(p, game, acquire);
    if (!target) {
      /* 被牢笼定身且附近没有敌人时，普攻也能敲碎笼骨 */
      if (p.cageId && RG.enemy && RG.enemy.damageHazards) {
        RG.audio.play('swing');
        RG.enemy.damageHazards(game, p, p.stats.atk);
        return true;
      }
      return false;
    }
    const dir = U.angleTo(p.pos.x, p.pos.y, target.pos.x, target.pos.y);
    p.facing = dir;

    /* 弓箭满连击：本次必暴击并清空 */
    let forceCrit = false;
    if (p.resource.type === 'combo' && p.resource.cur >= RG.CFG.critComboFull) {
      forceCrit = true;
      p.resource.cur = 0;
    }

    if (p.classId === 'melee') {
      RG.audio.play('swing');
      /* 记录本次扇形已经命中的目标，怒气溅射不再对同一目标二次结算 */
      const hitList = [];
      meleeSwing(p, game, dir, p.stats.range, 1, forceCrit, hitList);
      const splash = p.resource.type === 'rage' && p.resource.cur >= RG.CFG.rageSplashAt;
      if (splash) {
        const splashMult = RG.CFG.rageSplashPct || 0.2;
        RG.fx.slash(p.pos.x, p.pos.y, dir, Math.PI / 3, p.stats.range + RG.CFG.rageSplashRadius, p.cls.color, true);
        game.enemies.forEach(function (e) {
          if (e.dead || hitList.indexOf(e) >= 0) return;
          const d = U.dist(p.pos.x, p.pos.y, e.pos.x, e.pos.y);
          if (d <= p.stats.range * 1.05 + RG.CFG.rageSplashRadius) {
            if (U.inCone(e.pos.x, e.pos.y, p.pos.x, p.pos.y, dir, Math.PI / 3, p.stats.range + RG.CFG.rageSplashRadius)) {
              RG.combat.dealDamage(p, e, splashMult, game, { splash: true, forceCrit: false, color: RG.PAL.text, melee: true });
            }
          }
        });
        /* 怒气溅射也能砸到补给箱与墙片；同一次挥砍不重复扣血 */
        RG.crate.hitInCone(game, p.pos.x, p.pos.y, dir, Math.PI / 3, p.stats.range + RG.CFG.rageSplashRadius, function (c) {
          if (hitList.indexOf(c) >= 0) return;
          RG.combat.dealDamage(p, c, splashMult, game, { splash: true, forceCrit: false, color: RG.PAL.text, melee: true });
        });
        if (game.walls && RG.wall) {
          RG.wall.hitInCone(game, p.pos.x, p.pos.y, dir, Math.PI / 3, p.stats.range + RG.CFG.rageSplashRadius, function (pc) {
            if (hitList.indexOf(pc) >= 0) return;
            RG.combat.dealDamage(p, pc, splashMult, game, { splash: true, forceCrit: false, color: RG.PAL.text, melee: true });
          });
        }
      }
      return true;
    }

    if (p.classId === 'archer') {
      RG.audio.play('bow');
      RG.proj.spawnArrow(p, game, dir, 1, { forceCrit: forceCrit });
      /* 被动「双箭齐发」：25% 额外一箭，第二箭独立结算 */
      const doubleChance = p.flags.doubleShot || 0;
      if (doubleChance > 0 && !p._doubleShotSuppress && (p._doubleShotForce || U.chance(doubleChance))) {
        RG.proj.spawnArrow(p, game, dir + 0.035, 1, { forceCrit: forceCrit });
        RG.fx.text(p.pos.x, p.pos.y - 30, '双箭', RG.PAL.gold, 13, true);
      }
      return true;
    }

    RG.audio.play('bolt');
    RG.proj.spawnBolt(p, game, dir, 1, { forceCrit: forceCrit });
    return true;
  }

  /* 近战扇形：命中范围内所有敌人 */
  function meleeSwing(p, game, dir, radius, mult, forceCrit, hitList) {
    RG.fx.slash(p.pos.x, p.pos.y, dir, Math.PI / 4, radius, p.cls.color, false);
    let hits = 0;
    hitList = hitList || [];
    game.enemies.forEach(function (e) {
      if (e.dead) return;
      if (U.inCone(e.pos.x, e.pos.y, p.pos.x, p.pos.y, dir, Math.PI / 4, radius + e.r)) {
        RG.combat.dealDamage(p, e, mult, game, { forceCrit: forceCrit, melee: true });
        hitList.push(e);
        hits++;
      }
    });
    /* 补给箱同样吃这一刀 */
    if (game.crates && RG.crate) {
      RG.crate.hitInCone(game, p.pos.x, p.pos.y, dir, Math.PI / 4, radius, function (c) {
        RG.combat.dealDamage(p, c, mult, game, { forceCrit: forceCrit });
        hitList.push(c);
        hits++;
      });
    }
    /* 围墙单片：近战扇形也能逐片击破 */
    if (game.walls && RG.wall) {
      RG.wall.hitInCone(game, p.pos.x, p.pos.y, dir, Math.PI / 4, radius, function (pc) {
        RG.combat.dealDamage(p, pc, mult, game, { forceCrit: forceCrit, melee: true });
        hitList.push(pc);
        hits++;
      });
    }
    return hits;
  }

  /* ---------- 受伤（3.3） ---------- */
  function applySlow(p, pct, dur) {
    if (!p || p.dead || pct <= 0) return;
    p.slowPct = Math.max(p.slowPct || 0, Math.min(0.9, pct));
    p.slowTimer = Math.max(p.slowTimer || 0, dur || 1);
  }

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
    /* 法力护盾：减伤窗口内再打折 */
    if (p.guardTimer > 0 && p.guardPct > 0) {
      dmg = Math.max(1, U.round(dmg * (1 - p.guardPct)));
    }
    /* 被动「盾牌格挡」：正面 120° 内额外减伤 40% */
    const block = p.flags.shieldBlock || 0;
    if (block > 0 && source && source.pos && !source.isProjectile && typeof p.facing === 'number') {
      const arc = p.flags.shieldArc || Math.PI / 3;
      const fromDir = U.angleTo(p.pos.x, p.pos.y, source.pos.x, source.pos.y);
      if (U.angleDiff(fromDir, p.facing) <= arc / 2) {
        dmg = Math.max(1, U.round(dmg * (1 - block)));
        RG.fx.text(p.pos.x, p.pos.y - 40, '格挡', RG.PAL.mana, 13, true);
      }
    }

    p.stats.hp -= dmg;
    /* 奥术畸体词条：命中玩家时额外烧掉一部分当前资源 */
    if (source && source.bossDef && source.bossDef.resourceBurn && dmg > 0 && p.resource) {
      const rb = source.bossDef.resourceBurn;
      const lost = Math.max(rb.min || 0, Math.round(p.resource.cur * (rb.pct || 0.18)));
      if (lost > 0) {
        p.resource.cur = Math.max(0, p.resource.cur - lost);
        RG.fx.text(p.pos.x, p.pos.y - 42, '资源 -' + lost, RG.PAL.epic, 13, true);
      }
    }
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
      /* 铁心护符：每局首次致命伤改为保留 1 生命，并给 1.2 秒无敌窗口 */
      if ((p.sigilGuard || 0) > 0) {
        p.sigilGuard -= 1;
        p.stats.hp = 1;
        p.iframe = Math.max(p.iframe, 1.2);
        RG.fx.text(p.pos.x, p.pos.y - 36, '铁心护符 · 不倒', RG.PAL.legend, 16, true);
        RG.fx.ring(p.pos.x, p.pos.y, 72, RG.PAL.legend);
        RG.ui.toast('铁心护符：以 1 点生命撑住');
        RG.audio.play('revive');
        return dmg;
      }
      p.stats.hp = 0;
      p.dead = true;
    }
    return dmg;
  }

  return {
    roll: roll, create: create, recalc: recalc, update: update,
    autoAttack: autoAttack, meleeSwing: meleeSwing, nearestEnemy: nearestEnemy,
    takeDamage: takeDamage, heal: heal, addResource: addResource, isLowMana: isLowMana,
    applySlow: applySlow, onGainExp: onGainExp, onKill: onKill, effectiveCurseEffects: effectiveCurseEffects,
    passiveLevel: passiveLevel, passivePower: passivePower, effectivePassiveEffects: effectivePassiveEffects,
    curseSwapEnabled: curseSwapEnabled, gainCurse: gainCurse, cleanseCurse: cleanseCurse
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
    /* 全局增伤：战吼等增益；技能额外吃 skillDmg、单体技能等级倍率与低法力惩罚 */
    let global = p.buff.timer > 0 ? p.buff.atkMult : 1;
    /* 战斗恍惚：低血量时提升攻击力，实时读取生命比例 */
    if (p.flags.lowHpAtk > 0 && p.stats.hp <= p.stats.maxHp * (p.flags.lowHpThreshold || 0.4)) {
      global *= 1 + p.flags.lowHpAtk;
    }
    if (isSkill) {
      const skillPower = typeof opts.skillPower === 'number' ? opts.skillPower : (p._skillPower || 1);
      global *= p.flags.skillDmg * skillPower;
      if (RG.player.isLowMana(p)) global *= 0.7;
    }
    /* 冻结目标：后续伤害提高，和眩晕时间一起由技能施加 */
    if (target.freezeTimer > 0) global *= 1 + (target.freezeDamageBonus || 0.15);

    const rawDef = target.defense || 0;
    const armorBreak = (target.armorBreakTimer > 0 ? (target.armorBreakPct || 0) : 0);
    const def = rawDef * (1 - armorBreak);
    const defReduce = def / (def + RG.CFG.defenseK);
    const crit = opts.forceCrit || U.chance(p.stats.crit);
    const critMul = crit ? p.stats.critDmg : 1;

    let dmg = Math.max(1, U.round(p.stats.atk * mult * (1 - defReduce) * critMul * global));

    /* 围墙单片：不参与处决、吸血和击杀计数，只按防御后伤害扣血 */
    if (target.wallPiece) {
      RG.wall.hit(target, dmg, game, { silent: opts.silent });
      return dmg;
    }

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
      crit: crit, color: opts.color || (crit ? RG.PAL.gold : RG.PAL.text), silent: opts.silent,
      melee: !!opts.melee || (isSkill && p.classId === 'melee'),
      fromX: p.pos.x, fromY: p.pos.y, attacker: p, skill: isSkill
    });
    /* 法力回馈：技能每命中一个敌人回复固定法力 */
    if (isSkill && p.flags.manaOnSkillHit > 0 && target !== p) {
      RG.player.addResource(p, 'mana', p.flags.manaOnSkillHit);
    }
    if (RG.enemy.damageHazards && !target.crate) RG.enemy.damageHazards(game, p, dmg);
    return dmg;
  }

  return { dealDamage: dealDamage };
})();
