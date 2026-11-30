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

  function attrStock() { return RG.ATTR_UPGRADES.slice(); }

  function poolByRarity(p, rarity) {
    const out = [];
    collectibleStock(p).forEach(function (c) { if (c.rarity === rarity) out.push({ kind: 'collectible', item: c }); });
    skillStock(p).forEach(function (s) { if (s.rarity === rarity) out.push({ kind: 'skill', item: s }); });
    attrStock().forEach(function (a) { if (a.rarity === rarity) out.push({ kind: 'attr', item: a }); });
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
  function cardFrom(kind, item) {
    const lines = [];
    let meta = '';
    if (kind === 'skill') {
      lines.push({ text: item.desc, positive: true });
      const resName = item.cost ? (item.cost.rage ? '怒气' : item.cost.combo ? '连击' : '法力') : '';
      meta = item.type === 'passive' ? '被动 · 永久生效'
        : ('主动 · ' + resName + ' ' + (item.cost.rage || item.cost.combo || item.cost.mana) + ' · CD ' + item.cd + 's');
    } else if (kind === 'curse') {
      lines.push({ text: item.neg, positive: false });
      lines.push({ text: item.pos, positive: true });
      meta = '诅咒 · 永久保留';
    } else {
      Object.keys(item.effects).forEach(function (k) {
        const d = RG.describeEffect(k, item.effects[k]);
        lines.push(d);
      });
      meta = kind === 'collectible' ? ('收藏品 · ' + RG.RARITY[item.rarity].label) : ('属性强化 · ' + RG.RARITY[item.rarity].label);
    }
    return {
      uid: U.uid('card'), kind: kind, item: item, name: item.name, icon: item.icon || '?',
      rarity: kind === 'curse' ? 'curse' : item.rarity,
      tag: item.tag || '', meta: meta, lines: lines
    };
  }

  /* ---------- 7.3 三选一生成 ---------- */
  function makeOffers(game, opt) {
    opt = opt || {};
    const p = game.player;
    const picks = [];
    const usedIds = [];

    /* 锁定卡优先出现 */
    if (p.lockedCard && opt.useLock !== false) {
      picks.push(Object.assign({}, p.lockedCard, { uid: U.uid('card') }));
      usedIds.push(p.lockedCard.item.id);
    }

    const targetCount = 3;
    for (let i = 0; i < targetCount; i++) {
      let rarity = pickRarity(game);
      let pool = poolByRarity(p, rarity).filter(function (c) {
        return usedIds.indexOf(c.item.id) < 0;
      });

      /* 该稀有度池为空 → 逐级降档 */
      if (!pool.length) {
        const order = ['legend', 'epic', 'rare', 'common'];
        for (let k = 0; k < order.length && !pool.length; k++) {
          pool = poolByRarity(p, order[k]).filter(function (c) { return usedIds.indexOf(c.item.id) < 0; });
        }
      }
      /* 仍为空 → 全部未选条目 */
      if (!pool.length) {
        pool = [];
        collectibleStock(p).forEach(function (c) { if (usedIds.indexOf(c.id) < 0) pool.push({ kind: 'collectible', item: c }); });
        skillStock(p).forEach(function (s) { if (usedIds.indexOf(s.id) < 0) pool.push({ kind: 'skill', item: s }); });
        attrStock().forEach(function (a) { if (usedIds.indexOf(a.id) < 0) pool.push({ kind: 'attr', item: a }); });
      }
      if (!pool.length) break;

      const choice = U.weightedPick(pool, function (c) { return RG.REWARD_TYPE_WEIGHT[c.kind] || 1; });
      usedIds.push(choice.item.id);
      picks.push(cardFrom(choice.kind, choice.item));

      /* PRD：稀有及以上归零，否则 +1 */
      if (RG.RARITY[choice.item.rarity] && RG.RARITY[choice.item.rarity].rank >= 1) game.dryStreak = 0;
      else game.dryStreak = (game.dryStreak || 0) + 1;
    }

    /* 传说保底（堕落精英掉落） */
    if (game.pendingLegend > 0) {
        const legendPool = poolByRarity(p, 'legend');
        if (legendPool.length) {
          const lg = U.pick(legendPool);
          const idx = picks.findIndex(function (c) { return c.rarity === 'common' || c.rarity === 'rare'; });
          const card = cardFrom(lg.kind, lg.item);
          if (idx >= 0) picks[idx] = card; else picks[picks.length - 1] = card;
          game.pendingLegend = 0;
      }
    }

    /* 35% 追加诅咒卡 */
    if (U.chance(C.curseCardChance)) {
      const curse = U.pick(RG.CURSES);
      picks.push(cardFrom('curse', curse));
      game.curseOffered = true;
    }

    game.offers = picks;
    return picks;
  }

  /* ---------- 应用一张卡 ---------- */
  function apply(game, card, opt) {
    opt = opt || {};
    const p = game.player;
    if (!card) return { ok: false };

    if (card.kind === 'curse') {
      p.curses.push(card.item);
      p.curseStacks += 1;
      RG.player.recalc(p);
      RG.fx.curseFlash();
      game.curseEvents = (game.curseEvents || 0);
      if (C.curseThresholds.indexOf(p.curseStacks) >= 0) {
        game.pendingCorrupt = true;
        game.curseEvents += 1;
        RG.ui.toast('诅咒层数 ' + p.curseStacks + '：下一波将出现堕落精英');
      }
      p.lockedCard = null;
      return { ok: true, kind: 'curse' };
    }

    if (card.kind === 'attr') {
      const raw = Object.keys(card.item.effects)[0];
      const key = raw.slice(-4) === '_add' ? raw.slice(0, -4) : raw;
      p.add[key] = (p.add[key] || 0) + card.item.effects[raw];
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

  /* 重掷 */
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
    pickRarity: pickRarity, cardFrom: cardFrom, poolByRarity: poolByRarity
  };
})();
