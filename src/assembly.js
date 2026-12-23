/* =========================================================
 * assembly.js — 技能卷轴、词条池、潘多拉、重铸与运行时判定
 * ========================================================= */
window.RG = window.RG || {};

RG.Assembly = (function () {
  const U = RG.U;
  const POOLS = [
    { id: 'trajectory', name: '弹道', icon: '轨' },
    { id: 'count', name: '弹体数量', icon: '数' },
    { id: 'spread', name: '发射散布', icon: '散' },
    { id: 'shape', name: '范围', icon: '域' },
    { id: 'center', name: '技能中心', icon: '心' },
    { id: 'effect', name: '技能效果', icon: '效' },
    { id: 'trigger', name: '效果触发方式', icon: '触' }
  ];
  const PASSIVE_POOLS = [
    { id: 'condition', name: '触发条件', icon: '触' },
    { id: 'effect', name: '触发效果', icon: '效' },
    { id: 'shape', name: '范围', icon: '域' },
    { id: 'center', name: '技能中心', icon: '心' },
    { id: 'trigger', name: '效果触发方式', icon: '频' }
  ];
  const OPTIONS = {
    trajectory: [
      { id: 'empty', name: '空弹道（范围）', rarity: 'common', weight: 100, value: 0, cost: 10 },
      { id: 'line', name: '直线', rarity: 'common', weight: 100, value: 1, cost: 10 },
      { id: 'curve', name: '曲线', rarity: 'common', weight: 80, value: 1, cost: 10 },
      { id: 'homing', name: '追踪', rarity: 'rare', weight: 25, value: 1, cost: 25 }
    ],
    count: [
      { id: 'one', name: '1', rarity: 'common', weight: 100, value: 1, cost: 10, cd: 1, dmgScale: 1 },
      { id: 'two', name: '+1', rarity: 'common', weight: 100, value: 2, cost: 20, cd: 1.15, dmgScale: 0.574 },
      { id: 'three', name: '+2', rarity: 'rare', weight: 30, value: 3, cost: 35, cd: 1.30, dmgScale: 0.415 },
      { id: 'four', name: '+3', rarity: 'epic', weight: 8, value: 4, cost: 50, cd: 1.45, dmgScale: 0.330 }
    ],
    spread: [
      { id: 'same', name: '同点', rarity: 'common', weight: 100, value: 0, cost: 10 },
      { id: 'sector', name: '扇形均匀', rarity: 'common', weight: 100, value: 60, cost: 10 },
      { id: 'ring', name: '环形均匀', rarity: 'rare', weight: 40, value: 360, cost: 25 },
      { id: 'random', name: '随机散布', rarity: 'common', weight: 80, value: 90, cost: 10 }
    ],
    shape: [
      { id: 'circle', name: '圆形', rarity: 'common', weight: 100, value: 1, cost: 10 },
      { id: 'sector', name: '扇形', rarity: 'common', weight: 90, value: 1, cost: 10 },
      { id: 'expand', name: '扩大范围', rarity: 'rare', weight: 30, value: 1.25, cost: 25 }
    ],
    center: [
      { id: 'player', name: '以玩家为中心', rarity: 'common', weight: 100, value: 1, cost: 10 },
      { id: 'target', name: '以怪物为中心', rarity: 'rare', weight: 40, value: 1, cost: 25 },
      { id: 'fixed', name: '指定落点', rarity: 'common', weight: 70, value: 1, cost: 10 }
    ],
    condition: [
      { id: 'damaged', name: '受击时', rarity: 'common', weight: 100, value: 1, cost: 10 },
      { id: 'kill', name: '击杀时', rarity: 'common', weight: 100, value: 1, cost: 10 },
      { id: 'low_hp', name: '低血量时', rarity: 'rare', weight: 40, value: 0.4, cost: 25 },
      { id: 'timer', name: '定时', rarity: 'common', weight: 80, value: 5, cost: 10 },
      { id: 'skill_cast', name: '施放主动技能时', rarity: 'rare', weight: 40, value: 1, cost: 25 },
      { id: 'combat_start', name: '进入战斗时', rarity: 'common', weight: 50, value: 1, cost: 10 }
    ],
    effect: [
      { id: 'none', name: '无效果', rarity: 'common', weight: 100, value: 0, cost: 0, attachPoint: 'ongoing', category: 'ongoing' },
      { id: 'pierce', name: '穿透', rarity: 'rare', weight: 40, value: 1, cost: 25, attachPoint: 'ongoing', category: 'ongoing', hitEffect: true },
      { id: 'explode', name: '命中爆炸', rarity: 'epic', weight: 10, value: 1, cost: 50, attachPoint: 'ongoing', category: 'ongoing', hitEffect: true, unlocksRange: true },
      { id: 'kill_gain', name: '击杀增益', rarity: 'rare', weight: 25, value: 0.05, cost: 25, attachPoint: 'ongoing', category: 'ongoing', killEffect: true },
      { id: 'pull', name: '向心牵引', rarity: 'rare', weight: 20, value: 170, cost: 25, attachPoint: 'ongoing', category: 'ongoing', areaEffect: true },
      { id: 'push', name: '推开', rarity: 'rare', weight: 20, value: 46, cost: 25, attachPoint: 'ongoing', category: 'ongoing', areaEffect: true },
      { id: 'slow', name: '减速', rarity: 'common', weight: 30, value: 0.35, cost: 10, attachPoint: 'ongoing', category: 'ongoing', areaEffect: true },
      { id: 'freeze', name: '冻结', rarity: 'epic', weight: 8, value: 1.5, cost: 50, attachPoint: 'ongoing', category: 'ongoing', areaEffect: true },
      { id: 'burn', name: '灼烧', rarity: 'rare', weight: 18, value: 0.18, cost: 25, attachPoint: 'ongoing', category: 'ongoing', areaEffect: true },
      { id: 'quick_boost', name: '射出增益', rarity: 'rare', weight: 20, value: 0.25, cost: 25, attachPoint: 'start', category: 'start' },
      { id: 'shield', name: '施放护盾', rarity: 'rare', weight: 20, value: 0.2, cost: 25, attachPoint: 'start', category: 'start' },
      { id: 'end_burst', name: '结束爆炸', rarity: 'epic', weight: 10, value: 1, cost: 50, attachPoint: 'end', category: 'end', unlocksRange: true }
    ],
    trigger: [
      { id: 'instant', name: '瞬发一次性', rarity: 'common', weight: 100, value: 0, cost: 10, delay: 0, interval: 0, limit: 1, duration: 0 },
      { id: 'delayed', name: '延迟一次性 2.5s', rarity: 'rare', weight: 45, value: 2.5, cost: 25, delay: 2.5, interval: 0, limit: 1, duration: 2.5 },
      { id: 'cycle', name: '持续周期 0.5s', rarity: 'rare', weight: 35, value: 0.5, cost: 25, delay: 0, interval: 0.5, limit: 3, duration: 1.5 },
      { id: 'hit5', name: '按命中次数（上限 5）', rarity: 'rare', weight: 45, value: 1, cost: 25, delay: 0, interval: 0, limit: 5, duration: 0 }
    ],
    passive_effect: [
      { id: 'shield', name: '护盾', rarity: 'rare', weight: 40, value: 0.2, cost: 25 },
      { id: 'heal', name: '回血', rarity: 'common', weight: 100, value: 0.08, cost: 10 },
      { id: 'move', name: '移速增益', rarity: 'common', weight: 80, value: 0.15, cost: 10 },
      { id: 'damage', name: '增伤', rarity: 'rare', weight: 35, value: 0.2, cost: 25 },
      { id: 'area_damage', name: '范围伤害', rarity: 'rare', weight: 30, value: 1.2, cost: 25 },
      { id: 'slow', name: '范围减速', rarity: 'common', weight: 70, value: 0.35, cost: 10 }
    ]
  };

  function getAffix(poolId, affixId) {
    const list = OPTIONS[poolId] || [];
    for (let i = 0; i < list.length; i++) if (list[i].id === affixId) return list[i];
    return null;
  }
  function weightedOption(poolId) { return U.weightedPick(OPTIONS[poolId] || [], function (o) { return o.weight; }); }
  function mutuallyExclusive(a, b) {
    return !!(a && b && a.pool === 'effect' && b.pool === 'effect' &&
      ((a.id === 'pull' && b.id === 'push') || (a.id === 'push' && b.id === 'pull')));
  }
  function makeCandidates(target, poolId) {
    let inherited = target && target.affixes && target.affixes[poolId];
    if (poolId === 'effect' && target && target.affixes && target.affixes.projectile &&
        (target.affixes.projectile.id === 'pierce' || target.affixes.projectile.id === 'explode')) {
      inherited = { id: target.affixes.projectile.id, value: target.affixes.projectile.value,
        rarity: target.affixes.projectile.rarity };
    }
    const inheritedOption = inherited ? getAffix(poolId, inherited.id) : null;
    const out = [];
    if (inheritedOption) out.push({ pool: poolId, id: inheritedOption.id, name: inheritedOption.name,
      rarity: inheritedOption.rarity, value: inheritedOption.value, cost: inheritedOption.cost,
      cd: inheritedOption.cd, dmgScale: inheritedOption.dmgScale, limit: inheritedOption.limit,
      attachPoint: inheritedOption.attachPoint, category: inheritedOption.category,
      hitEffect: inheritedOption.hitEffect, areaEffect: inheritedOption.areaEffect,
      killEffect: inheritedOption.killEffect, unlocksRange: inheritedOption.unlocksRange,
      delay: inheritedOption.delay, interval: inheritedOption.interval,
      duration: inheritedOption.duration, inherited: true });
    const shuffled = U.shuffle(OPTIONS[poolId] || []);
    for (let i = 0; i < shuffled.length && out.length < 3; i++) {
      const opt = shuffled[i];
      if (!opt || (poolId === 'effect' && opt.id === 'none')) continue;
      if (out.some(function (c) { return c.id === opt.id })) continue;
      const selected = { pool: poolId, id: opt.id, name: opt.name, rarity: opt.rarity,
        value: opt.value, cost: opt.cost, cd: opt.cd, dmgScale: opt.dmgScale, limit: opt.limit,
        attachPoint: opt.attachPoint, category: opt.category,
        hitEffect: opt.hitEffect, areaEffect: opt.areaEffect,
        killEffect: opt.killEffect, unlocksRange: opt.unlocksRange,
        delay: opt.delay, interval: opt.interval, duration: opt.duration, inherited: false };
      if (selected.id === 'pull' && out.some(function (c) { return c.id === 'push'; })) continue;
      if (selected.id === 'push' && out.some(function (c) { return c.id === 'pull'; })) continue;
      out.push(selected);
    }
    return out;
  }
  function makePassiveCandidates(target, poolId) {
    const inherited = target && target.affixes && target.affixes[poolId];
    const optionPool = poolId === 'effect' ? 'passive_effect' : poolId;
    const inheritedOption = inherited ? getAffix(optionPool, inherited.id) : null;
    const out = [];
    if (inheritedOption) out.push({ pool: poolId, id: inheritedOption.id, name: inheritedOption.name,
      rarity: inheritedOption.rarity, value: inheritedOption.value, cost: inheritedOption.cost, inherited: true });
    const shuffled = U.shuffle(OPTIONS[optionPool] || []);
    for (let i = 0; i < shuffled.length && out.length < 3; i++) {
      const opt = shuffled[i];
      if (!opt) continue;
      if (out.some(function (c) { return c.id === opt.id; })) continue;
      out.push({ pool: poolId, id: opt.id, name: opt.name, rarity: opt.rarity,
        value: opt.value, cost: opt.cost, inherited: false });
    }
    return out;
  }
  function budget(instanceOrDef) {
    const def = instanceOrDef && instanceOrDef.def ? instanceOrDef.def : instanceOrDef;
    let total = 0;
    if (!def || !def.affixes) return total;
    Object.keys(def.affixes).forEach(function (pool) {
      const c = getAffix(pool, def.affixes[pool].id);
      total += c ? c.cost : 0;
    });
    return total;
  }
  function rarityCount(def) {
    if (!def || !def.affixes) return 0;
    let count = 0;
    Object.keys(def.affixes).forEach(function (pool) {
      const affix = def.affixes[pool];
      if (affix && (affix.rarity === 'rare' || affix.rarity === 'epic' || affix.rarity === 'legend')) count++;
    });
    return count;
  }
  function deriveAttributes(baseDef, affixes) {
    const cfg = (RG.CFG && RG.CFG.assemblyRarityScale) || { kDmg: 0.15, kCd: 0.25, kCost: 0.20 };
    const countAffix = affixes.count;
    const countValue = countAffix ? (countAffix.value || 1) : 1;
    const countScale = countValue > 1 ? Math.pow(countValue, -0.8) : 1;
    const countOption = countAffix ? getAffix('count', countAffix.id) : null;
    const countCdScale = countOption && typeof countOption.cd === 'number' ? countOption.cd : 1;
    const rareCount = rarityCount({ affixes: affixes });
    const damageScale = (1 + rareCount * cfg.kDmg) * countScale;
    const cooldownScale = (1 + rareCount * cfg.kCd) * countCdScale;
    const costScale = 1 + rareCount * cfg.kCost;
    return {
      rareCount: rareCount,
      damageScale: damageScale,
      cooldownScale: cooldownScale,
      costScale: costScale,
      countValue: countValue
    };
  }
  function describe(def) {
    const parts = [];
    if (!def || !def.affixes) return '';
    const aff = def.affixes;
    if (aff.trajectory) parts.push(getAffix('trajectory', aff.trajectory.id).name);
    if (aff.count) parts.push('数量 ' + getAffix('count', aff.count.id).value);
    if (aff.effect) parts.push(getAffix('effect', aff.effect.id).name);
    return parts.join(' · ');
  }
  function buildInstance(baseDef, selections, pandora) {
    const affixes = {};
    POOLS.forEach(function (pool) {
      const c = selections[pool.id];
      if (c) affixes[pool.id] = { id: c.id, value: c.value, rarity: c.rarity,
        cost: c.cost, cd: c.cd, dmgScale: c.dmgScale, limit: c.limit,
        attachPoint: c.attachPoint, category: c.category,
        hitEffect: c.hitEffect, areaEffect: c.areaEffect,
        killEffect: c.killEffect, unlocksRange: c.unlocksRange,
        delay: c.delay, interval: c.interval, duration: c.duration };
    });
    if (selections.projectile && (selections.projectile.id === 'pierce' || selections.projectile.id === 'explode')) {
      const c = selections.projectile;
      affixes.effect = { id: c.id, value: c.value, rarity: c.rarity,
        cost: c.cost, cd: c.cd, dmgScale: c.dmgScale, limit: c.limit };
    }
    const original = (RG.SKILLS || []).filter(function (def) {
      return def.id === (baseDef.baseId || baseDef.id);
    })[0] || baseDef;
    const def = Object.assign({}, original, {
      id: original.id + '_assembled', baseId: original.id, name: baseDef.name || original.name,
      assembled: true, pandora: !!pandora, affixes: affixes
    });
    const derived = deriveAttributes(original, affixes);
    const countScale = 1 + (Math.max(1, derived.countValue) - 1) * 0.15;
    def.mult = (original.mult || 1) * derived.damageScale;
    def.cd = (original.cd || 5) * derived.cooldownScale;
    if (typeof original.cost === 'number') {
      def.cost = Math.ceil(original.cost * countScale * derived.costScale);
    } else if (original.cost && typeof original.cost === 'object') {
      def.cost = Object.assign({}, original.cost);
      Object.keys(def.cost).forEach(function (key) {
        if (typeof def.cost[key] === 'number') {
          def.cost[key] = Math.ceil(def.cost[key] * countScale * derived.costScale);
        }
      });
    }
    def.derived = derived;
    def.affixCount = POOLS.filter(function (p) { return !!affixes[p.id]; }).length;
    const effectOption = affixes.effect ? getAffix('effect', affixes.effect.id) : null;
    def.timeline = {
      start: effectOption && effectOption.category === 'start' ? [effectOption.id] : [],
      ongoing: [],
      end: effectOption && effectOption.category === 'end' ? [effectOption.id] : []
    };
    if (effectOption && effectOption.category === 'ongoing') def.timeline.ongoing.push(effectOption.id);
    if (selections.start_event && selections.start_event.id !== 'none') {
      if (def.timeline.start.indexOf(selections.start_event.id) < 0) def.timeline.start.push(selections.start_event.id);
    }
    if (selections.end_event && selections.end_event.id !== 'none') {
      if (def.timeline.end.indexOf(selections.end_event.id) < 0) def.timeline.end.push(selections.end_event.id);
    }
    def.startEffects = def.timeline.start;
    def.ongoingEffects = def.timeline.ongoing;
    def.endEffects = def.timeline.end;
    def.budget = budget(def);
    if (selections.start_event && selections.start_event.cost) def.budget += selections.start_event.cost;
    if (selections.end_event && selections.end_event.cost) def.budget += selections.end_event.cost;
    def.desc = describe(def);
    return { def: def, affixes: affixes };
  }
  function buildPassiveInstance(selections, pandora) {
    const affixes = {};
    PASSIVE_POOLS.forEach(function (pool) {
      const c = selections[pool.id];
      if (c) affixes[pool.id] = { id: c.id, value: c.value, rarity: c.rarity, cost: c.cost };
    });
    const condition = affixes.condition || { id: 'timer', value: 5, rarity: 'common' };
    const effect = affixes.effect || { id: 'heal', value: 0.08, rarity: 'common' };
    const timing = affixes.trigger ? getAffix('trigger', affixes.trigger.id) : getAffix('trigger', 'instant');
    const def = {
      id: 'assembled_passive_' + U.uid('passive'),
      type: 'passive',
      assembled: true,
      passive: true,
      assembledKind: 'passive',
      pandora: !!pandora,
      name: '拼装被动',
      icon: '被',
      cls: 'passive',
      rarity: effect.rarity,
      cost: null,
      cd: condition.id === 'timer' ? (condition.value || 5) : 8,
      affixes: affixes,
      condition: condition,
      effects: {},
      desc: '被动：' + getAffix('condition', condition.id).name + ' · ' +
        getAffix('passive_effect', effect.id).name
    };
    def.affixCount = PASSIVE_POOLS.filter(function (p) { return !!affixes[p.id]; }).length;
    def.budget = PASSIVE_POOLS.reduce(function (total, pool) {
      const affix = affixes[pool.id];
      if (!affix) return total;
      const optionPool = pool.id === 'effect' ? 'passive_effect' : pool.id;
      const opt = getAffix(optionPool, affix.id);
      return total + (opt ? opt.cost : 0);
    }, 0);
    def.timeline = {
      start: timing && timing.delay > 0 ? [] : ['instant'],
      ongoing: [effect.id],
      end: timing && timing.id === 'delayed' ? ['instant'] : []
    };
    def.startEffects = def.timeline.start;
    def.ongoingEffects = def.timeline.ongoing;
    def.endEffects = def.timeline.end;
    return { def: def, affixes: affixes };
  }
  function buildPassivePandora() {
    const selections = {};
    PASSIVE_POOLS.forEach(function (pool) {
      const poolId = pool.id === 'effect' ? 'passive_effect' : pool.id;
      selections[pool.id] = weightedOption(poolId);
    });
    const affixEntries = Object.keys(selections).map(function (pool) {
      return selections[pool];
    });
    if (!affixEntries.some(function (c) {
      return c && (c.rarity === 'rare' || c.rarity === 'epic' || c.rarity === 'legend');
    })) {
      const rareEffects = OPTIONS.passive_effect.filter(function (o) {
        return o.rarity !== 'common';
      });
      selections.effect = rareEffects.length ? U.pick(rareEffects) : weightedOption('passive_effect');
    }
    return buildPassiveInstance(selections, true);
  }
  function runtimeAffixes(def) {
    if (!def || !def.affixes) return {};
    const aff = def.affixes;
    const empty = aff.trajectory && aff.trajectory.id === 'empty';
    const effect = aff.effect;
    const explode = !!(effect && effect.id === 'explode');
    const effective = {};
    Object.keys(aff).forEach(function (pool) {
      if (pool === 'effect' && effect && (effect.id === 'pierce' || effect.id === 'explode') && empty) return;
      if (pool === 'center' && !empty) return;
      if (pool === 'shape' && !empty && !explode) return;
      effective[pool] = aff[pool];
    });
    effective.start = def.startEffects || [];
    effective.ongoing = def.ongoingEffects || [];
    effective.end = def.endEffects || [];
    return effective;
  }
  function generatePandora(baseDef) {
    const selections = {};
    const poolIds = U.shuffle(POOLS.map(function (p) { return p.id; })).slice(0, U.randInt(2, 4));
    poolIds.forEach(function (pool) { selections[pool] = weightedOption(pool); });
    selections.trajectory = weightedOption('trajectory');
    selections.count = weightedOption('count');
    let high = Object.keys(selections).some(function (pool) {
      const c = selections[pool]; return c && (c.rarity === 'rare' || c.rarity === 'epic' || c.rarity === 'legend');
    });
    if (!high) {
      const rareEffects = OPTIONS.effect.filter(function (o) { return o.rarity !== 'common'; });
      selections.effect = rareEffects.length ? U.pick(rareEffects) : weightedOption('effect');
    }
    return buildInstance(baseDef, selections, true);
  }
  function serialize(instance) {
    const def = instance && instance.def ? instance.def : instance;
    if (!def) return null;
    return { baseId: def.baseId || def.id, name: def.name, affixes: def.affixes || {},
      pandora: !!def.pandora, reforged: !!def.reforged, passive: !!def.passive,
      cd: def.cd || 0 };
  }
  function deserialize(data) {
    if (!data) return null;
    if (data.passive) {
      const selections = {};
      Object.keys(data.affixes || {}).forEach(function (pool) {
        const affix = data.affixes[pool];
        const optionPool = pool === 'effect' ? 'passive_effect' : pool;
        const opt = getAffix(optionPool, affix.id);
        if (opt) selections[pool] = opt;
      });
      const instance = buildPassiveInstance(selections, !!data.pandora);
      instance.def.name = data.name || '拼装被动';
      instance.def.reforged = !!data.reforged;
      instance.def.cd = data.cd || instance.def.cd;
      return instance;
    }
    const base = (RG.SKILLS || []).filter(function (def) { return def.id === data.baseId; })[0];
    if (!base) return null;
    const selections = {};
    const affixes = data.affixes || {};
    POOLS.forEach(function (pool) {
      const affix = affixes[pool.id];
      if (!affix) return;
      const option = getAffix(pool.id, affix.id);
      if (option) selections[pool.id] = option;
    });
    if (!affixes.effect && affixes.projectile &&
        (affixes.projectile.id === 'pierce' || affixes.projectile.id === 'explode')) {
      const legacy = getAffix('effect', affixes.projectile.id);
      if (legacy) selections.effect = legacy;
    }
    const instance = buildInstance(base, selections, !!data.pandora);
    instance.def.name = data.name || base.name;
    instance.def.reforged = !!data.reforged;
    return instance;
  }
  function applyEffect(game, enemy, effect) {
    if (!effect || !enemy) return;
    const center = game.player.pos;
    if (effect.id === 'pull') {
      const d = U.dist(center.x, center.y, enemy.pos.x, enemy.pos.y);
      if (d > 8) {
        enemy.pos.x += (center.x - enemy.pos.x) / d * Math.min(d - 4, effect.value);
        enemy.pos.y += (center.y - enemy.pos.y) / d * Math.min(d - 4, effect.value);
      }
    } else if (effect.id === 'push') {
      const d = U.dist(center.x, center.y, enemy.pos.x, enemy.pos.y);
      if (d > 8) {
        enemy.pos.x += (enemy.pos.x - center.x) / d * effect.value;
        enemy.pos.y += (enemy.pos.y - center.y) / d * effect.value;
      }
    } else if (effect.id === 'slow') {
      RG.enemy.applySlow(enemy, effect.value, 2.5);
    } else if (effect.id === 'freeze') {
      RG.enemy.applyFreeze(enemy, effect.value, 0.15);
    } else if (effect.id === 'burn') {
      RG.enemy.applyBurn(enemy, enemy.maxHp * effect.value, 3);
    }
  }
  function castAssembly(p, s, game, dir) {
    const def = s.def;
    const aff = def.affixes || {};
    s.castContext = s.castContext || { hits: 0, kills: 0 };
    s.castContext.hits = 0;
    s.castContext.kills = 0;
    /* 开始事件固定瞬发，不读取触发方式模板。 */
    (def.startEffects || []).forEach(function (effectId) {
      if (effectId === 'quick_boost') {
        p.buff = p.buff || { timer: 0, atkMult: 1 };
        p.buff.timer = Math.max(p.buff.timer || 0, 3);
        p.buff.atkMult = Math.max(p.buff.atkMult || 1, 1.25);
      } else if (effectId === 'shield') {
        p.guard = p.guard || { timer: 0, pct: 0 };
        p.guard.timer = Math.max(p.guard.timer || 0, 6);
        p.guard.pct = Math.max(p.guard.pct || 0, 0.2);
      }
    });
    const count = aff.count ? getAffix('count', aff.count.id).value : 1;
    const trajectory = aff.trajectory ? aff.trajectory.id : 'line';
    const mult = def.mult || 1;
    const element = RG.elementOfSkill ? RG.elementOfSkill(def) : 'physical';
    p._skillPower = 1 + ((s.lv || 1) - 1) * 0.10;
    p._skillElement = element;
    if (trajectory === 'empty') {
      const target = RG.player.nearestEnemy(p, game, 700);
      const cx = aff.center && aff.center.id === 'target' && target ? target.pos.x : p.pos.x;
      const cy = aff.center && aff.center.id === 'target' && target ? target.pos.y : p.pos.y;
      const radius = 110 * (aff.shape && aff.shape.id === 'expand' ? aff.shape.value : 1);
      const spreadAff = aff.spread;
      for (let i = 0; i < count; i++) {
        let angle = 0;
        let spreadRadius = 0;
        if (count > 1 && spreadAff) {
          if (spreadAff.id === 'ring') {
            angle = Math.PI * 2 * i / count;
            spreadRadius = 90;
          } else if (spreadAff.id === 'sector') {
            angle = -(60 * Math.PI / 180) / 2 + (60 * Math.PI / 180) * i / Math.max(1, count - 1);
            spreadRadius = 90;
          } else if (spreadAff.id === 'random') {
            angle = U.randFloat(0, Math.PI * 2);
            spreadRadius = U.randFloat(20, 90);
          }
        }
        const x = cx + Math.cos(angle) * spreadRadius;
        const y = cy + Math.sin(angle) * spreadRadius;
        RG.fx.ring(x, y, radius, RG.PAL.epic);
        game.enemies.forEach(function (enemy) {
          if (!enemy.dead && U.dist(x, y, enemy.pos.x, enemy.pos.y) <= radius + enemy.r) {
            RG.combat.dealDamage(p, enemy, mult, game, { skill: true, area: true, areaRadius: radius,
              skillPower: p._skillPower, element: element });
            applyEffect(game, enemy, aff.effect ? getAffix('effect', aff.effect.id) : null);
          }
        });
      }
      return true;
    }
    const spreadAff = aff.spread;
    let sector = 60 * Math.PI / 180;
    for (let i = 0; i < count; i++) {
      let a = dir;
      if (count > 1 && spreadAff) {
        if (spreadAff.id === 'sector') {
          a = dir - sector / 2 + sector * i / (count - 1);
        } else if (spreadAff.id === 'ring') {
          a = dir + Math.PI * 2 * i / count;
        } else if (spreadAff.id === 'random') {
          a = dir + U.randFloat(-sector / 2, sector / 2);
        }
      }
      let pr = null;
      if (trajectory === 'homing') {
        pr = RG.proj.spawnHomingArrow(p, game, a, mult, { skillPower: p._skillPower, element: element, range: 500 });
      } else {
        const effectId = aff.effect && aff.effect.id;
        pr = RG.proj.spawnSkillArrow(p, game, a, mult, {
          pierce: effectId === 'pierce',
          splash: effectId === 'explode' ? radiusForShape(aff) : 0,
          skillPower: p._skillPower, element: element
        });
      }
      if (pr && aff.effect && aff.effect.id === 'explode') pr.splash = radiusForShape(aff);
      if (pr) {
        pr.assemblyEffect = aff.effect ? getAffix('effect', aff.effect.id) : null;
        pr.assemblyTrigger = aff.trigger ? getAffix('trigger', aff.trigger.id) : null;
        pr.assemblyEffectHits = 0;
        pr.assemblyContext = s.castContext;
        pr.assemblyDef = def;
        if (pr.assemblyTrigger && pr.assemblyTrigger.id === 'hit5') pr.maxHits = Math.min(pr.maxHits || 99, 5);
        if (trajectory === 'homing') pr.seekDelay = 0.2;
        if (trajectory === 'curve' && RG.proj.setPath) RG.proj.setPath(pr, { path: 'sine', amp: 28, wavelength: 180, range: 500 });
      }
    }
    return true;
  }
  function radiusForShape(aff) {
    return 85 * (aff.shape && aff.shape.id === 'expand' ? aff.shape.value : 1);
  }
  function triggerEndEffect(p, def, game, x, y, context) {
    if (!def || !def.endEffects || !def.endEffects.length) return;
    def.endEffects.forEach(function (effectId) {
      if (effectId !== 'end_burst') return;
      const radius = 85;
      RG.fx.ring(x, y, radius, RG.PAL.rage);
      game.enemies.forEach(function (enemy) {
        if (enemy.dead) return;
        if (U.dist(x, y, enemy.pos.x, enemy.pos.y) <= radius + enemy.r) {
          RG.combat.dealDamage(p, enemy, def.mult || 1, game, {
            skill: true, area: true, areaRadius: radius,
            skillPower: p._skillPower || 1, element: 'physical'
          });
          if (enemy.dead && context && (def.ongoingEffects || []).indexOf('kill_gain') >= 0) {
            context.kills = (context.kills || 0) + 1;
            p.resource.cur = Math.min(p.resource.max, p.resource.cur + Math.max(1, Math.ceil(p.resource.max * 0.02)));
          }
        }
      });
    });
  }
  function passiveReady(def, p) {
    if (!def || !def.passive) return false;
    p.passiveCd = p.passiveCd || {};
    return (p.passiveCd[def.id] || 0) <= 0;
  }
  function applyPassiveEffect(p, def, game) {
    if (!p || !def || !def.affixes) return;
    const effect = def.affixes.effect;
    if (!effect) return;
    if (effect.id === 'shield') {
      p.guardTimer = Math.max(p.guardTimer || 0, 4);
      p.guardPct = Math.max(p.guardPct || 0, effect.value);
    } else if (effect.id === 'heal') {
      if (RG.player && RG.player.heal) RG.player.heal(p, p.stats.maxHp * effect.value);
    } else if (effect.id === 'move') {
      p.assembledMoveTimer = Math.max(p.assembledMoveTimer || 0, 4);
      p.assembledMoveMult = Math.max(p.assembledMoveMult || 1, 1 + effect.value);
    } else if (effect.id === 'damage') {
      p.assembledDamageTimer = Math.max(p.assembledDamageTimer || 0, 4);
      p.assembledDamageMult = Math.max(p.assembledDamageMult || 1, 1 + effect.value);
    } else if (effect.id === 'area_damage' && game) {
      const radius = def.affixes.shape && def.affixes.shape.id === 'expand' ? 140 : 110;
      let cx = p.pos.x;
      let cy = p.pos.y;
      if (def.affixes.center && def.affixes.center.id === 'target') {
        const target = RG.player && RG.player.nearestEnemy ? RG.player.nearestEnemy(p, game, 700) : null;
        if (target) { cx = target.pos.x; cy = target.pos.y; }
      }
      if (RG.fx) RG.fx.ring(cx, cy, radius, RG.PAL.epic);
      (game.enemies || []).forEach(function (enemy) {
        if (!enemy.dead && U.dist(cx, cy, enemy.pos.x, enemy.pos.y) <= radius + enemy.r) {
          RG.combat.dealDamage(p, enemy, effect.value, game, { skill: true, area: true, areaRadius: radius });
        }
      });
    } else if (effect.id === 'slow' && game) {
      let cx = p.pos.x;
      let cy = p.pos.y;
      if (def.affixes.center && def.affixes.center.id === 'target') {
        const target = RG.player && RG.player.nearestEnemy ? RG.player.nearestEnemy(p, game, 700) : null;
        if (target) { cx = target.pos.x; cy = target.pos.y; }
      }
      const radius = def.affixes.shape && def.affixes.shape.id === 'expand' ? 140 : 110;
      (game.enemies || []).forEach(function (enemy) {
        if (!enemy.dead && U.dist(cx, cy, enemy.pos.x, enemy.pos.y) <= radius + enemy.r) {
          RG.enemy.applySlow(enemy, effect.value, 2);
        }
      });
    }
  }
  function triggerPassive(p, game, reason) {
    if (!p || !p.passives) return;
    p.passiveCd = p.passiveCd || {};
    p.passiveJobs = p.passiveJobs || [];
    p.passives.forEach(function (def) {
      if (!def.passive || !def.affixes || !def.affixes.condition) return;
      if (!passiveReady(def, p)) return;
      const condition = def.affixes.condition.id;
      let match = condition === reason;
      if (condition === 'low_hp') match = reason === 'low_hp';
      if (condition === 'combat_start') match = reason === 'combat_start';
      if (condition === 'timer') match = reason === 'timer';
      if (!match) return;
      if (condition === 'low_hp' && p.stats.hp / p.stats.maxHp > (def.affixes.condition.value || 0.4)) return;
      p.passiveCd[def.id] = def.cd || 8;
      const timing = def.affixes.trigger ? getAffix('trigger', def.affixes.trigger.id) : null;
      if (timing && timing.id === 'delayed') {
        p.passiveJobs.push({ def: def, timer: timing.delay || 2.5, mode: 'delayed', game: game });
      } else if (timing && timing.id === 'cycle') {
        p.passiveJobs.push({ def: def, timer: 0, interval: timing.interval || 0.5,
          left: timing.limit || 3, mode: 'cycle', game: game });
      } else {
        applyPassiveEffect(p, def, game);
      }
      RG.fx && RG.fx.text(p.pos.x, p.pos.y - 36, def.name, RG.PAL.epic, 14, true);
    });
  }
  function updatePassive(p, dt, game) {
    p.passiveCd = p.passiveCd || {};
    p.passives.forEach(function (def) {
      if (!def.passive) return;
      if (p.passiveCd[def.id] > 0) p.passiveCd[def.id] = Math.max(0, p.passiveCd[def.id] - dt);
    });
    p.passiveJobs = p.passiveJobs || [];
    const remainingJobs = [];
    p.passiveJobs.forEach(function (job) {
      job.timer = (job.timer || 0) - dt;
      if (job.mode === 'delayed') {
        if (job.timer <= 0) applyPassiveEffect(p, job.def, game);
        else remainingJobs.push(job);
      } else if (job.mode === 'cycle') {
        while (job.timer <= 0 && job.left > 0) {
          applyPassiveEffect(p, job.def, game);
          job.left -= 1;
          job.timer += job.interval || 0.5;
        }
        if (job.left > 0) remainingJobs.push(job);
      }
    });
    p.passiveJobs = remainingJobs;
    p.passiveTimer = p.passiveTimer || {};
    p.passives.forEach(function (def) {
      if (!def.passive || !def.affixes || def.affixes.condition.id !== 'timer') return;
      p.passiveTimer[def.id] = (p.passiveTimer[def.id] || 0) + dt;
      const interval = def.affixes.condition.value || 5;
      if (p.passiveTimer[def.id] >= interval) {
        p.passiveTimer[def.id] = 0;
        triggerPassive(p, game, 'timer');
      }
    });
    p.passives.forEach(function (def) {
      if (!def.passive || !def.affixes || def.affixes.condition.id !== 'low_hp') return;
      const threshold = def.affixes.condition.value || 0.4;
      if (p.stats.hp / p.stats.maxHp <= threshold) triggerPassive(p, game, 'low_hp');
    });
  }
  return {
    POOLS: POOLS, OPTIONS: OPTIONS, getAffix: getAffix, makeCandidates: makeCandidates,
    mutuallyExclusive: mutuallyExclusive, buildInstance: buildInstance, budget: budget,
    runtimeAffixes: runtimeAffixes, describe: describe, generatePandora: generatePandora,
    serialize: serialize, deserialize: deserialize, castAssembly: castAssembly, applyEffect: applyEffect,
    rarityCount: rarityCount, deriveAttributes: deriveAttributes, triggerEndEffect: triggerEndEffect,
    PASSIVE_POOLS: PASSIVE_POOLS, makePassiveCandidates: makePassiveCandidates,
    buildPassiveInstance: buildPassiveInstance, buildPassivePandora: buildPassivePandora,
    triggerPassive: triggerPassive,
    updatePassive: updatePassive
  };
})();
