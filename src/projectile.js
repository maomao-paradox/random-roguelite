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
    pr.element = 'physical';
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
    pr.element = 'physical';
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
    pr.element = opts.element || p._skillElement || 'physical';
    pr.skillPower = opts.skillPower || p._skillPower || 1;
    if (opts.splash) pr.splash = opts.splash;
    pr.color = p.cls.color;
    pr.len = 22;
    if (opts.rangeScale) {
      pr.life *= opts.rangeScale;
      pr.rangeScale = opts.rangeScale;
    }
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
    pr.element = opts.element || p._skillElement || 'physical';
    pr.skillPower = opts.skillPower || p._skillPower || 1;
    pr.color = RG.PAL.epic || RG.PAL.mana;
    pr.r = 9;
    pr.life = range / speed + 2.2;   // 去程 + 最长回程贝塞尔，余量留给玩家拉开距离
    setPath(pr, { path: 'boomerang', range: range });
    game.projectiles.push(pr);
    return pr;
  }

  /* 追猎箭：以“上一次命中目标 / 首次施放时的玩家”为圆心，在角色攻击范围内选最近的下一个目标。
   * 命中后会更新圆心，因此最远可以沿着目标群一路跳 5 次，而不是被玩家当前位置限制。 */
  function huntingTarget(pr, game) {
    const p = game.player;
    if (!p || !p.pos || !pr.range) return null;
    const enemies = game.enemies || [];
    const cx = (typeof pr.seekCenterX === 'number') ? pr.seekCenterX : p.pos.x;
    const cy = (typeof pr.seekCenterY === 'number') ? pr.seekCenterY : p.pos.y;
    const locked = pr.targetId ? enemies.filter(function (e) { return e.id === pr.targetId; })[0] : null;
    if (locked && !locked.dead && !locked.crate && locked.pos &&
        pr.hit.indexOf(locked.id) < 0 &&
        U.dist(cx, cy, locked.pos.x, locked.pos.y) <= pr.range) {
      return locked;
    }
    pr.targetId = null;
    let best = null, bestD = Infinity;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e || e.dead || e.crate || !e.pos || pr.hit.indexOf(e.id) >= 0) continue;
      const d = U.dist(cx, cy, e.pos.x, e.pos.y);
      if (d > pr.range) continue;
      if (d < bestD) { bestD = d; best = e; }
    }
    if (best) {
      if (pr.targetId !== best.id) pr.lockTime = 0;
      pr.targetId = best.id;
    }
    return best;
  }

  function steerHunting(pr, game, dt) {
    /* 命中后先沿原方向穿出一小段，再开始转向；避免在目标体内原地拐弯 */
    if (pr.seekDelay > 0) {
      pr.seekDelay = Math.max(0, pr.seekDelay - dt);
      return;
    }
    const target = huntingTarget(pr, game);
    if (!target) {
      pr.seekIdle = (pr.seekIdle || 0) + dt;
      if (pr.seekIdle > 0.32) pr.dead = true;
      return;
    }
    pr.seekIdle = 0;
    pr.lockTime = (pr.lockTime || 0) + dt;
    const dx = target.pos.x - pr.x;
    const dy = target.pos.y - pr.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const aim = U.angleTo(pr.x, pr.y, target.pos.x, target.pos.y);
    let diff = aim - pr.dir;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    /* 近目标提高转向增益，避免箭头以目标为圆心绕圈；真正贴脸或锁定超时则直接收束 */
    const k = 10 + 50 * Math.max(0, 1 - dist / 150);
    const captureR = (target.r || 0) + pr.r + 20;
    const deadline = 0.24 + (dist / pr.speed) * 0.75;
    if (dist <= captureR || pr.lockTime > deadline) {
      pr.dir = aim;
    } else {
      pr.dir += diff * (1 - Math.exp(-k * dt));
    }
    pr.vx = Math.cos(pr.dir) * pr.speed;
    pr.vy = Math.sin(pr.dir) * pr.speed;
  }

  function spawnHuntingArrow(p, game, dir, mult, opts) {
    opts = opts || {};
    const speed = 700 * 1.5;              // 普攻箭速 700 的 1.5 倍
    const range = Math.max(80, opts.range || p.stats.range || 520);
    const maxHits = Math.max(1, Math.floor(opts.hits || 5));
    const pr = base(p, p.pos.x + Math.cos(dir) * 18, p.pos.y + Math.sin(dir) * 18, dir, speed, 'hunting');
    pr.owner = 'player';
    pr.mult = mult;
    pr.falloff = typeof opts.falloff === 'number' ? opts.falloff : 1;
    pr.pierce = true;
    pr.hunting = true;
    pr.maxPierce = maxHits;
    pr.maxHits = maxHits;
    pr.range = range;
    pr.targetId = null;
    pr.seekIdle = 0;
    pr.seekDelay = 0;
    pr.seekCenterX = p.pos.x;
    pr.seekCenterY = p.pos.y;
    pr.isSkill = true;
    pr.element = opts.element || p._skillElement || 'physical';
    pr.skillPower = opts.skillPower || p._skillPower || 1;
    pr.color = '#5EEAD4';
    pr.glow = '#22D3EE';
    pr.trailLife = 0.22;
    pr.r = 5;
    /* 转向会多走一段路，给足追猎时间；没有目标时 seekIdle 会提前收尾 */
    const leg = range / speed;
    pr.life = Math.max(0.9, leg * 1.35 + leg * 0.55 * 3);
    pr.lifeLeg = leg * 1.6;   // 每次命中后再买一段追击路程，避免边缘目标追不完
    const first = huntingTarget(pr, game);
    if (first) {
      pr.dir = U.angleTo(pr.x, pr.y, first.pos.x, first.pos.y);
      pr.vx = Math.cos(pr.dir) * speed;
      pr.vy = Math.sin(pr.dir) * speed;
    }
    game.projectiles.push(pr);
    return pr;
  }

  /* 兼容旧调用名：追猎箭已改为自动转向、连续命中，不再走直线穿透 */
  function spawnHomingArrow(p, game, dir, mult, opts) {
    return spawnHuntingArrow(p, game, dir, mult, opts);
  }

  function spawnEnemyShot(e, game, dir) {
    return spawnEnemyProjectile(e, game, dir, {});
  }

  /* Boss 通用敌方弹体：可指定速度 / 倍率 / 追踪 / 颜色 */
  function spawnEnemyProjectile(e, game, dir, opts) {
    opts = opts || {};
    /* 普通远程小怪普攻弹速：弓箭类读提速后的配置值，术士保持原速不变。
     * Boss / 商队技能弹体均显式传 opts.speed，不走这条默认分支。 */
    const speed = opts.speed || (e.type === 'mage' ? RG.CFG.enemyCastSpeed : RG.CFG.enemyArrowSpeed);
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
    pr.element = 'fire';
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
        RG.combat.dealDamage(game.player, e, (pr.mult || 1) * 0.5, game, {
          splash: true, skill: pr.isSkill, area: !!pr.isSkill, areaRadius: radius,
          skillPower: pr.skillPower || 1,
          element: pr.element || 'physical'
        });
      }
    });
    /* 溅射同样覆盖围墙单片 */
    if (game.walls && RG.wall) {
      RG.wall.hitInRadius(game, pr.x, pr.y, radius, function (pc) {
        if (pc === primary) return;
        RG.combat.dealDamage(game.player, pc, (pr.mult || 1) * 0.5, game, {
          splash: true, skill: pr.isSkill, skillPower: pr.skillPower || 1,
          element: pr.element || 'physical'
        });
      });
    }
    /* 溅射同样覆盖补给箱 */
    if (game.crates && RG.crate) {
      RG.crate.hitInRadius(game, pr.x, pr.y, radius, function (c) {
        if (c === primary) return;
        RG.combat.dealDamage(game.player, c, (pr.mult || 1) * 0.5, game, {
          splash: true, skill: pr.isSkill, skillPower: pr.skillPower || 1,
          element: pr.element || 'physical'
        });
      });
    }
  }

  function update(game, dt) {
    const list = game.projectiles;
    for (let i = 0; i < list.length; i++) {
      const pr = list[i];
      if (pr.dead) continue;
      const oldX = pr.x, oldY = pr.y;
      pr.life -= dt;
      if (pr.life <= 0) { pr.dead = true; continue; }

      /* 追猎箭：锁定当前索敌圆心范围内最近的未命中敌人，命中后立即改向下一个目标 */
      if (pr.kind === 'hunting' && pr.owner === 'player' && pr.hit.length < pr.maxHits) {
        steerHunting(pr, game, dt);
        if (pr.dead) continue;
      } else if (pr.homing && pr.owner === 'player' && pr.hit.length < pr.maxHits) {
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
      const trailLife = pr.trailLife || 0.16;
      pr.trail.push({ x: pr.x, y: pr.y, life: trailLife });
      const trailMax = pr.path ? 16 : (pr.kind === 'hunting' ? 14 : 10);
      if (pr.trail.length > trailMax) pr.trail.shift();
      pr.trail.forEach(function (t) { t.life -= dt; });

      /* 墙体截停所有弹体；玩家弹体命中时给墙片结算伤害 */
      if (game.walls && RG.wall && RG.wall.blockProjectile(game, pr)) continue;

      if (pr.owner === 'player') {
        for (let j = 0; j < game.enemies.length; j++) {
          const e = game.enemies[j];
          if (e.dead) continue;
          if (pr.hit.indexOf(e.id) >= 0) continue;
          /* 追猎箭按当前索敌圆心（首次玩家 / 命中后上一个目标）结算，不再以玩家位置限制 */
          if (pr.kind === 'hunting') {
            const hx = (typeof pr.seekCenterX === 'number') ? pr.seekCenterX : game.player.pos.x;
            const hy = (typeof pr.seekCenterY === 'number') ? pr.seekCenterY : game.player.pos.y;
            if (U.dist(hx, hy, e.pos.x, e.pos.y) > pr.range) continue;
          }
          const hitDist = pr.kind === 'hunting'
            ? U.pointSegDist(e.pos.x, e.pos.y, oldX, oldY, pr.x, pr.y)
            : U.dist(pr.x, pr.y, e.pos.x, e.pos.y);
          if (hitDist <= e.r + pr.r) {
            RG.combat.dealDamage(game.player, e, pr.mult, game, {
              forceCrit: pr.forceCrit, skill: pr.isSkill, skillPower: pr.skillPower || 1,
              area: !!pr.isSkill && (pr.kind === 'fire' || !!pr.splash),
              areaRadius: pr.splash || 0,
              element: pr.element || 'physical',
              color: pr.element !== 'physical' && RG.ELEMENTS[pr.element] ? RG.ELEMENTS[pr.element].color : undefined
            });
            pr.assemblyHits = (pr.assemblyHits || 0) + 1;
            if (pr.assemblyContext) pr.assemblyContext.hits = pr.assemblyHits;
            if (e.dead && pr.assemblyContext) {
              pr.assemblyContext.kills = (pr.assemblyContext.kills || 0) + 1;
              if (pr.assemblyEffect && pr.assemblyEffect.killEffect) {
                const p = game.player;
                p.resource.cur = Math.min(p.resource.max, p.resource.cur + Math.max(1, Math.ceil(p.resource.max * 0.02)));
                RG.fx.text(e.pos.x, e.pos.y - 30, '击杀增益', RG.PAL.legend, 14, true);
              }
            }
            if (pr.assemblyEffect && RG.Assembly && RG.Assembly.applyEffect) {
              const trigger = pr.assemblyTrigger;
              pr.assemblyEffectHits = (pr.assemblyEffectHits || 0) + 1;
              const limit = trigger && typeof trigger.limit === 'number' ? trigger.limit : Infinity;
              if (pr.assemblyEffectHits <= limit) {
                RG.Assembly.applyEffect(game, e, pr.assemblyEffect);
              }
            }
            if (pr.kind === 'bolt' || pr.kind === 'fire' || pr.splash) {
              explode(game, pr, e);
              pr.dead = true;
              break;
            }
            if (pr.pierce) {
              if (pr.kind === 'hunting') {
                /* 下一段的索敌圆心是刚刚命中的目标，而不是玩家 */
                pr.seekCenterX = e.pos.x;
                pr.seekCenterY = e.pos.y;
                pr.targetId = null;
                pr.seekIdle = 0;
                pr.lockTime = 0;
                pr.seekDelay = 0.06;
                pr.life += pr.lifeLeg || 0;
              }
              pr.hit.push(e.id);
              if (pr.kind === 'hunting') pr.mult *= pr.falloff;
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
        /* 补给箱不可被攻击，也不阻挡/消耗玩家弹体；弹体直接穿过箱子 */
      } else {
        const p = game.player;
        if (!p.dead && U.dist(pr.x, pr.y, p.pos.x, p.pos.y) <= RG.CFG.playerRadius + pr.r) {
          RG.player.takeDamage(p, pr.atk, game, pr);
          pr.dead = true;
        }
      }
    }
    list.forEach(function (pr) {
      if (!pr.dead || pr.assemblyEndFired) return;
      pr.assemblyEndFired = true;
      if (pr.assemblyDef && RG.Assembly && RG.Assembly.triggerEndEffect) {
        RG.Assembly.triggerEndEffect(game.player, pr.assemblyDef, game, pr.x, pr.y, pr.assemblyContext);
      }
    });
    game.projectiles = list.filter(function (pr) { return !pr.dead; });
  }

  return {
    spawnArrow: spawnArrow, spawnBolt: spawnBolt, spawnSkillArrow: spawnSkillArrow,
    spawnHuntingArrow: spawnHuntingArrow, spawnHomingArrow: spawnHomingArrow,
    spawnEnemyShot: spawnEnemyShot, spawnEnemyProjectile: spawnEnemyProjectile,
    spawnFireball: spawnFireball, update: update,
    spawnBoomerang: spawnBoomerang, setPath: setPath
  };
})();
