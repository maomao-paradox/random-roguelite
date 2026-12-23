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
      add: { maxHp: 0, atk: 0, defense: 0, crit: 0, critDmg: 0, atkSpeed: 0, moveSpeed: 0, range: 0, dodge: 0, lifesteal: 0, regen: 0, regenPct: 0, maxMana: 0, cdr: 0, atkPct: 0, maxHpPct: 0 },
      mults: { maxHp: 1, atk: 1, moveSpeed: 1, atkSpeed: 1, range: 1, skillDmg: 1 },
      flags: { reflect: 0, revive: 0, execute: 0, onHitSlow: 0, goldMult: 1, expMult: 1, caravanBuyMult: 1, caravanSellMult: 1, rageGainMult: 1, comboDurationMult: 1, damageTaken: 1, curseDamageTaken: 1, healingReceived: 1, manaRegen: 0, reroll: 0, skillDmg: 1, curseBless: 0, collectibleCap: 0, shieldBlock: 0, shieldArc: 0, doubleShot: 0, arcaneEcho: 0, atkPerCurse: 0, atkPerCurseCurve: 0, cleanseHealPct: 0, goldPerCurse: 0, maxHpPerCurse: 0, curseVeil: 0, lowHpAtk: 0, lowHpThreshold: 0.4, killAtkSpeed: 0, killAtkDuration: 4, killStackMax: 5, manaOnSkillHit: 0 },
      elementAffinity: null,
      elementWind: { timer: 0 },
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
      nextAttackCrit: false,
      iframe: 0,
      buff: { atkMult: 1, timer: 0 },
      guardTimer: 0,
      guardPct: 0,
      slowTimer: 0,        // 被 Boss 酸液 / 牢笼 / 铁蒺藜减速的剩余时间
      slowPct: 0,
      suppress: null,      // 重装统领「重力锁链」：临时压低攻速 / 移速 / 暴击
      killSpeedStacks: 0,  // 掠食本能：击杀叠层
      killSpeedTimer: 0,   // 掠食本能：叠层剩余时间
      killGrowth: {},      // 击杀成长藏品：藏品 id -> 持有期间累计击杀数
      adrenalineTimer: 0,  // 肾上腺素：剩余衰减时间（秒），0 表示未激活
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
  const ADD_KEYS = ['maxHp', 'atk', 'defense', 'crit', 'critDmg', 'atkSpeed', 'moveSpeed', 'range', 'dodge', 'lifesteal', 'regen', 'regenPct', 'maxMana', 'cdr', 'atkPct', 'maxHpPct'];
  const MULT_KEYS = ['maxHp', 'atk', 'moveSpeed', 'atkSpeed', 'range', 'skillDmg'];
  const SPECIAL = {
    reflect: 'reflect', reflect_add: 'reflect', revive_once: 'revive',
    executeThreshold: 'execute', onHitSlow: 'onHitSlow',
    manaRegen_add: 'manaRegen', reroll_add: 'reroll',
    shieldBlock: 'shieldBlock', shieldArc: 'shieldArc',
    doubleShot: 'doubleShot', arcaneEcho: 'arcaneEcho',
    collectibleCap: 'collectibleCap',
    atkPerCurse: 'atkPerCurse', atkPerCurseCurve: 'atkPerCurseCurve', cleanseHealPct: 'cleanseHealPct',
    goldPerCurse: 'goldPerCurse', maxHpPerCurse: 'maxHpPerCurse',
    lowHpAtk: 'lowHpAtk', lowHpThreshold: 'lowHpThreshold',
    killAtkSpeed: 'killAtkSpeed', killAtkDuration: 'killAtkDuration', killStackMax: 'killStackMax',
    manaOnSkillHit: 'manaOnSkillHit'
  };
  /* 这几个是“阈值 / 上限”类配置，被动效果应覆盖默认值，不能累加 */
  const SPECIAL_SET = {
    lowHpThreshold: 'lowHpThreshold', killAtkDuration: 'killAtkDuration',
    killStackMax: 'killStackMax', shieldArc: 'shieldArc',
    collectibleCap: 'collectibleCap'
  };
  /* 这几个旗标本身是倍率，必须乘算，不能当成加法字段 */
  const SPECIAL_MULT = {
    damageTaken_mult: 'damageTaken', skillDmg_mult: 'skillDmg',
    exp_mult: 'expMult', gold_mult: 'goldMult',
    caravanBuy_mult: 'caravanBuyMult', caravanSell_mult: 'caravanSellMult',
    rageGain_mult: 'rageGainMult', comboDuration_mult: 'comboDurationMult'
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

  /* 百分比属性的软上限：raw 可以继续叠，但收益会逼近 cap，不会线性溢出。
     例：cap=1.0，raw=1.0 时实际为 63.2%，raw=2.0 时 86.5%。 */
  function softCap(raw, cap) {
    raw = Math.max(0, raw || 0);
    cap = Math.max(0.01, cap || 1);
    return cap * (1 - Math.exp(-raw / cap));
  }

  function recalc(p) {
    const oldMax = p.stats && p.stats.maxHp ? p.stats.maxHp : 0;
    const oldHp = p.stats && typeof p.stats.hp === 'number' ? p.stats.hp : 0;

    /* 起手加入来自升级奖励的持久加法加成（p.add） */
    const add = {};
    ADD_KEYS.forEach(function (k) { add[k] = p.add[k] || 0; });
    const mult = { maxHp: 1, atk: 1, defense: 1, moveSpeed: 1, atkSpeed: 1, range: 1 };
    const flags = { reflect: 0, revive: 0, execute: 0, onHitSlow: 0, goldMult: 1, expMult: 1, caravanBuyMult: 1, caravanSellMult: 1, rageGainMult: 1, comboDurationMult: 1, damageTaken: 1, curseDamageTaken: 1, healingReceived: 1, manaRegen: 0, reroll: 0, skillDmg: 1, curseBless: 0, collectibleCap: 0, shieldBlock: 0, shieldArc: 0, doubleShot: 0, arcaneEcho: 0, atkPerCurse: 0, atkPerCurseCurve: 0, cleanseHealPct: 0, goldPerCurse: 0, maxHpPerCurse: 0, curseVeil: 0, lowHpAtk: 0, lowHpThreshold: 0.4, killAtkSpeed: 0, killAtkDuration: 4, killStackMax: 5, manaOnSkillHit: 0 };

    function applyEffects(effects) {
      if (!effects) return;
      Object.keys(effects).forEach(function (k) {
        const v = effects[k];
        /* 肾上腺素是对象值配置（阈值 / 幅度 / 时长），与 killGrowth 一样不做加减乘合并。
           每次 recalc 从空 flags 重建，藏品被清空后自然失效。 */
        if (k === 'adrenaline') { flags.adrenaline = v; return; }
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

    /* 合成后的「超越生死」自带诅咒翻转效果。 */
    const curseBless = p.collectibles.some(function (it) {
      return it.effects && it.effects.curseBless;
    });
    const curseVeil = p.collectibles.some(function (it) {
      return it.effects && it.effects.curseVeil;
    });
    p.collectibles.forEach(function (it) { applyEffects(effectiveCollectibleEffects(it, curseBless)); });
    p.curses.forEach(function (it) { applyEffects(effectiveCurseEffects(it, curseBless, curseVeil)); });
    p.passives.forEach(function (it) { applyEffects(effectivePassiveEffects(it, passiveLevel(p, it))); });
    /* 击杀成长藏品：按「当前持有」与持有期间的累计击杀数重算。
       计数存在玩家状态而非配置对象上，藏品被出售 / 清空时加成自动回退。 */
    if (p.killGrowth) {
      p.collectibles.forEach(function (it) {
        const eff = effectiveCollectibleEffects(it, curseBless);
        const g = eff && eff.killGrowth;
        const n = g ? (p.killGrowth[it.id] || 0) : 0;
        if (!g || !n) return;
        if (g.maxHp) add.maxHp += g.maxHp * n;
        if (g.defense) add.defense += g.defense * n;
        if (g.atk) add.atk += g.atk * n;
      });
    }
    /* 对局特性「诅咒侵蚀」：每层诅咒使受到伤害 +2%、生命回复效果 -2%。
       受伤倍率按独立乘区叠加，避免和藏品 / 诅咒的 damageTaken_mult 做加法歧义；
       合成藏品会逐层反转这两项效果。 */
    const curseBurden = RG.CFG.curseBurden || {};
    const curseLayers = Math.max(0, p.curseStacks || 0);
    const burdenTakenPerStack = Math.max(0, curseBurden.damageTakenPerStack || 0);
    const burdenHealingPerStack = Math.max(0, curseBurden.healingPerStack || 0);
    const burdenTaken = curseBless
      ? Math.max(0, 1 - burdenTakenPerStack * curseLayers)
      : 1 + burdenTakenPerStack * curseLayers;
    const burdenHealing = curseBless
      ? 1 + burdenHealingPerStack * curseLayers
      : Math.max(0, 1 - burdenHealingPerStack * curseLayers);
    flags.curseDamageTaken = burdenTaken;
    flags.healingReceived = burdenHealing;
    flags.damageTaken *= burdenTaken;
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
    /* 咒力王冠：f(n)=1+0.1×n/sqrt(1+n/300)，n 为诅咒层数；诅咒净化后即时回落。
       曲线收益单独走 atkPerCurseCurve，不影响咒火提灯等线性按层加攻的藏品。 */
    if (flags.atkPerCurseCurve && p.curses && p.curses.length) {
      const crownN = p.curses.length;
      mult.atk *= (1 + flags.atkPerCurseCurve * crownN / Math.sqrt(1 + crownN / 300));
    }
    /* 咒火提灯等按诅咒层数线性加攻的藏品 */
    if (flags.atkPerCurse && p.curses && p.curses.length) {
      mult.atk *= (1 + flags.atkPerCurse * p.curses.length);
    }
    /* 重装统领「重力压制」：临时 debuff 按独立乘区压低攻速 / 移速，并直接扣暴击点数。
       每次 recalc 都从基础值重算，所以 debuff 到期、刷新或叠强时不会残留上一次的数值。 */
    if (p.suppress && p.suppress.timer > 0) {
      mult.atkSpeed *= Math.max(0.05, 1 - Math.max(0, p.suppress.attackSpeedPct || 0));
      mult.moveSpeed *= Math.max(0.05, 1 - Math.max(0, p.suppress.moveSpeedPct || 0));
      add.crit -= Math.max(0, p.suppress.critFlat || 0);
    }

    const C = RG.CFG.caps;
    const b = p.base;

    /* 属性百分比走加法桶：所有属性卡先加总，再统一过软上限，最后只乘一次。
       这样不会出现「每张百分比卡各自乘一次」的指数膨胀。 */
    const atkPct = softCap(add.atkPct || 0, C.atkPct || 1.0);
    const maxHpPct = softCap(add.maxHpPct || 0, C.maxHpPct || 0.8);

    /* 移速总乘区单独收紧：藏品 / 被动 / 印记 / 商店仍然按现有逻辑相乘，
       但正收益总乘区最高 1.30；负向诅咒不会被这个上限抹掉。 */
    mult.moveSpeed = Math.min(mult.moveSpeed, C.moveSpeedMult || 1.30);

    const maxHp = Math.max(1, U.round((b.maxHp + add.maxHp + p.levelHp + (p.eventMaxHp || 0)) * mult.maxHp * (1 + maxHpPct)));
    const atk = Math.max(1, U.round((b.atk + add.atk) * mult.atk * (1 + atkPct)));
    const defense = Math.max(0, U.round((b.defense + add.defense) * mult.defense));
    const atkSpeed = U.clamp((b.atkSpeed + add.atkSpeed) * mult.atkSpeed, 0.25, C.atkSpeed);
    const crit = U.clamp(b.crit + add.crit, 0, C.crit);
    const critDmg = Math.max(1.2, b.critDmg + add.critDmg);
    const moveSpeed = U.clamp((b.moveSpeed + add.moveSpeed) * mult.moveSpeed, 60, C.moveSpeed);
    const range = Math.max(50, U.round((b.range + add.range) * mult.range));
    const dodge = U.clamp(add.dodge, 0, C.dodge);
    const lifesteal = U.clamp(add.lifesteal, 0, C.lifesteal);
    const cdr = U.clamp(add.cdr, 0, C.cdr);
    /* 基础 / 升级再生是固定数值；诅咒的持续流失与藏品再生走最大生命百分比。
       自然再生不再受藏品负面归零，吸血与治疗保持独立。 */
    let regen = Math.max(0, add.regen);
    let regenPct = U.clamp(add.regenPct, -C.drainPct, C.regenPct);

    const oldStats = p.stats;
    p.stats = {
      maxHp: maxHp, atk: atk, defense: defense, atkSpeed: atkSpeed, crit: crit,
      critDmg: critDmg, moveSpeed: moveSpeed, range: range, dodge: dodge,
      lifesteal: lifesteal, cdr: cdr, regen: regen, regenPct: regenPct,
      atkPct: atkPct, maxHpPct: maxHpPct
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
    if (k === 'caravanBuy_mult') return v < 1 ? 1 : (v > 1 ? -1 : 0);
    if (k.slice(-5) === '_mult') {
      if (k === 'damageTaken_mult') return v < 1 ? 1 : (v > 1 ? -1 : 0);
      return v > 1 ? 1 : (v < 1 ? -1 : 0);
    }
    if (k.slice(-4) === '_add') return v > 0 ? 1 : (v < 0 ? -1 : 0);
    return 0;
  }

  /* v50：诅咒只保留原始负面。旧数据里的正面诱饵在结算层统一过滤，
     这样新增诅咒即使误写正向字段，也不会再给玩家白送收益。 */
  function baseCurseEffects(item) {
    if (!item || !item.effects) return null;
    const out = {};
    Object.keys(item.effects).forEach(function (k) {
      if (k === 'curseBless') return;
      const v = item.effects[k];
      if (curseEffectPolarity(k, v) < 0) out[k] = v;
    });
    return out;
  }

  function invertCurseEffect(k, v) {
    if (k.slice(-5) === '_mult') return 1 / v;
    if (k.slice(-4) === '_add') return -v;
    return v;
  }

  function curseSwapEnabled(item) {
    return !!(item && item.effects);
  }

  /* 超越生死：只翻转诅咒的负面效果；无咒面纱单独存在时直接无视负面。
     两者同时存在时，负面先被面纱无视，不再产生“翻转后的收益”。 */
  function effectiveCurseEffects(item, blessed, veil) {
    if (!item || !item.effects) return null;
    const base = baseCurseEffects(item);
    const swap = !!blessed;
    const ignore = !!veil;
    if (!swap && !ignore) return base;
    if (ignore) return {};
    const out = {};
    Object.keys(base).forEach(function (k) {
      out[k] = invertCurseEffect(k, base[k]);
    });
    return out;
  }

  /* 藏品纯增益：v50 起所有藏品的负向属性在结算与卡面中统一剔除。
     该过滤同时兼容旧存档与旧数据，避免逐条漏改。 */
  function collectibleEffectPolarity(k, v) {
    if (k === 'collectibleBless') return 0;
    if (k === 'caravanBuy_mult') return v < 1 ? 1 : (v > 1 ? -1 : 0);
    if (k === 'noNaturalRegen') return -1;
    if (k === 'clearCollectibles' || k === 'curseBless' || k === 'fullHeal') return 0;
    if (k.slice(-5) === '_mult') {
      if (k === 'damageTaken_mult') return v > 1 ? -1 : (v < 1 ? 1 : 0);
      return v > 1 ? 1 : (v < 1 ? -1 : 0);
    }
    if (k.slice(-4) === '_add') return v > 0 ? 1 : (v < 0 ? -1 : 0);
    return 0;
  }

  function effectiveCollectibleEffects(item, activeFate) {
    if (!item || !item.effects) return null;
    /* 隐藏效果藏品在条件未满足时完全不参与结算，卡面也只剩故事。 */
    if (item.hidden && !activeFate) return {};
    const out = {};
    Object.keys(item.effects).forEach(function (k) {
      if (k === 'collectibleBless') return;
      const v = item.effects[k];
      if (collectibleEffectPolarity(k, v) < 0) return;
      out[k] = v;
    });
    return out;
  }

  /* ---------- 资源 ---------- */
  function addResource(p, kind, amount) {
    if (p.resource.type !== kind) return;
    if (kind === 'rage' && amount > 0) {
      amount *= p.flags && typeof p.flags.rageGainMult === 'number' ? p.flags.rageGainMult : 1;
    }
    p.resource.cur = U.clamp(p.resource.cur + amount, 0, p.resource.max);
  }

  function heal(p, amount) {
    const healing = p.flags && typeof p.flags.healingReceived === 'number' ? p.flags.healingReceived : 1;
    const healAmount = Math.max(0, amount || 0) * healing;
    const hp = Math.min(p.stats.maxHp, p.stats.hp + healAmount);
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

  /* 击杀统一入口：
     - 被动「掠食本能」：击杀后短时间叠加攻速，最多 5 层
     - 击杀成长藏品：累计持有期间的击杀数，属性在 recalc 中按当前持有状态重算 */
  function onKill(p, enemy) {
    if (!p || p.dead || !p.flags) return 0;
    if (RG.Assembly && RG.Assembly.triggerPassive) RG.Assembly.triggerPassive(p, RG.game, 'kill');
    let stacks = 0;
    if (p.flags.killAtkSpeed) {
      p.killSpeedStacks = Math.min(p.flags.killStackMax || 5, (p.killSpeedStacks || 0) + 1);
      p.killSpeedTimer = p.flags.killAtkDuration || 4;
      stacks = p.killSpeedStacks;
      if (p.killSpeedStacks >= (p.flags.killStackMax || 5)) {
        RG.fx.text(p.pos.x, p.pos.y - 42, '掠食 ' + p.killSpeedStacks + ' 层', RG.PAL.rage, 13, true);
      }
    }
    let grown = 0;
    (p.collectibles || []).forEach(function (it) {
      if (!it.effects || !it.effects.killGrowth) return;
      if (!p.killGrowth) p.killGrowth = {};
      p.killGrowth[it.id] = (p.killGrowth[it.id] || 0) + 1;
      grown++;
    });
    if (grown) recalc(p);
    return stacks;
  }

  /* ---------- 移动 / 状态 ---------- */
  function update(p, dt, game) {
    if (p.elementWind && p.elementWind.timer > 0) {
      p.elementWind.timer = Math.max(0, p.elementWind.timer - dt);
    }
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
    if (p.adrenalineTimer > 0) p.adrenalineTimer = Math.max(0, p.adrenalineTimer - dt);
    if (p.guardTimer > 0) {
      p.guardTimer = Math.max(0, p.guardTimer - dt);
      if (p.guardTimer === 0) p.guardPct = 0;
    }
    if (p.slowTimer > 0) {
      p.slowTimer = Math.max(0, p.slowTimer - dt);
      if (p.slowTimer === 0) p.slowPct = 0;
    }
    if (p.suppress) {
      p.suppress.timer = Math.max(0, p.suppress.timer - dt);
      if (p.suppress.timer <= 0) {
        p.suppress = null;
        recalc(p);
      }
    }

    /* 生命变化：固定再生 + 最大生命百分比（负值为持续流失） */
    if (!p.dead && (p.stats.regen !== 0 || p.stats.regenPct !== 0)) {
      const rawChange = p.stats.regen * dt + p.stats.maxHp * p.stats.regenPct * dt;
      const healing = p.flags && typeof p.flags.healingReceived === 'number' ? p.flags.healingReceived : 1;
      /* 生命回复效果降低只作用于正向恢复；诅咒的持续流失不被“减疗”反向削弱 */
      const change = rawChange > 0 ? rawChange * healing : rawChange;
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
      const affinityMove = p.elementWind && p.elementWind.timer > 0
        ? 1 + (p.elementWind.moveSpeedPct || 0) : 1;
      const move = p.stats.moveSpeed * adrenalineMoveMult(p) * affinityMove *
        (p.slowTimer > 0 ? Math.max(0.1, 1 - p.slowPct) : 1);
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
      p.attackTimer = fired ? (1 / (p.stats.atkSpeed * killSpeed * adrenalineAtkMult(p))) : 0.08;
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
    let forceCrit = !!p.nextAttackCrit;
    p.nextAttackCrit = false;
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

  /* 重装统领「重力锁链」施加的临时压制。
     多次命中不叠乘：取更强的 debuff 数值，并刷新持续时间；到期由 update 统一回收。 */
  function applySuppression(p, cfg, source) {
    if (!p || p.dead || !cfg) return false;
    const prev = (p.suppress && p.suppress.timer > 0) ? p.suppress : {};
    const duration = cfg.duration || 5;
    p.suppress = {
      timer: Math.max(duration, prev.timer || 0),
      total: Math.max(duration, prev.total || 0),
      attackSpeedPct: Math.max(prev.attackSpeedPct || 0, cfg.attackSpeedPct || 0),
      moveSpeedPct: Math.max(prev.moveSpeedPct || 0, cfg.moveSpeedPct || 0),
      critFlat: Math.max(prev.critFlat || 0, cfg.critFlat || 0),
      source: source || prev.source || ''
    };
    recalc(p);
    return true;
  }

  /* 肾上腺素：单次重击后 3 秒线性衰减的移速 / 攻速增益。
     不进 recalc，而是作为独立乘区在移动 / 普攻间隔的使用点计算：
     ① 不被属性软上限（移速 ×1.30、攻速 cap）截断；② 面板显示的仍是基础值；
     ③ 藏品被清空时 flags.adrenaline 随 recalc 消失，增益立即归零。 */
  function adrenalineFactor(p) {
    const cfg = p && p.flags && p.flags.adrenaline;
    if (!cfg || !(p.adrenalineTimer > 0)) return 0;
    const total = Math.max(0.01, Number(cfg.duration) || 3);
    return Math.max(0, Math.min(1, p.adrenalineTimer / total));
  }
  function adrenalineMoveMult(p) {
    const cfg = p && p.flags && p.flags.adrenaline;
    return 1 + (cfg ? (Number(cfg.moveSpeed) || 0) : 0) * adrenalineFactor(p);
  }
  function adrenalineAtkMult(p) {
    const cfg = p && p.flags && p.flags.adrenaline;
    return 1 + (cfg ? (Number(cfg.atkSpeed) || 0) : 0) * adrenalineFactor(p);
  }

  function takeDamage(p, rawAtk, game, source) {
    if (p.dead || p.iframe > 0) return 0;

    /* 闪避判定在伤害前 */
    const windDodge = p.elementWind && p.elementWind.timer > 0 ? (p.elementWind.dodgePct || 0) : 0;
    const dodge = Math.min(RG.CFG.caps.dodge || 0.6, p.stats.dodge + windDodge);
    if (U.chance(dodge)) {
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
    if (dmg > 0 && RG.Assembly && RG.Assembly.triggerPassive) {
      RG.Assembly.triggerPassive(p, game, 'damaged');
    }
    /* 肾上腺素：按「实际扣掉的血」判定，格挡 / 护盾 / 减伤后的小额擦伤不会触发。
       重复触发只把计时器刷满，不叠层，避免高频弹幕让它常驻满值。 */
    const adr = p.flags && p.flags.adrenaline;
    if (adr && dmg >= p.stats.maxHp * (Number(adr.hpPct) || 0.1)) {
      p.adrenalineTimer = Number(adr.duration) || 3;
      RG.fx.text(p.pos.x, p.pos.y - 38, '肾上腺素', RG.PAL.rage, 13, true);
    }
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

  function onAffinitySkillCast(p, def, game) {
    if (RG.Assembly && RG.Assembly.triggerPassive) RG.Assembly.triggerPassive(p, game, 'skill_cast');
    const affinity = p && p.elementAffinity && p.elementAffinity.id;
    if (affinity !== 'wind') return;
    const cfg = RG.CFG.elements.wind;
    p.elementWind = {
      timer: cfg.dur,
      moveSpeedPct: cfg.moveSpeedPct,
      dodgePct: cfg.dodgePct
    };
    const bonusSkills = cfg.bonusSkills || {};
    if (bonusSkills[def.id] === 'iframe' && cfg.iframeBonus > 0) {
      p.iframe = Math.min(2, (p.iframe || 0) + cfg.iframeBonus);
    }
    if (game) {
      RG.fx.ring(p.pos.x, p.pos.y, 52, RG.ELEMENTS.wind.color);
      RG.fx.text(p.pos.x, p.pos.y - 42, '疾风 ' + cfg.dur + 's', RG.ELEMENTS.wind.color, 14, true);
    }
  }

  function applyAffinityHit(p, target, game, opts, applied) {
    const affinity = p && p.elementAffinity && p.elementAffinity.id;
    if (!affinity || !target || !game || !applied || opts.noAffinity || target.crate || target.wallPiece) return;
    const cfg = RG.CFG.elements[affinity];
    if (!cfg) return;
    const power = opts.skill ? Math.max(0.5, Math.min(3, opts.skillPower || 1)) : 1;
    const hitElement = opts.element || (opts.skill ? (p._skillElement || 'physical') : 'physical');
    const sameMageElement = p.classId === 'mage' && opts.skill &&
      hitElement === affinity && RG.ELEMENTS[affinity];
    if (sameMageElement && affinity !== 'fire') return;
    if (affinity === 'frost') {
      RG.enemy.applySlow(target, cfg.slowPct, cfg.slowDur);
    } else if (affinity === 'fire') {
      if (!sameMageElement && !target.dead) {
        RG.enemy.applyBurn(target, Math.max(1, Math.round(p.stats.atk * cfg.burnDpsPct * power)), cfg.burnDur);
      }
      if (opts.skill && opts.area && opts.areaRadius > 0) {
        game.elementZones = game.elementZones || [];
        game.elementZones.push({
          kind: 'fire', x: target.pos.x, y: target.pos.y,
          radius: opts.areaRadius, dps: p.stats.atk * cfg.groundDpsPct * power,
          interval: cfg.groundInterval, tick: cfg.groundInterval,
          timer: cfg.groundDur, ownerId: p.id, dead: false
        });
        while (game.elementZones.length > 40) game.elementZones.shift();
      }
      RG.fx.ring(target.pos.x, target.pos.y, cfg.splashRadius, RG.ELEMENTS.fire.color);
      if (!sameMageElement) {
        game.enemies.forEach(function (enemy) {
          if (enemy === target || enemy.dead || U.dist(target.pos.x, target.pos.y, enemy.pos.x, enemy.pos.y) > cfg.splashRadius + enemy.r) return;
          RG.combat.dealDamage(p, enemy, cfg.splashMult, game, {
            skill: !!opts.skill, skillPower: opts.skillPower || 1,
            element: 'fire', color: RG.ELEMENTS.fire.color, noAffinity: true
          });
        });
      }
    } else if (affinity === 'poison') {
      if (!target.dead) RG.enemy.applyPoison(target, Math.max(1, Math.round(p.stats.atk * cfg.dpsPct * power)), cfg.dur);
    } else if (affinity === 'lightning' && RG.skill && RG.skill.triggerAffinityChain) {
      RG.skill.triggerAffinityChain(game, target, cfg, opts);
    }
  }

  return {
    roll: roll, create: create, recalc: recalc, update: update,
    autoAttack: autoAttack, meleeSwing: meleeSwing, nearestEnemy: nearestEnemy,
    takeDamage: takeDamage, heal: heal, addResource: addResource, isLowMana: isLowMana,
    applySlow: applySlow, applySuppression: applySuppression, onGainExp: onGainExp, onKill: onKill, effectiveCurseEffects: effectiveCurseEffects,
    adrenalineFactor: adrenalineFactor, adrenalineMoveMult: adrenalineMoveMult, adrenalineAtkMult: adrenalineAtkMult,
    passiveLevel: passiveLevel, passivePower: passivePower, effectivePassiveEffects: effectivePassiveEffects,
    curseSwapEnabled: curseSwapEnabled, effectiveCollectibleEffects: effectiveCollectibleEffects, gainCurse: gainCurse, cleanseCurse: cleanseCurse,
    applyAffinityHit: applyAffinityHit, onAffinitySkillCast: onAffinitySkillCast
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
    const requestedElement = opts.element || (isSkill ? (p._skillElement || 'physical') : 'physical');
    let element = requestedElement;
    const affinity = p.elementAffinity && p.elementAffinity.id;
    const basicAffinityHit = !isSkill && requestedElement === 'physical' && affinity &&
      RG.ELEMENT_AFFINITY_ORDER.indexOf(affinity) >= 0 && !opts.noAffinity &&
      !target.crate && !target.wallPiece;
    if (element === 'physical' && affinity && !basicAffinityHit && !target.crate && !target.wallPiece &&
        RG.ELEMENT_ORDER.indexOf(affinity) >= 0 &&
        (p.classId !== 'mage' || !isSkill)) {
      element = affinity;
    }
    const skillPower = typeof opts.skillPower === 'number' ? opts.skillPower : (p._skillPower || 1);
    /* 技能额外吃 skillDmg、单体技能等级倍率与低法力惩罚 */
    let global = p.buff.timer > 0 ? p.buff.atkMult : 1;
    /* 战斗恍惚：低血量时提升攻击力，实时读取生命比例 */
    if (p.flags.lowHpAtk > 0 && p.stats.hp <= p.stats.maxHp * (p.flags.lowHpThreshold || 0.4)) {
      global *= 1 + p.flags.lowHpAtk;
    }
    if (isSkill) {
      global *= p.flags.skillDmg * skillPower;
      if (RG.player.isLowMana(p)) global *= 0.7;
      if (p.elementAffinity && p.elementAffinity.id === 'curse') {
        const curseCfg = RG.CFG.elements.curse;
        global *= 1 + Math.min(curseCfg.damageCapPct, (p.curseStacks || 0) * curseCfg.damagePerStackPct);
      }
    }
    /* 元素克制：弱点 x1.25，抗性 x0.75，其余 x1；物理中立 */
    global *= RG.elementMultiplier(target, element);
    /* 冻结目标：后续伤害提高，和眩晕时间一起由技能施加 */
    if (target.freezeTimer > 0) global *= 1 + (target.freezeDamageBonus || 0.15);

    const rawDef = target.defense || 0;
    const armorBreak = (target.armorBreakTimer > 0 ? (target.armorBreakPct || 0) : 0);
    const def = rawDef * (1 - armorBreak);
    const defReduce = def / (def + RG.CFG.defenseK);
    const crit = typeof opts.critOverride === 'boolean'
      ? opts.critOverride : (opts.forceCrit || U.chance(p.stats.crit));
    const critMul = crit ? p.stats.critDmg : 1;

    let dmg = Math.max(1, U.round(p.stats.atk * mult * (1 - defReduce) * critMul * global));

    /* 围墙单片：不参与处决、吸血和击杀计数，只按防御后伤害扣血 */
    if (target.wallPiece) {
      RG.wall.hit(target, dmg, game, { silent: opts.silent });
      return dmg;
    }

    /* 处刑：低血直接斩杀 */
    let executeThreshold = p.flags.execute || 0;
    if (isSkill && p.elementAffinity && p.elementAffinity.id === 'curse' &&
        !target.boss && !target.elite && !target.corrupt && !target.executeImmune) {
      executeThreshold = Math.max(executeThreshold, RG.CFG.elements.curse.executeThreshold);
    }
    if (executeThreshold > 0 && (target.hp / target.maxHp) < executeThreshold) {
      dmg = Math.max(dmg, Math.ceil(target.hp));
      RG.fx.text(target.pos.x, target.pos.y - 30, '处决', RG.PAL.legend, 18, true);
    }

    /* 弓箭连击层数 / 近战怒气 */
    if (!opts.bonusHit && p.resource.type === 'combo') {
      p.resource.cur = Math.min(p.resource.max, p.resource.cur + 1);
      p.comboTimer = RG.CFG.comboDecay * (p.flags.comboDurationMult || 1);
    }
    if (!opts.bonusHit && p.resource.type === 'rage') RG.player.addResource(p, 'rage', 8);

    /* 命中减速（冰霜之心） */
    if (!opts.bonusHit && p.flags.onHitSlow > 0 && target.applySlow) target.applySlow(p.flags.onHitSlow, 1);

    const elemDef = RG.ELEMENTS[element];
    const hitColor = elemDef ? elemDef.color : RG.PAL.text;
    const sameMageElement = isSkill && p.classId === 'mage' && affinity && element === affinity;
    const actualDmg = RG.enemy.hit(target, dmg, game, {
      crit: crit, color: hitColor, silent: opts.silent,
      melee: !!opts.melee || (isSkill && p.classId === 'melee'),
      fromX: p.pos.x, fromY: p.pos.y, attacker: p, skill: isSkill,
      fromBurn: !!opts.fromBurn, fromPoison: !!opts.fromPoison, fromReflect: !!opts.fromReflect,
      element: element, skillPower: skillPower,
      statusPower: skillPower * (sameMageElement ? 1.25 : 1)
    }) || 0;
    if (RG.player.applyAffinityHit) RG.player.applyAffinityHit(p, target, game, opts, actualDmg);

    let affinityDmg = 0;
    const affinityDamagePct = RG.CFG.elements.basicAttackDamagePct || 0;
    if (basicAffinityHit && affinityDamagePct > 0 && actualDmg > 0 && !target.dead) {
      affinityDmg = RG.combat.dealDamage(p, target, mult * affinityDamagePct, game, {
        element: affinity, critOverride: crit, bonusHit: true, noAffinity: true,
        silent: opts.silent, melee: opts.melee
      }) || 0;
    }

    /* 吸血：只按目标真正掉掉的血量计算，过杀部分不回血；
       结算系数 0.5 会把面板吸血再打个对折，避免高伤技能一口吸满 */
    const totalDamage = actualDmg + affinityDmg;
    if (p.stats.lifesteal > 0 && !opts.noLifesteal && totalDamage > 0) {
      RG.player.heal(p, totalDamage * (RG.CFG.lifestealFactor || 0.5) * p.stats.lifesteal);
    }
    /* 法力回馈：技能每命中一个敌人回复固定法力 */
    if (isSkill && p.flags.manaOnSkillHit > 0 && target !== p) {
      RG.player.addResource(p, 'mana', p.flags.manaOnSkillHit);
    }
    if (!opts.bonusHit && RG.enemy.damageHazards && !target.crate) RG.enemy.damageHazards(game, p, dmg);
    return totalDamage;
  }

  return { dealDamage: dealDamage };
})();
