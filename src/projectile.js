/* =========================================================
 * projectile.js — 投射物：箭矢、法师弹体、敌方弹体（5.1 / 5.2）
 * ========================================================= */
window.RG = window.RG || {};

RG.proj = (function () {
  const U = RG.U;

  function base(p, x, y, dir, speed, kind) {
    return {
      kind: kind, x: x, y: y,
      vx: Math.cos(dir) * speed, vy: Math.sin(dir) * speed,
      dir: dir, life: 3.2, dead: false, hit: [], r: kind === 'arrow' ? 4 : 7,
      trail: []
    };
  }

  function spawnArrow(p, game, dir, mult, opts) {
    opts = opts || {};
    const pr = base(p, p.pos.x + Math.cos(dir) * 18, p.pos.y + Math.sin(dir) * 18, dir, 700, 'arrow');
    pr.owner = 'player';
    pr.mult = mult;
    pr.pierce = !!opts.pierce;
    pr.forceCrit = !!opts.forceCrit;
    pr.color = p.cls.color;
    pr.len = 20;
    game.projectiles.push(pr);
    return pr;
  }

  function spawnBolt(p, game, dir, mult, opts) {
    opts = opts || {};
    const pr = base(p, p.pos.x + Math.cos(dir) * 16, p.pos.y + Math.sin(dir) * 16, dir, 500, 'bolt');
    pr.owner = 'player';
    pr.mult = mult;
    pr.splash = opts.splash || 40;
    pr.forceCrit = !!opts.forceCrit;
    pr.color = RG.PAL.mana;
    pr.r = 8;
    game.projectiles.push(pr);
    return pr;
  }

  /* 技能箭：穿透 / 多重 */
  function spawnSkillArrow(p, game, dir, mult, opts) {
    opts = opts || {};
    const pr = base(p, p.pos.x + Math.cos(dir) * 18, p.pos.y + Math.sin(dir) * 18, dir, 760, 'arrow');
    pr.owner = 'player';
    pr.mult = mult;
    pr.pierce = !!opts.pierce;
    pr.isSkill = true;
    pr.color = p.cls.color;
    pr.len = 22;
    game.projectiles.push(pr);
    return pr;
  }

  function spawnEnemyShot(e, game, dir) {
    const speed = e.type === 'mage' ? 300 : 380;
    const pr = base(e, e.pos.x + Math.cos(dir) * (e.r + 4), e.pos.y + Math.sin(dir) * (e.r + 4), dir, speed, 'enemy');
    pr.owner = 'enemy';
    pr.atk = e.atk;
    pr.color = e.type === 'mage' ? RG.PAL.epic : RG.PAL.combo;
    pr.r = 6;
    game.projectiles.push(pr);
    return pr;
  }

  /* 火球（技能） */
  function spawnFireball(p, game, dir, mult, splash) {
    const pr = base(p, p.pos.x + Math.cos(dir) * 16, p.pos.y + Math.sin(dir) * 16, dir, 460, 'fire');
    pr.owner = 'player';
    pr.mult = mult;
    pr.splash = splash;
    pr.isSkill = true;
    pr.color = RG.PAL.rage;
    pr.r = 11;
    game.projectiles.push(pr);
    return pr;
  }

  function explode(game, pr, primary) {
    const radius = pr.splash;
    RG.audio.play('explode');
    RG.fx.burst(pr.x, pr.y, pr.color || RG.PAL.rage, 8, radius * 0.4);
    RG.fx.ring(pr.x, pr.y, radius, pr.color || RG.PAL.rage);
    game.enemies.forEach(function (e) {
      if (e.dead || e === primary) return;
      if (U.dist(pr.x, pr.y, e.pos.x, e.pos.y) <= radius + e.r) {
        RG.combat.dealDamage(game.player, e, (pr.mult || 1) * 0.5, game, { splash: true, skill: pr.isSkill });
      }
    });
  }

  function update(game, dt) {
    const list = game.projectiles;
    for (let i = 0; i < list.length; i++) {
      const pr = list[i];
      if (pr.dead) continue;
      pr.life -= dt;
      if (pr.life <= 0) { pr.dead = true; continue; }
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.trail.push({ x: pr.x, y: pr.y, life: 0.16 });
      if (pr.trail.length > 10) pr.trail.shift();
      pr.trail.forEach(function (t) { t.life -= dt; });

      if (pr.owner === 'player') {
        for (let j = 0; j < game.enemies.length; j++) {
          const e = game.enemies[j];
          if (e.dead) continue;
          if (pr.hit.indexOf(e.id) >= 0) continue;
          if (U.dist(pr.x, pr.y, e.pos.x, e.pos.y) <= e.r + pr.r) {
            RG.combat.dealDamage(game.player, e, pr.mult, game, {
              forceCrit: pr.forceCrit, skill: pr.isSkill,
              color: pr.kind === 'fire' ? RG.PAL.rage : undefined
            });
            if (pr.kind === 'bolt' || pr.kind === 'fire') {
              explode(game, pr, e);
              pr.dead = true;
              break;
            }
            if (pr.pierce) {
              pr.hit.push(e.id);
            } else {
              pr.dead = true;
              break;
            }
          }
        }
      } else {
        const p = game.player;
        if (!p.dead && U.dist(pr.x, pr.y, p.pos.x, p.pos.y) <= RG.CFG.playerRadius + pr.r) {
          RG.player.takeDamage(p, pr.atk, game, null);
          pr.dead = true;
        }
      }
    }
    game.projectiles = list.filter(function (pr) { return !pr.dead; });
  }

  return {
    spawnArrow: spawnArrow, spawnBolt: spawnBolt, spawnSkillArrow: spawnSkillArrow,
    spawnEnemyShot: spawnEnemyShot, spawnFireball: spawnFireball, update: update
  };
})();
