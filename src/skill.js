/* =========================================================
 * skill.js — 技能槽、释放与效果（第 10 节）
 * ========================================================= */
window.RG = window.RG || {};

RG.skill = (function () {
  const U = RG.U;

  /* 技能消耗：数字写法 = 消耗本职业资源；也兼容 {rage/combo/mana: n} 的对象写法 */
  function costKey(def) {
    if (!def.cost) return null;
    if (typeof def.cost === 'number') return 'self';
    if (def.cost.rage) return 'rage';
    if (def.cost.combo) return 'combo';
    if (def.cost.mana) return 'mana';
    return null;
  }

  function costValue(p, def) {
    if (!def.cost) return 0;
    let cost = typeof def.cost === 'number'
      ? def.cost : (def.cost.rage || def.cost.combo || def.cost.mana || 0);
    if (def.type === 'active' && p.resource.type === 'combo' &&
        (p.passives || []).some(function (passive) { return passive.id === 'wind_step'; })) {
      cost = Math.max(0, cost - 1);
    }
    return cost;
  }

  function findTarget(p, game, range) {
    return RG.player.nearestEnemy(p, game, range || Math.max(RG.CFG.targetAcquireRange, p.stats.range, 600));
  }

  const MAX_LV = RG.CFG.skillMaxLv || 15;
  const GROWTH_EVERY = RG.CFG.skillGrowthEvery || 5;

  function clampLv(lv) {
    return Math.max(1, Math.min(MAX_LV, Math.floor(lv || 1)));
  }

  function passiveLevel(p, def) {
    if (!def || !def.id) return 1;
    return clampLv(p && p.passiveLv ? p.passiveLv[def.id] : 1);
  }

  /* 技能等级：每级 +10% 技能效果强度，上限 Lv.15；等级属于单个技能，替换后新技能从 Lv.1 开始 */
  function power(s) {
    return 1 + (clampLv(s && s.lv) - 1) * 0.10;
  }
  function cooldown(p, def) {
    const cdr = (p && p.stats && p.stats.cdr) || 0;
    return Math.max(0.5, (def.cd || 0) * (1 - cdr));
  }

  /* ---------- 技能额外成长（数量 / 范围 / 时长 / 命中次数） ---------- */
  const DIMS = ['count', 'range', 'duration', 'hits'];
  function dimsOf(s) {
    return (s && s.def && RG.SKILL_GROWTH[s.def.id]) || [];
  }
  function growthOf(s) {
    if (!s.growth) s.growth = { count: 0, range: 0, duration: 0, hits: 0 };
    DIMS.forEach(function (k) { s.growth[k] = s.growth[k] || 0; });
    return s.growth;
  }
  function growthValue(s, key) { return growthOf(s)[key] || 0; }
  function growthRange(s) { return 1 + 0.10 * growthValue(s, 'range'); }
  function growthCount(s) { return growthValue(s, 'count'); }
  function growthHits(s) { return growthValue(s, 'hits'); }
  function growthDur(s) { return 1 + 0.15 * growthValue(s, 'duration'); }

  /* 生成一次升级的强化结果（不改技能状态，卡面与真正升级共用）
     只在跨过 Lv.5 / Lv.10 / Lv.15 时各给 1 项，不再每级给 1 项。 */
  function planGrowth(s, n, fromLv) {
    const step = Math.max(1, Math.floor(n || 1));
    const start = clampLv(fromLv || (s && s.lv) || 1);
    const end = Math.min(MAX_LV, start + step);
    const dims = dimsOf(s).slice();
    const pool = {};
    DIMS.forEach(function (k) { pool[k] = growthValue(s, k); });
    const out = [];
    for (let lv = start + 1; lv <= end; lv++) {
      if (lv % GROWTH_EVERY !== 0) continue;
      const avail = dims.filter(function (k) { return pool[k] < (RG.GROWTH_MAX || 5); });
      if (!avail.length) break;
      const key = U.pick(avail);
      const from = pool[key];
      pool[key] += 1;
      out.push({ key: key, label: RG.GROWTH_LABEL[key], from: from, to: pool[key], lv: lv });
    }
    return out;
  }

  function growthText(s) {
    const g = growthOf(s);
    const parts = [];
    DIMS.forEach(function (k) {
      if (g[k] > 0) parts.push((RG.GROWTH_LABEL[k] || k) + ' +' + g[k]);
    });
    return parts.join(' · ');
  }

  /* 只提升指定槽位的技能，不碰其他已装备技能；等级与额外成长都归这个槽位所有 */
  function levelUpSkill(p, slotIndex, n, plan) {
    const s = p.skills[slotIndex];
    if (!s) return 0;
    const step = Math.max(1, Math.floor(n || 1));
    s.lv = clampLv(s.lv || 1);
    const g = growthOf(s);
    const gains = [];
    let planIdx = 0;
    let gained = 0;
    while (s.lv < MAX_LV && gained < step) {
      s.lv += 1;
      gained += 1;
      if (s.lv % GROWTH_EVERY !== 0) continue;
      const pre = plan && plan[planIdx];
      planIdx += 1;
      const dims = dimsOf(s);
      let key = pre && pre.key;
      if (!key || dims.indexOf(key) < 0 || g[key] >= (RG.GROWTH_MAX || 5)) {
        const avail = dims.filter(function (k) { return g[k] < (RG.GROWTH_MAX || 5); });
        if (avail.length) key = U.pick(avail);
      }
      if (key && dims.indexOf(key) >= 0 && g[key] < (RG.GROWTH_MAX || 5)) {
        const from = g[key];
        g[key] += 1;
        gains.push({ key: key, label: RG.GROWTH_LABEL[key], from: from, to: g[key] });
      }
    }
    s.cdMax = cooldown(p, s.def);
    s.lastGrowth = gains;
    if (RG.player && RG.player.recalc) RG.player.recalc(p);
    return s.lv;
  }
  function levelUpPassive(p, defOrId, n) {
    const def = typeof defOrId === 'string'
      ? (p.passives || []).filter(function (it) { return it.id === defOrId; })[0]
      : defOrId;
    if (!def) return 0;
    p.passiveLv = p.passiveLv || {};
    const next = clampLv(passiveLevel(p, def) + Math.max(1, Math.floor(n || 1)));
    p.passiveLv[def.id] = next;
    if (RG.player && RG.player.recalc) RG.player.recalc(p);
    return next;
  }

  function dashScale(lv) {
    return 1 + Math.min(0.4, 0.05 * Math.max(0, (lv || 1) - 1));
  }
  function iframeBonus(lv) {
    return Math.min(0.6, 0.03 * Math.max(0, (lv || 1) - 1));
  }

  /* 圆形范围伤害：敌人 + 补给箱统一走这里，保证新技能也能打箱 */
  function areaDamage(p, game, x, y, radius, mult, opts) {
    const areaOpts = Object.assign({}, opts || { skill: true }, { area: true, areaRadius: radius });
    game.enemies.forEach(function (e) {
      if (e.dead) return;
      if (U.dist(x, y, e.pos.x, e.pos.y) <= radius + e.r) {
        RG.combat.dealDamage(p, e, mult, game, areaOpts);
      }
    });
    if (game.crates && RG.crate) {
      RG.crate.hitInRadius(game, x, y, radius, function (c) {
        RG.combat.dealDamage(p, c, mult, game, areaOpts);
      });
    }
    /* 围墙单片：范围技能可拆墙，但每片独立结算 */
    if (game.walls && RG.wall) {
      RG.wall.hitInRadius(game, x, y, radius, function (pc) {
        RG.combat.dealDamage(p, pc, mult, game, areaOpts);
      });
    }
  }

  function triggerAffinityChain(game, hitEnemy, cfg, sourceOpts) {
    const p = game.player;
    if (!p || !cfg || !hitEnemy || !game.enemies) return;
    const color = RG.ELEMENTS.lightning.color;
    const visited = {};
    visited[hitEnemy.id] = true;
    let from = { x: hitEnemy.pos.x, y: hitEnemy.pos.y };
    let jumpMult = cfg.chainMult;
    const chains = Math.max(0, cfg.chainCount || 0);
    for (let i = 0; i < chains; i++) {
      let best = null, bestD = cfg.chainRange;
      game.enemies.forEach(function (e) {
        if (e.dead || visited[e.id]) return;
        const d = U.dist(from.x, from.y, e.pos.x, e.pos.y);
        if (d <= bestD) { bestD = d; best = e; }
      });
      if (!best) break;
      visited[best.id] = true;
      RG.fx.bolt(from.x, from.y, best.pos.x, best.pos.y, color, 0.32);
      RG.combat.dealDamage(p, best, jumpMult, game, {
        skill: !!sourceOpts.skill,
        skillPower: sourceOpts.skillPower || 1,
        element: 'lightning',
        color: color,
        noAffinity: true
      });
      from = { x: best.pos.x, y: best.pos.y };
      jumpMult *= cfg.chainFalloff;
    }
    if (chains > 0) game.shake = Math.max(game.shake, 3);
  }

  function updateElementZones(p, dt, game) {
    const zones = game.elementZones || [];
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (z.dead) continue;
      z.timer -= dt;
      z.tick -= dt;
      while (z.tick <= 0 && z.timer > 0) {
        z.tick += z.interval;
        game.enemies.forEach(function (e) {
          if (e.dead || U.dist(z.x, z.y, e.pos.x, e.pos.y) > z.radius + e.r) return;
          RG.combat.dealDamage(p, e, z.dps * z.interval / Math.max(1, p.stats.atk), game, {
            element: 'fire', color: RG.ELEMENTS.fire.color,
            silent: true, fromBurn: true, noAffinity: true, noLifesteal: true
          });
        });
      }
      if (z.timer <= 0) z.dead = true;
    }
    game.elementZones = zones.filter(function (z) { return !z.dead; });
  }

  /* 冲撞走廊：沿线段 width 半宽内结算，敌人击退 + 补给箱吃伤害 */
  function lineDamage(p, game, x1, y1, x2, y2, width, mult, dir, knock, opts) {
    opts = Object.assign({}, opts || { skill: true }, { area: true, areaRadius: width });
    game.enemies.forEach(function (e) {
      if (e.dead) return;
      if (U.pointSegDist(e.pos.x, e.pos.y, x1, y1, x2, y2) <= width + e.r) {
        RG.combat.dealDamage(p, e, mult, game, opts);
        if (knock) {
          e.pos.x += Math.cos(dir) * knock;
          e.pos.y += Math.sin(dir) * knock;
        }
      }
    });
    if (game.crates && RG.crate) {
      game.crates.forEach(function (c) {
        if (c.dead) return;
        if (U.pointSegDist(c.pos.x, c.pos.y, x1, y1, x2, y2) <= width + c.r) {
          RG.combat.dealDamage(p, c, mult, game, opts);
        }
      });
    }
    /* 冲撞走廊同样会撞击围墙，逐片扣血 */
    if (game.walls && RG.wall) {
      RG.wall.hitInLine(game, x1, y1, x2, y2, width, function (pc) {
        RG.combat.dealDamage(p, pc, mult, game, opts);
      });
    }
  }

  /* 冲撞落地：瞬移到终点，整条走廊结算一次，留残影与震屏 */
  function executeCharge(p, game, w) {
    const def = w.def;
    const dir = w.dir;
    const dash = w.dash || def.dash || 260;
    const sx = p.pos.x, sy = p.pos.y;
    let ex = sx + Math.cos(dir) * dash;
    let ey = sy + Math.sin(dir) * dash;
    if (RG.wall) {
      const end = RG.wall.dashEnd(sx, sy, ex, ey, RG.CFG.playerRadius, game);
      ex = end.x; ey = end.y;
    }
    for (let i = 1; i <= 6; i++) {
      p.trail.push({ x: sx + (ex - sx) * (i / 6), y: sy + (ey - sy) * (i / 6), life: 0.3 });
    }
    if (p.trail.length > 16) p.trail.splice(0, p.trail.length - 16);
    lineDamage(p, game, sx, sy, ex, ey, def.width || 90, w.mult || def.mult, dir, def.knock || 45,
      { skill: true, skillPower: w.power || 1, element: w.element || RG.elementOfSkill(def), color: RG.PAL.rage });
    p.pos.x = ex;
    p.pos.y = ey;
    RG.audio.play('bash');
    RG.audio.play('dash');
    RG.fx.slash(sx + Math.cos(dir) * dash * 0.5, sy + Math.sin(dir) * dash * 0.5,
      dir, Math.PI / 5, dash * 0.5, RG.PAL.rage, true);
    RG.fx.burst(ex, ey, RG.PAL.rage, 12, 34);
    game.shake = Math.max(game.shake, 10);
    game.hitstop = Math.max(game.hitstop || 0, 0.05);
  }

  function aimDir(p, game) {
    const rangeMax = Math.max(RG.CFG.targetAcquireRange, p.stats.range, 600);
    let target = RG.player.nearestEnemy(p, game, rangeMax);
    /* 没有敌人时把补给箱当准星，技能也能主动打箱；
     * 围墙不作为技能准星，避免角色把墙片当成敌人朝它施法。 */
    if (!target && game.crates && RG.crate) target = RG.crate.nearest(p, game, rangeMax);
    if (target) return U.angleTo(p.pos.x, p.pos.y, target.pos.x, target.pos.y);
    const axis = RG.Input && RG.Input.axis ? RG.Input.axis() : null;
    if (axis && axis.active) return Math.atan2(axis.y, axis.x);
    return -Math.PI / 2;
  }

  /* 逃生型位移（翻滚 / 闪现）的方向判定：
     有移动输入时完全按玩家输入走——拉扯时按后退就是后退，按侧移就是侧移；
     没有输入时背向最近敌人兜底，避免「点技能就冲到敌人脸上」。
     与 aimDir 刻意分开：战士的冲撞是攻击性位移，仍用 aimDir 冲向敌人。 */
  function escapeDir(p, game) {
    const axis = RG.Input && RG.Input.axis ? RG.Input.axis() : null;
    if (axis && axis.active) return Math.atan2(axis.y, axis.x);
    const target = RG.player.nearestEnemy(p, game, Math.max(RG.CFG.targetAcquireRange, p.stats.range, 600));
    if (target) return U.angleTo(p.pos.x, p.pos.y, target.pos.x, target.pos.y) + Math.PI;
    return (typeof p.facing === 'number' ? p.facing : -Math.PI / 2) + Math.PI;
  }

  /* 获得技能：被动直接生效；主动占槽，满 3 需替换 */
  function addSkill(p, def, game) {
    if (def.type === 'passive') {
      p.passives.push(def);
      p.passiveLv = p.passiveLv || {};
      if (!p.passiveLv[def.id]) p.passiveLv[def.id] = 1;
      RG.player.recalc(p);
      return { status: 'passive' };
    }
    if (p.skills.length < 3) {
      p.skills.push({ def: def, timer: 0, lv: 1, growth: { count: 0, range: 0, duration: 0, hits: 0 }, cdMax: cooldown(p, def) });
      return { status: 'added' };
    }
    return { status: 'full' };
  }

  function replaceSkill(p, slotIndex, def) {
    const old = p.skills[slotIndex];
    if (p.lockedCard && old && p.lockedCard.targetSkillId === old.def.id) p.lockedCard = null;
    p.skills[slotIndex] = { def: def, timer: 0, lv: 1, growth: { count: 0, range: 0, duration: 0, hits: 0 }, cdMax: cooldown(p, def) };
  }

  function update(p, dt, game) {
    if (RG.Assembly && RG.Assembly.updatePassive) RG.Assembly.updatePassive(p, dt, game);
    p.skills.forEach(function (s) {
      if (s.timer > 0) s.timer = Math.max(0, s.timer - dt);
    });
    if (game && game.skillZones) updateZones(p, dt, game);
    if (game && game.elementZones) updateElementZones(p, dt, game);

    /* 冲撞前摇：到点才真正突进 */
    if (p.windup) {
      p.windup.timer -= dt;
      if (p.windup.timer <= 0) {
        const w = p.windup;
        p.windup = null;
        if (game && !p.dead) executeCharge(p, game, w);
      }
    }

    /* 环绕彗星：绕着玩家转，短射程自动索敌 */
    if (p.comet) {
      const c = p.comet;
      c.timer -= dt;
      c.angle += 3.0 * dt;
      c.x = p.pos.x + Math.cos(c.angle) * 68;
      c.y = p.pos.y + Math.sin(c.angle) * 68;
      if (c.timer <= 0) {
        p.comet = null;
        return;
      }
      c.cd -= dt;
      if (c.cd <= 0 && game && !p.dead) {
        const t = RG.player.nearestEnemy(p, game, c.radius || c.def.radius || 260);
        if (t) {
          c.cd = c.tick || c.def.tick || 0.8;
          RG.fx.bolt(c.x, c.y, t.pos.x, t.pos.y, RG.PAL.rage, 0.16);
          RG.fx.burst(t.pos.x, t.pos.y, RG.PAL.rage, 5, 18);
          RG.combat.dealDamage(p, t, c.def.mult, game, {
            skill: true, skillPower: c.power || 1, element: c.element || RG.elementOfSkill(c.def), color: RG.PAL.rage
          });
          RG.audio.play('hit');
        }
      }
    }
  }

  /* 技能留下的一次性区域：捕兽夹 / 奥术奇点 */
  function updateZones(p, dt, game) {
    const zones = game.skillZones || [];
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      if (z.dead) continue;
      z.dur -= dt;
      if (z.kind === 'trap') {
        z.arm -= dt;
        if (z.arm <= 0 && !z.triggered) {
          let target = null;
          for (let j = 0; j < game.enemies.length; j++) {
            const e = game.enemies[j];
            if (!e.dead && U.dist(z.x, z.y, e.pos.x, e.pos.y) <= z.radius + e.r) { target = e; break; }
          }
          if (target) {
            z.triggered = true;
            z.dead = true;
            RG.audio.play('bash');
            RG.fx.ring(z.x, z.y, z.radius, RG.PAL.combo);
            RG.fx.text(z.x, z.y - 14, '陷阱触发', RG.PAL.combo, 14, true);
            areaDamage(p, game, z.x, z.y, z.radius, z.mult, { skill: true, skillPower: z.power, element: z.element || 'physical' });
            game.enemies.forEach(function (e) {
              if (!e.dead && U.dist(z.x, z.y, e.pos.x, e.pos.y) <= z.radius + e.r) {
                RG.enemy.applySlow(e, z.slow || 0.4, 2.5);
              }
            });
          }
        }
      } else if (z.kind === 'singularity') {
        z.age += dt;
        if (z.age < (z.pullDur || 1) && z.pull) {
          const pullR = z.pullRadius || z.radius;
          game.enemies.forEach(function (e) {
            if (e.dead) return;
            const d = U.dist(z.x, z.y, e.pos.x, e.pos.y);
            if (d > 8 && d <= pullR + e.r) {
              const pull = Math.min(d - 4, (z.pullSpeed || 170) * dt);
              e.pos.x += (z.x - e.pos.x) / d * pull;
              e.pos.y += (z.y - e.pos.y) / d * pull;
              if (RG.wall) RG.wall.resolveCircle(e, e.r, game);
            }
          });
          RG.fx.ring(z.x, z.y, Math.min(z.radius, 14 + z.age * 70), RG.PAL.epic);
        }
        if (z.age >= (z.pullDur || 1) && !z.detonated) {
          z.detonated = true;
          RG.fx.ring(z.x, z.y, z.radius, RG.PAL.epic);
          RG.fx.burst(z.x, z.y, RG.PAL.epic, 20, z.radius * 0.5);
          areaDamage(p, game, z.x, z.y, z.radius, z.mult, { skill: true, skillPower: z.power, element: z.element || 'physical', color: RG.PAL.epic });
          game.shake = Math.max(game.shake, 8);
        }
      } else if (z.kind === 'meteor') {
        /* 落点预警结束后才结算：给敌人和玩家留出走位窗口 */
        z.age += dt;
        if (!z.detonated && z.age >= (z.delay || 0.75)) {
          z.detonated = true;
          RG.audio.play('explode');
          RG.fx.ring(z.x, z.y, z.radius, RG.PAL.rage);
          RG.fx.ring(z.x, z.y, z.radius * 0.55, RG.PAL.gold);
          RG.fx.burst(z.x, z.y, RG.PAL.rage, 16, z.radius * 0.45);
          areaDamage(p, game, z.x, z.y, z.radius, z.mult, { skill: true, skillPower: z.power, element: z.element || 'physical', color: RG.PAL.rage });
          game.shake = Math.max(game.shake, 12);
        }
        /* 命中后保留 0.4 秒余波；伤害已结算，不会重复命中 */
        if (z.detonated && z.age >= (z.delay || 0.75) + (z.impactDur || 0.4)) z.dead = true;
      } else if (z.kind === 'rain') {
        /* 预警结束后按间隔落下多波箭雨；升级的额外波次在这里兑现 */
        z.age += dt;
        while (!z.dead && z.index < z.points.length &&
          z.age >= (z.delay || 0.6) + z.index * (z.interval || 0.2)) {
          const pt = z.points[z.index];
          RG.fx.burst(z.x + pt.ox, z.y + pt.oy, RG.PAL.combo, 4, 16);
          RG.audio.play('hit');
          areaDamage(p, game, z.x + pt.ox, z.y + pt.oy, z.radius * (pt.rScale || 1),
            z.mult * (pt.mScale || 1), { skill: true, skillPower: z.power, element: z.element || 'physical', color: RG.PAL.combo });
          z.index++;
          if (z.index >= z.points.length) z.dead = true;
        }
      }
      if (z.dur <= 0) z.dead = true;
    }
    game.skillZones = zones.filter(function (z) { return !z.dead; });
  }

  function canCast(p, slotIndex) {
    const s = p.skills[slotIndex];
    if (!s) return { ok: false, reason: '无技能' };
    if (s.timer > 0) return { ok: false, reason: '冷却中' };
    const cost = costValue(p, s.def);
    if (cost > 0 && p.resource.cur < cost) {
      return { ok: false, reason: p.resource.name + '不足' };
    }
    if (s.def.hpCost && p.stats.hp <= 1) {
      return { ok: false, reason: '生命不足' };
    }
    return { ok: true };
  }

  function cast(p, slotIndex, game) {
    const check = canCast(p, slotIndex);
    if (!check.ok) {
      RG.fx.text(p.pos.x, p.pos.y - 40, check.reason, RG.PAL.sub, 14, true);
      RG.audio.play('deny');
      return false;
    }
    const s = p.skills[slotIndex];
    const def = s.def;
    const lv = s.lv || 1;
    const pwr = power(s);
    const cost = costValue(p, def);
    const dir = aimDir(p, game);
    p.facing = dir;
    growthOf(s);

    /* 需要锁定目标的技能：没有目标就不消耗资源 / 冷却 */
    if (def.id === 'hunter_mark' || def.id === 'chain_lightning') {
      const t = findTarget(p, game, def.range || 500);
      if (!t) {
        RG.fx.text(p.pos.x, p.pos.y - 40, '无目标', RG.PAL.sub, 14, true);
        RG.audio.play('deny');
        return false;
      }
    }

    if (cost > 0) p.resource.cur = Math.max(0, p.resource.cur - cost);
    s.cdMax = cooldown(p, def);
    s.timer = s.cdMax;
    /* 本次施放的单体技能倍率：同步伤害直接读取，弹体/前摇/彗星各自带走自己的倍率 */
    p._skillPower = pwr;
    p._skillElement = RG.elementOfSkill(def);

    if (def.assembled && RG.Assembly && RG.Assembly.castAssembly) {
      RG.Assembly.castAssembly(p, s, game, dir);
      return true;
    }

    switch (def.id) {
      case 'whirlwind': {
        RG.audio.play('swing');
        const radius = 120 * growthRange(s);
        RG.fx.ring(p.pos.x, p.pos.y, radius, p.cls.color);
        game.enemies.forEach(function (e) {
          if (e.dead) return;
          if (U.dist(p.pos.x, p.pos.y, e.pos.x, e.pos.y) <= radius + e.r) {
            RG.combat.dealDamage(p, e, def.mult, game, { skill: true, area: true, areaRadius: radius });
          }
        });
        if (game.crates && RG.crate) {
          RG.crate.hitInRadius(game, p.pos.x, p.pos.y, radius, function (c) {
            RG.combat.dealDamage(p, c, def.mult, game, { skill: true });
          });
        }
        game.shake = Math.max(game.shake, 5);
        break;
      }
      case 'shield_bash': {
        RG.audio.play('bash');
        const radius = Math.max(120, p.stats.range) * growthRange(s);
        RG.fx.slash(p.pos.x, p.pos.y, dir, Math.PI / 3, radius, p.cls.color, true);
        game.enemies.forEach(function (e) {
          if (e.dead) return;
          if (U.inCone(e.pos.x, e.pos.y, p.pos.x, p.pos.y, dir, Math.PI / 3, radius + e.r)) {
            RG.combat.dealDamage(p, e, def.mult, game, { skill: true, area: true, areaRadius: radius });
            e.pos.x += Math.cos(dir) * 60;
            e.pos.y += Math.sin(dir) * 60;
          }
        });
        if (game.crates && RG.crate) {
          RG.crate.hitInCone(game, p.pos.x, p.pos.y, dir, Math.PI / 3, radius, function (c) {
            RG.combat.dealDamage(p, c, def.mult, game, { skill: true });
          });
        }
        game.shake = Math.max(game.shake, 6);
        break;
      }
      case 'multi_shot': {
        RG.audio.play('bowMulti');
        const arrows = (def.count || 5) + growthCount(s);
        for (let i = 0; i < arrows; i++) {
          const spread = (Math.PI / 180) * 12;
          const d = dir + (i - (arrows - 1) / 2) * spread;
          RG.proj.spawnSkillArrow(p, game, d, def.mult, {});
        }
        break;
      }
      case 'pierce_arrow': {
        RG.audio.play('bow');
        const arrows = 1 + growthCount(s);
        for (let i = 0; i < arrows; i++) {
          RG.proj.spawnSkillArrow(p, game, dir + (i - (arrows - 1) / 2) * 0.04, def.mult, { pierce: true });
        }
        break;
      }
      case 'roll': {
        RG.audio.play('dash');
        const d = escapeDir(p, game);
        const dist = def.dash * dashScale(lv) * growthRange(s);
        let tx = p.pos.x + Math.cos(d) * dist;
        let ty = p.pos.y + Math.sin(d) * dist;
        if (RG.wall) {
          const end = RG.wall.dashEnd(p.pos.x, p.pos.y, tx, ty, RG.CFG.playerRadius, game);
          tx = end.x; ty = end.y;
        }
        p.pos.x = tx;
        p.pos.y = ty;
        p.facing = d;
        p.iframe = Math.max(p.iframe, def.iframe + iframeBonus(lv));
        RG.fx.ring(p.pos.x, p.pos.y, 30, p.cls.color);
        p.nextAttackCrit = true;
        break;
      }
      case 'fireball': {
        RG.audio.play('fireLaunch');
        const shots = 1 + growthCount(s);
        const blastRadius = (def.splash || 60) * growthRange(s);
        for (let i = 0; i < shots; i++) {
          const d = dir + (i - (shots - 1) / 2) * 0.10;
          RG.proj.spawnFireball(p, game, d, def.mult, blastRadius);
        }
        break;
      }
      case 'frost_nova': {
        RG.audio.play('nova');
        const slow = Math.min(0.9, (def.slow || 0.5) * pwr);
        const radius = (def.radius || 150) * growthRange(s);
        RG.fx.ring(p.pos.x, p.pos.y, radius, RG.PAL.mana);
        game.enemies.forEach(function (e) {
          if (e.dead) return;
          if (U.dist(p.pos.x, p.pos.y, e.pos.x, e.pos.y) <= radius + e.r) {
            RG.combat.dealDamage(p, e, def.mult, game, {
              skill: true, area: true, areaRadius: radius, color: RG.PAL.mana
            });
            RG.enemy.applySlow(e, slow, def.slowDur || 2);
          }
        });
        if (game.crates && RG.crate) {
          RG.crate.hitInRadius(game, p.pos.x, p.pos.y, radius, function (c) {
            RG.combat.dealDamage(p, c, def.mult, game, { skill: true, color: RG.PAL.mana });
          });
        }
        break;
      }
      case 'blink': {
        RG.audio.play('blink');
        const d = escapeDir(p, game);
        const dist = def.dash * dashScale(lv) * growthRange(s);
        let tx = p.pos.x + Math.cos(d) * dist;
        let ty = p.pos.y + Math.sin(d) * dist;
        if (RG.wall) {
          const end = RG.wall.dashEnd(p.pos.x, p.pos.y, tx, ty, RG.CFG.playerRadius, game);
          tx = end.x; ty = end.y;
        }
        p.pos.x = tx;
        p.pos.y = ty;
        p.facing = d;
        p.iframe = Math.max(p.iframe, def.iframe + iframeBonus(lv));
        const radius = (def.radius || 100) * growthRange(s);
        const color = (RG.ELEMENTS[RG.elementOfSkill(def)] || {}).color || RG.PAL.mana;
        RG.fx.ring(p.pos.x, p.pos.y, radius, color);
        game.enemies.forEach(function (e) {
          if (e.dead || U.dist(p.pos.x, p.pos.y, e.pos.x, e.pos.y) > radius + e.r) return;
          RG.combat.dealDamage(p, e, def.mult || 0.5, game, {
            skill: true, area: true, areaRadius: radius, skillPower: pwr,
            element: RG.elementOfSkill(def), color: color
          });
          const away = U.norm(e.pos.x - p.pos.x, e.pos.y - p.pos.y);
          const knockDir = away.x || away.y ? Math.atan2(away.y, away.x) : d;
          e.pos.x += Math.cos(knockDir) * (def.knock || 50);
          e.pos.y += Math.sin(knockDir) * (def.knock || 50);
        });
        break;
      }
      case 'ground_slam': {
        RG.audio.play('bash');
        const half = Math.PI / 180 * 50;
        const radius = (def.range || 240) * growthRange(s);
        RG.fx.slash(p.pos.x, p.pos.y, dir, half, radius, RG.PAL.rage, true);
        game.enemies.forEach(function (e) {
          if (e.dead) return;
          if (U.inCone(e.pos.x, e.pos.y, p.pos.x, p.pos.y, dir, half, radius + e.r)) {
            RG.combat.dealDamage(p, e, def.mult, game, {
              skill: true, area: true, areaRadius: radius, color: RG.PAL.rage
            });
            e.pos.x += Math.cos(dir) * (def.knock || 40);
            e.pos.y += Math.sin(dir) * (def.knock || 40);
          }
        });
        if (game.crates && RG.crate) {
          RG.crate.hitInCone(game, p.pos.x, p.pos.y, dir, half, radius, function (c) {
            RG.combat.dealDamage(p, c, def.mult, game, { skill: true, color: RG.PAL.rage });
          });
        }
        game.shake = Math.max(game.shake, 8);
        break;
      }
      case 'explosive_arrow': {
        RG.audio.play('bow');
        const arrows = 1 + growthCount(s);
        for (let i = 0; i < arrows; i++) {
          RG.proj.spawnSkillArrow(p, game, dir + (i - (arrows - 1) / 2) * 0.06, def.mult,
            { splash: (def.splash || 85) * growthRange(s) });
        }
        break;
      }
      case 'arrow_rain': {
        RG.audio.play('bowMulti');
        const rainHere = findTarget(p, game, 600);
        const cx = rainHere ? rainHere.pos.x : p.pos.x + Math.cos(dir) * 200;
        const cy = rainHere ? rainHere.pos.y : p.pos.y + Math.sin(dir) * 200;
        const radius = (def.radius || 140) * growthRange(s);
        const pulses = 1 + growthHits(s);
        const points = [];
        for (let i = 0; i < pulses; i++) {
          points.push({
            ox: i === 0 ? 0 : U.randFloat(-radius * 0.5, radius * 0.5),
            oy: i === 0 ? 0 : U.randFloat(-radius * 0.5, radius * 0.5),
            rScale: i === 0 ? 1 : 0.65,
            mScale: i === 0 ? 1 : 0.7
          });
        }
        const delay = def.delay || 0.6;
        game.skillZones = game.skillZones || [];
        game.skillZones.push({
          kind: 'rain', x: cx, y: cy, radius: radius, points: points,
          delay: delay, interval: def.rainInterval || 0.2, index: 0, age: 0,
          dur: 10, mult: def.mult, power: pwr, element: RG.elementOfSkill(def), dead: false
        });
        RG.fx.text(cx, cy - radius * 0.65, '箭雨来袭 ' + delay + 's', RG.PAL.combo, 14, true);
        break;
      }
      case 'hunter_mark': {
        const markTarget = findTarget(p, game, 600);
        if (!markTarget) break;
        const mark = Math.min(1, (def.mark || 0.25) * pwr);
        markTarget.markTimer = (def.markDur || 6) * growthDur(s);
        markTarget.markAmt = mark;
        RG.audio.play('lock');
        RG.fx.ring(markTarget.pos.x, markTarget.pos.y, markTarget.r + 12, RG.PAL.combo);
        RG.fx.text(markTarget.pos.x, markTarget.pos.y - markTarget.r - 18,
          '印记 受伤 +' + Math.round(mark * 100) + '%', RG.PAL.combo, 14, true);
        break;
      }
      case 'chain_lightning': {
        RG.audio.play('bolt');
        let from = { x: p.pos.x, y: p.pos.y };
        const visited = [];
        let hitMult = def.mult;
        const chains = (def.chains || 4) + growthHits(s);
        for (let i = 0; i < chains; i++) {
          let best = null;
          let bestD = i === 0 ? (def.range || 300) : 260;
          game.enemies.forEach(function (e) {
            if (e.dead || visited.indexOf(e.id) >= 0) return;
            const d = U.dist(from.x, from.y, e.pos.x, e.pos.y);
            if (d <= bestD) { bestD = d; best = e; }
          });
          if (!best) break;
          visited.push(best.id);
          RG.fx.bolt(from.x, from.y, best.pos.x, best.pos.y, RG.PAL.mana);
          RG.combat.dealDamage(p, best, hitMult, game, { skill: true, color: RG.PAL.mana });
          from = { x: best.pos.x, y: best.pos.y };
          hitMult *= 0.8;
        }
        game.shake = Math.max(game.shake, 4);
        break;
      }
      case 'meteor': {
        const stoneHere = findTarget(p, game, 600);
        const mx = stoneHere ? stoneHere.pos.x : p.pos.x + Math.cos(dir) * 200;
        const my = stoneHere ? stoneHere.pos.y : p.pos.y + Math.sin(dir) * 200;
        const mRadius = (def.radius || 150) * growthRange(s);
        const delay = def.delay || 0.75;
        game.skillZones = game.skillZones || [];
        game.skillZones.push({
          kind: 'meteor', x: mx, y: my, radius: mRadius, mult: def.mult, power: pwr,
          delay: delay, age: 0, dur: 10, dead: false, detonated: false, seed: U.randFloat(0, 1000), impactDur: 0.4, element: RG.elementOfSkill(def)
        });
        RG.audio.play('lock');
        RG.fx.text(mx, my - mRadius * 0.55, '陨石来袭 ' + delay + 's', RG.PAL.rage, 14, true);
        break;
      }
      case 'mana_shield': {
        RG.audio.play('nova');
        p.guardTimer = ((def.guard && def.guard.dur) || 6) * growthDur(s);
        p.guardPct = Math.min(0.8, ((def.guard && def.guard.pct) || 0.4) * pwr);
        RG.fx.ring(p.pos.x, p.pos.y, 60, RG.PAL.mana);
        RG.fx.text(p.pos.x, p.pos.y - 44, '护盾 减伤 ' + Math.round(p.guardPct * 100) + '%', RG.PAL.mana, 15, true);
        break;
      }
      case 'bull_charge': {
        RG.audio.play('cry');
        p.windup = {
          timer: def.windup || 0.5, total: def.windup || 0.5, dir: dir, def: def,
          mult: def.mult, power: pwr, dash: (def.dash || 260) * dashScale(lv) * growthRange(s),
          element: RG.elementOfSkill(def)
        };
        RG.fx.text(p.pos.x, p.pos.y - 46, '蓄力…', RG.PAL.rage, 15, true);
        break;
      }
      case 'homing_arrow': {
        RG.audio.play('bow');
        RG.proj.spawnHuntingArrow(p, game, dir, def.mult, {
          hits: (def.hits || 5) + growthHits(s),
          range: Math.max(120, (p.stats.range || 520) * growthRange(s)),
          element: RG.elementOfSkill(def),
          skillPower: pwr,
          falloff: def.falloff
        });
        break;
      }
      case 'comet': {
        RG.audio.play('nova');
        const tick = (def.tick || 0.8) * (1 - Math.min(0.4, 0.03 * (lv - 1)));
        p.comet = {
          timer: (def.dur || 10) * growthDur(s), angle: U.randFloat(0, Math.PI * 2), cd: 0.2,
          x: p.pos.x, y: p.pos.y, def: def, power: pwr, tick: tick, radius: (def.radius || 260) * growthRange(s),
          element: RG.elementOfSkill(def)
        };
        RG.fx.ring(p.pos.x, p.pos.y, 68, RG.PAL.rage);
        RG.fx.text(p.pos.x, p.pos.y - 46, '彗星环绕 ' + Math.round((def.dur || 10) * growthDur(s)) + 's', RG.PAL.rage, 15, true);
        break;
      }
      case 'arcane_boomerang': {
        RG.audio.play('bolt');
        const runes = 1 + growthCount(s);
        for (let i = 0; i < runes; i++) {
          RG.proj.spawnBoomerang(p, game, dir + (i - (runes - 1) / 2) * 0.07, def.mult,
            { range: (def.range || 340) * growthRange(s) });
        }
        break;
      }

      case 'armor_breaker': {
        RG.audio.play('bash');
        const half = Math.PI / 3;
        const radius = Math.max(120, p.stats.range + 30) * growthRange(s);
        RG.fx.slash(p.pos.x, p.pos.y, dir, half, radius, RG.PAL.rage, true);
        game.enemies.forEach(function (e) {
          if (e.dead) return;
          if (U.inCone(e.pos.x, e.pos.y, p.pos.x, p.pos.y, dir, half, radius + e.r)) {
            RG.combat.dealDamage(p, e, def.mult, game, {
              skill: true, area: true, areaRadius: radius, color: RG.PAL.rage
            });
            RG.enemy.applyArmorBreak(e, def.armorBreak || 0.3, def.armorBreakDur || 4);
          }
        });
        if (game.walls && RG.wall) {
          RG.wall.hitInCone(game, p.pos.x, p.pos.y, dir, half, radius, function (pc) {
            RG.combat.dealDamage(p, pc, def.mult, game, { skill: true });
          });
        }
        game.shake = Math.max(game.shake, 6);
        break;
      }
      case 'blood_offering': {
        const hpCost = Math.min(Math.round(p.stats.maxHp * (def.hpCost || 0.18)), Math.max(1, p.stats.hp - 1));
        p.stats.hp -= hpCost;
        RG.player.addResource(p, 'rage', def.rageGain || 50);
        const buffAtk = 1 + ((def.buff && def.buff.atk_mult ? def.buff.atk_mult : 1.25) - 1) * pwr;
        p.buff.atkMult = buffAtk;
        p.buff.timer = ((def.buff && def.buff.dur) || 8) * growthDur(s);
        RG.audio.play('cry');
        RG.fx.ring(p.pos.x, p.pos.y, 80, RG.PAL.hp);
        RG.fx.text(p.pos.x, p.pos.y - 46, '献祭 -' + hpCost + ' HP · 攻击 ×' + buffAtk.toFixed(2), RG.PAL.hp, 15, true);
        break;
      }
      case 'execution_dash': {
        RG.audio.play('dash');
        const sx = p.pos.x, sy = p.pos.y;
        let ex = sx + Math.cos(dir) * (def.dash || 220) * dashScale(lv) * growthRange(s);
        let ey = sy + Math.sin(dir) * (def.dash || 220) * dashScale(lv) * growthRange(s);
        if (RG.wall) {
          const end = RG.wall.dashEnd(sx, sy, ex, ey, RG.CFG.playerRadius, game);
          ex = end.x; ey = end.y;
        }
        p.pos.x = ex; p.pos.y = ey;
        p.iframe = Math.max(p.iframe, 0.22);
        RG.fx.slash((sx + ex) / 2, (sy + ey) / 2, dir, Math.PI / 6, (def.dash || 220) * 0.5, RG.PAL.rage, true);
        lineDamage(p, game, sx, sy, ex, ey, 44, def.mult, dir, def.knock || 30,
          { skill: true, skillPower: pwr, color: RG.PAL.rage });
        /* 低血目标直接处决：处决线低于技能配置阈值 */
        game.enemies.forEach(function (e) {
          if (e.dead || e.hp <= 0) return;
          if (e.hp / e.maxHp > (def.executeThreshold || 0.2)) return;
          if (U.pointSegDist(e.pos.x, e.pos.y, sx, sy, ex, ey) <= 44 + e.r) {
            RG.fx.text(e.pos.x, e.pos.y - e.r - 18, '处决', RG.PAL.legend, 18, true);
            RG.enemy.hit(e, Math.max(1, Math.ceil(e.hp)), game, { crit: true, color: RG.PAL.legend, fromX: sx, fromY: sy, skill: true });
          }
        });
        game.shake = Math.max(game.shake, 7);
        break;
      }
      case 'trap_shot': {
        RG.audio.play('bash');
        const target = findTarget(p, game, 560);
        const tx = target ? target.pos.x : p.pos.x + Math.cos(dir) * 200;
        const ty = target ? target.pos.y : p.pos.y + Math.sin(dir) * 200;
        game.skillZones = game.skillZones || [];
        game.skillZones.push({
          kind: 'trap', x: tx, y: ty, radius: (def.trapRadius || 90) * growthRange(s),
          arm: 0.45, dur: (def.trapDur || 6) * growthDur(s), mult: def.mult,
          slow: def.slow || 0.4, power: pwr, element: RG.elementOfSkill(def), dead: false, triggered: false
        });
        RG.fx.ring(tx, ty, 18, RG.PAL.combo);
        RG.fx.text(tx, ty - 12, '布置陷阱', RG.PAL.combo, 13, true);
        break;
      }
      case 'arcane_surge': {
        RG.audio.play('bolt');
        const len = 520 * growthRange(s);
        const ex = p.pos.x + Math.cos(dir) * len;
        const ey = p.pos.y + Math.sin(dir) * len;
        RG.fx.slash(p.pos.x, p.pos.y, dir, Math.PI / 8, len, RG.PAL.epic, true);
        /* 无法力敌人：燃烧法力转化为额外伤害 */
        lineDamage(p, game, p.pos.x, p.pos.y, ex, ey, 34, def.mult * (1 + (def.manaBurn || 0.2)),
          dir, 0, { skill: true, skillPower: pwr, color: RG.PAL.epic });
        RG.fx.text(p.pos.x, p.pos.y - 46, '奥术涌流 · 法力燃烧', RG.PAL.epic, 14, true);
        game.shake = Math.max(game.shake, 5);
        break;
      }
      case 'time_freeze': {
        RG.audio.play('nova');
        const radius = (def.radius || 180) * growthRange(s);
        RG.fx.ring(p.pos.x, p.pos.y, radius, RG.PAL.mana);
        game.enemies.forEach(function (e) {
          if (e.dead) return;
          if (U.dist(p.pos.x, p.pos.y, e.pos.x, e.pos.y) <= radius + e.r) {
            RG.enemy.applyFreeze(e, def.freezeDur || 1.5, 0.15);
            RG.fx.ring(e.pos.x, e.pos.y, e.r + 12, RG.PAL.mana);
          }
        });
        RG.fx.text(p.pos.x, p.pos.y - 46, '时间凝滞 ' + (def.freezeDur || 1.5) + 's', RG.PAL.mana, 15, true);
        break;
      }
      case 'arcane_singularity': {
        RG.audio.play('nova');
        const target = findTarget(p, game, 620);
        const sx = target ? target.pos.x : p.pos.x + Math.cos(dir) * 240;
        const sy = target ? target.pos.y : p.pos.y + Math.sin(dir) * 240;
        game.skillZones = game.skillZones || [];
        game.skillZones.push({
          kind: 'singularity', x: sx, y: sy, radius: (def.radius || 140) * growthRange(s),
          pullRadius: (def.pullRadius || def.radius || 300) * growthRange(s),
          pullSpeed: def.pullSpeed || 260, age: 0, dur: 1.2, pullDur: def.pullDur || 1.0, mult: def.mult,
          power: pwr, pull: true, element: RG.elementOfSkill(def), dead: false, detonated: false
        });
        RG.fx.ring(sx, sy, 24, RG.PAL.epic);
        RG.fx.text(sx, sy - 12, '奇点牵引', RG.PAL.epic, 14, true);
        break;
      }
      default:
        break;
    }
    if (RG.player.onAffinitySkillCast) RG.player.onAffinitySkillCast(p, def, game);
    p._skillPower = 1;
    p._skillElement = 'physical';
    return true;
  }

  return {
    addSkill: addSkill, replaceSkill: replaceSkill, cast: cast,
    triggerAffinityChain: triggerAffinityChain,
    canCast: canCast, update: update, aimDir: aimDir, costKey: costKey, costValue: costValue,
    power: power, cooldown: cooldown, levelUpSkill: levelUpSkill,
    passiveLevel: passiveLevel, levelUpPassive: levelUpPassive, MAX_LV: MAX_LV,
    dashScale: dashScale, iframeBonus: iframeBonus,
    growthOf: growthOf, growthText: growthText, planGrowth: planGrowth, GROWTH_EVERY: GROWTH_EVERY,
    growthRange: growthRange, growthCount: growthCount, growthDur: growthDur, growthHits: growthHits
  };
})();
