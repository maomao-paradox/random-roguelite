/* =========================================================
 * skill.js — 技能槽、释放与效果（第 10 节）
 * ========================================================= */
window.RG = window.RG || {};

RG.skill = (function () {
  const U = RG.U;

  function costKey(def) {
    if (!def.cost) return null;
    if (def.cost.rage) return 'rage';
    if (def.cost.combo) return 'combo';
    if (def.cost.mana) return 'mana';
    return null;
  }

  function costValue(def) { return def.cost ? (def.cost.rage || def.cost.combo || def.cost.mana) : 0; }

  function aimDir(p, game) {
    const target = RG.player.nearestEnemy(p, game, Math.max(RG.CFG.targetAcquireRange, p.stats.range, 600));
    if (target) return U.angleTo(p.pos.x, p.pos.y, target.pos.x, target.pos.y);
    const axis = RG.Input && RG.Input.axis ? RG.Input.axis() : null;
    if (axis && axis.active) return Math.atan2(axis.y, axis.x);
    return -Math.PI / 2;
  }

  function moveDir(p) {
    const axis = RG.Input && RG.Input.axis ? RG.Input.axis() : null;
    if (axis && axis.active) return Math.atan2(axis.y, axis.x);
    const target = RG.game && RG.game.player ? RG.game.player : null;
    return -Math.PI / 2;
  }

  /* 获得技能：被动直接生效；主动占槽，满 3 需替换 */
  function addSkill(p, def, game) {
    if (def.type === 'passive') {
      p.passives.push(def);
      RG.player.recalc(p);
      return { status: 'passive' };
    }
    if (p.skills.length < 3) {
      p.skills.push({ def: def, timer: 0 });
      return { status: 'added' };
    }
    return { status: 'full' };
  }

  function replaceSkill(p, slotIndex, def) {
    p.skills[slotIndex] = { def: def, timer: 0 };
  }

  function update(p, dt) {
    p.skills.forEach(function (s) {
      if (s.timer > 0) s.timer = Math.max(0, s.timer - dt);
    });
  }

  function canCast(p, slotIndex) {
    const s = p.skills[slotIndex];
    if (!s) return { ok: false, reason: '无技能' };
    if (s.timer > 0) return { ok: false, reason: '冷却中' };
    const key = costKey(s.def);
    if (key && p.resource.type === key && p.resource.cur < costValue(s.def)) {
      return { ok: false, reason: p.resource.name + '不足' };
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
    const key = costKey(def);
    const dir = aimDir(p, game);

    if (key && p.resource.type === key) {
      p.resource.cur = Math.max(0, p.resource.cur - costValue(def));
    }
    s.timer = def.cd;

    switch (def.id) {
      case 'whirlwind': {
        RG.audio.play('swing');
        RG.fx.ring(p.pos.x, p.pos.y, 120, p.cls.color);
        game.enemies.forEach(function (e) {
          if (e.dead) return;
          if (U.dist(p.pos.x, p.pos.y, e.pos.x, e.pos.y) <= 120 + e.r) {
            RG.combat.dealDamage(p, e, def.mult, game, { skill: true });
          }
        });
        game.shake = Math.max(game.shake, 5);
        break;
      }
      case 'shield_bash': {
        RG.audio.play('bash');
        const radius = Math.max(120, p.stats.range);
        RG.fx.slash(p.pos.x, p.pos.y, dir, Math.PI / 3, radius, p.cls.color, true);
        game.enemies.forEach(function (e) {
          if (e.dead) return;
          if (U.inCone(e.pos.x, e.pos.y, p.pos.x, p.pos.y, dir, Math.PI / 3, radius + e.r)) {
            RG.combat.dealDamage(p, e, def.mult, game, { skill: true });
            e.pos.x += Math.cos(dir) * 60;
            e.pos.y += Math.sin(dir) * 60;
          }
        });
        game.shake = Math.max(game.shake, 6);
        break;
      }
      case 'war_cry': {
        RG.audio.play('cry');
        p.buff.atkMult = def.buff.atk_mult;
        p.buff.timer = def.buff.dur;
        RG.fx.ring(p.pos.x, p.pos.y, 80, RG.PAL.rage);
        RG.fx.text(p.pos.x, p.pos.y - 44, '攻击 +40%', RG.PAL.rage, 16, true);
        break;
      }
      case 'multi_shot': {
        RG.audio.play('bowMulti');
        for (let i = 0; i < (def.count || 5); i++) {
          const spread = (Math.PI / 180) * 12;
          const d = dir + (i - ((def.count || 5) - 1) / 2) * spread;
          RG.proj.spawnSkillArrow(p, game, d, def.mult, {});
        }
        break;
      }
      case 'pierce_arrow': {
        RG.audio.play('bow');
        RG.proj.spawnSkillArrow(p, game, dir, def.mult, { pierce: true });
        break;
      }
      case 'roll': {
        RG.audio.play('dash');
        const d = moveDir(p);
        p.pos.x += Math.cos(d) * def.dash;
        p.pos.y += Math.sin(d) * def.dash;
        p.iframe = Math.max(p.iframe, def.iframe);
        RG.fx.ring(p.pos.x, p.pos.y, 30, p.cls.color);
        break;
      }
      case 'fireball': {
        RG.audio.play('fireLaunch');
        RG.proj.spawnFireball(p, game, dir, def.mult, def.splash || 60);
        break;
      }
      case 'frost_nova': {
        RG.audio.play('nova');
        RG.fx.ring(p.pos.x, p.pos.y, def.radius || 150, RG.PAL.mana);
        game.enemies.forEach(function (e) {
          if (e.dead) return;
          if (U.dist(p.pos.x, p.pos.y, e.pos.x, e.pos.y) <= (def.radius || 150) + e.r) {
            RG.combat.dealDamage(p, e, def.mult, game, { skill: true, color: RG.PAL.mana });
            RG.enemy.applySlow(e, def.slow || 0.5, def.slowDur || 2);
          }
        });
        break;
      }
      case 'blink': {
        RG.audio.play('blink');
        const d = aimDir(p, game);
        p.pos.x += Math.cos(d) * def.dash;
        p.pos.y += Math.sin(d) * def.dash;
        p.iframe = Math.max(p.iframe, def.iframe);
        RG.fx.ring(p.pos.x, p.pos.y, 34, RG.PAL.mana);
        break;
      }
      default:
        break;
    }
    return true;
  }

  return {
    addSkill: addSkill, replaceSkill: replaceSkill, cast: cast,
    canCast: canCast, update: update, aimDir: aimDir, costKey: costKey, costValue: costValue
  };
})();
