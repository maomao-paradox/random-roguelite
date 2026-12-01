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

  function collectibleStock(p) {
    const owned = ownedIds(p);
    return RG.COLLECTIBLES.filter(function (c) { return owned.indexOf(c.id) < 0; });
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

  /* 属性池：没有任何可升级技能时，不放出「技能精研」这张死卡 */
  function attrStock(p) {
    return RG.ATTR_UPGRADES.filter(function (a) {
      if (a.effects && a.effects.skillLv_add && !hasUpgradeableSkill(p)) return false;
      return true;
    });
  }

  /* 常规三选一的可出条目：只出属性强化与技能；藏品与诅咒全部走事件 / 特殊掉落 */
  const BASE_KINDS = ['attr', 'skill'];

  function poolByRarity(p, rarity, kinds) {
    const want = kinds || BASE_KINDS;
    const out = [];
    if (want.indexOf('collectible') >= 0) collectibleStock(p).forEach(function (c) { if (c.rarity === rarity) out.push({ kind: 'collectible', item: c }); });
    if (want.indexOf('skill') >= 0) skillStock(p).forEach(function (s) { if (s.rarity === rarity) out.push({ kind: 'skill', item: s }); });
    if (want.indexOf('attr') >= 0) attrStock(p).forEach(function (a) { if (a.rarity === rarity) out.push({ kind: 'attr', item: a }); });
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
      meta = (item.type === 'passive' ? '被动 · 不占技能槽 · 永久生效'
        : ('主动 · ' + resName + ' ' + cost + ' · CD ' + cdText + 's' + (ctx ? ' · Lv.' + lv : '')));
      if (ctx && lv > 1) {
        lines.push({
          text: '技能等级 Lv.' + lv + '：技能效果 ×' + ctx.power.toFixed(2),
          positive: true, sign: false
        });
      }
      if (ctx && ctx.growth) {
        lines.push({ text: '额外成长：' + ctx.growth, positive: true, sign: false });
      }
    } else if (kind === 'curse') {
      /* 命运反转 / 无咒面纱的卡面显示结算后的真实效果 */
      const blessed = !!(ctx && ctx.player && ctx.player.flags && ctx.player.flags.curseBless);
      const veiled = !!(ctx && ctx.player && ctx.player.flags && ctx.player.flags.curseVeil);
      const changed = (blessed || veiled) && RG.player.curseSwapEnabled && RG.player.curseSwapEnabled(item);
      if (changed) {
        curseSwapLines(item, { blessed: blessed, veil: veiled }).forEach(function (l) { lines.push(l); });
        if (!lines.length) lines.push({ text: '负面效果已全部无视', positive: true, sign: false });
        meta = (blessed && veiled) ? '诅咒 · 命运反转 + 无咒面纱：只留原负面翻转'
          : (veiled ? '诅咒 · 无咒面纱：已无视负面' : '诅咒 · 命运反转：正负交换');
      } else {
        /* 诅咒文案本身自带 +/− 与数值，不再重复加符号 */
        lines.push({ text: item.neg, positive: false, sign: false });
        if (item.pos) lines.push({ text: item.pos, positive: true, sign: false });
        meta = '诅咒 · 永久保留';
      }
    } else if (kind === 'attr' && ctx && ctx.targetSkill && item.effects && item.effects.skillLv_add) {
      /* 单体技能精研：卡面必须写清目标、当前等级与升级后的等级 */
      const t = ctx.targetSkill;
      const before = Math.max(1, Math.min(maxSkillLv(), ctx.lvBefore || t.lv || 1));
      const step = Math.max(1, Math.floor((ctx && ctx.growthStep) || item.effects.skillLv_add || 1));
      const after = Math.min(maxSkillLv(), before + step);
      lines.push({
        text: '“' + t.def.name + '” Lv.' + before + ' → Lv.' + after +
          '（技能效果 ×' + RG.skill.power({ lv: before }).toFixed(2) +
          ' → ×' + RG.skill.power({ lv: after }).toFixed(2) + '）',
        positive: true, sign: false
      });
      if (t.source === 'passive') {
        lines.push({ text: '被动不占技能槽，精研后永久生效', positive: true, sign: false, tone: 'muted' });
      } else {
        lines.push({ text: '替换后新技能从 Lv.1 开始', positive: false, sign: false, tone: 'muted' });
      }
      if (ctx.growthDims && ctx.growthDims.length) {
        const plan = (ctx.growthPlan || []).length;
        lines.push({
          text: '额外成长：每 5 级 1 项 · ' + ctx.growthDims.join('/') +
            (plan ? '（本次 +' + plan + ' 项）' : '（本次未跨 5 级）'),
          positive: true, sign: false
        });
      }
      meta = '属性强化 · ' + RG.RARITY[item.rarity].label +
        (t.source === 'passive' ? ' · 单体被动' : ' · 单体技能');
    } else {
      Object.keys(item.effects).forEach(function (k) {
        const d = RG.describeEffect(k, item.effects[k]);
        lines.push(d);
      });
      meta = kind === 'collectible' ? ('收藏品 · ' + RG.RARITY[item.rarity].label) : ('属性强化 · ' + RG.RARITY[item.rarity].label);
    }
    const targeted = kind === 'attr' && ctx && ctx.targetSkill && item.effects && item.effects.skillLv_add ? ctx : null;
    return {
      uid: U.uid('card'), kind: kind, item: item,
      name: targeted ? ('技能精研 · ' + targeted.targetSkill.def.name) : item.name,
      icon: targeted ? targeted.targetSkill.def.icon : (item.icon || '?'),
      rarity: kind === 'curse' ? 'curse' : item.rarity,
      tag: item.tag || '', meta: meta, lines: lines,
      targetSkillId: targeted ? targeted.targetSkill.def.id : null,
      targetKind: targeted ? (targeted.targetKind || 'active') : null,
      targetPassiveId: targeted ? (targeted.targetPassiveId || null) : null,
      targetSlot: targeted ? targeted.targetSlot : null,
      growthPlan: targeted ? (targeted.growthPlan || null) : null
    };
  }

  /* 结算后的真实诅咒效果；无 opts 时保持旧行为（命运反转单独生效） */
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
    if (!out.length) return '无效果可交换';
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
     技能精研全部归为一个家族（一屏最多一张），技能 / 藏品 / 诅咒按条目 id。 */
  function offerFamily(kind, item) {
    if (kind === 'attr' && item && item.effects) {
      const keys = Object.keys(item.effects);
      if (keys.indexOf('skillLv_add') >= 0) return 'attr:skillLv_add';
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
  function skillRewardPool(p, usedKeys) {
    const out = [];
    skillStock(p).forEach(function (s) {
      if (usedKeys.indexOf(offerFamily('skill', s)) < 0) out.push({ kind: 'skill', item: s });
    });
    attrStock(p).forEach(function (a) {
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
    /* 锁定卡占用一个名额，保证常规区始终是 3 张 */
    while (picks.length < targetCount) {
      /* 每 3 级一次的技能保底：先塞一张未学习技能 / 技能精研，再走常规抽取 */
      if (forceSkill && !forcedDone) {
        const skillPool = skillRewardPool(p, usedKeys);
        if (skillPool.length) {
          takeChoice(U.weightedPick(skillPool, skillRewardWeight));
          forcedDone = true;
          continue;
        }
      }

      let rarity = pickRarity(game);
      let pool = poolByRarity(p, rarity).filter(function (c) {
        return usedKeys.indexOf(offerFamily(c.kind, c.item)) < 0;
      });

      /* 该稀有度池为空 → 逐级降档 */
      if (!pool.length) {
        const order = ['legend', 'epic', 'rare', 'common'];
        for (let k = 0; k < order.length && !pool.length; k++) {
          pool = poolByRarity(p, order[k]).filter(function (c) {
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
        attrStock(p).forEach(function (a) {
          if (usedKeys.indexOf(offerFamily('attr', a)) < 0) pool.push({ kind: 'attr', item: a });
        });
      }
      if (!pool.length) break;

      takeChoice(U.weightedPick(pool, function (c) { return RG.REWARD_TYPE_WEIGHT[c.kind] || 0; }));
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
        const card = cardFrom(lg.kind, lg.item, lg.kind === 'skill' ? skillCtx(p, lg.item) : null);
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
    const stock = collectibleStock(p);
    if (!stock.length) return null;
    const item = U.pick(stock);
    const card = cardFrom('collectible', item);
    const res = apply(game, card);
    return res.ok ? item : null;
  }
  /* 指定或随机施加一个诅咒；返回实际获得的诅咒定义 */
  function applyCurse(game, curseId, source) {
    const p = game.player;
    if (!p) return null;
    const item = curseId
      ? RG.CURSES.filter(function (c) { return c.id === curseId; })[0]
      : U.pick(RG.CURSES);
    if (!item) return null;
    const card = cardFrom('curse', item, { player: p });
    const res = apply(game, card);
    return res.ok ? item : null;
  }
  /* 强制给一份随机藏品 / 诅咒：补给箱与 Boss 战利品共用。
     藏品只从未拥有的池里取；集满 24 件后只能出诅咒。
     opt.kind='collectible' 时只出藏品，池空则返回 null。 */
  function grantSpecial(game, opt) {
    opt = opt || {};
    const p = game.player;
    if (!p) return null;
    const forceCollectible = opt.kind === 'collectible';
    const drop = opt.drop || C.bossDrop || C.crate.drop;
    const stock = collectibleStock(p);
    if (forceCollectible && !stock.length) return null;
    const total = (drop.collectible || 0) + (drop.curse || 0);
    const curseChance = total > 0 ? (drop.curse || 0) / total : 1;
    const isCurse = !forceCollectible && (!stock.length || U.chance(curseChance));
    const item = isCurse ? U.pick(RG.CURSES) : U.pick(stock);
    const card = cardFrom(isCurse ? 'curse' : 'collectible', item, { player: p });
    const res = apply(game, card);
    return {
      ok: res.ok, isCurse: isCurse, item: item, card: card,
      curseStacks: p.curseStacks, source: opt.source || 'special'
    };
  }
  /* ---------- 应用一张卡 ---------- */
  function apply(game, card, opt) {
    opt = opt || {};
    const p = game.player;
    if (!card) return { ok: false };

    if (card.kind === 'curse') {
      const gain = RG.player.gainCurse(p, card.item);
      RG.fx.curseFlash();
      if (gain && (gain.goldGain || gain.hpGain)) {
        const parts = [];
        if (gain.goldGain) parts.push('+' + gain.goldGain + ' 金币');
        if (gain.hpGain) parts.push('生命上限 +' + gain.hpGain);
        RG.ui.toast('诅咒印记：' + parts.join(' · '));
      }
      game.curseEvents = (game.curseEvents || 0);
      if (C.curseThresholds.indexOf(p.curseStacks) >= 0) {
        game.pendingCorrupt = true;
        game.curseEvents += 1;
        RG.ui.toast('诅咒层数 ' + p.curseStacks + '：下一波将出现堕落精英');
      }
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
      p.collectibles.push(card.item);
      RG.player.recalc(p);
      p.lockedCard = null;
      return { ok: true, kind: 'collectible' };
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
    pickRarity: pickRarity, cardFrom: cardFrom, poolByRarity: poolByRarity, offerFamily: offerFamily, curseBlessText: curseBlessText, curseSwapLines: curseSwapLines, skillUpCtx: skillUpCtx, hasUpgradeableSkill: hasUpgradeableSkill, attrStock: attrStock,
    grantSpecial: grantSpecial, grantCollectible: grantCollectible, applyCurse: applyCurse,
    collectibleStock: collectibleStock
  };
})();
