/* =========================================================
 * projectile.js — 投射物：箭矢、法师弹体、敌方弹体（5.1 / 5.2）
 * ========================================================= */
window.RG = window.RG || {};

RG.proj = (function () {
  const U = RG.U;

  function base(p, x, y, dir, speed, kind) {
    return {
      kind: kind, x: x, y: y, originX: x, originY: y, pos: { x: x, y: y },
      vx: Math.cos(dir) * speed, vy: Math.sin(dir) * speed, speed: speed,
      dir: dir, life: 3.2, dead: false, hit: [], r: kind === 'arrow' ? 4 : 7,
      trail: [], path: null, back: false, isProjectile: true
    };
  }

  /* 三次贝塞尔：回程用平滑曲线追向玩家当前位置，而不是沿原路退回原点 */
  function cubic(t, a, b, c, d) {
    const u = 1 - t;
    return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  }
  function cubicD(t, a, b, c, d) {
    const u = 1 - t;
    return 3 * u * u * (b - a) + 6 * u * t * (c - b) + 3 * t * t * (d - c);
  }

  /* 曲线弹道：正弦 / 螺旋 / 回旋。
     每帧直接改写 x/y，碰撞与轨迹用的是同一组坐标。 */
  function setPath(pr, opts) {
    if (!opts || !opts.path) return;
    const p = pr.path = {
      kind: opts.path, ox: pr.originX, oy: pr.originY, dir: pr.dir, age: 0, dist: 0,
      speed: pr.speed, amp: opts.amp || 20, wavelength: opts.wavelength || 150,
      radius0: opts.radius0 || 18, grow: opts.grow || 8, spin: opts.spin || 2.4,
      range: opts.range || 320, phase: opts.phase || 0,
      retT: 0, retDur: 0, rsx: 0, rsy: 0, overshoot: 0, bend: 0, side: 1, tx: 0, ty: 0
    };
    pr.vx = 0; pr.vy = 0;
  }

  function updatePath(pr, dt, game) {
    const q = pr.path;
    q.age += dt;
    if (q.kind === 'sine') {
      q.dist += q.speed * dt;
      const lat = Math.sin(q.phase + q.dist / q.wavelength * Math.PI * 2) * q.amp;
      const dLat = Math.cos(q.phase + q.dist / q.wavelength * Math.PI * 2) * q.amp * Math.PI * 2 / q.wavelength;
      const fx = Math.cos(q.dir), fy = Math.sin(q.dir);
      const px = -fy, py = fx;
      pr.x = q.ox + fx * q.dist + px * lat;
      pr.y = q.oy + fy * q.dist + py * lat;
      pr.dir = Math.atan2(fy * q.speed + py * dLat * q.speed, fx * q.speed + px * dLat * q.speed);
    } else if (q.kind === 'spiral') {
      q.dist += q.speed * 0.35 * dt;
      const r = q.radius0 + q.grow * q.age;
      const a = q.phase + q.spin * q.age;
      const fx = Math.cos(q.dir), fy = Math.sin(q.dir);
      const px = -fy, py = fx;
      pr.x = q.ox + fx * q.dist + px * Math.cos(a) * r + fx * Math.sin(a) * r;
      pr.y = q.oy + fy * q.dist + py * Math.cos(a) * r + fy * Math.sin(a) * r;
      pr.dir = q.dir + a + Math.PI / 2;
    } else if (q.kind === 'boomerang') {
      if (!pr.back) {
        const travel = q.speed * q.age;
        if (travel < q.range) {
          q.dist = travel;
          pr.x = q.ox + Math.cos(q.dir) * q.dist;
          pr.y = q.oy + Math.sin(q.dir) * q.dist;
          pr.dir = q.dir;
        } else {
          /* 到达最远点：切回程，并记录贝塞尔起点的切线、侧向弯度与目标 */
          q.dist = q.range;
          q.rsx = q.ox + Math.cos(q.dir) * q.range;
          q.rsy = q.oy + Math.sin(q.dir) * q.range;
          pr.back = true;
          pr.hit = [];            // 回程重新允许命中，实现“去程 + 回程”两次结算
          const player = game && game.player;
          const tx = player && player.pos ? player.pos.x : q.ox;
          const ty = player && player.pos ? player.pos.y : q.oy;
          const d = U.dist(q.rsx, q.rsy, tx, ty);
          q.tx = tx; q.ty = ty;
          q.overshoot = U.clamp(d * 0.12, 18, 46);
          q.bend = U.clamp(d * 0.22, 22, 70);
          const cross = Math.cos(q.dir) * (ty - q.rsy) - Math.sin(q.dir) * (tx - q.rsx);
          q.side = cross >= 0 ? 1 : -1;
          q.retT = 0;
          q.retDur = U.clamp((d * 1.25 + 80) / q.speed, 0.4, 1.6);
          pr.x = q.rsx;
          pr.y = q.rsy;
          pr.dir = q.dir;
        }
      } else {
        /* 回程：终点每帧取玩家当前位置；C1 顺接去程切线，C2 在侧向撑出弧线 */
        const player = game && game.player;
        const live = player && player.pos && !player.dead;
        q.tx = live ? player.pos.x : q.tx;
        q.ty = live ? player.pos.y : q.ty;
        q.retT = Math.min(1, q.retT + dt / Math.max(0.15, q.retDur));
        const t = q.retT;
        const u = 1 - t;
        const p0x = q.rsx, p0y = q.rsy;
        const c1x = q.rsx + Math.cos(q.dir) * q.overshoot;
        const c1y = q.rsy + Math.sin(q.dir) * q.overshoot;
        const nx = -Math.sin(q.dir), ny = Math.cos(q.dir);
        const c2x = q.tx + nx * q.side * q.bend;
        const c2y = q.ty + ny * q.side * q.bend;
        pr.x = cubic(t, p0x, c1x, c2x, q.tx);
        pr.y = cubic(t, p0y, c1y, c2y, q.ty);
        const dx = cubicD(t, p0x, c1x, c2x, q.tx);
        const dy = cubicD(t, p0y, c1y, c2y, q.ty);
        if (dx * dx + dy * dy > 0.0001) pr.dir = Math.atan2(dy, dx);
        if (q.retT >= 1) { pr.x = q.tx; pr.y = q.ty; pr.dead = true; }
      }
    }
    pr.pos.x = pr.x;
    pr.pos.y = pr.y;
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

  /* 技能箭：穿透 / 多重 / 爆裂 */
  function spawnSkillArrow(p, game, dir, mult, opts) {
    opts = opts || {};
    const pr = base(p, p.pos.x + Math.cos(dir) * 18, p.pos.y + Math.sin(dir) * 18, dir, 760, 'arrow');
    pr.owner = 'player';
    pr.mult = mult;
    pr.pierce = !!opts.pierce;
    pr.isSkill = true;
    pr.skillPower = opts.skillPower || p._skillPower || 1;
    if (opts.splash) pr.splash = opts.splash;
    if (opts.poison) { pr.poison = opts.poison; pr.poisonDur = opts.poisonDur || 5; }
    if (opts.freeze) { pr.freeze = opts.freeze; pr.freezeDur = opts.freezeDur || 1.5; }
    pr.color = p.cls.color;
    pr.len = 22;
    if (opts.rangeScale) {
      pr.life *= opts.rangeScale;
      pr.rangeScale = opts.rangeScale;
    }
    game.projectiles.push(pr);
    return pr;
  }

  /* 法师「波动魔弹」：正弦飞行、可穿透多个目标 */
  function spawnWaveBolt(p, game, dir, mult, opts) {
    opts = opts || {};
    const pr = base(p, p.pos.x + Math.cos(dir) * 16, p.pos.y + Math.sin(dir) * 16, dir, 460, 'wave');
    pr.owner = 'player';
    pr.mult = mult;
    pr.pierce = true;
    pr.maxPierce = opts.pierce || 2;
    pr.isSkill = true;
    pr.skillPower = opts.skillPower || p._skillPower || 1;
    pr.color = RG.PAL.mana;
    pr.r = 8;
    pr.life = 2.8;
    setPath(pr, { path: 'sine', amp: opts.amp || 26, wavelength: opts.wavelength || 150, phase: opts.phase || 0 });
    game.projectiles.push(pr);
    return pr;
  }

  /* 法师「回旋符文」：飞出后沿三次贝塞尔曲线回到玩家当前位置，去程/回程各命中一次 */
  function spawnBoomerang(p, game, dir, mult, opts) {
    opts = opts || {};
    const range = opts.range || 320;
    const speed = 560;
    const pr = base(p, p.pos.x + Math.cos(dir) * 16, p.pos.y + Math.sin(dir) * 16, dir, speed, 'boomer');
    pr.owner = 'player';
    pr.mult = mult;
    pr.pierce = true;
    pr.isSkill = true;
    pr.skillPower = opts.skillPower || p._skillPower || 1;
    pr.color = RG.PAL.epic || RG.PAL.mana;
    pr.r = 9;
    pr.life = range / speed + 2.2;   // 去程 + 最长回程贝塞尔，余量留给玩家拉开距离
    setPath(pr, { path: 'boomerang', range: range });
    game.projectiles.push(pr);
    return pr;
  }

  /* 追猎箭：自带转向，依次锁定未命中过的敌人，最多 hits 次 */
  function spawnHomingArrow(p, game, dir, mult, opts) {
    opts = opts || {};
    const pr = base(p, p.pos.x + Math.cos(dir) * 18, p.pos.y + Math.sin(dir) * 18, dir, 640, 'arrow');
    pr.owner = 'player';
    pr.mult = mult;
    pr.pierce = true;
    pr.homing = true;
    pr.maxHits = opts.hits || 5;
    pr.speed = 640;
    pr.isSkill = true;
    pr.skillPower = opts.skillPower || p._skillPower || 1;
    pr.color = p.cls.color;
    pr.len = 24;
    pr.life = 4.2;
    game.projectiles.push(pr);
    return pr;
  }

  function spawnEnemyShot(e, game, dir) {
    return spawnEnemyProjectile(e, game, dir, {});
  }

  /* Boss 通用敌方弹体：可指定速度 / 倍率 / 追踪 / 颜色 */
  function spawnEnemyProjectile(e, game, dir, opts) {
    opts = opts || {};
    const speed = opts.speed || (e.type === 'mage' ? 300 : 380);
    const offset = opts.offset || 0;
    const pr = base(e, e.pos.x + Math.cos(dir) * (e.r + 4 + offset), e.pos.y + Math.sin(dir) * (e.r + 4 + offset), dir, speed, 'enemy');
    pr.owner = 'enemy';
    pr.atk = e.atk * (opts.mult || 1);
    pr.bossDef = e.bossDef || null;
    pr.sourceBoss = e;
    pr.color = opts.color || (e.type === 'mage' ? RG.PAL.epic : RG.PAL.combo);
    pr.r = opts.r || 6;
    pr.homing = !!opts.homing;
    pr.speed = speed;
    pr.turnRate = opts.turnRate || 5.5;
    pr.life = opts.life || 3.4;
    setPath(pr, opts);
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
    pr.skillPower = p._skillPower || 1;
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
    if (pr.isSkill) {
      RG.fx.blast(pr.x, pr.y, radius, pr.color || RG.PAL.rage,
        (pr.kind === 'fire' ? '火球爆炸' : (pr.kind === 'arrow' ? '爆裂箭' : '爆炸')) +
        ' · 半径 ' + Math.round(radius));
    }
    game.enemies.forEach(function (e) {
      if (e.dead || e === primary) return;
      if (U.dist(pr.x, pr.y, e.pos.x, e.pos.y) <= radius + e.r) {
        RG.combat.dealDamage(game.player, e, (pr.mult || 1) * 0.5, game, { splash: true, skill: pr.isSkill, skillPower: pr.skillPower || 1 });
      }
    });
    /* 溅射同样覆盖围墙单片 */
    if (game.walls && RG.wall) {
      RG.wall.hitInRadius(game, pr.x, pr.y, radius, function (pc) {
        if (pc === primary) return;
        RG.combat.dealDamage(game.player, pc, (pr.mult || 1) * 0.5, game, { splash: true, skill: pr.isSkill, skillPower: pr.skillPower || 1 });
      });
    }
    /* 溅射同样覆盖补给箱 */
    if (game.crates && RG.crate) {
      RG.crate.hitInRadius(game, pr.x, pr.y, radius, function (c) {
        if (c === primary) return;
        RG.combat.dealDamage(game.player, c, (pr.mult || 1) * 0.5, game, { splash: true, skill: pr.isSkill, skillPower: pr.skillPower || 1 });
      });
    }
  }

  function update(game, dt) {
    const list = game.projectiles;
    for (let i = 0; i < list.length; i++) {
      const pr = list[i];
      if (pr.dead) continue;
      pr.life -= dt;
      if (pr.life <= 0) { pr.dead = true; continue; }

      /* 追踪转向：锁定最近且未命中过的敌人，按最大转速慢慢拐过去 */
      if (pr.homing && pr.owner === 'player' && pr.hit.length < pr.maxHits) {
        let best = null, bestD = 1e9;
        for (let j = 0; j < game.enemies.length; j++) {
          const e = game.enemies[j];
          if (e.dead || pr.hit.indexOf(e.id) >= 0) continue;
          const d = U.dist(pr.x, pr.y, e.pos.x, e.pos.y);
          if (d < bestD) { bestD = d; best = e; }
        }
        if (best && bestD <= 560) {
          let diff = U.angleTo(pr.x, pr.y, best.pos.x, best.pos.y) - pr.dir;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          pr.dir += U.clamp(diff, -10 * dt, 10 * dt);
          pr.vx = Math.cos(pr.dir) * pr.speed;
          pr.vy = Math.sin(pr.dir) * pr.speed;
        }
      }

      /* Boss 追踪弹：缓慢拐向玩家，留出侧闪空间 */
      if (pr.homing && pr.owner === 'enemy' && !game.player.dead) {
        let diff = U.angleTo(pr.x, pr.y, game.player.pos.x, game.player.pos.y) - pr.dir;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        pr.dir += U.clamp(diff, -pr.turnRate * dt, pr.turnRate * dt);
        pr.vx = Math.cos(pr.dir) * pr.speed;
        pr.vy = Math.sin(pr.dir) * pr.speed;
      }

      if (pr.path) {
        updatePath(pr, dt, game);
        if (pr.dead) continue;
      } else {
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        pr.pos.x = pr.x;
        pr.pos.y = pr.y;
      }
      pr.trail.push({ x: pr.x, y: pr.y, life: 0.16 });
      if (pr.trail.length > (pr.path ? 16 : 10)) pr.trail.shift();
      pr.trail.forEach(function (t) { t.life -= dt; });

      /* 墙体截停所有弹体；玩家弹体命中时给墙片结算伤害 */
      if (game.walls && RG.wall && RG.wall.blockProjectile(game, pr)) continue;

      if (pr.owner === 'player') {
        for (let j = 0; j < game.enemies.length; j++) {
          const e = game.enemies[j];
          if (e.dead) continue;
          if (pr.hit.indexOf(e.id) >= 0) continue;
          if (U.dist(pr.x, pr.y, e.pos.x, e.pos.y) <= e.r + pr.r) {
            RG.combat.dealDamage(game.player, e, pr.mult, game, {
              forceCrit: pr.forceCrit, skill: pr.isSkill, skillPower: pr.skillPower || 1,
              color: pr.kind === 'fire' ? RG.PAL.rage : undefined
            });
            /* 毒液箭：命中后挂持续中毒 */
            if (pr.poison && !e.dead && RG.enemy.applyPoison) {
              RG.enemy.applyPoison(e, game.player.stats.atk * pr.poison * (pr.skillPower || 1), pr.poisonDur || 5);
            }
            if (pr.freeze && !e.dead && RG.enemy.applyFreeze) {
              RG.enemy.applyFreeze(e, pr.freezeDur || 1.5, 0.15);
            }
            if (pr.kind === 'bolt' || pr.kind === 'fire' || pr.splash) {
              explode(game, pr, e);
              pr.dead = true;
              break;
            }
            if (pr.pierce) {
              pr.hit.push(e.id);
              if ((pr.homing && pr.hit.length >= pr.maxHits) ||
                  (pr.maxPierce && pr.hit.length >= pr.maxPierce)) {
                RG.fx.burst(pr.x, pr.y, pr.color, 8, 30);
                pr.dead = true;
                break;
              }
            } else {
              pr.dead = true;
              break;
            }
          }
        }
        /* 补给箱：挡住玩家弹体并吃伤害（穿透箭可直接穿过） */
        if (!pr.dead && game.crates && RG.crate) {
          for (let j = 0; j < game.crates.length; j++) {
            const c = game.crates[j];
            if (pr.homing) continue;
            if (c.dead || pr.hit.indexOf(c.id) >= 0) continue;
            if (U.dist(pr.x, pr.y, c.pos.x, c.pos.y) <= c.r + pr.r) {
              RG.combat.dealDamage(game.player, c, pr.mult, game, {
                forceCrit: pr.forceCrit, skill: pr.isSkill, skillPower: pr.skillPower || 1,
                color: pr.kind === 'fire' ? RG.PAL.rage : undefined
              });
              if (pr.kind === 'bolt' || pr.kind === 'fire' || pr.splash) {
                explode(game, pr, c);
                pr.dead = true;
                break;
              }
              if (pr.pierce) {
                pr.hit.push(c.id);
                if (pr.maxPierce && pr.hit.length >= pr.maxPierce) { pr.dead = true; break; }
              } else { pr.dead = true; break; }
            }
          }
        }
      } else {
        const p = game.player;
        if (!p.dead && U.dist(pr.x, pr.y, p.pos.x, p.pos.y) <= RG.CFG.playerRadius + pr.r) {
          RG.player.takeDamage(p, pr.atk, game, pr);
          pr.dead = true;
        }
      }
    }
    game.projectiles = list.filter(function (pr) { return !pr.dead; });
  }

  return {
    spawnArrow: spawnArrow, spawnBolt: spawnBolt, spawnSkillArrow: spawnSkillArrow,
    spawnHomingArrow: spawnHomingArrow,
    spawnEnemyShot: spawnEnemyShot, spawnEnemyProjectile: spawnEnemyProjectile,
    spawnFireball: spawnFireball, update: update,
    spawnWaveBolt: spawnWaveBolt, spawnBoomerang: spawnBoomerang
  };
})();
