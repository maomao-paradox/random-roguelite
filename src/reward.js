/* =========================================================
 * reward.js — 奖励池、稀有度 PRD、三选一、诅咒（第 7 节）
 * ========================================================= */
window.RG = window.RG || {};

RG.reward = (function () {
  const U = RG.U;
  const C = RG.CFG;

  function ownedIds(p) {
    const ids = [];
    p.collectibles.forEach(function (c) { ids.push(c.id); });
    p.skills.forEach(function (s) { ids.push(s.def.id); });
    p.passives.forEach(function (s) { ids.push(s.id); });
    return ids;
  }

  function isBanned(kind, item) {
    return !!(item && RG.Save && RG.Save.isBanned && RG.Save.isBanned(kind, item.id));
  }

  function curseStock() {
    return RG.CURSES.filter(function (c) { return !c.bossOnly && !isBanned('curse', c); });
  }

  /* 传说藏品获取门槛：高档藏品可以要求波次与来源，默认不出现在普通池。
     source 目前有 boss / crate / event / routeElite / caravan / special。 */
  function gateAllows(item, opt) {
    if (!item) return true;
    const wave = typeof opt.wave === 'number' ? opt.wave : 0;
    /* 所有传说藏品统一到第 15 波后解锁；即使是普通事件 / 宝箱也不能提前刷出 */
    if (item.rarity === 'legend' && wave < (C.legendUnlockWave || 0)) return false;
    if (!item.gate) return true;
    const gate = item.gate;
    if (wave < (gate.minWave || 0)) return false;
    if (gate.source && gate.source !== opt.source) return false;
    return true;
  }

  /* 藏品抽取权重：与卡牌稀有度共用同一张权重表，传说 2 远低于普通 60。
     未拥有池会随玩家收藏变化，所以这里用归一化权重，不写死单件概率。 */
  function collectibleWeight(item) {
    if (!item) return 0;
    return C.rarityWeights[item.rarity] || 1;
  }

  function pickCollectible(stock) {
    return RG.U.weightedPick(stock, collectibleWeight);
  }

  /* 商队货单：加权无放回，避免 3 件货单按均匀洗牌时传说出现率过高 */
  function pickCollectibles(stock, count) {
    const pool = stock.slice();
    const out = [];
    const n = Math.min(count, pool.length);
    while (out.length < n) {
      const item = pickCollectible(pool);
      if (!item) break;
      out.push(item);
      pool.splice(pool.indexOf(item), 1);
    }
    return out;
  }

  function collectibleStock(p, opt) {
    const owned = ownedIds(p);
    opt = opt || {};
    if (typeof opt.wave !== 'number') {
      opt.wave = (RG.sim && RG.sim.game && RG.sim.game.wave) || 0;
    }
    const hasFusedFate = p.collectibles && p.collectibles.some(function (c) {
      return c.id === 'fate_reversal';
    });
    return RG.COLLECTIBLES.filter(function (c) {
      if (c.fusedOnly || owned.indexOf(c.id) >= 0 || isBanned('collectible', c) || !gateAllows(c, opt)) return false;
      /* 已合成命运翻转后，不再重复发放两件已经消耗掉的材料。 */
      if (hasFusedFate && (c.id === 'fate_rebirth' || c.id === 'broken_watch')) return false;
      return true;
    });
  }

  function gateText(item) {
    if (!item || item.fusedOnly) return '';
    const en = !!(RG.i18n && RG.i18n.lang === 'en');
    if (!item.gate) {
      if (item.rarity === 'legend' && (C.legendUnlockWave || 0)) {
        return en ? 'Unlock: after Wave ' + C.legendUnlockWave
          : '获取门槛：第 ' + C.legendUnlockWave + ' 波后';
      }
      return '';
    }
    const gate = item.gate;
    const source = gate.source === 'boss' ? (en ? 'Boss only' : 'Boss 专属') : (en ? 'Specific source' : '指定来源');
    return en ? 'Unlock: after Wave ' + (gate.minWave || 1) + ' · ' + source
      : '获取门槛：第 ' + (gate.minWave || 1) + ' 波后 · ' + source;
  }

  function skillStock(p) {
    const owned = ownedIds(p);
    return RG.SKILLS.filter(function (s) { return s.cls === p.classId && owned.indexOf(s.id) < 0; });
  }

  function maxSkillLv() {
    return RG.CFG.skillMaxLv || 15;
  }

  function passiveLv(p, def) {
    return RG.skill.passiveLevel ? RG.skill.passiveLevel(p, def) : 1;
  }

  /* 还有未满 15 级的主动 / 被动，技能精研才有合法目标 */
  function hasUpgradeableSkill(p) {
    if (!p) return false;
    const max = maxSkillLv();
    if ((p.skills || []).some(function (s) { return (s.lv || 1) < max; })) return true;
    return (p.passives || []).some(function (def) { return passiveLv(p, def) < max; });
  }

  /* 属性池：没有任何可升级技能时，不放出「技能精研」这张死卡。
     固定值卡在取得时按当前波次缩放；旧卡不会随波次回涨，避免全池滚雪球。
     第 lateFromWave 波起，额外加入攻击 / 最大生命百分比卡。 */
  function attrWaveFactor(wave, perWave, cap) {
    return Math.min(cap, 1 + perWave * Math.max(0, (wave || 1) - 1));
  }

  function scaleAttrCard(item, wave) {
    if (!item || !item.effects) return item;
    const cfg = C.attrScaling || {};
    const w = Math.max(1, wave || 1);
    const atkHpFactor = attrWaveFactor(w, cfg.atkHpPerWave || 0.06, cfg.atkHpCap || 2.2);
    const slowFactor = attrWaveFactor(w, cfg.slowPerWave || 0.03, cfg.slowCap || 1.6);
    const effects = {};
    let scaleFactor = 1;
    Object.keys(item.effects).forEach(function (k) {
      let v = item.effects[k];
      if (k === 'atk_add' || k === 'maxHp_add') {
        v = Math.max(1, Math.round(v * atkHpFactor));
        scaleFactor = Math.max(scaleFactor, atkHpFactor);
      } else if (k === 'defense_add') {
        v = Math.max(1, Math.round(v * slowFactor));
        scaleFactor = Math.max(scaleFactor, slowFactor);
      } else if (k === 'regen_add') {
        v = Math.round(v * slowFactor * 10) / 10;
        scaleFactor = Math.max(scaleFactor, slowFactor);
      }
      /* 移速固定值不随波次放大；攻速 / 暴击 / 冷却等百分比点也不放大。 */
      effects[k] = v;
    });
    return Object.assign({}, item, {
      effects: effects,
      wave: w,
      scaleFactor: scaleFactor > 1.001 ? scaleFactor : 1
    });
  }

  function attrStock(p, wave) {
    const w = Math.max(1, wave || 1);
    const base = RG.ATTR_UPGRADES.filter(function (a) {
      if (a.effects && a.effects.skillLv_add && !hasUpgradeableSkill(p)) return false;
      return true;
    }).map(function (a) { return scaleAttrCard(a, w); });
    const late = (w >= ((C.attrScaling && C.attrScaling.lateFromWave) || 10)
      ? (RG.ATTR_LATE_UPGRADES || []) : []).map(function (a) {
      return Object.assign({}, a, { effects: Object.assign({}, a.effects) });
    });
    return base.concat(late);
  }

  /* 常规三选一的可出条目：只出属性强化与技能；藏品与诅咒全部走事件 / 特殊掉落 */
  const BASE_KINDS = ['attr', 'skill'];

  function poolByRarity(p, rarity, kinds, wave) {
    const want = kinds || BASE_KINDS;
    const out = [];
    if (want.indexOf('collectible') >= 0) collectibleStock(p).forEach(function (c) { if (c.rarity === rarity) out.push({ kind: 'collectible', item: c }); });
    if (want.indexOf('skill') >= 0) skillStock(p).forEach(function (s) { if (s.rarity === rarity) out.push({ kind: 'skill', item: s }); });
    if (want.indexOf('attr') >= 0) attrStock(p, wave).forEach(function (a) { if (a.rarity === rarity) out.push({ kind: 'attr', item: a }); });
    return out;
  }

  /* ---------- 7.2 动态权重 ---------- */
  function rarityWeights(game) {
    const p = game.player;
    const boost = 1 + C.boostDry * (game.dryStreak || 0) + C.boostCurse * (p ? p.curseStacks : 0);
    const w = {};
    RG.RARITY_ORDER.forEach(function (k) {
      const base = RG.RARITY[k].weight;
      w[k] = k === 'common' ? base : base * boost;
    });
    return w;
  }

  function pickRarity(game) {
    const w = rarityWeights(game);
    const list = RG.RARITY_ORDER.filter(function (k) { return w[k] > 0; });
    return U.weightedPick(list, function (k) { return w[k]; });
  }

  /* ---------- 卡片构造 ---------- */
  function cardFrom(kind, item, ctx) {
    const lines = [];
    let meta = '';
    const T = RG.i18n ? function (t) { return RG.i18n.t(t); } : function (t) { return t; };
    if (kind === 'skill') {
      lines.push({ text: item.desc, positive: true, sign: false });
      /* 技能表里的 cost 是数字（按所属职业的资源计），这里同时兼容数字与对象写法 */
      const cls = RG.CLASSES[item.cls] || {};
      const resName = (cls.resource && cls.resource.name) || '资源';
      const cost = typeof item.cost === 'number' ? item.cost
        : (item.cost ? (item.cost.rage || item.cost.combo || item.cost.mana || 0) : 0);
      const lv = Math.min(maxSkillLv(), (ctx && ctx.lv) || 1);
      const cd = ctx && typeof ctx.cd === 'number' ? ctx.cd : item.cd;
      const cdText = String(Math.round(cd * 10) / 10);
      meta = (item.type === 'passive' ? T('被动 · 不占技能槽 · 永久生效')
        : (T('主动') + ' · ' + resName + ' ' + cost + ' · CD ' + cdText + 's' + (ctx ? ' · Lv.' + lv : '')));
      if (ctx && lv > 1) {
        lines.push({
          text: T('技能等级') + ' Lv.' + lv + T('：技能效果 ×') + ctx.power.toFixed(2),
          positive: true, sign: false
        });
      }
      if (ctx && ctx.growth) {
        lines.push({ text: T('额外成长：') + ctx.growth, positive: true, sign: false });
      }
    } else if (kind === 'curse') {
      /* 命运翻转 / 无咒面纱的卡面显示结算后的真实效果。
         v50 起诅咒只保留负面，旧数据里的 pos 不再展示。 */
      const blessed = !!(ctx && ctx.player && ctx.player.flags && ctx.player.flags.curseBless);
      const veiled = !!(ctx && ctx.player && ctx.player.flags && ctx.player.flags.curseVeil);
      const changed = (blessed || veiled) && RG.player.curseSwapEnabled && RG.player.curseSwapEnabled(item);
      const eff = (RG.player.effectiveCurseEffects(item, blessed, veiled) || {});
      if (changed) {
        curseSwapLines(item, { blessed: blessed, veil: veiled }).forEach(function (l) { lines.push(l); });
        if (!lines.length) lines.push({ text: T('负面效果已全部无视'), positive: true, sign: false });
        meta = (blessed && veiled) ? T('诅咒 · 命运翻转 + 无咒面纱：负面已无视')
          : (veiled ? T('诅咒 · 无咒面纱：已无视负面') : T('诅咒 · 命运翻转：负面翻转为收益'));
      } else {
        Object.keys(eff).forEach(function (k) {
          lines.push(RG.describeEffect(k, eff[k]));
        });
        if (!lines.length) lines.push({ text: T('没有可结算的负面效果'), positive: true, sign: false });
        meta = item.bossOnly ? T('Boss 诅咒 · 击败后叠加') : T('诅咒 · 永久保留');
      }
    } else if (kind === 'attr' && ctx && ctx.targetSkill && item.effects && item.effects.skillLv_add) {
      /* 单体技能精研：卡面必须写清目标、当前等级与升级后的等级 */
      const t = ctx.targetSkill;
      const before = Math.max(1, Math.min(maxSkillLv(), ctx.lvBefore || t.lv || 1));
      const step = Math.max(1, Math.floor((ctx && ctx.growthStep) || item.effects.skillLv_add || 1));
      const after = Math.min(maxSkillLv(), before + step);
      lines.push({
        text: (RG.i18n && RG.i18n.lang === 'en'
          ? '"' + t.def.name + '" Lv.' + before + ' → Lv.' + after +
            ' (skill power ×' + RG.skill.power({ lv: before }).toFixed(2) +
            ' → ×' + RG.skill.power({ lv: after }).toFixed(2) + ')'
          : '“' + t.def.name + '” Lv.' + before + ' → Lv.' + after +
            '（技能效果 ×' + RG.skill.power({ lv: before }).toFixed(2) +
            ' → ×' + RG.skill.power({ lv: after }).toFixed(2) + '）'),
        positive: true, sign: false
      });
      if (t.source === 'passive') {
        lines.push({ text: T('被动不占技能槽，精研后永久生效'), positive: true, sign: false, tone: 'muted' });
      } else {
        lines.push({ text: T('替换后新技能从 Lv.1 开始'), positive: false, sign: false, tone: 'muted' });
      }
      if (ctx.growthDims && ctx.growthDims.length) {
        const plan = (ctx.growthPlan || []).length;
        lines.push({
          text: T('额外成长：') + (RG.i18n && RG.i18n.lang === 'en' ? '1 pick every 5 levels · ' : '每 5 级 1 项 · ') +
            ctx.growthDims.join('/') +
            (plan ? (RG.i18n && RG.i18n.lang === 'en' ? ' (+' + plan + ' this time)' : '（本次 +' + plan + ' 项）')
              : (RG.i18n && RG.i18n.lang === 'en' ? ' (no 5-level breakpoint this time)' : '（本次未跨 5 级）')),
          positive: true, sign: false
        });
      }
      meta = T('属性强化') + ' · ' + RG.RARITY[item.rarity].label +
        (t.source === 'passive' ? ' · ' + T('单体被动') : ' · ' + T('单体技能'));
    } else {
      const activeFate = !!(ctx && ctx.player && ctx.player.flags && ctx.player.flags.curseBless);
      const shownEffects = (kind === 'collectible' && RG.player.effectiveCollectibleEffects)
        ? RG.player.effectiveCollectibleEffects(item, activeFate) : item.effects;
      Object.keys(shownEffects).forEach(function (k) {
        const d = RG.describeEffect(k, shownEffects[k]);
        lines.push(d);
      });
      if (kind === 'collectible') {
        /* 纯故事藏品 / 未共鸣的隐藏藏品：只展示故事，不暴露实际效果。 */
        if (item.storyOnly || (item.hidden && !activeFate)) {
          lines.push({ text: item.desc, positive: false, sign: false, tone: 'muted' });
        }
        /* 附带诅咒：卡面直接显示获得后会实际生效的诅咒效果。 */
        const bound = item.grantCurse
          ? RG.CURSES.filter(function (c) { return c.id === item.grantCurse; })[0] : null;
        if (bound) {
          const blessed = !!(ctx && ctx.player && ctx.player.flags && ctx.player.flags.curseBless);
          const veiled = !!(ctx && ctx.player && ctx.player.flags && ctx.player.flags.curseVeil);
          const boundEffects = RG.player.effectiveCurseEffects(bound, blessed, veiled) || {};
          Object.keys(boundEffects).forEach(function (k) {
            const d = RG.describeEffect(k, boundEffects[k]);
            const signText = d.sign ? ((d.positive ? '+ ' : '− ') + d.text) : d.text;
            lines.push({ text: T('附带诅咒') + ' · ' + bound.name + (RG.i18n && RG.i18n.lang === 'en' ? ': ' : '：') + signText, positive: false, sign: false });
          });
          if (!Object.keys(boundEffects).length) {
            lines.push({ text: T('附带诅咒') + ' · ' + bound.name + (RG.i18n && RG.i18n.lang === 'en' ? ': ignored by Veil of No Curses' : '：当前被无咒面纱无视'), positive: true, sign: false });
          }
        }
        const gateLine = gateText(item);
        if (gateLine) lines.push({ text: gateLine, positive: false, sign: false, tone: 'muted' });
      }
      if (kind === 'attr' && item.scaleFactor > 1.001) {
        lines.push({
          text: (RG.i18n && RG.i18n.lang === 'en'
            ? 'Wave scaling: ×' + item.scaleFactor.toFixed(2) + ' (obtained at Wave ' + item.wave + ')'
            : '波次缩放：×' + item.scaleFactor.toFixed(2) + '（第 ' + item.wave + ' 波取得）'),
          positive: true, sign: false, tone: 'muted'
        });
      }
      if (kind === 'attr' && item.late) {
        lines.push({ text: (RG.i18n && RG.i18n.lang === 'en' ? 'Late growth: opens after Wave ' : '后期成长：第 ') + (C.attrScaling.lateFromWave || 10) + (RG.i18n && RG.i18n.lang === 'en' ? '' : ' 波后开放'), positive: true, sign: false, tone: 'muted' });
      }
      meta = kind === 'collectible'
        ? (item.storyOnly ? (T('故事藏品') + ' · ' + RG.RARITY[item.rarity].label)
          : (item.hidden ? (T('收藏品') + ' · ' + RG.RARITY[item.rarity].label +
              (activeFate ? ' · ' + T('命运合契') : ''))
            : (T('收藏品') + ' · ' + RG.RARITY[item.rarity].label)))
        : (T('属性强化') + ' · ' + RG.RARITY[item.rarity].label);
    }
    const targeted = kind === 'attr' && ctx && ctx.targetSkill && item.effects && item.effects.skillLv_add ? ctx : null;
    return {
      uid: U.uid('card'), kind: kind, item: item,
      name: targeted ? (T('技能精研') + ' · ' + targeted.targetSkill.def.name) : item.name,
      icon: targeted ? targeted.targetSkill.def.icon : (item.icon || '?'),
      rarity: kind === 'curse' ? 'curse' : item.rarity,
      tag: (kind === 'collectible' && (item.storyOnly || item.hidden)) ? '' : (item.tag || ''),
      meta: meta, lines: lines,
      element: kind === 'skill' ? RG.elementOfSkill(item) : null,
      targetSkillId: targeted ? targeted.targetSkill.def.id : null,
      targetKind: targeted ? (targeted.targetKind || 'active') : null,
      targetPassiveId: targeted ? (targeted.targetPassiveId || null) : null,
      targetSlot: targeted ? targeted.targetSlot : null,
      growthPlan: targeted ? (targeted.growthPlan || null) : null
    };
  }

  /* 结算后的真实诅咒效果；无 opts 时按命运翻转已共鸣处理，供纯展示调用 */
  function curseSwapLines(item, opts) {
    if (!item || !item.effects || !RG.player.effectiveCurseEffects ||
        !RG.player.curseSwapEnabled || !RG.player.curseSwapEnabled(item)) return [];
    const blessed = opts && typeof opts.blessed === 'boolean' ? opts.blessed : true;
    const veil = !!(opts && opts.veil);
    const eff = RG.player.effectiveCurseEffects(item, blessed, veil);
    const out = [];
    Object.keys(item.effects).forEach(function (k) {
      if (k === 'curseBless' || !(k in eff)) return;
      out.push(RG.describeEffect(k, eff[k]));
    });
    return out;
  }

  function curseBlessText(item, opts) {
    const out = curseSwapLines(item, opts);
    if (!out.length) return RG.i18n ? RG.i18n.t('无效果可交换') : '无效果可交换';
    return out.map(function (l) {
      return l.sign === false ? l.text : (l.positive ? '+ ' : '- ') + l.text;
    }).join('、');
  }

  /* 新技能卡：等级恒为 1，但冷却要按当前冷却缩减显示真实值 */
  function skillCtx(p, def) {
    return { lv: 1, cd: RG.skill.cooldown(p, def), power: 1 };
  }

  /* 随机挑一个未满 15 级的主动或被动作为「技能精研」目标 */
  function skillUpCtx(p, step) {
    if (!p) return null;
    const max = maxSkillLv();
    const candidates = [];
    (p.skills || []).forEach(function (s, idx) {
      const lv = s.lv || 1;
      if (lv < max) candidates.push({ kind: 'active', skill: s, slot: idx, lv: lv });
    });
    (p.passives || []).forEach(function (def) {
      const lv = passiveLv(p, def);
      if (lv < max) candidates.push({ kind: 'passive', def: def, lv: lv });
    });
    if (!candidates.length) return null;

    const pick = U.pick(candidates);
    const actualStep = Math.min(Math.max(1, Math.floor(step || 1)), max - pick.lv);
    const target = pick.kind === 'active' ? pick.skill : {
      def: pick.def, lv: pick.lv, source: 'passive', passive: true
    };
    const dims = pick.kind === 'active' && RG.SKILL_GROWTH
      ? (RG.SKILL_GROWTH[pick.skill.def.id] || []).map(function (k) { return RG.GROWTH_LABEL[k] || k; })
      : [];
    return {
      targetSkill: target,
      targetKind: pick.kind,
      targetSkillId: target.def.id,
      targetPassiveId: pick.kind === 'passive' ? pick.def.id : null,
      targetSlot: pick.kind === 'active' ? pick.slot : -1,
      lvBefore: pick.lv,
      growthStep: actualStep,
      growthDims: dims,
      growthPlan: pick.kind === 'active' ? RG.skill.planGrowth(pick.skill, actualStep, pick.lv) : []
    };
  }

  /* 同一选项家族：属性按效果键去重（跨稀有度同属性只允许出现一次），
     攻击 / 最大生命的固定值与后期百分比卡视为同一家族，避免同屏堆同一属性。
     技能精研全部归为一个家族（一屏最多一张），技能 / 藏品 / 诅咒按条目 id。 */
  function offerFamily(kind, item) {
    if (kind === 'attr' && item && item.effects) {
      const keys = Object.keys(item.effects);
      if (keys.indexOf('skillLv_add') >= 0) return 'attr:skillLv_add';
      if (keys.indexOf('atkPct_add') >= 0 || keys.indexOf('atk_add') >= 0) return 'attr:atk';
      if (keys.indexOf('maxHpPct_add') >= 0 || keys.indexOf('maxHp_add') >= 0) return 'attr:maxHp';
      return 'attr:' + keys.slice().sort().join('|');
    }
    return kind + ':' + (item ? item.id : '?');
  }

  /* ---------- 7.3 三选一生成 ---------- */
  function isSkillReward(c) {
    return !!c && (c.kind === 'skill' ||
      (c.kind === 'attr' && c.item && c.item.effects && !!c.item.effects.skillLv_add));
  }

  /* 保底技能池：未学习的技能 + 已装备主动技能的「技能精研」；都按家族去重 */
  function skillRewardPool(p, usedKeys, wave) {
    const out = [];
    skillStock(p).forEach(function (s) {
      if (usedKeys.indexOf(offerFamily('skill', s)) < 0) out.push({ kind: 'skill', item: s });
    });
    attrStock(p, wave).forEach(function (a) {
      if (a.effects && a.effects.skillLv_add && usedKeys.indexOf(offerFamily('attr', a)) < 0) {
        out.push({ kind: 'attr', item: a });
      }
    });
    return out;
  }

  function skillRewardWeight(c) {
    const rr = RG.RARITY[c.item.rarity];
    return (rr ? rr.weight : 2) * (c.kind === 'skill' ? 1.1 : 1.0);
  }

  /* 后期百分比卡从第 10 波开始逐渐提高权重，但不压过固定值卡。 */
  function attrChoiceWeight(c, game) {
    let w = RG.REWARD_TYPE_WEIGHT[c.kind] || 0;
    if (c.kind === 'attr' && c.item && c.item.late) {
      const cfg = C.attrScaling || {};
      const wave = (game && game.wave) || 1;
      w *= Math.min(cfg.lateWeightCap || 1.6,
        1 + (cfg.lateWeightPerWave || 0.04) * Math.max(0, wave - (cfg.lateFromWave || 10)));
    }
    return w;
  }

  function makeOffers(game, opt) {
    opt = opt || {};
    const p = game.player;
    const picks = [];
    const usedKeys = [];
    const forceSkill = !!game.currentOfferForceSkill;
    let forcedDone = false;

    /* 锁定卡优先出现 */
    if (p.lockedCard && opt.useLock !== false) {
      picks.push(Object.assign({}, p.lockedCard, { uid: U.uid('card') }));
      usedKeys.push(offerFamily(p.lockedCard.kind, p.lockedCard.item));
      if (isSkillReward(p.lockedCard)) forcedDone = true;
    }

    function takeChoice(choice) {
      usedKeys.push(offerFamily(choice.kind, choice.item));
      let ctx = null;
      if (choice.kind === 'skill') ctx = skillCtx(p, choice.item);
      else if (choice.kind === 'attr' && choice.item.effects && choice.item.effects.skillLv_add) {
        ctx = skillUpCtx(p, choice.item.effects.skillLv_add);
      }
      picks.push(cardFrom(choice.kind, choice.item, ctx));

      /* PRD：稀有及以上归零，否则 +1 */
      if (RG.RARITY[choice.item.rarity] && RG.RARITY[choice.item.rarity].rank >= 1) game.dryStreak = 0;
      else game.dryStreak = (game.dryStreak || 0) + 1;
    }

    const targetCount = 3;
    const offerWave = game.wave || 1;
    /* 锁定卡占用一个名额，保证常规区始终是 3 张 */
    while (picks.length < targetCount) {
      /* 每 3 级一次的技能保底：先塞一张未学习技能 / 技能精研，再走常规抽取 */
      if (forceSkill && !forcedDone) {
        const skillPool = skillRewardPool(p, usedKeys, offerWave);
        if (skillPool.length) {
          takeChoice(U.weightedPick(skillPool, skillRewardWeight));
          forcedDone = true;
          continue;
        }
      }

      let rarity = pickRarity(game);
      let pool = poolByRarity(p, rarity, null, offerWave).filter(function (c) {
        return usedKeys.indexOf(offerFamily(c.kind, c.item)) < 0;
      });

      /* 该稀有度池为空 → 逐级降档 */
      if (!pool.length) {
        const order = ['legend', 'epic', 'rare', 'common'];
        for (let k = 0; k < order.length && !pool.length; k++) {
          pool = poolByRarity(p, order[k], null, offerWave).filter(function (c) {
            return usedKeys.indexOf(offerFamily(c.kind, c.item)) < 0;
          });
        }
      }
      /* 仍为空 → 全部未选条目（仍限属性 / 技能） */
      if (!pool.length) {
        pool = [];
        skillStock(p).forEach(function (s) {
          if (usedKeys.indexOf(offerFamily('skill', s)) < 0) pool.push({ kind: 'skill', item: s });
        });
        attrStock(p, offerWave).forEach(function (a) {
          if (usedKeys.indexOf(offerFamily('attr', a)) < 0) pool.push({ kind: 'attr', item: a });
        });
      }
      if (!pool.length) break;

      takeChoice(U.weightedPick(pool, function (c) { return attrChoiceWeight(c, game); }));
    }

    if (forceSkill) {
      const skillCard = picks.filter(isSkillReward)[0];
      if (skillCard) skillCard.guaranteedSkill = true;
    }

    /* 传说保底（堕落精英掉落）：替换基础三张之一，必得一件传说，且不与其余卡撞家族；
       有技能保底时优先替换非技能卡，避免把保底技能挤掉 */
    if (game.pendingLegend > 0) {
      let idx = picks.findIndex(function (c) {
        return (c.rarity === 'common' || c.rarity === 'rare') && !isSkillReward(c);
      });
      if (idx < 0) idx = picks.findIndex(function (c) { return !isSkillReward(c); });
      if (idx < 0) idx = picks.length - 1;
      const keepKeys = picks.filter(function (c, i) { return i !== idx; })
        .map(function (c) { return offerFamily(c.kind, c.item); });
      const legendPool = poolByRarity(p, 'legend', ['collectible', 'skill']).filter(function (c) {
        return keepKeys.indexOf(offerFamily(c.kind, c.item)) < 0;
      });
      if (idx >= 0 && legendPool.length) {
        const lg = U.pick(legendPool);
        const card = cardFrom(lg.kind, lg.item, lg.kind === 'skill' ? skillCtx(p, lg.item) : { player: p });
        picks[idx] = card;
        game.pendingLegend = 0;
      }
    }

    /* 只保留基础三张：不再有藏品 / 诅咒的额外第 4 张 */
    game.offers = picks;
    return picks;
  }
  /* 强制给一份随机藏品：事件、精英狩猎等「只掉藏品」的场景共用。
     藏品池已集满时返回 null，不再用诅咒顶替。 */
  function grantCollectible(game, source) {
    const p = game.player;
    if (!p) return null;
    const stock = collectibleStock(p, { wave: game.wave, source: source });
    if (!stock.length) return null;
    const item = pickCollectible(stock);
    const card = cardFrom('collectible', item, { player: p });
    const res = apply(game, card);
    return res.ok ? item : null;
  }
  /* 指定或随机施加一个诅咒；返回实际获得的诅咒定义 */
  function applyCurse(game, curseId, source, force) {
    const p = game.player;
    if (!p) return null;
    const item = curseId
      ? RG.CURSES.filter(function (c) { return c.id === curseId; })[0]
      : U.pick(curseStock());
    if (!item || (!force && isBanned('curse', item))) return null;
    const card = cardFrom('curse', item, { player: p });
    const res = apply(game, card, { force: !!force });
    return res.ok ? item : null;
  }
  /* 强制给一份随机藏品 / 诅咒：补给箱与 Boss 战利品共用。
     藏品只从未拥有的池里取；藏品池集满后只能出诅咒。
     opt.kind='collectible' 时只出藏品，池空则返回 null。 */
  function grantSpecial(game, opt) {
    opt = opt || {};
    const p = game.player;
    if (!p) return null;
    const forceCollectible = opt.kind === 'collectible';
    const drop = opt.drop || C.bossDrop || C.crate.drop;
    const stock = collectibleStock(p, { wave: game.wave, source: opt.source || 'special' });
    if (forceCollectible && !stock.length) return null;
    const total = (drop.collectible || 0) + (drop.curse || 0);
    const curseChance = total > 0 ? (drop.curse || 0) / total : 1;
    const isCurse = !forceCollectible && (!stock.length || U.chance(curseChance));
    if (isCurse && !curseStock().length) return null;
    const item = isCurse ? U.pick(curseStock()) : pickCollectible(stock);
    if (!item) return null;
    const card = cardFrom(isCurse ? 'curse' : 'collectible', item, { player: p });
    const res = apply(game, card);
    return {
      ok: res.ok, isCurse: isCurse, item: item, card: card,
      curseStacks: p.curseStacks, source: opt.source || 'special'
    };
  }
  /* 崭新命运 + 破碎的怀表 → 命运翻转；两件材料都被消耗。 */
  function fuseFate(p) {
    if (!p || !p.collectibles) return null;
    const hasRebirth = p.collectibles.some(function (c) { return c.id === 'fate_rebirth'; });
    const hasWatch = p.collectibles.some(function (c) { return c.id === 'broken_watch'; });
    if (!hasRebirth || !hasWatch) return null;
    const final = RG.COLLECTIBLES.filter(function (c) { return c.id === 'fate_reversal'; })[0];
    if (!final) return null;
    const kept = p.collectibles.filter(function (c) {
      return c.id !== 'fate_rebirth' && c.id !== 'broken_watch';
    });
    p.collectibles.length = 0;
    kept.forEach(function (c) { p.collectibles.push(c); });
    if (!p.collectibles.some(function (c) { return c.id === 'fate_reversal'; })) {
      p.collectibles.push(final);
    }
    const fresh = RG.Save && RG.Save.unlockItem ? RG.Save.unlockItem('collectible', final.id) : false;
    if (fresh && RG.ui && RG.ui.toast) RG.ui.toast('图鉴解锁：' + final.name);
    return final;
  }

  /* 诅咒层数跨过阈值时，下一波触发堕落精英。绑定诅咒与普通诅咒共用。 */
  function noteCurseGain(game, p) {
    game.curseEvents = (game.curseEvents || 0);
    if (C.curseThresholds.indexOf(p.curseStacks) >= 0) {
      game.pendingCorrupt = true;
      game.curseEvents += 1;
      RG.ui.toast('诅咒层数 ' + p.curseStacks + '：下一波将出现堕落精英');
    }
  }

  /* ---------- 应用一张卡 ---------- */
  function apply(game, card, opt) {
    opt = opt || {};
    const p = game.player;
    if (!card) return { ok: false };

    if (card.kind === 'curse') {
      if (!opt.force && isBanned('curse', card.item)) return { ok: false, kind: 'curse', banned: true };
      const fresh = RG.Save && RG.Save.unlockItem ? RG.Save.unlockItem('curse', card.item.id) : false;
      if (fresh && RG.ui && RG.ui.toast) RG.ui.toast('图鉴解锁：诅咒 · ' + card.item.name);
      const gain = RG.player.gainCurse(p, card.item);
      RG.fx.curseFlash();
      if (gain && (gain.goldGain || gain.hpGain)) {
        const parts = [];
        if (gain.goldGain) parts.push('+' + gain.goldGain + ' 金币');
        if (gain.hpGain) parts.push('生命上限 +' + gain.hpGain);
        RG.ui.toast('诅咒印记：' + parts.join(' · '));
      }
      noteCurseGain(game, p);
      p.lockedCard = null;
      return { ok: true, kind: 'curse', gain: gain };
    }

    if (card.kind === 'attr') {
      const raw = Object.keys(card.item.effects)[0];
      if (raw === 'skillLv_add') {
        if (card.targetPassiveId) {
          const def = p.passives.filter(function (it) { return it.id === card.targetPassiveId; })[0];
          if (!def) {
            RG.ui.toast('目标被动已不在列表中，本次精研作废');
            p.lockedCard = null;
            return { ok: true, kind: 'attr', fizzled: true };
          }
          const before = RG.skill.passiveLevel(p, def);
          const after = RG.skill.levelUpPassive(p, def, card.item.effects[raw]);
          RG.ui.toast('被动精研：' + def.name + ' Lv.' + before + ' → Lv.' + after);
          if (game.timeline) {
            game.timeline.push({ level: p.level, text: '被动精研「' + def.name + '」：Lv.' + before + ' → Lv.' + after });
            if (game.timeline.length > 60) game.timeline.shift();
          }
        } else {
          const idx = card.targetSkillId
            ? p.skills.findIndex(function (s) { return s.def.id === card.targetSkillId; })
            : -1;
          if (idx < 0) {
            /* 正常流程下替换技能会清掉锁定卡；这里是极端残缺存档的兜底，避免选卡后卡死 */
            RG.ui.toast('目标技能已不在槽位，本次精研作废');
            p.lockedCard = null;
            return { ok: true, kind: 'attr', fizzled: true };
          }
          RG.skill.levelUpSkill(p, idx, card.item.effects[raw], card.growthPlan);
          const gains = p.skills[idx].lastGrowth || [];
          if (gains.length) {
            const text = gains.map(function (x) { return x.label + ' +1'; }).join(' · ');
            RG.ui.toast('技能精研：' + p.skills[idx].def.name + ' 随机强化 ' + text);
            if (game.timeline) {
              game.timeline.push({ level: p.level, text: '技能精研「' + p.skills[idx].def.name + '」：' + text });
              if (game.timeline.length > 60) game.timeline.shift();
            }
          }
        }
      } else {
        const key = raw.slice(-4) === '_add' ? raw.slice(0, -4) : raw;
        p.add[key] = (p.add[key] || 0) + card.item.effects[raw];
      }
      RG.player.recalc(p);
      p.lockedCard = null;
      return { ok: true, kind: 'attr' };
    }

    if (card.kind === 'collectible') {
      if (isBanned('collectible', card.item)) return { ok: false, kind: 'collectible', banned: true };
      const fresh = RG.Save && RG.Save.unlockItem ? RG.Save.unlockItem('collectible', card.item.id) : false;
      if (fresh && RG.ui && RG.ui.toast) RG.ui.toast('图鉴解锁：' + card.item.name);
      const clearAll = !!(card.item.effects && card.item.effects.clearCollectibles);
      const hadWatch = p.collectibles.some(function (c) { return c.id === 'broken_watch'; });
      let cleared = 0;
      let clearedCurses = 0;
      if (clearAll) {
        /* 清场时保留已合成的命运翻转；若正在拿崭新命运，也保留破碎的怀表作为合成材料。 */
        const keepIds = card.item.id === 'fate_rebirth' ? ['fate_reversal'] : [];
        if (card.item.id === 'fate_rebirth' && hadWatch) keepIds.push('broken_watch');
        const kept = p.collectibles.filter(function (c) { return keepIds.indexOf(c.id) >= 0; });
        cleared = p.collectibles.length - kept.length;
        /* 被保留下来作为合成材料的怀表最终也会被消耗，计入清空数量。 */
        if (card.item.id === 'fate_rebirth' && hadWatch) cleared += 1;
        clearedCurses = p.curses.length;
        p.collectibles.length = 0;
        kept.forEach(function (c) { p.collectibles.push(c); });
        p.curses.length = 0;
        p.curseStacks = 0;
        game.pendingCorrupt = false;
      }
      p.collectibles.push(card.item);

      /* 两种顺序都合成：先怀表后崭新命运、或先崭新命运后怀表。 */
      let fused = null;
      if (card.item.id === 'fate_rebirth' && hadWatch) {
        fused = fuseFate(p);
      } else if (card.item.id === 'broken_watch' &&
                 p.collectibles.some(function (c) { return c.id === 'fate_rebirth'; })) {
        fused = fuseFate(p);
      }

      const bound = card.item.grantCurse
        ? RG.CURSES.filter(function (c) { return c.id === card.item.grantCurse; })[0] : null;
      if (fused) {
        RG.player.recalc(p);
        RG.ui.toast('命运合契：崭新命运 + 破碎的怀表 → 命运翻转');
        RG.fx.curseFlash();
      } else if (bound) {
        const gain = RG.player.gainCurse(p, bound);
        if (RG.Save && RG.Save.unlockItem) RG.Save.unlockItem('curse', bound.id);
        RG.ui.toast('藏品附带诅咒：' + bound.name +
          (gain && (gain.goldGain || gain.hpGain) ? ' · 诅咒印记已结算' : ''));
        noteCurseGain(game, p);
      } else {
        RG.player.recalc(p);
      }
      if (clearAll) {
        p.stats.hp = p.stats.maxHp;
        const keptText = p.collectibles.some(function (c) { return c.id === 'fate_reversal'; }) ? ' · 保留命运翻转' : '';
        RG.ui.toast('崭新命运：清空 ' + cleared + ' 件藏品 · ' + clearedCurses + ' 层诅咒' + keptText + ' · 生命回满');
        RG.fx.curseFlash();
      }
      p.lockedCard = null;
      return {
        ok: true, kind: 'collectible', cleared: cleared, clearedCurses: clearedCurses,
        fullHeal: clearAll, fused: !!fused, fusedItem: fused ? fused.id : null
      };
    }

    if (card.kind === 'skill') {
      const res = RG.skill.addSkill(p, card.item, game);
      if (res.status === 'full') {
        game.pendingReplace = card.item;
        return { ok: true, kind: 'skill', needReplace: true };
      }
      p.lockedCard = null;
      return { ok: true, kind: 'skill' };
    }
    return { ok: false };
  }

  /* 主动技能满槽：替换指定槽位 */
    function confirmReplace(game, slotIndex) {
    const p = game.player;
    if (!game.pendingReplace) return;
    if (slotIndex === null || slotIndex === undefined) {
      game.pendingReplace = null;
      p.lockedCard = null;
      return;
    }
    RG.skill.replaceSkill(p, slotIndex, game.pendingReplace);
    game.pendingReplace = null;
    p.lockedCard = null;
  }

  /* 跳过：+30 金 */
  function skip(game) {
    const p = game.player;
    p.gold += C.skipGold * (p.flags.goldMult || 1);
    p.lockedCard = null;
    return C.skipGold;
  }

  /* 重掷：回到常规三张 */
  function reroll(game) {
    const p = game.player;
    if (p.rerolls <= 0) return false;
    p.rerolls -= 1;
    makeOffers(game);
    return true;
  }

  /* 锁定（消耗 1 次重掷） */
  function toggleLock(game, cardUid) {
    const p = game.player;
    if (!game.offers) return false;
    const card = game.offers.filter(function (c) { return c.uid === cardUid; })[0];
    if (!card) return false;
    if (p.lockedCard && p.lockedCard.item.id === card.item.id) {
      p.lockedCard = null;
      return true;
    }
    if (p.rerolls <= 0) return false;
    if (card.kind === 'curse') return false;
    p.rerolls -= 1;
    p.lockedCard = card;
    makeOffers(game);
    return true;
  }

  return {
    makeOffers: makeOffers, apply: apply, skip: skip, reroll: reroll,
    toggleLock: toggleLock, confirmReplace: confirmReplace, rarityWeights: rarityWeights,
    pickRarity: pickRarity, cardFrom: cardFrom, poolByRarity: poolByRarity, offerFamily: offerFamily, curseBlessText: curseBlessText, curseSwapLines: curseSwapLines, skillUpCtx: skillUpCtx, hasUpgradeableSkill: hasUpgradeableSkill, attrStock: attrStock, gateText: gateText, collectibleWeight: collectibleWeight, pickCollectible: pickCollectible, pickCollectibles: pickCollectibles,
    grantSpecial: grantSpecial, grantCollectible: grantCollectible, applyCurse: applyCurse,
    collectibleStock: collectibleStock, curseStock: curseStock
  };
})();
